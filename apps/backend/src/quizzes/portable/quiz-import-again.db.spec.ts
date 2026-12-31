import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { MediaService } from '../../media/media.service';
import { PrismaService } from '../../prisma/prisma.service';
import { InstalledService } from '../../store/installed.service';
import type { CommunityService } from '../../store/community/community.service';
import type { StoreService } from '../../store/store.service';
import type { RedisService } from '../../redis/redis.service';
import { QuizPortableService } from './quiz-portable.service';

/**
 * The same file imported twice, on the test database: the owner gets the copy
 * they already have while it is as the file made it, and a fresh one once they
 * changed it.
 */
describe('Importing the same file again (integration)', () => {
  let prisma: PrismaService;
  let portable: QuizPortableService;
  let ownerId: string;
  let otherId: string;
  const redis = { scanKeys: jest.fn(async () => [] as string[]) } as unknown as RedisService;
  const question = (prompt: string) => ({
    kind: 'question',
    type: 'single_choice',
    prompt,
    options: [
      { text: 'A', isCorrect: true, color: 'red', shape: 'triangle' },
      { text: 'B', color: 'blue', shape: 'diamond' },
    ],
  });
  // One file per title, built once: a zip carries the time it was made, so two
  // built a moment apart are two files.
  const built = new Map<string, Buffer>();
  const file = (title = 'Ports') => ({
    buffer: built.get(title) ?? built.set(title, bytesOf(title)).get(title)!,
    mimetype: 'application/zip',
  });
  const bytesOf = (title: string) =>
    Buffer.from(
      zipSync({
        'quiz.json': strToU8(
          JSON.stringify({
            format: 'quizdock/quiz',
            quiz: { title, language: 'en', license: 'CC0-1.0' },
            items: [question('Port?'), { kind: 'slide', blocks: [] }, question('Harbour?')],
          }),
        ),
      }),
    );
  const user = async (subject: string) =>
    (
      await prisma.user.upsert({
        where: { oidcSubject: subject },
        create: { oidcSubject: subject, displayName: subject, roles: ['host'] },
        update: {},
      })
    ).id;

  beforeAll(async () => {
    if (!process.env.DATABASE_URL?.includes('_test')) {
      throw new Error('DATABASE_URL must point at a test database (see test/jest.global-setup.ts)');
    }
    prisma = new PrismaService();
    await prisma.$connect();
    const media = new MediaService(prisma, redis);
    jest.spyOn(media, 'autoCleanup').mockResolvedValue(true);
    portable = new QuizPortableService(prisma, media);
    ownerId = await user('local:import-again');
    otherId = await user('local:import-again-other');
  });
  beforeEach(async () => {
    await prisma.quiz.deleteMany({ where: { ownerId: { in: [ownerId, otherId] } } });
  });
  afterAll(async () => {
    await prisma.quiz.deleteMany({ where: { ownerId: { in: [ownerId, otherId] } } });
    await prisma.mediaAsset.deleteMany({ where: { ownerId: { in: [ownerId, otherId] } } });
    await prisma.user.deleteMany({ where: { id: { in: [ownerId, otherId] } } });
    await prisma.$disconnect();
  });
  const count = (id = ownerId) => prisma.quiz.count({ where: { ownerId: id } });

  it('opens the copy already there instead of making a second one', async () => {
    const first = await portable.importBundle(ownerId, file());
    const again = await portable.importBundle(ownerId, file());
    expect(again.id).toBe(first.id);
    expect(await count()).toBe(1);
  });

  it('still knows it after what is no edit: an export, a status', async () => {
    const first = await portable.importBundle(ownerId, file());
    await portable.exportZip(first.id, ownerId); // sets its slug
    await prisma.quiz.update({ where: { id: first.id }, data: { status: 'ready' } });
    expect((await portable.importBundle(ownerId, file())).id).toBe(first.id);
  });

  it('still knows it whatever the order the database gives its media in', async () => {
    const pixel = (n: number) =>
      new Uint8Array([
        ...Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
          'base64',
        ),
        n,
      ]);
    const names = ['a', 'b', 'c', 'd'];
    const manifest = {
      format: 'quizdock/quiz',
      version: 5,
      quiz: { title: 'Pictures', language: 'en' },
      media: Object.fromEntries(
        names.map((name) => [`media/${name}.png`, { alt: `Picture ${name}` }]),
      ),
      items: names.map((name) => ({
        kind: 'question',
        type: 'text_input',
        prompt: `Which one is ${name}?`,
        timeLimitS: 20,
        media: `media/${name}.png`,
        acceptedAnswers: [name],
      })),
    };
    const zip = zipSync({
      'quiz.json': strToU8(JSON.stringify(manifest)),
      ...Object.fromEntries(names.map((name, i) => [`media/${name}.png`, pixel(i)])),
    });
    const quiz = await portable.importBundle(ownerId, {
      buffer: Buffer.from(zip),
      mimetype: 'application/zip',
    });
    expect(await prisma.mediaAsset.count({ where: { ownerId } })).toBe(4);
    const held = await prisma.quiz.findUniqueOrThrow({ where: { id: quiz.id } });
    const backwards = {
      quiz: prisma.quiz,
      step: prisma.step,
      mediaAsset: {
        findMany: async (args: Parameters<typeof prisma.mediaAsset.findMany>[0]) =>
          (await prisma.mediaAsset.findMany(args)).reverse(),
      },
    } as never;
    expect(await portable.isUntouched(held)).toBe(true);
    expect(await portable.isUntouched(held, backwards)).toBe(true);
  });

  it.each([
    [
      'its title changed',
      (id: string) => prisma.quiz.update({ where: { id }, data: { title: 'Mine' } }),
    ],
    [
      'a step removed',
      async (id: string) => {
        const last = await prisma.step.findFirstOrThrow({
          where: { quizId: id },
          orderBy: { orderIndex: 'desc' },
        });
        await prisma.step.delete({ where: { id: last.id } });
      },
    ],
    [
      'a question reworded',
      async (id: string) => {
        const step = await prisma.step.findFirstOrThrow({
          where: { quizId: id },
          orderBy: { orderIndex: 'asc' },
        });
        // As an edit leaves it: its item no longer says the old words.
        await prisma.step.update({
          where: { id: step.id },
          data: { prompt: 'Which port?', item: null },
        });
      },
    ],
  ])('makes a fresh copy once the first has %s', async (_what, edit) => {
    const first = await portable.importBundle(ownerId, file());
    await edit(first.id);
    const again = await portable.importBundle(ownerId, file());
    expect(again.id).not.toBe(first.id);
    expect(await count()).toBe(2);
    // The fresh one is the one found next time.
    expect((await portable.importBundle(ownerId, file())).id).toBe(again.id);
  });

  it('makes a fresh copy of an archived one, and of another file', async () => {
    const first = await portable.importBundle(ownerId, file());
    await prisma.quiz.update({ where: { id: first.id }, data: { status: 'archived' } });
    expect((await portable.importBundle(ownerId, file())).id).not.toBe(first.id);
    await portable.importBundle(ownerId, file('Harbours'));
    expect(await count()).toBe(3);
  });

  it('a copy from the store is ready when nothing is missing, else a draft; a file always a draft', async () => {
    const complete = {
      buffer: Buffer.from(
        zipSync({
          'quiz.json': strToU8(
            JSON.stringify({
              format: 'quizdock/quiz',
              quiz: { title: 'Whole', language: 'en', license: 'CC0-1.0' },
              items: [question('Port?')],
            }),
          ),
        }),
      ),
      mimetype: 'application/zip',
    };
    const taken = await portable.importBundle(ownerId, complete, { ready: true });
    expect(taken).toMatchObject({ status: 'ready', soloListed: false });
    // Put back in draft and taken again: the copy they have, as they left it.
    await prisma.quiz.update({ where: { id: taken.id }, data: { status: 'draft' } });
    const again = await portable.importBundle(ownerId, complete, { ready: true });
    expect(again).toMatchObject({ id: taken.id, status: 'draft' });
    expect((await portable.importBundle(otherId, complete)).status).toBe('draft');
    // `file()` holds an empty slide.
    expect((await portable.importBundle(ownerId, file(), { ready: true })).status).toBe('draft');
  });

  describe('what the store knows is installed', () => {
    const from = (source: string, another = false, version = 'v1') => ({
      ready: true,
      store: { source, version },
      another,
    });
    const service = (take?: jest.Mock) =>
      new InstalledService(
        prisma,
        portable,
        { take, shipped: async () => null } as unknown as StoreService,
        {
          take,
          // One kept in its former form.
          addressOf: async (address: string) => address.replace('/old', '/ada/a'),
          find: async (id: string) => ({ key: `key of ${id}`, revision: null, official: false }),
        } as unknown as CommunityService,
      );
    const installed = (id = ownerId) => service().list(id);

    it('a copy kept under its former address is said, and updated, by its address now', async () => {
      const copy = await portable.importBundle(ownerId, file(), from('forge.example/old'));
      expect((await installed()).map((q) => q.source)).toEqual(['forge.example/ada/a']);
      const take = jest.fn().mockRejectedValue(new Error('taken'));
      await expect(service(take).update(ownerId, copy.id)).rejects.toThrow('taken');
      expect(take.mock.calls[0][1]).toBe('key of forge.example/ada/a');
    });

    it('the copy, whatever its owner makes of it, until it is archived or deleted', async () => {
      const copy = await portable.importBundle(ownerId, file(), from('forge.example/ada/a'));
      const known = [
        {
          source: 'forge.example/ada/a',
          quizId: copy.id,
          own: false,
          version: 'v1',
          revision: null,
        },
      ];
      expect(await installed()).toEqual(known);
      expect(await installed(otherId)).toEqual([]);
      // Asked for by name alone: no answer of the API carries it.
      expect(copy).not.toHaveProperty('storeSource');
      await prisma.quiz.update({ where: { id: copy.id }, data: { title: 'Mine' } });
      expect(await installed()).toEqual(known);
      // Nothing of it leaves with the quiz.
      const { zip } = await portable.exportZip(copy.id, ownerId);
      expect(strFromU8(unzipSync(zip)['quiz.json'])).not.toContain('forge.example/ada/a');
      await prisma.quiz.update({ where: { id: copy.id }, data: { status: 'archived' } });
      expect(await installed()).toEqual([]);
      await prisma.quiz.update({ where: { id: copy.id }, data: { status: 'draft' } });
      await prisma.quiz.delete({ where: { id: copy.id } });
      expect(await installed()).toEqual([]);
    });

    it('the last of several copies, another one made on request alone', async () => {
      const first = await portable.importBundle(ownerId, file(), from('forge.example/ada/a'));
      expect((await portable.importBundle(ownerId, file(), from('forge.example/ada/a'))).id).toBe(
        first.id,
      );
      const second = await portable.importBundle(
        ownerId,
        file(),
        from('forge.example/ada/a', true),
      );
      expect(second.id).not.toBe(first.id);
      expect(await installed()).toEqual([
        {
          source: 'forge.example/ada/a',
          quizId: second.id,
          own: false,
          version: 'v1',
          revision: null,
        },
      ]);
    });

    it('a copy made before, once installed again; the quiz they published, as their own', async () => {
      const before = await portable.importBundle(ownerId, file());
      expect(await installed()).toEqual([]);
      const again = await portable.importBundle(ownerId, file(), from('forge.example/ada/a'));
      expect(again.id).toBe(before.id);
      const publicationId = '01M37GF1YBSEJAYWM6YWN0EX1K';
      await prisma.quiz.update({ where: { id: before.id }, data: { publicationId } });
      expect(await installed()).toEqual([
        {
          source: 'forge.example/ada/a',
          quizId: before.id,
          own: false,
          version: 'v1',
          revision: null,
        },
        {
          source: `local:${publicationId}`,
          quizId: before.id,
          own: true,
          version: null,
          revision: null,
        },
      ]);
    });

    /** The store's next version of the quiz: another title, one question less. */
    const next = {
      buffer: Buffer.from(
        zipSync({
          'quiz.json': strToU8(
            JSON.stringify({
              format: 'quizdock/quiz',
              quiz: { title: 'Ports, again', language: 'fr', license: 'CC0-1.0' },
              items: [question('Quel port ?')],
            }),
          ),
        }),
      ),
      mimetype: 'application/zip',
    };
    const takeNext = (source = 'forge.example/ada/a') =>
      jest.fn((owner: string, _key: string, another: boolean) =>
        portable.importBundle(owner, next, from(source, another, 'v2')),
      );

    it('an update puts the new version in the place of an untouched copy, the same quiz still', async () => {
      const copy = await portable.importBundle(ownerId, file(), from('forge.example/ada/a'));
      await prisma.quiz.update({ where: { id: copy.id }, data: { shared: true } });
      // One already there at the new version, untouched too: it is another quiz, left alone.
      const other = await portable.importBundle(
        ownerId,
        next,
        from('forge.example/ada/b', false, 'v2'),
      );
      const take = takeNext();
      const updated = await service(take).update(ownerId, copy.id);
      expect(take).toHaveBeenCalledWith(ownerId, 'key of forge.example/ada/a', true);
      expect(updated).toMatchObject({
        id: copy.id,
        title: 'Ports, again',
        language: 'fr',
        questionCount: 1,
        shared: true,
      });
      const steps = await prisma.step.findMany({ where: { quizId: copy.id } });
      expect(steps.map((s) => s.prompt)).toEqual(['Quel port ?']);
      expect(await count()).toBe(2);
      expect(await prisma.step.count({ where: { quizId: other.id } })).toBe(1);
      expect((await installed()).find((q) => q.quizId === copy.id)?.version).toBe('v2');
      // Untouched still: the version after it may take its place in turn.
      const again = await prisma.quiz.findUniqueOrThrow({ where: { id: copy.id } });
      expect(await portable.isUntouched(again)).toBe(true);
    });

    it('never touches a copy its owner changed, one of another host, nor one a download fails for', async () => {
      const copy = await portable.importBundle(ownerId, file(), from('forge.example/ada/a'));
      const steps = () => prisma.step.count({ where: { quizId: copy.id } });
      const failing = jest.fn().mockRejectedValue(new Error('download failed'));
      await expect(service(failing).update(ownerId, copy.id)).rejects.toThrow('download failed');
      await expect(service(takeNext()).update(otherId, copy.id)).rejects.toThrow('quiz.not_found');
      expect(await steps()).toBe(3);
      await prisma.quiz.update({ where: { id: copy.id }, data: { title: 'Mine' } });
      const take = takeNext();
      await expect(service(take).update(ownerId, copy.id)).rejects.toThrow('store.copy_changed');
      expect(take).not.toHaveBeenCalled();
      expect(await steps()).toBe(3);
      expect(await count()).toBe(1);
    });

    it('keeps a change made while the new version downloads, and leaves nothing behind', async () => {
      const copy = await portable.importBundle(ownerId, file(), from('forge.example/ada/a'));
      const take = takeNext();
      const slow = jest.fn(async (owner: string, key: string, another: boolean) => {
        const fresh = await take(owner, key, another);
        const step = await prisma.step.findFirstOrThrow({
          where: { quizId: copy.id, prompt: 'Port?' },
        });
        await prisma.step.update({
          where: { id: step.id },
          data: { prompt: 'My port?', item: step.item!.replaceAll('Port?', 'My port?') },
        });
        return fresh;
      });
      await expect(service(slow).update(ownerId, copy.id)).rejects.toThrow('store.copy_changed');
      const steps = await prisma.step.findMany({ where: { quizId: copy.id } });
      expect(steps.map((s) => s.prompt)).toContain('My port?');
      expect(steps).toHaveLength(3);
      expect(await count()).toBe(1);
    });

    it('is updated from where its newer version is, the community store when nothing says', async () => {
      const id = 'github.com/quizdock/ports';
      const updated = async (
        published: number | null | undefined,
        shipped: number | undefined,
        version = '3',
        official = true,
        revision: number | null = null,
      ) => {
        const store = {
          take: takeNext(id),
          shipped: async () => (shipped === undefined ? null : { id: 'entry', revision: shipped }),
        };
        const online = {
          take: takeNext(id),
          addressOf: async (address: string) => address,
          find: async () =>
            published === undefined ? null : { key: 'key', revision: published, official },
        };
        const copy = await portable.importBundle(ownerId, file(), {
          store: { source: id, version, revision },
          another: true,
        });
        await new InstalledService(
          prisma,
          portable,
          store as unknown as StoreService,
          online as unknown as CommunityService,
        ).update(ownerId, copy.id);
        return online.take.mock.calls.length ? 'published' : 'shipped';
      };
      expect(await updated(12, 11)).toBe('published');
      expect(await updated(11, 11)).toBe('published');
      expect(await updated(10, 11)).toBe('shipped');
      expect(await updated(null, 11)).toBe('published');
      expect(await updated(undefined, 11)).toBe('shipped');
      expect(await updated(12, undefined)).toBe('published');
      await expect(updated(undefined, undefined)).rejects.toThrow('store.entry_not_found');
      // Never back to an older one: the store did not answer, or the application went back.
      const published = 'a'.repeat(64);
      await expect(updated(undefined, 11, published)).rejects.toThrow('store.no_newer');
      await expect(updated(undefined, 11, '12')).rejects.toThrow('store.no_newer');
      await expect(updated(undefined, 11, '11')).rejects.toThrow('store.no_newer');
      await expect(updated(9, 11, '12')).rejects.toThrow('store.no_newer');
      await expect(updated(11, undefined, '12')).rejects.toThrow('store.no_newer');
      expect(await updated(9, 11, published)).toBe('shipped');
      expect(await updated(12, 11, published)).toBe('published');
      // A file's number, when it was kept: not an older one, the same one published again.
      await expect(updated(10, undefined, published, true, 11)).rejects.toThrow('store.no_newer');
      expect(await updated(11, undefined, published, true, 11)).toBe('published');
      expect(await updated(null, undefined, published, true, 11)).toBe('published');
      expect(await updated(undefined, 12, published, true, 11)).toBe('shipped');
      await expect(updated(undefined, 11, published, true, 11)).rejects.toThrow('store.no_newer');
      // Another store cannot stand for a shipped quiz; a mirror of one not shipped may.
      expect(await updated(99, 11, '3', false)).toBe('shipped');
      await expect(updated(99, 11, '11', false)).rejects.toThrow('store.no_newer');
      await expect(updated(99, 11, published, false)).rejects.toThrow('store.no_newer');
      expect(await updated(12, undefined, published, false)).toBe('published');
    });

    it('a copy put back to draft stays one; a new version unfinished makes a draft', async () => {
      const copy = await portable.importBundle(ownerId, next, from('forge.example/ada/a'));
      expect(copy.status).toBe('ready');
      // `file()` holds an empty slide.
      const unfinished = jest.fn(() =>
        portable.importBundle(ownerId, file(), from('forge.example/ada/a', true, 'v0')),
      );
      expect((await service(unfinished).update(ownerId, copy.id)).status).toBe('draft');
      expect((await service(takeNext()).update(ownerId, copy.id)).status).toBe('draft');
    });
  });

  it('never hands one host the copy of another', async () => {
    const first = await portable.importBundle(ownerId, file());
    const theirs = await portable.importBundle(otherId, file());
    expect(theirs.id).not.toBe(first.id);
    expect(theirs.ownerId).toBe(otherId);
  });
});
