import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { CommunityService } from './community/community.service';
import type { LocalSelectionEntry, LocalSelectionsService } from './local-selections.service';

const entry = (id: string, over: Partial<LocalSelectionEntry> = {}): LocalSelectionEntry => ({
  id: id.padEnd(26, '0'),
  name: `Tour ${id}`,
  description: null,
  language: 'en',
  author: { name: 'Ann', subject: 'local:ann' },
  revision: 1,
  sha256: 'a'.repeat(64),
  fingerprint: 'f',
  sharedAt: '2026-12-30T10:00:00.000Z',
  picture: false,
  quizzes: [{ id: 'local:01', mode: 'manual', autoStart: true }],
  ...over,
});

describe('The selections of this server’s store', () => {
  let dir: string;
  let service: LocalSelectionsService;
  const before = process.env.STORE_DIR;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'store-'));
    process.env.STORE_DIR = dir;
    const { LocalSelectionsService: Service } = await import('./local-selections.service');
    service = new Service({
      addressOf: async (address: string) => address.replace(/^old\//, 'f/a/'),
    } as unknown as CommunityService);
  });
  afterEach(async () => {
    delete process.env.DEMO_MODE;
    if (before === undefined) delete process.env.STORE_DIR;
    else process.env.STORE_DIR = before;
    await rm(dir, { recursive: true, force: true });
  });

  it('are listed as a community store’s, newest first, without what only the server needs', async () => {
    await service.put(entry('01A'));
    await service.put(entry('01B', { sharedAt: '2026-12-31T10:00:00.000Z' }), Buffer.from('w'));
    const list = await service.list('local:ann');
    expect(list.map((s) => [s.name, s.own])).toEqual([
      ['Tour 01B', true],
      ['Tour 01A', true],
    ]);
    expect(list[1]).toEqual({
      key: entry('01A').id,
      id: `local:${entry('01A').id}`,
      name: 'Tour 01A',
      description: null,
      language: 'en',
      author: 'Ann',
      source: '',
      page: null,
      reportUrl: null,
      updatedAt: '2026-12-30T10:00:00.000Z',
      version: 'a'.repeat(64),
      revision: 1,
      picture: false,
      quizzes: entry('01A').quizzes,
      own: true,
    });
    expect((await service.list('local:bob'))[0].own).toBe(false);
    expect(service.holds(list[0].key)).toBe(true);
    expect(service.holds('a'.repeat(64))).toBe(false);
  });

  it('two published at once both stay; one published again takes its own place, picture included', async () => {
    await Promise.all([service.put(entry('01A'), Buffer.from('one')), service.put(entry('01B'))]);
    expect((await service.readPicture(entry('01A').id)).bytes.toString()).toBe('one');
    await service.put(entry('01A', { name: 'Again' }));
    expect((await service.list('')).map((s) => s.name).sort()).toEqual(['Again', 'Tour 01B']);
    await expect(service.readPicture(entry('01A').id)).rejects.toThrow('store.selection_not_found');
  });

  it('leave with their author or an administrator, and nothing of them stays', async () => {
    await service.put(entry('01A'), Buffer.from('one'));
    const { id } = entry('01A');
    const as = (oidcSubject: string, ...roles: string[]) =>
      service.withdraw({ oidcSubject, roles: roles as never }, id);
    await expect(as('local:bob', 'host')).rejects.toThrow('store.not_yours');
    await as('local:root', 'admin');
    expect(await service.list('')).toEqual([]);
    expect(await readdir(join(dir, 'selections'))).toEqual([]);
    await expect(as('local:ann', 'host')).rejects.toThrow('store.selection_not_found');
  });

  it('are refused while their file cannot be read, never written over', async () => {
    await writeFile(join(dir, 'selections.json'), '{"selections": [');
    await expect(service.list('')).rejects.toThrow('store.index_unreadable');
    await expect(service.put(entry('01A'))).rejects.toThrow('store.index_unreadable');
    expect(await readFile(join(dir, 'selections.json'), 'utf8')).toBe('{"selections": [');
  });

  it('stay as they are on a demo, and a key never leaves their folder', async () => {
    process.env.DEMO_MODE = 'true';
    await expect(service.put(entry('01A'))).rejects.toThrow('store.demo_disabled');
    await expect(service.readPicture('../index')).rejects.toThrow('store.invalid_id');
  });
});
