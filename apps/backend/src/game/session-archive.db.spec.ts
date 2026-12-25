import { seedQuestions } from '../../test/step-seed';
import { PrismaService } from '../prisma/prisma.service';
import type { RedisService } from '../redis/redis.service';
import { type GameId, gameKeys } from './game.keys';
import { GameService } from './game.service';
import type { GameMeta } from './game.types';
import { SessionArchiveService } from './session-archive.service';
import { buildSnapshot, loadQuizWithContent } from './snapshot';

/**
 * Against the test database, where the foreign keys are real: a game plays the quiz as
 * it was frozen when it started, and its author may delete a question meanwhile. The
 * results are archived all the same, that question's without its step.
 */
describe('SessionArchiveService (integration)', () => {
  const PIN = '654321';
  const GAME = 'archive-db' as GameId;
  let prisma: PrismaService;
  let ownerId: string;
  let quizId: string;

  beforeAll(async () => {
    if (!process.env.DATABASE_URL?.includes('_test')) {
      throw new Error('DATABASE_URL must point at a test database (see test/jest.global-setup.ts)');
    }
    prisma = new PrismaService();
    const owner = await prisma.user.create({
      data: { oidcSubject: `local:archive-db-${Date.now()}`, displayName: 'A', roles: ['host'] },
    });
    ownerId = owner.id;
    quizId = (await prisma.quiz.create({ data: { ownerId, title: 'Archive' } })).id;
  });

  afterAll(async () => {
    await prisma.quiz.deleteMany({ where: { ownerId } });
    await prisma.user.delete({ where: { id: ownerId } });
    await prisma.$disconnect();
  });

  it('archives a game whose quiz lost a question while it was played', async () => {
    const option = (text: string, isCorrect: boolean, orderIndex: number) => ({
      orderIndex,
      text,
      color: 'red' as const,
      shape: 'triangle' as const,
      isCorrect,
    });
    const [kept, deleted] = await seedQuestions(prisma, quizId, [
      {
        type: 'single_choice',
        prompt: 'Kept?',
        options: { create: [option('A', true, 0), option('B', false, 1)] },
      },
      {
        type: 'single_choice',
        prompt: 'Deleted?',
        orderIndex: 1,
        options: { create: [option('A', true, 0), option('B', false, 1)] },
      },
    ]);
    // The game's quiz, frozen at its start; then the author deletes the second question.
    const snapshot = buildSnapshot((await loadQuizWithContent(prisma, { id: quizId }))!);
    await prisma.step.delete({ where: { id: deleted.id } });

    const player = JSON.stringify({ nickname: 'Ada', userId: null, connected: true, joinedAt: 1 });
    const answer = (questionIndex: number) =>
      JSON.stringify({
        answer: snapshot.questions[questionIndex].options[0].id,
        isCorrect: true,
        credit: questionIndex === 0 ? 1 : 0.5,
        pointsAwarded: 1000,
        tMs: 1200,
        receivedAt: 1000,
      });
    const redis = {
      get: jest.fn(async (key: string) =>
        key === gameKeys.snapshot(GAME) ? JSON.stringify(snapshot) : null,
      ),
      hgetall: jest.fn(async (key: string) => {
        if (key === gameKeys.players(PIN)) return { p1: player };
        if (key === gameKeys.scores(GAME)) {
          return { p1: JSON.stringify({ score: 2000, streak: 2, answerTimeSavedMs: 0 }) };
        }
        if (key === gameKeys.answers(GAME, 0)) return { p1: answer(0) };
        if (key === gameKeys.answers(GAME, 1)) return { p1: answer(1) };
        return {};
      }),
    } as unknown as RedisService;
    const meta = {
      id: GAME,
      roomId: 'archive-db-room',
      roomName: '',
      hostName: 'A',
      quizId,
      hostUserId: ownerId,
      state: 'PODIUM',
      currentIndex: 1,
      totalQuestions: 2,
      fullCapture: true,
      personalTracking: true,
      pickOwnName: true,
      participantAccess: 'account',
      joinLocked: false,
      defaultPresence: 'room',
      title: 'Archive',
      language: 'en',
      createdAt: 1_000,
      questionStartedAt: 0,
      questionEndsAt: 0,
      mode: 'manual',
      paused: false,
      clockFrozen: false,
    } as GameMeta;

    const archive = new SessionArchiveService(prisma, new GameService(prisma, redis));
    await archive.archive(PIN, meta, { interrupted: false });

    const session = await prisma.gameSessionLog.findFirstOrThrow({
      where: { quizId },
      include: {
        questionStats: { orderBy: { orderIndex: 'asc' } },
        answerLogs: { orderBy: { orderIndex: 'asc' } },
      },
    });
    expect(session.questionStats.map((s) => [s.orderIndex, s.stepId, s.answerCount])).toEqual([
      [0, kept.id, 1],
      [1, null, 1],
    ]);
    expect(session.answerLogs.map((a) => [a.orderIndex, a.stepId])).toEqual([
      [0, kept.id],
      [1, null],
    ]);
    expect(session.answerLogs.map((a) => a.credit?.toNumber())).toEqual([1, 0.5]);
  });
});
