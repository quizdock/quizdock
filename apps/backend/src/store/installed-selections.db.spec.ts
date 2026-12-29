import { MediaService } from '../media/media.service';
import { PrismaService } from '../prisma/prisma.service';
import type { RedisService } from '../redis/redis.service';
import type { CommunityService } from './community/community.service';
import { InstalledSelectionsService, selectionFingerprint } from './installed-selections.service';
import type { InstalledService } from './installed.service';

/** A store's selection made one of the host's, on the test database. */
describe('Installing a selection of the store (integration)', () => {
  let prisma: PrismaService;
  let service: InstalledSelectionsService;
  let ownerId: string;
  /** The host's copies, by the store's ids. */
  let copies: Record<string, string>;
  let picture: () => Promise<{ bytes: Buffer; mime: string }>;
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
  );
  const line = (id: string, mode = 'manual', autoStart = true) => ({ id, mode, autoStart });
  const tour = {
    id: 'forge.example/alice/selections/tour',
    name: 'Tour',
    description: 'Two ports.',
    version: 'v1',
    picture: true,
    quizzes: [line('f/a/ports', 'auto', false), line('f/b/gone'), line('f/c/rivers')],
  };

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const redis = { scanKeys: async () => [] } as unknown as RedisService;
    service = new InstalledSelectionsService(
      prisma,
      new MediaService(prisma, redis),
      {
        selection: async () => tour,
        readPicture: () => picture(),
      } as unknown as CommunityService,
      {
        list: async () => Object.entries(copies).map(([source, quizId]) => ({ source, quizId })),
      } as unknown as InstalledService,
    );
    ownerId = (
      await prisma.user.create({
        data: { oidcSubject: `local:selections-${Date.now()}`, displayName: 'S', roles: ['host'] },
      })
    ).id;
    const quiz = async (title: string) =>
      (await prisma.quiz.create({ data: { ownerId, title } })).id;
    copies = { 'f/c/rivers': await quiz('Rivers'), 'f/a/ports': await quiz('Ports') };
    picture = async () => ({ bytes: png, mime: 'image/png' });
  });
  afterAll(async () => {
    await prisma.selection.deleteMany({ where: { ownerId } });
    await prisma.quiz.deleteMany({ where: { ownerId } });
    await prisma.mediaAsset.deleteMany({ where: { ownerId } });
    await prisma.user.delete({ where: { id: ownerId } });
    await prisma.$disconnect();
  });
  const read = (id: string) =>
    prisma.selection.findUniqueOrThrow({
      where: { id },
      include: { items: { orderBy: { orderIndex: 'asc' } } },
    });

  it('holds the quizzes the host has, in its order and at its pace, and names the others', async () => {
    const { selectionId, missing } = await service.install(ownerId, 'key');
    expect(missing).toEqual(['f/b/gone']);
    const made = await read(selectionId);
    expect(made).toMatchObject({ name: 'Tour', description: 'Two ports.', storeVersion: 'v1' });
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
    expect(await service.list(ownerId)).toEqual([{ source: tour.id, selectionId, version: 'v1' }]);
  });

  it('asked again, gives the one already there; another one only when asked for', async () => {
    const [there] = await service.list(ownerId);
    expect((await service.install(ownerId, 'key')).selectionId).toBe(there.selectionId);
    const { selectionId } = await service.install(ownerId, 'key', true);
    expect(selectionId).not.toBe(there.selectionId);
    expect(await prisma.selection.count({ where: { ownerId } })).toBe(2);
  });

  it('goes without a picture it cannot read, and is refused without a single quiz', async () => {
    picture = () => Promise.reject(new Error('unreachable'));
    const { selectionId } = await service.install(ownerId, 'key', true);
    expect((await read(selectionId)).coverMediaId).toBeNull();
    const all = copies;
    copies = {};
    await expect(service.install(ownerId, 'key', true)).rejects.toThrow('store.selection_empty');
    copies = all;
  });
});
