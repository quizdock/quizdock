import { MediaService } from '../media/media.service';
import { PrismaService } from '../prisma/prisma.service';
import type { RedisService } from '../redis/redis.service';
import type { CommunityService } from './community/community.service';
import { InstalledSelectionsService } from './installed-selections.service';
import type { InstalledService } from './installed.service';
import type { LocalSelectionsService } from './local-selections.service';
import { selectionFingerprint } from './selection-fingerprint';

/** A store's selection made one of the host's, on the test database. */
describe('Installing a selection of the store (integration)', () => {
  let prisma: PrismaService;
  let service: InstalledSelectionsService;
  let ownerId: string;
  /** The host's copies, by the store's ids: all of them, and those a test leaves. */
  let quizzes: Record<string, string>;
  let copies: Record<string, string>;
  let picture: () => Promise<{ bytes: Buffer; mime: string }>;
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
  );
  const line = (id: string, mode = 'manual', autoStart = true) => ({ id, mode, autoStart });
  /** The quizzes their host changed. */
  let changed: string[] = [];
  const first = {
    id: 'forge.example/alice/selections/tour',
    name: 'Tour',
    description: 'Two ports.',
    language: 'en',
    version: 'v1',
    revision: 1 as number | null,
    picture: true,
    quizzes: [line('f/a/ports', 'auto', false), line('f/b/gone'), line('f/c/rivers')],
  };
  let tour = first;

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const redis = { scanKeys: async () => [] } as unknown as RedisService;
    const media = new MediaService(prisma, redis);
    jest.spyOn(media, 'autoCleanup').mockResolvedValue(true);
    service = new InstalledSelectionsService(
      prisma,
      media,
      {
        selection: async () => tour,
        readPicture: () => picture(),
        // One kept in its former form.
        addressOf: async (address: string) => address.replace(/^old\//, 'f/'),
      } as unknown as CommunityService,
      {
        list: async () => Object.entries(copies).map(([source, quizId]) => ({ source, quizId })),
        changedAmong: async () => new Set(changed),
      } as unknown as InstalledService,
      {
        holds: (key: string) => key === 'here',
        selection: async () => ({ ...tour, id: 'local:here', picture: false }),
      } as unknown as LocalSelectionsService,
    );
    ownerId = (
      await prisma.user.create({
        data: { oidcSubject: `local:selections-${Date.now()}`, displayName: 'S', roles: ['host'] },
      })
    ).id;
    quizzes = {
      'f/c/rivers': await quiz('Rivers', 'f/c/rivers'),
      'f/a/ports': await quiz('Ports', 'f/a/ports'),
    };
  });
  // Each test starts from a host who installed nothing yet.
  beforeEach(async () => {
    tour = first;
    copies = { ...quizzes };
    changed = [];
    picture = async () => ({ bytes: png, mime: 'image/png' });
    await prisma.selection.deleteMany({ where: { ownerId } });
  });
  afterAll(async () => {
    await prisma.selection.deleteMany({ where: { ownerId } });
    await prisma.quiz.deleteMany({ where: { ownerId } });
    await prisma.mediaAsset.deleteMany({ where: { ownerId } });
    await prisma.user.delete({ where: { id: ownerId } });
    await prisma.$disconnect();
  });
  const quiz = async (title: string, storeSource: string) =>
    (await prisma.quiz.create({ data: { ownerId, title, storeSource, storeVersion: 'q1' } })).id;
  const read = (id: string) =>
    prisma.selection.findUniqueOrThrow({
      where: { id },
      include: { items: { orderBy: { orderIndex: 'asc' } } },
    });

  it('finds one installed under its former address, instead of installing it twice', async () => {
    const { selectionId } = await service.install(ownerId, 'key');
    await prisma.selection.update({
      where: { id: selectionId },
      data: { storeSource: tour.id.replace('forge.example/', 'old/') },
    });
    tour = { ...tour, id: tour.id.replace('forge.example/', 'f/') };
    expect((await service.install(ownerId, 'key')).selectionId).toBe(selectionId);
    expect((await service.list(ownerId)).map((s) => s.source)).toEqual([tour.id]);
  });

  it('holds the quizzes the host has, in its order and at its pace, and names the others', async () => {
    const { selectionId, missing } = await service.install(ownerId, 'key');
    expect(missing).toEqual(['f/b/gone']);
    const made = await read(selectionId);
    expect(made).toMatchObject({
      name: 'Tour',
      description: 'Two ports.',
      language: 'en',
      storeVersion: 'v1',
    });
    expect(made.items.map((i) => [i.quizId, i.mode, i.autoStart])).toEqual([
      [copies['f/a/ports'], 'auto', false],
      [copies['f/c/rivers'], 'manual', true],
    ]);
    expect(made.coverMediaId).not.toBeNull();
    // As installed, until its host changes it.
    expect(selectionFingerprint(made)).toBe(made.importFingerprint);
    expect(selectionFingerprint({ ...made, items: [...made.items].reverse() })).not.toBe(
      made.importFingerprint,
    );
    expect(await service.list(ownerId)).toEqual([
      {
        source: tour.id,
        selectionId,
        version: 'v1',
        revision: 1,
        own: false,
        changed: false,
        quizzes: [
          {
            quizId: copies['f/a/ports'],
            title: 'Ports',
            source: 'f/a/ports',
            version: 'q1',
            revision: null,
          },
          {
            quizId: copies['f/c/rivers'],
            title: 'Rivers',
            source: 'f/c/rivers',
            version: 'q1',
            revision: null,
          },
        ],
      },
    ]);
  });

  it('asked again, gives the one already there; another one only when asked for', async () => {
    const there = await service.install(ownerId, 'key');
    expect((await service.install(ownerId, 'key')).selectionId).toBe(there.selectionId);
    const { selectionId } = await service.install(ownerId, 'key', true);
    expect(selectionId).not.toBe(there.selectionId);
    expect(await prisma.selection.count({ where: { ownerId } })).toBe(2);
  });

  it('goes without a picture it cannot read, and is refused without a single quiz', async () => {
    picture = () => Promise.reject(new Error('unreachable'));
    const { selectionId } = await service.install(ownerId, 'key', true);
    expect((await read(selectionId)).coverMediaId).toBeNull();
    copies = {};
    await expect(service.install(ownerId, 'key', true)).rejects.toThrow('store.selection_empty');
  });

  it('one they published here is their own: nothing to install nor to update', async () => {
    const { id } = await prisma.selection.create({
      data: {
        ownerId,
        name: 'Mine',
        publicationId: 'here'.padEnd(26, '0'),
        items: { create: [{ quizId: copies['f/a/ports'], orderIndex: 0 }] },
      },
    });
    const mine = (await service.list(ownerId)).find((s) => s.selectionId === id);
    expect(mine).toMatchObject({ source: 'local:here'.padEnd(32, '0'), own: true, changed: false });
  });

  it('one of this server’s store is installed the same way, and is another', async () => {
    const { selectionId } = await service.install(ownerId, 'here');
    expect(await read(selectionId)).toMatchObject({ storeSource: 'local:here', name: 'Tour' });
    expect((await service.install(ownerId, 'here')).selectionId).toBe(selectionId);
    expect((await service.copies(ownerId, 'here')).map((c) => c.source)).toHaveLength(2);
  });

  describe('brought to the store’s new version', () => {
    const second = {
      ...first,
      name: 'Grand tour',
      language: 'Any of them',
      version: 'v2',
      revision: 2,
      quizzes: [line('f/b/gone', 'auto'), line('f/a/ports')],
    };
    let selectionId: string;
    let gone: string;
    beforeAll(async () => {
      gone = await quiz('Gone', 'f/b/gone');
    });
    beforeEach(async () => {
      ({ selectionId } = await service.install(ownerId, 'key'));
      await prisma.selection.update({ where: { id: selectionId }, data: { shared: true } });
      tour = second;
    });
    const listOf = async () => (await read(selectionId)).items.map((i) => i.quizId);

    it('takes its lines, adds what is there now, lets go of what its author took out', async () => {
      const before = await read(selectionId);
      copies['f/b/gone'] = gone;
      expect(await service.update(ownerId, 'key')).toEqual({ selectionId, missing: [] });
      const now = await read(selectionId);
      expect(now).toMatchObject({ name: 'Grand tour', storeVersion: 'v2', shared: true });
      expect(now.language).toBe('und'); // no language of that name
      expect(now.items.map((i) => [i.quizId, i.mode])).toEqual([
        [gone, 'auto'],
        [copies['f/a/ports'], 'manual'],
      ]);
      expect(await prisma.quiz.count({ where: { id: copies['f/c/rivers'] } })).toBe(1);
      expect((await service.list(ownerId))[0]).toMatchObject({ version: 'v2', changed: false });
      // Its former picture went with the version it came with.
      expect(now.coverMediaId).not.toBe(before.coverMediaId);
      expect(await prisma.mediaAsset.count({ where: { id: before.coverMediaId! } })).toBe(0);
    });

    it('keeps its picture when the new one cannot be read, and has none once its author took it out', async () => {
      const { coverMediaId } = await read(selectionId);
      picture = () => Promise.reject(new Error('unreachable'));
      await service.update(ownerId, 'key');
      expect((await read(selectionId)).coverMediaId).toBe(coverMediaId);
      tour = { ...second, picture: false };
      await service.update(ownerId, 'key');
      expect((await read(selectionId)).coverMediaId).toBeNull();
      expect(await prisma.mediaAsset.count({ where: { id: coverMediaId! } })).toBe(0);
    });

    it('never takes the place of one its host changed, even while it is brought', async () => {
      const rename = () =>
        prisma.selection.update({ where: { id: selectionId }, data: { name: 'Mine' } });
      const media = await prisma.mediaAsset.count({ where: { ownerId } });
      picture = async () => {
        await rename();
        return { bytes: png, mime: 'image/png' };
      };
      await expect(service.update(ownerId, 'key')).rejects.toThrow('store.selection_changed');
      await expect(service.update(ownerId, 'key')).rejects.toThrow('store.selection_changed');
      expect(await read(selectionId)).toMatchObject({ name: 'Mine', storeVersion: 'v1' });
      expect(await listOf()).toHaveLength(2);
      expect(await prisma.mediaAsset.count({ where: { ownerId } })).toBe(media);
      expect((await service.list(ownerId))[0].changed).toBe(true);
    });

    it('keeps the copy it holds when the host has another of the same quiz, and an archived one', async () => {
      const held = copies['f/a/ports'];
      copies['f/a/ports'] = await quiz('Ports again', 'f/a/ports');
      await prisma.quiz.update({ where: { id: held }, data: { status: 'archived' } });
      await service.update(ownerId, 'key');
      expect(await listOf()).toEqual([held]);
      expect((await service.list(ownerId))[0].quizzes[0]).toMatchObject({
        quizId: held,
        version: null,
      });
      await prisma.quiz.update({ where: { id: held }, data: { status: 'draft' } });
      copies['f/a/ports'] = held;
    });

    it('is refused when it is not installed, or when nothing of it would be left', async () => {
      tour = { ...second, quizzes: [line('f/z/unknown')] };
      await expect(service.update(ownerId, 'key')).rejects.toThrow('store.selection_empty');
      expect(await listOf()).toHaveLength(2);
      await prisma.selection.delete({ where: { id: selectionId } });
      await expect(service.update(ownerId, 'key')).rejects.toThrow('selection.not_found');
    });

    it('never goes back to an older version', async () => {
      await service.update(ownerId, 'key');
      tour = { ...first, version: 'v1 again' };
      await expect(service.update(ownerId, 'key')).rejects.toThrow('store.no_newer');
      expect((await read(selectionId)).name).toBe('Grand tour');
      // A store that no longer says its number: nothing tells it is older.
      tour = { ...first, revision: null };
      await service.update(ownerId, 'key');
      expect((await read(selectionId)).name).toBe('Tour');
    });

    it('says which quizzes their host changed, and the other selections they are in', async () => {
      changed = [copies['f/a/ports']];
      await prisma.selection.create({
        data: {
          ownerId,
          name: 'Harbours',
          items: { create: [{ quizId: copies['f/a/ports'], orderIndex: 0 }] },
        },
      });
      expect(await service.copies(ownerId, 'key')).toEqual([
        {
          source: 'f/a/ports',
          quizId: copies['f/a/ports'],
          changed: true,
          alsoIn: ['Harbours'],
        },
      ]);
    });
  });
});
