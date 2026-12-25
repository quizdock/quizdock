import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { createReadStream, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { lstat, readdir, readFile, rename, rm, statfs, writeFile } from 'node:fs/promises';
import { join, posix } from 'node:path';
import type { Writable } from 'node:stream';
import { unzipSync, Zip, ZipDeflate, ZipPassThrough } from 'fflate';

/**
 * The restore points `./quizdock upgrade` keeps (SPECIFICATIONS-ROLLBACK §2), as
 * the administration reads, deletes, downloads and receives them. The app never
 * makes one: the terminal does. Each is a folder `<date>-<time>-<release>`
 * holding `database.sql`, `media/`, `store/`, `tag` (the image tag to go back
 * with) and `taken` (when, ISO); in full mode the identity provider's dump too.
 */

/** `20261215-104212-0.20.1`: its date opens the name, so names sort by time. */
export const POINT_NAME = /^(\d{8})-(\d{6})-([0-9A-Za-z][0-9A-Za-z.+_-]{0,63})$/;
/** The archive's own description, first in it. */
const META = 'restore-point.json';
/** The archive's last entry: the instance's signature over every other one. */
const SIGNATURE = 'signature';
/** Where the instance keeps its signing key: in the folder a rollback leaves alone. */
const KEY_FILE = '.signing-key';
/** Files and folders the administration makes, left to the operator's group too. */
const FILE_MODE = 0o660;
const DIR_MODE = 0o770;

export interface PointOnDisk {
  name: string;
  release: string;
  tag: string;
  takenAt: Date;
  bytes: number;
  ownBytes: number;
}

export class RestorePointError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

const isName = (name: string) => POINT_NAME.test(name);

/** A tag that moves from a release to the next (`latest`, `0.24`). */
const MOVING_TAG = /^(latest|\d+(\.\d+)?)$/;
const RELEASE = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;

/**
 * The image tag to go back with. A point kept with a tag that moves goes back to the
 * release its name says, as `./quizdock rollback` reads it.
 */
function tagToReturn(kept: string | null, release: string): string {
  if (!kept) return release;
  return MOVING_TAG.test(kept) && RELEASE.test(release) ? release : kept;
}

/** The time a folder's name says, read as UTC: `taken` says it better when there. */
function nameTime(name: string): Date {
  const [, d, t] = POINT_NAME.exec(name)!;
  return new Date(
    `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}T${t.slice(0, 2)}:${t.slice(2, 4)}:${t.slice(4, 6)}Z`,
  );
}

async function readText(path: string): Promise<string | null> {
  try {
    return (await readFile(path, 'utf8')).trim();
  } catch {
    return null;
  }
}

/** Every file under a folder, as paths relative to it (links and odd files left out). */
async function filesUnder(root: string, prefix = ''): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(join(root, prefix), { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...(await filesUnder(root, rel)));
    else if (entry.isFile()) out.push(rel);
  }
  return out;
}

/** The size of a point, and what deleting it frees: a file another point shares stays. */
async function sizes(dir: string): Promise<{ bytes: number; ownBytes: number }> {
  let bytes = 0;
  let ownBytes = 0;
  for (const rel of await filesUnder(dir)) {
    const s = await lstat(join(dir, rel));
    bytes += s.size;
    if (s.nlink <= 1) ownBytes += s.size;
  }
  return { bytes, ownBytes };
}

/** The restore points in `root`, newest first; a folder that is not one is left out. */
export async function listPoints(root: string): Promise<PointOnDisk[]> {
  let entries;
  try {
    entries = await readdir(root, { withFileTypes: true });
  } catch {
    return [];
  }
  const points: PointOnDisk[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || !isName(entry.name)) continue;
    const dir = join(root, entry.name);
    const release = POINT_NAME.exec(entry.name)![3];
    const taken = await readText(join(dir, 'taken'));
    const takenAt =
      taken && !Number.isNaN(Date.parse(taken)) ? new Date(taken) : nameTime(entry.name);
    points.push({
      name: entry.name,
      release,
      tag: tagToReturn(await readText(join(dir, 'tag')), release),
      takenAt,
      ...(await sizes(dir)),
    });
  }
  return points.sort((a, b) => (a.name < b.name ? 1 : -1));
}

