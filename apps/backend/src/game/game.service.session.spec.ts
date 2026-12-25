import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { gameKeys } from './game.keys';
import { GameService } from './game.service';
import { onTestRedis } from '../../test/test-targets';
import { editQuestion, seedQuestions } from '../../test/step-seed';

/**
 * A new room and its first game, then the next game it plays, as Redis holds
 * them: every field, encoded as the engine and the screens read it back. The
 * encoding is shared since audit G5; these hashes must not change with it.
 */
describe('GameService: the hashes of a new session (integration)', () => {
  let prisma: PrismaService;
  let redis: RedisService;
  let game: GameService;
  let ownerId: string;
  let quizId: string;
  const pins: string[] = [];

  beforeAll(async () => {
    if (!process.env.DATABASE_URL?.includes('_test') || !onTestRedis()) {
      throw new Error('Test database and Redis only (see test/jest.global-setup.ts)');
    }
    prisma = new PrismaService();
    redis = new RedisService();
    game = new GameService(prisma, redis);
    ownerId = (
      await prisma.user.create({
        data: {
          oidcSubject: `local:session-hash-${Date.now()}`,
          displayName: 'Ada',
          roles: ['host'],
        },
      })
    ).id;
    quizId = (
      await prisma.quiz.create({
        data: {
          ownerId,
          title: 'Harbours',
          language: 'en',
          status: 'ready',
          questionCount: 1,
        },
      })
    ).id;
    await seedQuestions(prisma, quizId, [
      {
        type: 'single_choice',
        prompt: 'Which?',
        options: {
          create: [
            { orderIndex: 0, color: 'red', shape: 'triangle', text: 'A', isCorrect: true },
            { orderIndex: 1, color: 'blue', shape: 'circle', text: 'B' },
          ],
        },
      },
    ]);
  });

  afterAll(async () => {
    for (const pin of pins) {
      const keys = await redis.scanKeys(`*${pin}*`);
      if (keys.length) await redis.del(...keys);
    }
    await redis.del(gameKeys.hostGames(ownerId));
    await prisma.quiz.deleteMany({ where: { ownerId } });
    await prisma.user.delete({ where: { id: ownerId } });
    await prisma.$disconnect();
    await redis.quit();
  });

  it('writes the room and its game in the lobby, field by field', async () => {
    const { pin } = await game.createSession(ownerId, { quizId, fullCapture: true });
    pins.push(pin);
    const room = await redis.hgetall(gameKeys.room(pin));
    expect(room).toEqual({
      roomId: expect.stringMatching(/^[0-9a-f]{32}$/),
      hostUserId: ownerId,
      gameId: expect.stringMatching(/^[0-9a-f]{32}$/),
      fullCapture: '1',
      personalTracking: '1',
      pickOwnName: '1',
      participantAccess: 'account',
      joinLocked: '0',
      defaultPresence: 'room',
      motion: '1',
      audienceLanguage: '',
      joinBaseUrl: '',
      openedAt: expect.stringMatching(/^\d{13}$/),
      name: '',
      hostName: 'Ada',
      sounds: expect.stringMatching(/^\{.*\}$/),
      selectionId: '', // opened from a single quiz
      listed: '0', // the instance lists no lobby (LOBBY_LISTING)
    });
    expect(await redis.hgetall(gameKeys.game(room.gameId as never))).toEqual({
      quizId,
      state: 'LOBBY',
      currentIndex: '-1',
      totalQuestions: '1',
      mediaWaitUntil: '0',
      mediaLeadMs: '',
      title: 'Harbours',
      language: 'en',
      createdAt: expect.stringMatching(/^\d{13}$/),
      questionStartedAt: '0',
      questionEndsAt: '0',
      mode: 'manual',
      paused: '0',
      clockFrozen: '0',
      autoNextAt: '0',
      autoNextMs: '0',
      slideIndex: '-1',
      slideMediaStartAt: '0',
      slidePausedAt: '0',
      keepResults: '1', // the host's own quiz: its results may be kept
    });
  });

  it('opens a room with its game sounds off: the host turns on the ones they want', async () => {
    const { pin } = await game.createSession(ownerId, { quizId });
    pins.push(pin);
    const sounds = JSON.parse((await redis.hget(gameKeys.room(pin), 'sounds'))!) as Record<
      string,
      unknown
    >;
    expect(sounds).toMatchObject({ tick: false, ding: false, countdown: false, gong: false });
    // No music anywhere until the host picks a sound.
    expect(
      Object.values(sounds.music as Record<string, { source: { kind: string } }>).map(
        (p) => p.source.kind,
      ),
    ).toEqual(Array(6).fill('none'));
  });

  it('opens with what the host keeps for their lobbies; a solo game does not', async () => {
    const lobby = { defaultPresence: 'remote', audienceLanguage: 'tr', motion: false };
    await prisma.user.update({ where: { id: ownerId }, data: { preferences: { lobby } } });
    try {
      const { pin } = await game.createSession(ownerId, { quizId });
      pins.push(pin);
      expect(await game.getRoom(pin)).toMatchObject(lobby);
      // The join form has it ticked ahead.
      expect(await game.peek(pin)).toMatchObject({ defaultPresence: 'remote' });

      const solo = await game.createSession(ownerId, { quizId, solo: true });
      pins.push(solo.pin);
      expect(await game.getRoom(solo.pin)).toMatchObject({
        defaultPresence: 'room',
        audienceLanguage: '',
        motion: true,
      });
    } finally {
      await prisma.user.update({ where: { id: ownerId }, data: { preferences: {} } });
    }
  });

  it('under accounts, the name picked by participants is kept too', async () => {
    const mode = process.env.AUTH_MODE;
    process.env.AUTH_MODE = 'oidc';
    try {
      const names = async () => {
        const { pin } = await game.createSession(ownerId, { quizId });
        pins.push(pin);
        return (await game.getRoom(pin))!.pickOwnName;
      };
      expect(await names()).toBe(false);
      await prisma.user.update({
        where: { id: ownerId },
        data: { preferences: { lobby: { pickOwnName: true } } },
      });
      expect(await names()).toBe(true);
    } finally {
      if (mode === undefined) delete process.env.AUTH_MODE;
      else process.env.AUTH_MODE = mode;
      await prisma.user.update({ where: { id: ownerId }, data: { preferences: {} } });
    }
  });

  it('tells a player what joining asks, in one read of the room and its game', async () => {
    await expect(game.peek('000000')).rejects.toThrow('session.not_found');
    const { pin } = await game.createSession(ownerId, { quizId });
    pins.push(pin);
    const reads = jest.spyOn(redis, 'hgetall');
    expect(await game.peek(pin)).toMatchObject({
      hasSound: false,
      participantAccess: 'account',
      joinLocked: false,
    });
    expect(reads).toHaveBeenCalledTimes(2);
    reads.mockRestore();
    const gameId = (await redis.hget(gameKeys.room(pin), 'gameId')) as never;
    await redis.hset(gameKeys.game(gameId), { state: 'ENDED' });
    await expect(game.peek(pin)).rejects.toThrow('session.ended');
  });

  it('reads a game’s snapshot from Redis once, and sees its form refreshed (roadmap 3.1)', async () => {
    const { pin } = await game.createSession(ownerId, { quizId });
    pins.push(pin);
    const gameId = (await redis.hget(gameKeys.room(pin), 'gameId')) as never;
    const reads = jest.spyOn(redis, 'get');
    const first = await game.getSnapshot(gameId);
    const again = await game.getSnapshot(gameId);
    expect(again).toBe(first);
    expect(reads.mock.calls.filter(([key]) => key === gameKeys.snapshot(gameId))).toHaveLength(1);
    reads.mockRestore();
    // The host edits the explanation while the quiz is played: the next step shows it.
    const question = await prisma.step.findFirstOrThrow({ where: { quizId } });
    await editQuestion(prisma, quizId, question.id, { answerExplanation: 'Because.' });
    await game.refreshSnapshot(gameId, pin);
    expect((await game.getSnapshot(gameId))?.questions[0].answerExplanation).toBe('Because.');
    // Another GameService (a restart) reads the same from Redis.
    const restarted = new GameService(prisma, redis);
    expect((await restarted.getSnapshot(gameId))?.questions[0].answerExplanation).toBe('Because.');
  });

  describe('the lobbies the home page lists (LOBBY_LISTING)', () => {
    const env = process.env;
    afterEach(async () => {
      process.env = env;
      await redis.del(gameKeys.listedRooms());
    });

    it('lists every lobby opened while it is on, until the host takes it off', async () => {
      const before = await game.createSession(ownerId, { quizId });
      pins.push(before.pin);
      process.env = { ...env, LOBBY_LISTING: 'listed' };
      const { pin } = await game.createSession(ownerId, { quizId });
      pins.push(pin);
      // The lobby opened before the instance listed them stays off the list.
      expect(await game.listedLobbies()).toEqual([
        {
          pin,
          roomName: null,
          hostName: 'Ada',
          quizTitle: 'Harbours',
          playing: false,
          playerCount: 0,
          participantAccess: 'account',
        },
      ]);
      await game.setListed(pin, false);
      expect(await game.listedLobbies()).toEqual([]);
      await game.setListed(pin, true);
      expect(await game.listedLobbies()).toHaveLength(1);
    });

    it('leaves out a lobby closed to newcomers, and drops one over', async () => {
      process.env = { ...env, LOBBY_LISTING: 'listed' };
      const { pin } = await game.createSession(ownerId, { quizId });
      pins.push(pin);
      await redis.hset(gameKeys.room(pin), { joinLocked: '1' });
      expect(await game.listedLobbies()).toEqual([]);
      expect(await redis.sismember(gameKeys.listedRooms(), pin)).toBe(1);
      await redis.hset(gameKeys.room(pin), { joinLocked: '0' });
      const gameId = (await redis.hget(gameKeys.room(pin), 'gameId')) as never;
      await redis.hset(gameKeys.game(gameId), { state: 'ENDED' });
      expect(await game.listedLobbies()).toEqual([]);
      expect(await redis.sismember(gameKeys.listedRooms(), pin)).toBe(0);
    });

    it('lists nothing once the instance turns it off', async () => {
      process.env = { ...env, LOBBY_LISTING: 'listed' };
      const { pin } = await game.createSession(ownerId, { quizId });
      pins.push(pin);
      process.env = { ...env, LOBBY_LISTING: 'unlisted' };
      expect(await game.listedLobbies()).toEqual([]);
    });
  });

  it("opens the next game with the room's pace", async () => {
    const { pin } = await game.createSession(ownerId, { quizId });
    pins.push(pin);
    const first = (await redis.hget(gameKeys.room(pin), 'gameId')) as never;
    await redis.hset(gameKeys.game(first), { mode: 'auto' });
    const next = await game.openGame(pin, quizId);
    expect(await redis.hgetall(gameKeys.game(next))).toMatchObject({
      state: 'LOBBY',
      currentIndex: '-1',
      mode: 'auto',
      paused: '0',
      slideIndex: '-1',
    });
    expect(await redis.hget(gameKeys.room(pin), 'gameId')).toBe(next);
  });
});
