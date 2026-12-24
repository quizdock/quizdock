import { strFromU8, unzipSync } from 'fflate';
import { questionContentSchema } from '@quiz-dock/contracts';
import { liveOf } from '../game/live-question';
import { scoreAnswer } from '../game/scoring';
import { buildSnapshot, loadQuizWithContent } from '../game/snapshot';
import { MediaService } from '../media/media.service';
import { PrismaService } from '../prisma/prisma.service';
import { QuestionsService, toQuestionOutput } from '../questions/questions.service';
import { QuizPortableService } from '../quizzes/portable/quiz-portable.service';
import { QuizzesService } from '../quizzes/quizzes.service';
import type { RedisService } from '../redis/redis.service';
import { quizSteps } from '../steps/step-rows';
import { registerSlider, SLIDER } from './testing/slider';

/**
 * An interaction no file knows, its own fields with it, through the services a quiz's goes
 * through (SPECIFICATIONS-ANSWER-MODEL §8 sexies): written, read, copied, exported,
 * imported, frozen for a game and graded.
 */
describe('an interaction no file knows, stored (integration)', () => {
  let prisma: PrismaService;
  let questions: QuestionsService;
  let quizzes: QuizzesService;
  let portable: QuizPortableService;
  let ownerId: string;
  let quizId: string;

  beforeAll(async () => {
    if (!process.env.DATABASE_URL?.includes('_test')) {
      throw new Error('DATABASE_URL must point at a test database (see test/jest.global-setup.ts)');
    }
    registerSlider();
    prisma = new PrismaService();
    await prisma.$connect();
    const redis = { scanKeys: jest.fn(async () => [] as string[]) } as unknown as RedisService;
    const media = new MediaService(prisma, redis);
    jest.spyOn(media, 'autoCleanup').mockResolvedValue(true);
    questions = new QuestionsService(prisma, media);
    quizzes = new QuizzesService(prisma, redis, media);
    portable = new QuizPortableService(prisma, media);
    ownerId = (
      await prisma.user.create({
        data: { oidcSubject: `local:slider-${Date.now()}`, displayName: 'S', roles: ['host'] },
      })
    ).id;
    quizId = (await prisma.quiz.create({ data: { ownerId, title: 'Slider' } })).id;
  });
  afterAll(async () => {
    await prisma.quiz.deleteMany({ where: { ownerId } });
    await prisma.user.delete({ where: { id: ownerId } });
    await prisma.$disconnect();
  });

  const fields = { lower: 0, upper: 100, unit: '**%**' };
  const content = (over: object = {}) =>
    questionContentSchema.parse({
      type: SLIDER,
      prompt: 'How full?',
      numericValue: 40,
      fields,
      ...over,
    });
  const read = async (id: string) =>
    toQuestionOutput((await quizSteps(prisma, id)).questions[0]) as Record<string, unknown>;

  it('keeps its fields wherever its quiz goes, and plays with them', async () => {
    const created = await questions.add(ownerId, quizId, content());
    const said = { type: SLIDER, prompt: 'How full?', fields };
    expect(created).toMatchObject(said);
    expect(await read(quizId)).toMatchObject(said);

    const copy = await quizzes.duplicate(ownerId, quizId);
    expect(await read(copy.id)).toMatchObject(said);

    const { zip } = await portable.exportZip(quizId, ownerId);
    const bundle = JSON.parse(strFromU8(unzipSync(zip)['quiz.json'])) as {
      version: number;
      items?: object[];
      steps?: object[];
    };
    // What an older instance could not read asks for the version that brought it.
    expect(bundle.version).toBe(12);
    expect((bundle.items ?? bundle.steps)![0]).toMatchObject({ type: SLIDER, fields });
    const back = await portable.importBundle(ownerId, { buffer: zip, mimetype: 'application/zip' });
    expect(await read(back.id)).toMatchObject(said);

    const snapshot = buildSnapshot((await loadQuizWithContent(prisma, { id: back.id }))!);
    const [question] = snapshot.questions;
    expect(liveOf(question)).toMatchObject({
      interaction: { kind: 'slider', settings: { 'lower-bound': '0', 'upper-bound': '100' } },
      correct: [40],
    });
    const credit = (answer: number) =>
      scoreAnswer({ question, answer, tMs: 0, prevStreak: 0 }).credit;
    expect([credit(40), credit(41)]).toEqual([1, 0]);

    await questions.update(ownerId, created.id, content({ fields: { lower: 5 } }));
    expect((await read(quizId)).fields).toEqual({ lower: 5 });
  });
});
