import { Client } from 'pg';
import type { MediaService } from '../media/media.service';
import { PrismaService } from '../prisma/prisma.service';
import type { QuestionContent } from './dto/question-content.schema';
import { QuestionsService } from './questions.service';
import { SlidesService } from '../slides/slides.service';
import type { SlideContent } from '../slides/dto/slide-content.schema';

/**
 * Against the test database: adding a question must not run several queries at
 * once on the one connection a transaction holds. pg deprecates it (a warning
 * today, an error in pg@9), and it showed under load (docs/dev/audit-2026-09.md, G1).
 */
describe('QuestionsService (integration)', () => {
  let prisma: PrismaService;
  let service: QuestionsService;
  let ownerId: string;
  let quizId: string;

  beforeAll(async () => {
    if (!process.env.DATABASE_URL?.includes('_test')) {
      throw new Error('DATABASE_URL must point at a test database (see test/jest.global-setup.ts)');
    }
    prisma = new PrismaService();
    service = new QuestionsService(prisma, { releaseUnused: jest.fn() } as unknown as MediaService);
    const owner = await prisma.user.create({
      data: { oidcSubject: `local:questions-db-${Date.now()}`, displayName: 'Q', roles: ['host'] },
    });
    ownerId = owner.id;
    quizId = (await prisma.quiz.create({ data: { ownerId, title: 'Q' } })).id;
  });

  afterAll(async () => {
    await prisma.quiz.deleteMany({ where: { ownerId } });
    await prisma.user.delete({ where: { id: ownerId } });
    await prisma.$disconnect();
  });

  it('adds a question with its answers without overlapping queries in its transaction', async () => {
    // What pg warns about: a query sent while the same client still has one queued.
    let overlapping = 0;
    const query = Client.prototype.query;
    const spy = jest.spyOn(Client.prototype, 'query').mockImplementation(function (
      this: Client & { _queryQueue?: unknown[] },
      ...args: unknown[]
    ) {
      if ((this._queryQueue?.length ?? 0) > 0) overlapping++;
      return (query as (...a: unknown[]) => unknown).apply(this, args);
    } as never);
    const question = await service.add(ownerId, quizId, {
      type: 'single_choice',
      prompt: 'Q ?',
      timeLimitS: 20,
      pointsMode: 'standard',
      options: [
        { color: 'red', shape: 'triangle', isCorrect: true },
        { color: 'blue', shape: 'circle', isCorrect: false },
      ],
      acceptedAnswers: [],
    } as unknown as QuestionContent);

    spy.mockRestore();
    expect(question.options).toHaveLength(2);
    expect(overlapping).toBe(0);
    expect((await prisma.quiz.findUniqueOrThrow({ where: { id: quizId } })).questionCount).toBe(1);
  });

  it('deletes a played question, and then its quiz, the archive following', async () => {
    const question = await prisma.step.findFirstOrThrow({ where: { quizId } });
    const now = new Date();
    const session = await prisma.gameSessionLog.create({
      data: {
        quizId,
        hostId: ownerId,
        pin: '123456',
        language: 'en',
        startedAt: now,
        endedAt: now,
        retainUntil: now,
        questionStats: { create: { stepId: question.id, orderIndex: 0 } },
        playerResults: { create: { nickname: 'Ada', finalRank: 1 } },
      },
      include: { playerResults: true },
    });
    await prisma.answerLog.create({
      data: {
        sessionLogId: session.id,
        playerResultLogId: session.playerResults[0].id,
        stepId: question.id,
        orderIndex: 0,
        answerValue: 'x',
        isCorrect: false,
        responseMs: 1000,
        receivedAt: now,
      },
    });

    // The question goes; its results stay, read by their position in the snapshot.
    await service.remove(ownerId, question.id);
    const stat = await prisma.questionResultStat.findFirstOrThrow({
      where: { sessionLogId: session.id },
    });
    expect(stat.stepId).toBeNull();
    const answer = await prisma.answerLog.findFirstOrThrow({ where: { sessionLogId: session.id } });
    expect(answer.stepId).toBeNull();

    // The quiz goes with its archived sessions.
    await prisma.quiz.delete({ where: { id: quizId } });
    expect(await prisma.gameSessionLog.findUnique({ where: { id: session.id } })).toBeNull();
  });
});

/**
 * A quiz's sequence has one place per step (`step_quiz_id_order_index_key`): what is
 * added or moved at the same time takes its turn, none refused.
 */
