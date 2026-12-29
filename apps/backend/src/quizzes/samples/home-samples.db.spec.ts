import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MediaService } from '../../media/media.service';
import { PrismaService } from '../../prisma/prisma.service';
import type { RedisService } from '../../redis/redis.service';
import { QuizPortableService } from '../portable/quiz-portable.service';
import { OF_A_HOST, SAMPLES_SUBJECT } from '../quiz-access';
import { QuizzesService } from '../quizzes.service';
import { HomeSamplesService } from './home-samples.service';

/** The shipped samples of the home page, on the test database, with two small samples. */
describe('The samples to play alone on the home page (integration)', () => {
  let prisma: PrismaService;
  let service: HomeSamplesService;
  const redis = {
    scanKeys: jest.fn(async () => [] as string[]),
    smembers: jest.fn(async () => [] as string[]),
  } as unknown as RedisService;
  const dirs: string[] = [];
  const before = process.env.SAMPLES_DIR;

  /** What a release ships: another folder each time, as an upgrade finds. */
  const ship = (...samples: { key: string; title: string; revision: number }[]) => {
    const dir = mkdtempSync(join(tmpdir(), 'samples-'));
    dirs.push(dir);
    for (const { key, title, revision } of samples) {
      mkdirSync(join(dir, key));
      writeFileSync(
        join(dir, key, 'quiz.json'),
        JSON.stringify({
          format: 'quizdock/quiz',
          quiz: { title, language: 'en', license: 'CC-BY-4.0', revision },
          items: [
            {
              kind: 'question',
              type: 'single_choice',
              prompt: `${title}?`,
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
    const portable = new QuizPortableService(prisma, media);
    service = new HomeSamplesService(
      prisma,
      portable,
      new QuizzesService(prisma, redis, media),
      redis,
    );
    await clean();
  });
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
    await prisma.quiz.updateMany({
      where: { owner: { oidcSubject: SAMPLES_SUBJECT } },
      data: { soloListed: false },
    });
    await service.sync();
    expect((await offered()).map((q) => q.soloListed)).toEqual([true]);
  });
});
