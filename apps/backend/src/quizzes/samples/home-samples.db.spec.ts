import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { QuizzesOperations } from '../../admin/operations/quizzes.operations';
import { MediaService } from '../../media/media.service';
import { PrismaService } from '../../prisma/prisma.service';
import type { RedisService } from '../../redis/redis.service';
import { QuizPortableService } from '../portable/quiz-portable.service';
import { OF_A_HOST, SAMPLES_SUBJECT } from '../quiz-access';
import { QuizzesService } from '../quizzes.service';
import { HomeSamplesService } from './home-samples.service';
import { SampleQuizzesService, samplesOwner } from './sample-quizzes.service';

/** The shipped samples of the home page, on the test database, with two small samples. */
describe('The samples to play alone on the home page (integration)', () => {
  let prisma: PrismaService;
  let service: HomeSamplesService;
  let portable: QuizPortableService;
  let quizzes: QuizzesService;
  const redis = {
    scanKeys: jest.fn(async () => [] as string[]),
    smembers: jest.fn(async () => [] as string[]),
  } as unknown as RedisService;
  const dirs: string[] = [];
  const before = process.env.SAMPLES_DIR;

  /** What a release ships: another folder each time, as an upgrade finds. */
  const ship = (
    ...samples: { key: string; title: string; revision: number; media?: Record<string, Buffer> }[]
  ) => {
    const dir = mkdtempSync(join(tmpdir(), 'samples-'));
    dirs.push(dir);
    for (const { key, title, revision, media = {} } of samples) {
      mkdirSync(join(dir, key, 'media'), { recursive: true });
      const paths = Object.keys(media);
      for (const path of paths) writeFileSync(join(dir, key, path), media[path]);
      writeFileSync(
        join(dir, key, 'quiz.json'),
        JSON.stringify({
          format: 'quizdock/quiz',
          quiz: { title, language: 'en', license: 'CC-BY-4.0', revision, cover: paths[0] },
          items: [
            {
              kind: 'question',
              type: 'single_choice',
              prompt: `${title}?`,
              media: paths[1],
              options: [
                { text: 'A', isCorrect: true, color: 'red', shape: 'triangle' },
                { text: 'B', color: 'blue', shape: 'diamond' },
              ],
            },
          ],
        }),
      );
    }
    process.env.SAMPLES_DIR = dir;
  };
  const offered = () =>
    prisma.quiz.findMany({
      where: { owner: { oidcSubject: SAMPLES_SUBJECT } },
      orderBy: { title: 'asc' },
      select: { id: true, title: true, status: true, soloListed: true },
    });
  const clean = async () => {
    await prisma.quiz.deleteMany({ where: { owner: { oidcSubject: SAMPLES_SUBJECT } } });
    await prisma.mediaAsset.deleteMany({ where: { owner: { oidcSubject: SAMPLES_SUBJECT } } });
    await prisma.user.deleteMany({ where: { oidcSubject: SAMPLES_SUBJECT } });
  };

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const media = new MediaService(prisma, redis);
    jest.spyOn(media, 'autoCleanup').mockResolvedValue(true);
    portable = new QuizPortableService(prisma, media);
    quizzes = new QuizzesService(prisma, redis, media);
    service = new HomeSamplesService(prisma, portable, quizzes, redis);
  });
  beforeEach(clean);
  afterAll(async () => {
    await clean();
    await prisma.$disconnect();
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
    if (before === undefined) delete process.env.SAMPLES_DIR;
    else process.env.SAMPLES_DIR = before;
  });

  it('offers each release’s samples: created once, updated in place, gone with the release that drops them', async () => {
    ship({ key: 'a', title: 'Ports', revision: 1 }, { key: 'b', title: 'Rivers', revision: 1 });
    await service.sync();
    const first = await offered();
    expect(first.map((q) => [q.title, q.status, q.soloListed])).toEqual([
      ['Ports', 'ready', true],
      ['Rivers', 'ready', true],
    ]);
    // No host's: neither counted nor listed among theirs.
    expect(
      await prisma.quiz.count({ where: { ...OF_A_HOST, id: { in: first.map((q) => q.id) } } }),
    ).toBe(0);

    await service.sync();
    expect(await offered()).toEqual(first);

    ship({ key: 'a', title: 'Ports, again', revision: 2 });
    await service.sync();
    expect(await offered()).toEqual([
      { id: first[0].id, title: 'Ports, again', status: 'ready', soloListed: true },
    ]);
  });

  it('puts back on the list what a rollback took off it', async () => {
    ship({ key: 'a', title: 'Ports', revision: 1 });
    await service.sync();
    await prisma.quiz.updateMany({
      where: { owner: { oidcSubject: SAMPLES_SUBJECT } },
      data: { soloListed: false },
    });
    await service.sync();
    expect((await offered()).map((q) => q.soloListed)).toEqual([true]);
  });

  it('offers each once after a stop halfway through an update', async () => {
    ship({ key: 'a', title: 'Ports', revision: 3 });
    await service.sync();
    const [{ id }] = await offered();
    ship({ key: 'a', title: 'Ports, again', revision: 4 });
    // Stopped between the new version taken in and put in the old one's place.
    const stop = jest.spyOn(portable, 'replaceContent').mockRejectedValueOnce(new Error('stop'));
    await expect(service.sync()).rejects.toThrow('stop');
    stop.mockRestore();
    expect(await offered()).toHaveLength(2);
    await service.sync();
    expect(await offered()).toEqual([
      { id, title: 'Ports, again', status: 'ready', soloListed: true },
    ]);
  });

  it('a sample this server refuses costs the others nothing, and leaves no media', async () => {
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64',
    );
    ship(
      {
        key: 'a',
        title: 'Refused',
        revision: 1,
        media: { 'media/a.png': png, 'media/b.png': Buffer.from('not a picture') },
      },
      { key: 'b', title: 'Rivers', revision: 1 },
    );
    await service.sync();
    expect((await offered()).filter((q) => q.soloListed).map((q) => q.title)).toContain('Rivers');
    expect(
      await prisma.mediaAsset.count({ where: { owner: { oidcSubject: SAMPLES_SUBJECT } } }),
    ).toBe(0);
  });

  it('are nobody’s to clean up: neither orphans nor of an owner to filter by', async () => {
    const operations = new QuizzesOperations(prisma, quizzes, redis).list();
    const run = async (id: string, raw: object) => {
      const op = operations.find((o) => o.id === id)!;
      const outcome = await op.run({} as never, op.params.parse(raw) as never);
      return JSON.stringify(outcome);
    };
    ship({ key: 'a', title: 'Ports', revision: 1 });
    await service.sync();
    const [{ id }] = await offered();
    const owner = (await prisma.user.findUniqueOrThrow({ where: { oidcSubject: SAMPLES_SUBJECT } }))
      .id;
    expect(await run('quizzes.orphans', {})).not.toContain(id);
    const search = await run('quizzes.search', { orphans: true, limit: 100 });
    expect(search).not.toContain(id);
    expect(search).not.toContain(owner);
  });

  it('one account for them, however many ask for it as a new installation starts', async () => {
    const owners = await Promise.all(Array.from({ length: 8 }, () => samplesOwner(prisma)));
    expect(new Set(owners.map(({ id }) => id)).size).toBe(1);
  });

  it('the shared media a first start left half done are completed by the next, none twice', async () => {
    const media = new MediaService(prisma, redis);
    const samples = new SampleQuizzesService(prisma, portable, media);
    const folder = mkdtempSync(join(tmpdir(), 'samples-media-'));
    dirs.push(folder);
    const mediaDir = process.env.MEDIA_DIR;
    process.env.MEDIA_DIR = folder;
    try {
      const png = (tag: string) =>
        Buffer.concat([
          Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]),
          Buffer.from('IHDR'),
          Buffer.from([0, 0, 0, 4, 0, 0, 0, 4, 8, 6, 0, 0, 0]),
          Buffer.from(`${tag}-${Math.random()}`),
        ]);
      const [one, two] = [png('one'), png('two')];
      ship({
        key: 'a',
        title: 'Ports',
        revision: 1,
        media: { 'media/one.png': one, 'media/two.png': two },
      });
      const owner = await samplesOwner(prisma);
      await media.upload(
        owner.id,
        { buffer: one, mimetype: 'image/png', size: one.length, originalname: 'one.png' },
        {},
        { instance: true, seeding: true },
      );
      const shared = () =>
        prisma.mediaAsset.findMany({
          where: { instance: true, owner: { oidcSubject: SAMPLES_SUBJECT } },
          orderBy: { name: 'asc' },
          select: { name: true },
        });
      // The library an administrator keeps is told apart by its owner; other suites keep some here.
      const kept = jest.spyOn(prisma.mediaAsset, 'count').mockResolvedValueOnce(0);
      await samples.onApplicationBootstrap();
      expect(kept).toHaveBeenCalledWith({
        where: { instance: true, owner: { oidcSubject: { not: SAMPLES_SUBJECT } } },
      });
      expect((await shared()).map((m) => m.name)).toEqual(['one.png', 'two.png']);
    } finally {
      if (mediaDir === undefined) delete process.env.MEDIA_DIR;
      else process.env.MEDIA_DIR = mediaDir;
    }
  });
});
