import {
  chmod,
  link,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  stat,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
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

  it('goes back to the release, not to a tag that has moved on since', async () => {
    await point(root, '20261216-080000-0.21.0', { 'database.sql': '', tag: 'latest\n' });
    await point(root, '20261217-080000-0.22.0', { 'database.sql': '', tag: '0.22' });
    await point(root, '20261218-080000-dev', { 'database.sql': '', tag: 'latest' });
    const tags = (await listPoints(root)).slice(0, 3).map((p) => p.tag);
    expect(tags).toEqual(['latest', '0.22.0', '0.21.0']);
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

  it('leaves a link out of the archive, and never follows it', async () => {
    await symlink('/etc/passwd', join(root, NEW, 'media/passwd'));
    const names = Object.keys(unzipSync(await archiveOf(root, NEW)));
    expect(names).not.toContain('media/passwd');
    // Not counted in its size either.
    expect((await listPoints(root))[0].bytes).toBe(49);
  });

  it('never deletes through a link named like a point', async () => {
    const elsewhere = await mkdtemp(join(tmpdir(), 'rp-else-'));
    try {
      await writeFile(join(elsewhere, 'keep'), 'x');
      await symlink(elsewhere, join(root, '20990101-000000-9.9.9'));
      expect(await code(deletePoint(root, '20990101-000000-9.9.9'))).toBe(
        'restore_points.not_found',
      );
      expect(await readdir(elsewhere)).toEqual(['keep']);
      expect((await listPoints(root)).map((p) => p.name)).toEqual([NEW, OLD]);
    } finally {
      await rm(elsewhere, { recursive: true, force: true });
    }
  });

  it('lists neither an upload under way, nor the key, nor a file named like a point', async () => {
    await mkdir(join(root, '.upload-abc'));
    await writeFile(join(root, '.signing-key'), 'k');
    await writeFile(join(root, '20990101-000000-9.9.9'), 'x');
    expect((await listPoints(root)).map((p) => p.name)).toEqual([NEW, OLD]);
  });

  it('refuses an archive that lies about its sizes', async () => {
    const zip = await archiveOf(root, NEW);
    await deletePoint(root, NEW);
    // Every size field of the archive says 1 byte: the room check is fooled, not the unpacking.
    const lying = Buffer.from(zip);
    for (let i = 0; i < lying.length - 4; i++) {
      const sig = lying.readUInt32LE(i);
      if (sig === 0x04034b50) lying.writeUInt32LE(1, i + 22);
      if (sig === 0x02014b50) lying.writeUInt32LE(1, i + 24);
    }
    expect(await code(receiveArchive(root, lying, 10_000))).toMatch(/archive_invalid|not_ours/);
    expect(await listPoints(root)).toHaveLength(1);
  });

  it('refuses a signature over other entries, or none', async () => {
    const files = unzipSync(await archiveOf(root, NEW));
    await deletePoint(root, NEW);
    const { signature, ...unsigned } = files;
    expect(await code(receiveArchive(root, zipSync(unsigned), 10_000))).toBe(
      'restore_points.archive_invalid',
    );
    const fewer = { ...files };
    delete fewer.tag;
    delete fewer.signature;
    expect(await code(receiveArchive(root, zipSync({ ...fewer, signature }), 10_000))).toBe(
      'restore_points.not_ours',
    );
    // A name of its own in the description: signed over, so refused as changed.
    const meta = JSON.parse(strFromU8(files['restore-point.json'])) as Record<string, unknown>;
    files['restore-point.json'] = strToU8(
      JSON.stringify({ ...meta, name: '20990101-000000-9.9.9' }),
    );
    expect(await code(receiveArchive(root, zipSync(files), 10_000))).toBe(
      'restore_points.not_ours',
    );
  });

  it('keeps one signing key, private', async () => {
    await archiveOf(root, NEW);
    const key = await readFile(join(root, '.signing-key'), 'utf8');
    await archiveOf(root, OLD);
    expect(await readFile(join(root, '.signing-key'), 'utf8')).toBe(key);
    expect((await stat(join(root, '.signing-key'))).mode & 0o777).toBe(0o600);
  });

  it('writes a received point for the operator group, never for others', async () => {
    const zip = await archiveOf(root, NEW);
    await deletePoint(root, NEW);
    // As the script leaves it: the operator's group, inherited by what is made inside.
    await chmod(root, 0o2770);
    const umask = process.umask();
    await receiveArchive(root, zip, 10_000);
    // The umask lent for the writing is given back.
    expect(process.umask()).toBe(umask);
    const group = (await stat(root)).gid;
    for (const dir of ['', 'media', 'store', 'store/01X']) {
      const s = await stat(join(root, NEW, dir));
      expect(s.mode & 0o777).toBe(0o770);
      expect(s.gid).toBe(group);
      // Linux passes the setgid bit down; BSD (macOS) gives the folder's group without it.
      if (process.platform === 'linux') expect(s.mode & 0o2000).toBe(0o2000);
    }
    const dump = await stat(join(root, NEW, 'database.sql'));
    expect(dump.mode & 0o777).toBe(0o660);
    expect(dump.gid).toBe(group);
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