/** The disk the points are on. */
export async function diskOf(
  root: string,
): Promise<{ freeBytes: number; totalBytes: number } | null> {
  try {
    const s = await statfs(root);
    return { freeBytes: s.bavail * s.bsize, totalBytes: s.blocks * s.bsize };
  } catch {
    return null;
  }
}

export async function deletePoint(root: string, name: string): Promise<void> {
  if (!isName(name)) throw new RestorePointError('restore_points.not_found');
  const dir = join(root, name);
  try {
    if (!(await lstat(dir)).isDirectory()) throw new Error();
  } catch {
    throw new RestorePointError('restore_points.not_found');
  }
  await rm(dir, { recursive: true, force: true });
}

/** The instance's signing key, made the first time it is needed. */
export async function signingKey(root: string): Promise<Buffer> {
  const path = join(root, KEY_FILE);
  const kept = await readText(path);
  if (kept && /^[0-9a-f]{64}$/.test(kept)) return Buffer.from(kept, 'hex');
  const key = randomBytes(32);
  await writeFile(path, key.toString('hex'), { mode: 0o600, flag: 'w' });
  return key;
}

/** What the signature covers, entry by entry: its name, its bytes, its length. */
class Signer {
  private readonly hmac;
  constructor(key: Buffer) {
    this.hmac = createHmac('sha256', key);
  }
  start(name: string) {
    this.hmac.update(`${name}\n`);
  }
  data(chunk: Uint8Array) {
    this.hmac.update(chunk);
  }
  end(length: number) {
    this.hmac.update(`\n${length}\n`);
  }
  digest(): string {
    return this.hmac.digest('hex');
  }
}

/** Waits until `out` takes more, so a large point never piles up in memory. */
const drained = (out: Writable) =>
  out.writableNeedDrain
    ? new Promise<void>((r) => out.once('drain', () => r()))
    : Promise.resolve();

/**
 * Writes one point as a zip to `out`, built as it goes: its description first,
 * every file but the environment, then the instance's signature over them all.
 * The dumps are compressed; media and store, already compressed, are stored.
 */
export async function writeArchive(
  root: string,
  name: string,
  point: Omit<PointOnDisk, 'bytes' | 'ownBytes'>,
  out: Writable,
): Promise<void> {
  if (!isName(name)) throw new RestorePointError('restore_points.not_found');
  const dir = join(root, name);
  const signer = new Signer(await signingKey(root));
  let failed: Error | null = null;
  const zip = new Zip((err, chunk, final) => {
    if (err) failed = err;
    else out.write(chunk);
    if (final) out.end();
  });
  const add = async (
    path: string,
    source: AsyncIterable<Uint8Array> | Uint8Array,
    deflate: boolean,
  ) => {
    const entry = deflate ? new ZipDeflate(path, { level: 6 }) : new ZipPassThrough(path);
    zip.add(entry);
    signer.start(path);
    let length = 0;
    const chunks = source instanceof Uint8Array ? [source] : source;
    for await (const chunk of chunks) {
      signer.data(chunk);
      length += chunk.length;
      entry.push(chunk);
      await drained(out);
    }
    entry.push(new Uint8Array(0), true);
    signer.end(length);
    if (failed) throw failed;
  };
  const meta = {
    format: 1,
    name,
    release: point.release,
    tag: point.tag,
    takenAt: point.takenAt.toISOString(),
  };
  await add(META, Buffer.from(JSON.stringify(meta, null, 2)), true);
  for (const rel of (await filesUnder(dir)).sort()) {
    if (!allowed(rel) || rel === META || rel === SIGNATURE) continue;
    await add(rel, createReadStream(join(dir, rel)), rel.endsWith('.sql'));
  }
  const signature = Buffer.from(signer.digest());
  const last = new ZipDeflate(SIGNATURE);
  zip.add(last);
  last.push(signature, true);
  zip.end();
  if (failed) throw failed;
}

/**
 * The paths an archive may hold: the dumps, `tag`, `taken`, and what is under
 * `media/` and `store/`; never the environment, an absolute path or a `..`.
 */
