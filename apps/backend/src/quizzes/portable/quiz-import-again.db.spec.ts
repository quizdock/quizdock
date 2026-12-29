import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { MediaService } from '../../media/media.service';
import { PrismaService } from '../../prisma/prisma.service';
import { StoreService } from '../../store/store.service';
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
    const from = (storeSource: string, another = false) => ({ ready: true, storeSource, another });
    const installed = (id = ownerId) => new StoreService(prisma, portable).installed(id);

    it('the copy, whatever its owner makes of it, until it is archived or deleted', async () => {
      const copy = await portable.importBundle(ownerId, file(), from('community:a'));
      const known = [{ source: 'community:a', quizId: copy.id, own: false }];
      expect(await installed()).toEqual(known);
      expect(await installed(otherId)).toEqual([]);
      // Asked for by name alone: no answer of the API carries it.
      expect(copy).not.toHaveProperty('storeSource');
      await prisma.quiz.update({ where: { id: copy.id }, data: { title: 'Mine' } });
      expect(await installed()).toEqual(known);
      // Nothing of it leaves with the quiz.
      const { zip } = await portable.exportZip(copy.id, ownerId);
      expect(strFromU8(unzipSync(zip)['quiz.json'])).not.toContain('community:a');
      await prisma.quiz.update({ where: { id: copy.id }, data: { status: 'archived' } });
      expect(await installed()).toEqual([]);
      await prisma.quiz.update({ where: { id: copy.id }, data: { status: 'draft' } });
      await prisma.quiz.delete({ where: { id: copy.id } });
      expect(await installed()).toEqual([]);
    });

    it('the last of several copies, another one made on request alone', async () => {
      const first = await portable.importBundle(ownerId, file(), from('community:a'));
      expect((await portable.importBundle(ownerId, file(), from('community:a'))).id).toBe(first.id);
      const second = await portable.importBundle(ownerId, file(), from('community:a', true));
      expect(second.id).not.toBe(first.id);
      expect(await installed()).toEqual([{ source: 'community:a', quizId: second.id, own: false }]);
    });

    it('a copy made before, once installed again; the quiz they published, as their own', async () => {
      const before = await portable.importBundle(ownerId, file());
      expect(await installed()).toEqual([]);
      const again = await portable.importBundle(ownerId, file(), from('community:a'));
      expect(again.id).toBe(before.id);
      const publicationId = '01M37GF1YBSEJAYWM6YWN0EX1K';
      await prisma.quiz.update({ where: { id: before.id }, data: { publicationId } });
      expect(await installed()).toEqual([
        { source: 'community:a', quizId: before.id, own: false },
        { source: `local:${publicationId}`, quizId: before.id, own: true },
      ]);
    });
  });

  it('never hands one host the copy of another', async () => {
    const first = await portable.importBundle(ownerId, file());
    const theirs = await portable.importBundle(otherId, file());
    expect(theirs.id).not.toBe(first.id);
    expect(theirs.ownerId).toBe(otherId);
  });
});
