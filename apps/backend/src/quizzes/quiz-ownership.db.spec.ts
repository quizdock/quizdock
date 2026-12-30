import type { MediaService } from '../media/media.service';
import { PrismaService } from '../prisma/prisma.service';
import type { QuestionContent } from '../questions/dto/question-content.schema';
import { QuestionsService } from '../questions/questions.service';
import type { RedisService } from '../redis/redis.service';
import type { SlideContent } from '../slides/dto/slide-content.schema';
import { SlidesService } from '../slides/slides.service';
import { seedQuestions, seedSlide } from '../../test/step-seed';
import { QuizPortableService } from './portable/quiz-portable.service';
import { QuizPublicationService } from './portable/quiz-publication.service';
import { QuizQtiExportService } from './portable/quiz-qti-export.service';
import { QuizzesService } from './quizzes.service';

/** A host, as a service takes them, and what they ask of a quiz, its question or its slide. */
interface Ask {
  user: { id: string; roles: 'host'[] };
  quiz: string;
  question: string;
  slide: string;
  session: string;
}

/**
 * A quiz is its owner's: whatever another host asks of it is not found, and leaves it as it
 * was, shared with them or not. Every action, on a real database, by its owner first: refused to
 * the other, it is for that and nothing else.
 */
describe('A quiz is its owner’s (integration)', () => {
  let prisma: PrismaService;
  let quizzes: QuizzesService;
  let questions: QuestionsService;
  let slides: SlidesService;
  let portable: QuizPortableService;
  let publication: QuizPublicationService;
  let qti: QuizQtiExportService;
  let ann: string;
  let bob: string;

  const question = {
    type: 'single_choice',
    prompt: 'Changed',
    timeLimitS: 20,
    pointsMode: 'standard',
    options: [
      { color: 'red', shape: 'triangle', text: 'A', isCorrect: true },
      { color: 'blue', shape: 'circle', text: 'B', isCorrect: false },
    ],
    acceptedAnswers: [],
  } as unknown as QuestionContent;
  const slide = {
    blocks: [{ type: 'heading', id: 'h', text: 'Changed', level: 1 }],
    textTone: 'light',
    textOutline: true,
    videoLoop: true,
    videoSound: true,
    waveformSize: 'hidden',
    mediaPosition: 'behind',
  } as unknown as SlideContent;

  const writes: Record<string, (a: Ask) => Promise<unknown>> = {
    'changes its settings': (a) => quizzes.update(a.user.id, a.quiz, { title: 'Changed' }),
    'changes its status': (a) => quizzes.transition(a.user.id, a.quiz, { status: 'archived' }),
    'deletes it': (a) => quizzes.remove(a.user.id, a.quiz),
    'adds a question': (a) => questions.add(a.user.id, a.quiz, question),
    'changes a question': (a) => questions.update(a.user.id, a.question, question),
    'deletes a question': (a) => questions.remove(a.user.id, a.question),
    'orders its questions': (a) =>
      questions.reorder(a.user.id, a.quiz, { items: [{ questionId: a.question, orderIndex: 0 }] }),
    'adds a slide': (a) => slides.add(a.user.id, a.quiz, slide),
    'changes a slide': (a) => slides.update(a.user.id, a.slide, slide),
    'deletes a slide': (a) => slides.remove(a.user.id, a.slide),
    'orders its steps': (a) =>
      slides.reorderItems(a.user.id, a.quiz, {
        items: [
          { kind: 'slide', id: a.slide },
          { kind: 'question', id: a.question },
        ],
      }),
    'takes it off its store': (a) => publication.withdraw(a.quiz, a.user.id),
    'makes its file for a store': (a) => publication.export(a.quiz, a.user.id, 'ports'),
  };
  const reads: Record<string, (a: Ask) => Promise<unknown>> = {
    'reads its ratings': (a) =>
      quizzes.feedback(a.user, a.quiz, { page: 1, pageSize: 10 } as never),
    'reads its sessions': (a) => quizzes.sessions(a.user, a.quiz),
    'reads one of its sessions': (a) => quizzes.sessionDetail(a.user, a.quiz, a.session),
    'exports it': (a) => portable.exportZip(a.quiz, a.user.id),
    'reads what a store would refuse': (a) => publication.report(a.quiz, a.user.id),
    'exports it to QTI': (a) => qti.export(a.quiz, a.user.id),
  };

  beforeAll(async () => {
    if (!process.env.DATABASE_URL?.includes('_test')) {
      throw new Error('DATABASE_URL must point at a test database (see test/jest.global-setup.ts)');
    }
    prisma = new PrismaService();
    await prisma.$connect();
    const redis = {
      scanKeys: async () => [],
      smembers: async () => [],
    } as unknown as RedisService;
    const media = { releaseUnused: jest.fn() } as unknown as MediaService;
    quizzes = new QuizzesService(prisma, redis, media);
    questions = new QuestionsService(prisma, media);
    slides = new SlidesService(prisma, media);
    portable = new QuizPortableService(prisma, media);
    publication = new QuizPublicationService(prisma, portable);
    qti = new QuizQtiExportService(prisma, media);
    const host = async (name: string) =>
      (
        await prisma.user.create({
          data: {
            oidcSubject: `local:own-${name}-${Date.now()}`,
            displayName: name,
            roles: ['host'],
          },
        })
      ).id;
    [ann, bob] = [await host('ann'), await host('bob')];
  });
  afterAll(async () => {
    await prisma.quiz.deleteMany({ where: { ownerId: { in: [ann, bob] } } });
    await prisma.user.deleteMany({ where: { id: { in: [ann, bob] } } });
    await prisma.$disconnect();
  });

  const quizOf = async (shared: boolean) => {
    const { id: quiz } = await prisma.quiz.create({
      data: {
        ownerId: ann,
        title: 'Ports',
        status: 'ready',
        questionCount: 1,
        shared,
        license: 'CC0-1.0',
        domain: 'geography',
        audience: 'everyone',
        difficulty: 'easy',
      },
    });
    const [{ id: question }] = await seedQuestions(prisma, quiz, [
      {
        type: 'single_choice',
        prompt: 'Which port?',
        options: {
          create: [
            { orderIndex: 0, text: 'A', color: 'red', shape: 'triangle', isCorrect: true },
            { orderIndex: 1, text: 'B', color: 'blue', shape: 'circle', isCorrect: false },
          ],
        },
      },
    ]);
    const { id: slide } = await seedSlide(prisma, quiz, null, {
      blocks: [{ type: 'heading', id: 'h', text: 'The end', level: 1 }],
    });
    const { id: session } = await prisma.gameSessionLog.create({
      data: {
        quizId: quiz,
        hostId: ann,
        pin: '123456',
        language: 'en',
        startedAt: new Date(),
        endedAt: new Date(),
        retainUntil: new Date(Date.now() + 86_400_000),
        quizSnapshot: {},
      },
    });
    return { quiz, question, slide, session };
  };
  const asked = (id: string, of: Omit<Ask, 'user'>): Ask => ({
    user: { id, roles: ['host'] },
    ...of,
  });
  const whole = (id: string) =>
    prisma.quiz.findUnique({
      where: { id },
      include: {
        steps: { orderBy: { id: 'asc' }, include: { elements: { orderBy: { id: 'asc' } } } },
      },
    });

  describe.each([
    ['kept to themselves', false],
    ['shared with the other hosts', true],
  ])('%s', (_said, shared) => {
    it.each(Object.keys({ ...writes, ...reads }))('its owner alone %s', async (name) => {
      const act = { ...writes, ...reads }[name];
      const theirs = await quizOf(shared);
      const before = await whole(theirs.quiz);
      await expect(act(asked(bob, theirs))).rejects.toMatchObject({ status: 404 });
      expect(await whole(theirs.quiz)).toEqual(before);
      await act(asked(ann, theirs));
    });
  });

  it('shared, another host reads it and makes a copy, theirs; kept, neither', async () => {
    const kept = await quizOf(false);
    const shared = await quizOf(true);
    const user = { id: bob, roles: ['host' as const] };
    await expect(quizzes.get(user, kept.quiz)).rejects.toMatchObject({ status: 404 });
    await expect(quizzes.duplicate(bob, kept.quiz)).rejects.toMatchObject({ status: 404 });
    expect(await quizzes.get(user, shared.quiz)).toMatchObject({ id: shared.quiz });
    expect(await quizzes.duplicate(bob, shared.quiz)).toMatchObject({ ownerId: bob });
  });
});
