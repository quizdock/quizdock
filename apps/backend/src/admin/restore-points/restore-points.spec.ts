import { link, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { strToU8, unzipSync, zipSync } from 'fflate';
import {
  allowed,
  deletePoint,
  listPoints,
  receiveArchive,
  RestorePointError,
  writeArchive,
} from './restore-points';

const OLD = '20261120-091503-0.19.0';
const NEW = '20261215-104212-0.20.1';

async function point(root: string, name: string, files: Record<string, string>) {
  for (const [path, text] of Object.entries(files)) {
    await mkdir(join(root, name, path, '..'), { recursive: true });
    await writeFile(join(root, name, path), text);
  }
}

async function archiveOf(root: string, name: string): Promise<Buffer> {
  const [p] = (await listPoints(root)).filter((x) => x.name === name);
  const out = new PassThrough();
  const chunks: Buffer[] = [];
  out.on('data', (c: Buffer) => chunks.push(c));
  const ended = new Promise((r) => out.on('end', r));
  await writeArchive(root, name, p, out);
  await ended;
  return Buffer.concat(chunks);
}

const code = async (p: Promise<unknown>) => {
  try {
    await p;
    return null;
  } catch (err) {
    return err instanceof RestorePointError ? err.code : String(err);
  }
};

describe('restore points', () => {
  let root: string;
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'rp-'));
    await point(root, OLD, {
      'database.sql': 'old dump',
      tag: '0.19.0',
      'media/a.webp': 'AAAA',
    });
    await point(root, NEW, {
      'database.sql': 'new dump',
      tag: '0.20.1\n',
      taken: '2026-12-15T09:42:12Z',
      env: 'SECRET=1',
      'store/01X/quiz.json': '{}',
    });
    // The same media in both: one file on disk.
    await mkdir(join(root, NEW, 'media'));
    await link(join(root, OLD, 'media/a.webp'), join(root, NEW, 'media/a.webp'));
    await mkdir(join(root, 'not-a-point'));
  });
  afterEach(() => rm(root, { recursive: true, force: true }));

  it('lists the points newest first, with what deleting each frees', async () => {
    const points = await listPoints(root);
    expect(points.map((p) => p.name)).toEqual([NEW, OLD]);
    expect(points[0]).toMatchObject({ release: '0.20.1', tag: '0.20.1', bytes: 49, ownBytes: 45 });
    expect(points[0].takenAt.toISOString()).toBe('2026-12-15T09:42:12.000Z');
    // No `taken`: the name's date, read as UTC.
    expect(points[1].takenAt.toISOString()).toBe('2026-11-20T09:15:03.000Z');
    expect(points[1]).toMatchObject({ bytes: 18, ownBytes: 14 });
  });

  it('deletes a point by its name only', async () => {
    expect(await code(deletePoint(root, '../x'))).toBe('restore_points.not_found');
    expect(await code(deletePoint(root, '20990101-000000-9.9.9'))).toBe('restore_points.not_found');
    await deletePoint(root, OLD);
    expect((await listPoints(root)).map((p) => p.name)).toEqual([NEW]);
    // The media it shared stays with the other point.
    expect(await readFile(join(root, NEW, 'media/a.webp'), 'utf8')).toBe('AAAA');
  });

  it('archives a point signed, without its environment, and takes it back', async () => {
    const zip = await archiveOf(root, NEW);
    const names = Object.keys(unzipSync(zip));
    expect(names[0]).toBe('restore-point.json');
    expect(names[names.length - 1]).toBe('signature');
    expect(names).not.toContain('env');
    await deletePoint(root, NEW);
    const got = await receiveArchive(root, zip, 10_000);
    expect(got.name).toBe(NEW);
    expect(await readFile(join(root, NEW, 'database.sql'), 'utf8')).toBe('new dump');
    expect(await readFile(join(root, NEW, 'store/01X/quiz.json'), 'utf8')).toBe('{}');
    // Its media were hard links: in the archive, and back as files.
    expect(await readFile(join(root, NEW, 'media/a.webp'), 'utf8')).toBe('AAAA');
    expect((await readdir(root)).filter((n) => n.startsWith('.upload-'))).toEqual([]);
  });

  it('takes back a point whose store was empty, its folder made', async () => {
    const zip = await archiveOf(root, OLD);
    await deletePoint(root, OLD);
    await receiveArchive(root, zip, 100_000_000);
    expect(await readdir(join(root, OLD, 'store'))).toEqual([]);
  });

  it('refuses a point of that name already here', async () => {
    expect(await code(receiveArchive(root, await archiveOf(root, NEW), 10_000))).toBe(
      'restore_points.exists',
    );
  });

  it('refuses an archive changed after it was signed', async () => {
    const files = unzipSync(await archiveOf(root, NEW));
    files['database.sql'] = strToU8('DROP TABLE "user";');
    await deletePoint(root, NEW);
    expect(await code(receiveArchive(root, zipSync(files), 10_000))).toBe(
      'restore_points.not_ours',
    );
  });

  it('refuses an archive another instance signed', async () => {
    const zip = await archiveOf(root, NEW);
    const other = await mkdtemp(join(tmpdir(), 'rp-'));
    try {
      expect(await code(receiveArchive(other, zip, 10_000))).toBe('restore_points.not_ours');
      expect(await readdir(other)).toEqual(['.signing-key']);
    } finally {
      await rm(other, { recursive: true, force: true });
    }
  });

  it('refuses a path a point never holds, before reading anything', async () => {
    const zip = zipSync({
      'restore-point.json': strToU8('{}'),
      '../../etc/x': strToU8('x'),
      signature: strToU8('0'),
    });
    expect(await code(receiveArchive(root, zip, 10_000))).toBe('restore_points.archive_invalid');
  });

  it('refuses an archive the disk has no room for', async () => {
    const zip = await archiveOf(root, NEW);
    await deletePoint(root, NEW);
    expect(await code(receiveArchive(root, zip, 10))).toBe('restore_points.no_room');
  });

  it('allows the dumps, tag, taken, media and store, nothing else', () => {
    for (const ok of [
      'database.sql',
      'keycloak.sql',
      'tag',
      'taken',
      'media/a.webp',
      'store/01X/media/b.png',
    ])
      expect(allowed(ok)).toBe(true);
    for (const no of [
      'env',
      '.env',
      '/etc/passwd',
      'media/../env',
      'media//a',
      'store/./x',
      'media\\a',
      'other/x',
    ])
      expect(allowed(no)).toBe(false);
  });
});