export function allowed(path: string): boolean {
  if (path === META || path === SIGNATURE || path === 'tag' || path === 'taken') return true;
  if (/^[a-z][a-z0-9_-]{0,31}\.sql$/.test(path)) return true;
  if (!/^(media|store)\//.test(path) || path.includes('\\') || path.includes('\0')) return false;
  const parts = path.split('/');
  return posix.normalize(path) === path && parts.every((p) => p !== '' && p !== '.' && p !== '..');
}

export interface Received {
  name: string;
  bytes: number;
}

/**
 * Takes an uploaded archive in as a restore point: accepted only if this
 * instance signed it, if every path is one a point holds, if the disk has the
 * room and no point of that name exists. Written aside first, moved in place
 * once the signature checks out.
 */
export async function receiveArchive(
  root: string,
  archive: Uint8Array,
  room: number,
): Promise<Received> {
  // Read from the archive's own directory: every name and size is known before
  // anything is inflated, so a path or a size refused costs nothing.
  let total = 0;
  let refusal: string | null = null;
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(archive, {
      filter: (f) => {
        if (f.name.endsWith('/')) return false;
        if (!allowed(f.name)) refusal ??= 'restore_points.archive_invalid';
        total += f.originalSize;
        if (total > room) refusal ??= 'restore_points.no_room';
        return !refusal;
      },
    });
  } catch {
    throw new RestorePointError('restore_points.archive_invalid');
  }
  if (refusal) throw new RestorePointError(refusal);
  const names = Object.keys(files);
  if (names[0] !== META || names[names.length - 1] !== SIGNATURE) {
    throw new RestorePointError('restore_points.archive_invalid');
  }
  const signer = new Signer(await signingKey(root));
  for (const path of names.slice(0, -1)) {
    signer.start(path);
    signer.data(files[path]);
    signer.end(files[path].length);
  }
  const expected = Buffer.from(signer.digest());
  const given = Buffer.from(Buffer.from(files[SIGNATURE]).toString('utf8').trim());
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    throw new RestorePointError('restore_points.not_ours');
  }
  let name: unknown;
  try {
    name = (JSON.parse(Buffer.from(files[META]).toString('utf8')) as { name?: unknown }).name;
  } catch {
    name = null;
  }
  if (typeof name !== 'string' || !isName(name)) {
    throw new RestorePointError('restore_points.archive_invalid');
  }
  const dest = join(root, name);
  if (
    await lstat(dest).then(
      () => true,
      () => false,
    )
  ) {
    throw new RestorePointError('restore_points.exists');
  }
  // Written aside, moved in place whole: a half-written point is never listed.
  const tmp = join(root, `.upload-${randomBytes(6).toString('hex')}`);
  writeAside(tmp, names.slice(1, -1), files);
  try {
    await rename(tmp, dest);
  } catch (err) {
    await rm(tmp, { recursive: true, force: true });
    throw err;
  }
  return { name, bytes: total };
}

/**
 * Writes a point's files under `tmp`, for the operator's group as much as for
 * the app: the folders inherit the group of the restore points' folder (its
 * setgid bit, which the script sets) and the files are made group-writable by
 * the umask alone. Never a `chmod`: the kernel drops the setgid bit of one the
 * app, outside that group, changes. Synchronous, so the umask lent here never
 * reaches a file another request makes meanwhile.
 */
function writeAside(tmp: string, paths: string[], files: Record<string, Uint8Array>): void {
  const umask = process.umask(0o007);
  try {
    mkdirSync(tmp, { mode: DIR_MODE });
    // An empty folder leaves no entry in a zip: `rollback` copies both, so both are there.
    for (const dir of ['media', 'store']) mkdirSync(join(tmp, dir), { mode: DIR_MODE });
    for (const path of paths) {
      const parts = path.split('/');
      mkdirSync(join(tmp, ...parts.slice(0, -1)), { recursive: true, mode: DIR_MODE });
      writeFileSync(join(tmp, ...parts), files[path], { mode: FILE_MODE, flag: 'wx' });
    }
  } catch (err) {
    rmSync(tmp, { recursive: true, force: true });
    throw err;
  } finally {
    process.umask(umask);
  }
}