describe('A quiz’s sequence written from several places at once (integration)', () => {
  let prisma: PrismaService;
  let questions: QuestionsService;
  let slides: SlidesService;
  let ownerId: string;
  let quizId: string;

  const question = (prompt: string) =>
    ({
      type: 'single_choice',
      prompt,
      timeLimitS: 20,
      pointsMode: 'standard',
      options: [
        { color: 'red', shape: 'triangle', isCorrect: true },
        { color: 'blue', shape: 'circle', isCorrect: false },
      ],
      acceptedAnswers: [],
    }) as unknown as QuestionContent;
  const slide = {
    blocks: [{ type: 'heading', id: 'h', text: 'Hi', level: 1 }],
    textTone: 'light',
    textOutline: true,
    videoLoop: true,
    videoSound: true,
    waveformSize: 'hidden',
    mediaPosition: 'behind',
  } as unknown as SlideContent;
  const places = async () =>
    (await prisma.step.findMany({ where: { quizId }, orderBy: { orderIndex: 'asc' } })).map(
      (st) => st.orderIndex,
    );

  beforeAll(async () => {
    prisma = new PrismaService();
    const media = { releaseUnused: jest.fn() } as unknown as MediaService;
    questions = new QuestionsService(prisma, media);
    slides = new SlidesService(prisma, media);
    const owner = await prisma.user.create({
      data: { oidcSubject: `local:sequence-db-${Date.now()}`, displayName: 'S', roles: ['host'] },
    });
    ownerId = owner.id;
    quizId = (await prisma.quiz.create({ data: { ownerId, title: 'S' } })).id;
  });

  afterAll(async () => {
    await prisma.quiz.deleteMany({ where: { ownerId } });
    await prisma.user.delete({ where: { id: ownerId } });
    await prisma.$disconnect();
  });

  it('a question deleted while its quiz is held waits its turn, neither one lost', async () => {
    const { id } = await questions.add(ownerId, quizId, question('Held'));
    let removed!: Promise<void>;
    await prisma.$transaction(async (tx) => {
      // The quiz, then its steps: the order every writer takes them in.
      await tx.$queryRaw`SELECT 1 FROM "quiz" WHERE "id" = ${quizId}::char(26) FOR UPDATE`;
      removed = questions.remove(ownerId, id);
      removed.catch(() => undefined);
      await new Promise((done) => setTimeout(done, 300));
      await tx.$queryRaw`SELECT 1 FROM "step" WHERE "quiz_id" = ${quizId}::char(26) FOR UPDATE`;
    });
    await removed;
    expect(await places()).toEqual([]);
  });

  it('adds slides and questions at once, each on a place of its own', async () => {
    const added = await Promise.allSettled([
      slides.add(ownerId, quizId, slide),
      questions.add(ownerId, quizId, question('A')),
      slides.add(ownerId, quizId, slide),
      questions.add(ownerId, quizId, question('B')),
      slides.add(ownerId, quizId, slide),
      questions.add(ownerId, quizId, question('C')),
    ]);
    expect(added.map((a) => a.status)).toEqual(Array(6).fill('fulfilled'));
    expect(await places()).toHaveLength(6);
    expect((await prisma.quiz.findUniqueOrThrow({ where: { id: quizId } })).questionCount).toBe(3);
  });

  it('reorders while questions are added: both go through, the sequence whole', async () => {
    const before = await questions.reorder(ownerId, quizId, {
      items: (await prisma.step.findMany({ where: { quizId, type: { not: 'slide' } } })).map(
        (q, orderIndex) => ({ questionId: q.id, orderIndex }),
      ),
    });
    const reversed = [...before]
      .reverse()
      .map((q, orderIndex) => ({ questionId: q.id, orderIndex }));
    const done = await Promise.allSettled([
      questions.reorder(ownerId, quizId, { items: reversed }),
      questions.add(ownerId, quizId, question('D')),
      slides.add(ownerId, quizId, slide),
    ]);
    // The reorder is refused only when the question added came first: it then misses one.
    const refused = done.filter((d) => d.status === 'rejected') as PromiseRejectedResult[];
    for (const r of refused) {
      expect(r.reason).toMatchObject({ response: { message: 'question.reorder_incomplete' } });
    }
    expect(done[1].status).toBe('fulfilled');
    expect(done[2].status).toBe('fulfilled');
    const at = await places();
    expect(at).toHaveLength(8);
    expect(new Set(at).size).toBe(8);
    expect(at.every((pos) => pos >= 0)).toBe(true);
  });
});
