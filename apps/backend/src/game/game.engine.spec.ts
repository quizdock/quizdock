import { randomBytes } from 'node:crypto';
import { NotFoundException } from '@nestjs/common';
import {
  OptionColor,
  OptionShape,
  PointsMode,
  QuestionType,
  type QuestionRevealPayload,
} from '@quiz-dock/contracts';
import { GameEngine } from './game.engine';
import { type GameId, gameKeys, GRACE_MS, READINESS_EVERY_MS } from './game.keys';
import { GameService } from './game.service';
import {
  DEFAULT_ROOM_SOUNDS,
  type GameMeta,
  type PlayerRecord,
  type PlayerScore,
  type QuizSnapshot,
  ROOM_FIELDS,
  type SnapshotQuestion,
  type SnapshotSlide,
} from './game.types';
import type { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import type { SessionArchiveService } from './session-archive.service';
import { onTestRedis } from '../../test/test-targets';

// The head start of every question, a second and a half in a real room: short, it is a
// constant and no setting. What a question brings (hints, its end) comes after it.
jest.mock('./game.keys', () => ({ ...jest.requireActual('./game.keys'), MEDIA_LEAD_MS: 200 }));

/**
 * Characterization of the game engine through its public API only: a real
 * Redis (the worker's own, see the Jest global setup), a fake Socket.IO server that
 * records what is sent to the room and to each socket. No database: the quiz
 * is never found again, so the frozen snapshot is the one played.
 *
 * The socket integration tests (test/game/*.ts) cover the gateway end to end;
 * this suite pins down the engine's own rules, fast, as a safety net for its
 * refactoring.
 */

type Sent = [event: string, payload: unknown];

class FakeSocket {
  static seq = 0;
  readonly id = `sock${FakeSocket.seq++}`;
  readonly sent: Sent[] = [];
  readonly leave = jest.fn(async () => undefined);
  constructor(
    readonly data: {
      playerId?: string;
      isHostControl?: boolean;
      projection?: boolean;
      user?: { id: string };
    } = {},
  ) {}
  emit(event: string, payload?: unknown): boolean {
    this.sent.push([event, payload]);
    return true;
  }
  /** The payloads of `event` this socket received, oldest first. */
  of<T = unknown>(event: string): T[] {
    return this.sent.filter(([e]) => e === event).map(([, p]) => p as T);
  }
}

const HOST = 'host-1';

let seq = 0;
const option = (isCorrect: boolean) => ({
  id: `o${seq++}`,
  text: isCorrect ? 'right' : 'wrong',
  color: OptionColor.Red,
  shape: OptionShape.Triangle,
  media: null,
  isCorrect,
  correctOrderIndex: null,
});

const question = (over: Partial<SnapshotQuestion> = {}): SnapshotQuestion => ({
  id: `q${seq++}`,
  orderIndex: 0,
  type: QuestionType.SingleChoice,
  prompt: 'Q ?',
  media: { visual: null, audio: null },
  timeLimitS: 20,
  revealDelayS: null,
  answerExplanation: null,
  background: null,
  textTone: 'light',
  textOutline: false,
  basePoints: 1000,
  numericValue: null,
  numericTolerance: null,
  acceptedAnswersNormalized: [],
  options: [option(true), option(false)],
  ...over,
});

const slide = (
  beforeQuestionIndex: number,
  displayDelayS: number | null = null,
): SnapshotSlide => ({
  id: `s${seq++}`,
  beforeQuestionIndex,
  blocks: [],
  background: null,
  textTone: 'light',
  textOutline: false,
  displayDelayS,
});

/** A quiz of `questions` (their `orderIndex` follows their position), with `slides`. */
const snapshotOf = (questions: SnapshotQuestion[], slides: SnapshotSlide[] = []): QuizSnapshot => ({
  quizId: 'quiz-1',
  title: 'Quiz',
  description: null,
  language: 'en',
  feedbackEnabled: true,
  questions: questions.map((q, orderIndex) => ({ ...q, orderIndex })),
  slides,
});

const player = (nickname: string, over: Partial<PlayerRecord> = {}): PlayerRecord => ({
  nickname,
  avatar: nickname,
  userId: null,
  connected: true,
  joinedAt: Date.now(),
  latencyMs: 0,
  ...over,
});

/** A hash as `GameService` writes it: every field a string. */
function toHash(fields: Record<string, unknown>): Record<string, string> {
  const hash: Record<string, string> = {};
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined || value === null) continue;
    hash[key] = typeof value === 'boolean' ? (value ? '1' : '0') : String(value);
  }
  return hash;
}

const isRoomField = (key: string) => (ROOM_FIELDS as readonly string[]).includes(key);

/** Polls `check` until it holds (timers of the engine fire asynchronously). */
async function eventually(check: () => Promise<boolean>, timeoutMs = 2_000): Promise<void> {
  const until = Date.now() + timeoutMs;
  while (!(await check())) {
    if (Date.now() > until) throw new Error('condition never met');
    await new Promise((r) => setTimeout(r, 10));
  }
}

/** Lets the clock go past `at`, and what was due by then run: for what must not happen. */
const past = (at: number) => new Promise((r) => setTimeout(r, Math.max(0, at - Date.now()) + 100));

describe('GameEngine (characterization)', () => {
  let redis: RedisService;
  let game: GameService;
  let archive: { archive: jest.Mock };
  let engine: GameEngine;
  let room: Sent[];
  let sockets: FakeSocket[];
  let pin: string;
  let gameId: GameId;
  const savedEnv = { ...process.env };

  const roomOf = <T = unknown>(event: string): T[] =>
    room.filter(([e]) => e === event).map(([, p]) => p as T);
  const meta = async () => (await game.getMeta(pin))!;
  const state = async () => (await game.getMeta(pin))?.state;
  /** Where the game stands: its state, the slide on screen (-1 for none), the question. */
  const position = async () => {
    const m = await meta();
    return [m.state, m.slideIndex, m.currentIndex];
  };
  const scoreOf = async (playerId: string) => (await game.getScore(gameId, playerId))!;

  /**
   * A room playing `snapshot`, with its `players` in the room and in the game.
   * `over` sets fields of the game or of the room, each where it lives.
   */
  async function seed(
    snapshot: QuizSnapshot,
    over: Partial<GameMeta> = {},
    players: Record<string, PlayerRecord> = {},
  ): Promise<void> {
    const fields: Record<string, unknown> = {
      roomId: 'room-1',
      hostUserId: HOST,
      gameId,
      openedAt: Date.now(),
      hostName: 'Host',
      sounds: JSON.stringify(DEFAULT_ROOM_SOUNDS),
      quizId: snapshot.quizId,
      state: 'LOBBY',
      currentIndex: -1,
      totalQuestions: snapshot.questions.length,
      title: snapshot.title,
      language: 'en',
      createdAt: Date.now(),
      mode: 'manual',
      ...over,
    };
    const roomFields = Object.fromEntries(Object.entries(fields).filter(([k]) => isRoomField(k)));
    const gameFields = Object.fromEntries(Object.entries(fields).filter(([k]) => !isRoomField(k)));
    await redis.hset(gameKeys.room(pin), toHash(roomFields));
    await redis.hset(gameKeys.game(gameId), toHash(gameFields));
    await redis.set(gameKeys.snapshot(gameId), JSON.stringify(snapshot));
    const zero: PlayerScore = { score: 0, streak: 0, answerTimeSavedMs: 0 };
    for (const [id, rec] of Object.entries(players)) {
      await redis.hset(gameKeys.players(pin), id, JSON.stringify(rec));
      await redis.hset(gameKeys.scores(gameId), id, JSON.stringify(zero));
    }
  }

  /** Writes game fields as the engine would find them (a state reached some other way). */
  const setGame = (fields: Record<string, unknown>) =>
    redis.hset(gameKeys.game(gameId), toHash(fields));

  const join = (playerId?: string) => {
    const socket = new FakeSocket(playerId ? { playerId } : {});
    sockets.push(socket);
    return socket;
  };

  /** Starts question 0 of `snapshot`; returns when its answers open. */
  async function startedAt(snapshot: QuizSnapshot, players: Record<string, PlayerRecord>) {
    await seed(snapshot, {}, players);
    await engine.start(pin, HOST);
    return (await meta()).questionStartedAt;
  }

  /**
   * The reveal is over: its last event, the pace, has gone out after its state.
   * Not the state in Redis, written before the points of a `closest` question
   * are settled and the results sent.
   */
  const revealed = () =>
    eventually(async () => {
      const at = room.findIndex(
        ([e, p]) => e === 'game:state' && (p as { state: string }).state === 'REVEAL',
      );
      return at >= 0 && room.slice(at + 1).some(([e]) => e === 'game:mode');
    });

  const rightOption = async (index = 0) =>
    (await game.getSnapshot(gameId))!.questions[index].options[0].id;
  const wrongOption = async (index = 0) =>
    (await game.getSnapshot(gameId))!.questions[index].options[1].id;

  beforeAll(() => {
    if (!onTestRedis()) {
      throw new Error('REDIS_URL must point at the test database (see test/jest.global-setup.ts)');
    }
    redis = new RedisService();
  });

  afterAll(async () => {
    await redis.quit();
  });

  beforeEach(() => {
    process.env.GAME_READ_DELAY_MS = '0';
    process.env.GAME_MEDIA_WAIT_S = '0';
    process.env.GAME_ALL_ANSWERED_DELAY_MS = '0';
    process.env.GAME_AUTO_ADVANCE_MS = '60000';
    pin = String(900000 + Math.floor(Math.random() * 99999));
    gameId = randomBytes(16).toString('hex') as GameId;
    room = [];
    sockets = [];
    game = new GameService(
      { quiz: { findFirst: async () => null } } as unknown as PrismaService,
      redis,
    );
    archive = { archive: jest.fn(async () => undefined) };
    engine = new GameEngine(game, redis, archive as unknown as SessionArchiveService);
    const server = {
      to: () => ({ emit: (event: string, payload: unknown) => room.push([event, payload]) }),
      in: () => ({ fetchSockets: async () => sockets }),
    };
    // bindServer also re-arms timers from Redis: keep it out of these tests.
    (engine as unknown as { server: unknown }).server = server;
  });

  afterEach(async () => {
    // Ends the game: cancels every timer the test armed.
    await engine.end(pin, HOST).catch(() => undefined);
    const keys = [...(await redis.keys(`*${pin}*`)), ...(await redis.keys(`*${gameId}*`))];
    if (keys.length) await redis.del(...keys);
    process.env = { ...savedEnv };
  });

  describe('host guards', () => {
    it('refuses an unknown game and a caller who is not its host', async () => {
      await expect(engine.start(pin, HOST)).rejects.toThrow('session.not_found');
      await seed(snapshotOf([question()]));
      await expect(engine.start(pin, 'someone-else')).rejects.toThrow('host.forbidden');
    });

    it('starts only from the lobby', async () => {
      await seed(snapshotOf([question()]), { state: 'ANSWERING', currentIndex: 0 });
      await expect(engine.start(pin, HOST)).rejects.toThrow('session.already_started');
    });
  });

  describe('lobby settings', () => {
    it('host:capture updates the notice in the lobby, and is locked once started', async () => {
      await seed(snapshotOf([question()]));
      await engine.setCapture(pin, HOST, true);
      expect((await meta()).fullCapture).toBe(true);
      expect(roomOf<{ fullCapture: boolean }>('notice').at(-1)?.fullCapture).toBe(true);

      await engine.start(pin, HOST);
      await expect(engine.setCapture(pin, HOST, false)).rejects.toThrow('session.capture_locked');
    });

    it('host:options writes tracking and name choice, guests only under open access', async () => {
      await seed(snapshotOf([question()]), { personalTracking: true, pickOwnName: true });
      await engine.setOptions(pin, HOST, { personalTracking: false });
      const m = await meta();
      expect([m.personalTracking, m.pickOwnName]).toEqual([false, true]);
      expect(roomOf('notice')).toHaveLength(1);

      await redis.hset(gameKeys.room(pin), { participantAccess: 'open' });
      await expect(engine.setOptions(pin, HOST, { personalTracking: true })).rejects.toThrow(
        'session.open_access_guests_only',
      );
      await expect(engine.setOptions(pin, HOST, { pickOwnName: false })).rejects.toThrow(
        'session.open_access_guests_only',
      );
    });

    it('host:options does nothing without an option, and is locked once started', async () => {
      await seed(snapshotOf([question()]));
      await engine.setOptions(pin, HOST, {});
      expect(roomOf('notice')).toHaveLength(0);
      await engine.start(pin, HOST);
      await expect(engine.setOptions(pin, HOST, { pickOwnName: true })).rejects.toThrow(
        'session.options_locked',
      );
    });

    it('host:lock closes and reopens the game, never an ended one', async () => {
      await seed(snapshotOf([question()]));
      await engine.setJoinLocked(pin, HOST, true);
      expect((await meta()).joinLocked).toBe(true);
      expect(roomOf<{ joinLocked: boolean }>('notice').at(-1)?.joinLocked).toBe(true);
      await setGame({ state: 'ENDED' });
      await expect(engine.setJoinLocked(pin, HOST, false)).rejects.toThrow('session.ended');
    });

    it('host:motion switches the room’s transitions at any time, and every device follows (UI system §1.8)', async () => {
      await seed(snapshotOf([question()]));
      expect((await game.getRoom(pin))?.motion).toBe(true);
      await engine.start(pin, HOST);
      await engine.setMotion(pin, HOST, false);
      expect((await game.getRoom(pin))?.motion).toBe(false);
      expect(roomOf('room:motion').at(-1)).toEqual({ on: false });
      await expect(engine.setMotion(pin, 'someone-else', true)).rejects.toThrow();
    });

    it('host:listed takes the room off the home page, or back, at any time (LOBBY_LISTING)', async () => {
      await seed(snapshotOf([question()]));
      await engine.start(pin, HOST);
      await engine.setListed(pin, HOST, true);
      expect((await game.getRoom(pin))?.listed).toBe(true);
      expect(roomOf('room:listed').at(-1)).toEqual({ on: true, offered: false });
      await engine.setListed(pin, HOST, false);
      expect((await game.getRoom(pin))?.listed).toBe(false);
      await expect(engine.setListed(pin, 'someone-else', true)).rejects.toThrow();
      // An instance that lists no lobby tells no home page.
      expect(roomOf('lobbies:changed')).toHaveLength(0);
      await redis.del(gameKeys.listedRooms());
    });

    it('tells the home pages when a listed lobby changes, at once (LOBBY_LISTING=listed)', async () => {
      const env = process.env;
      process.env = { ...env, LOBBY_LISTING: 'listed' };
      try {
        await seed(snapshotOf([question()]));
        // Not listed: closing it to newcomers changes no list.
        await engine.setJoinLocked(pin, HOST, true);
        expect(roomOf('lobbies:changed')).toHaveLength(0);
        await engine.setListed(pin, HOST, true);
        expect(roomOf('room:listed').at(-1)).toEqual({ on: true, offered: true });
        await engine.setJoinLocked(pin, HOST, false);
        await engine.start(pin, HOST);
        // Taken off: the pages hear it too, as they must drop it.
        await engine.setListed(pin, HOST, false);
        expect(roomOf('lobbies:changed')).toHaveLength(4);
      } finally {
        process.env = env;
        await redis.del(gameKeys.listedRooms());
      }
    });

    it('host:room-name trims the name in the lobby, and is refused once started', async () => {
      await seed(snapshotOf([question()]));
      await engine.setRoomName(pin, HOST, '  Friday   night ');
      expect((await meta()).roomName).toBe('Friday night');
      expect(roomOf('room:info').at(-1)).toEqual({ name: 'Friday night', hostName: 'Host' });
      await engine.setRoomName(pin, HOST, '   ');
      expect(roomOf('room:info').at(-1)).toEqual({ name: null, hostName: 'Host' });
      await engine.start(pin, HOST);
      await expect(engine.setRoomName(pin, HOST, 'x')).rejects.toThrow('session.already_started');
    });

    it('player:avatar sends the new roster to the screens and its player, only in the lobby', async () => {
      await seed(snapshotOf([question()]), {}, { p1: player('Ann') });
      const ann = join('p1');
      const to = jest.spyOn(
        (engine as unknown as { server: { to(r: string): unknown } }).server,
        'to',
      );
      await engine.setAvatar(ann, pin, 'p1', 'seed-42');
      expect(to.mock.calls).toEqual([[`${pin}:screens`]]);
      expect(roomOf<{ players: { avatar: string }[] }>('game:roster').at(-1)?.players).toEqual([
        expect.objectContaining({ playerId: 'p1', avatar: 'seed-42', presence: 'room' }),
      ]);
      expect(ann.of('game:roster')).toEqual([roomOf('game:roster').at(-1)]);
      await engine.start(pin, HOST);
      room.length = 0;
      await engine.setAvatar(ann, pin, 'p1', 'other');
      expect(roomOf('game:roster')).toHaveLength(0);
      expect(ann.of('game:roster')).toHaveLength(1);
    });

    it('player:ready is kept per game, in the lobby, for its players only', async () => {
      const ann = join('p1');
      const console = join();
      await seed(snapshotOf([question()]), {}, { p1: player('Ann'), p2: player('Bob') });
      expect(await engine.setReady(pin, 'ghost', true)).toBe(false);
      expect(await engine.setReady(pin, 'p1', true)).toBe(true);
      expect(ann.of('lobby:count').at(-1)).toEqual({ ready: 1, total: 2 });
      // A first question without media: the console still sees who said ready.
      expect(console.of('media:readiness').at(-1)).toMatchObject({
        lobby: true,
        ready: 1,
        total: 2,
        players: expect.arrayContaining([{ playerId: 'p1', ready: true, pressed: true }]),
      });
      expect(await engine.setReady(pin, 'p1', false)).toBe(true);
      // Within the readiness window (performance roadmap 3.3): at its end.
      await eventually(async () => ann.of<{ ready: number }>('lobby:count').at(-1)?.ready === 0);
      expect(ann.of('lobby:count').at(-1)).toEqual({ ready: 0, total: 2 });
      await engine.start(pin, HOST);
      expect(await engine.setReady(pin, 'p1', true)).toBe(false);
    });
  });

  describe('sequence', () => {
    it('shows the slide anchored before the first question, then the question', async () => {
      await seed(snapshotOf([question()], [slide(0)]));
      await engine.start(pin, HOST);
      expect(await state()).toBe('SLIDE_SHOW');
      expect(roomOf<{ slideIndex: number }>('slide:show')).toEqual([
        expect.objectContaining({ slideIndex: 0, questionIndex: 0 }),
      ]);

      await engine.next(pin, HOST);
      const m = await meta();
      expect(m.state).toBe('ANSWERING');
      expect(m.questionEndsAt - m.questionStartedAt).toBe(20_000);
      // The allowlist: nothing tells which option is right.
      expect(JSON.stringify(roomOf('question:start')[0])).not.toMatch(/correct/i);
    });

    it('host:next needs a reveal or a slide; a double click moves one step only', async () => {
      await startedAt(snapshotOf([question(), question()]), { p1: player('Ann') });
      await expect(engine.next(pin, HOST)).rejects.toThrow('session.reveal_required');

      await engine.reveal(pin, HOST);
      await Promise.all([engine.next(pin, HOST), engine.next(pin, HOST)]);
      expect(await state()).toBe('LEADERBOARD'); // the quiz's standings (#198)
      await Promise.all([engine.next(pin, HOST), engine.next(pin, HOST)]);
      const m = await meta();
      expect([m.state, m.currentIndex]).toEqual(['ANSWERING', 1]);
    });

    it("the quiz's standings follow a reveal, not the last one nor a poll's (#198)", async () => {
      const ann = join('p1');
      await startedAt(
        snapshotOf([question(), question({ type: QuestionType.Poll, basePoints: 0 }), question()]),
        { p1: player('Ann') },
      );
      await engine.reveal(pin, HOST);
      const [atRoom, atAnn] = [room.length, ann.sent.length];
      await engine.next(pin, HOST);
      expect(await state()).toBe('LEADERBOARD');
      expect(room.slice(atRoom).map(([e]) => e)).toEqual(['game:state', 'game:mode']);
      expect(ann.sent.slice(atAnn).map(([e]) => e)).toEqual(['leaderboard']);
      await engine.next(pin, HOST);
      await engine.reveal(pin, HOST); // the poll
      await engine.next(pin, HOST);
      expect([(await meta()).state, (await meta()).currentIndex]).toEqual(['ANSWERING', 2]);
      await engine.reveal(pin, HOST); // the last question
      await engine.next(pin, HOST);
      expect(await state()).toBe('PODIUM');
    });

    it("the host's console gets every player's quiz and room scores (#198)", async () => {
      const desk = new FakeSocket({ isHostControl: true });
      const ann = join('p1');
      sockets.push(desk);
      const t0 = await startedAt(snapshotOf([question(), question()]), {
        p1: player('Ann'),
        p2: player('Bob'),
      });
      await engine.submit(pin, 'p2', 0, await rightOption(), t0 + 100);
      await engine.reveal(pin, HOST);
      const rows = desk.of<{ rows: { playerId: string; quizRank: number }[] }>('game:scores');
      expect(rows.at(-1)!.rows.find((r) => r.playerId === 'p2')).toMatchObject({
        quizRank: 1,
        roomRank: 1,
      });
      expect(ann.of('game:scores')).toEqual([]); // the host's only
    });

    it('after the last question, the podium: top 3 and each player’s own rank', async () => {
      const ann = join('p1');
      const screen = join();
      const desk = new FakeSocket({ isHostControl: true });
      sockets.push(desk);
      const t0 = await startedAt(snapshotOf([question()]), {
        p1: player('Ann'),
        p2: player('Bob'),
      });
      await engine.submit(pin, 'p2', 0, await rightOption(), t0 + 100);
      await engine.submit(pin, 'p1', 0, await wrongOption(), t0 + 100);
      await revealed();
      await engine.next(pin, HOST);

      expect(await state()).toBe('PODIUM');
      const podium = ann.of<{ podium: { nickname: string }[]; you: object; quizId: string }>(
        'game:podium',
      )[0];
      expect(podium.podium.map((r) => r.nickname)).toEqual(['Bob', 'Ann']);
      expect(podium.you).toEqual({ score: 0, rank: 2 });
      expect(podium.quizId).toBe('quiz-1');
      expect(screen.of<{ you?: unknown }>('game:podium')[0].you).toBeUndefined();
      expect(ann.of('leaderboard')).toHaveLength(2); // at the reveal, then at the podium
      // The room's standings: this quiz is the first one played.
      expect(ann.of<{ quizzesPlayed: number }>('room:standings')[0].quizzesPlayed).toBe(1);
      // Which quiz it was: the console marks it when picking the next; a player is not told.
      expect(desk.of<{ playedQuizIds?: string[] }>('room:standings')[0].playedQuizIds).toEqual([
        'quiz-1',
      ]);
      expect(
        ann.of<{ playedQuizIds?: string[] }>('room:standings')[0].playedQuizIds,
      ).toBeUndefined();
    });

    it('shows every slide before a question, one after the other, then the question', async () => {
      await seed(snapshotOf([question(), question()], [slide(1), slide(1)]));
      await engine.start(pin, HOST);
      await engine.reveal(pin, HOST);
      await engine.next(pin, HOST); // the quiz's standings
      await engine.next(pin, HOST);
      expect(await position()).toEqual(['SLIDE_SHOW', 0, 1]);
      await engine.next(pin, HOST);
      expect(await position()).toEqual(['SLIDE_SHOW', 1, 1]);
      await engine.next(pin, HOST);
      expect(await position()).toEqual(['ANSWERING', -1, 1]);
      expect(roomOf<{ slideIndex: number }>('slide:show').map((s) => s.slideIndex)).toEqual([0, 1]);
    });

    it('the slides closing the quiz follow the last reveal, the podium after them', async () => {
      await seed(snapshotOf([question()], [slide(1), slide(1)]));
      await engine.start(pin, HOST);
      await engine.reveal(pin, HOST);
      await engine.next(pin, HOST);
      expect(await position()).toEqual(['SLIDE_SHOW', 0, 1]);
      await engine.next(pin, HOST);
      expect(await position()).toEqual(['SLIDE_SHOW', 1, 1]);
      await engine.next(pin, HOST);
      expect(await state()).toBe('PODIUM');
    });

    it('a quiz of slides only shows them, then the podium', async () => {
      await seed(snapshotOf([], [slide(0), slide(0)]));
      await engine.start(pin, HOST);
      expect(await position()).toEqual(['SLIDE_SHOW', 0, 0]);
      await engine.next(pin, HOST);
      expect(await position()).toEqual(['SLIDE_SHOW', 1, 0]);
      await engine.next(pin, HOST);
      expect(await state()).toBe('PODIUM');
    });

    it('a slide and the question it precedes are two steps: each is left once', async () => {
      await seed(snapshotOf([question(), question()], [slide(0)]));
      await engine.start(pin, HOST);
      await engine.next(pin, HOST); // leaves the slide
      await engine.reveal(pin, HOST);
      await engine.next(pin, HOST); // leaves the reveal of the question it preceded
      expect(await position()).toEqual(['LEADERBOARD', -1, 0]);
    });
  });

  describe('quiz tie-breaks (#259)', () => {
    beforeEach(() => {
      process.env.GAME_ALL_ANSWERED_DELAY_MS = '60000';
    });

    it('uses cumulative time on tied scores in the reveal, host table and podium, but not room ties', async () => {
      const ann = join('p1');
      const desk = new FakeSocket({ isHostControl: true });
      sockets.push(desk);
      const snap = snapshotOf([
        question({ pointsMode: PointsMode.Fixed }),
        question({ pointsMode: PointsMode.Fixed, timeLimitS: 30 }),
      ]);
      const t0 = await startedAt(snap, {
        p1: player('Ann', { joinedAt: 1 }),
        p2: player('Bob', { joinedAt: 2 }),
      });
      await engine.submit(pin, 'p1', 0, snap.questions[0].options[0].id, t0 + 100);
      await engine.submit(pin, 'p2', 0, snap.questions[0].options[0].id, t0 + 600);
      await engine.reveal(pin, HOST);
      await engine.next(pin, HOST); // standings
      await engine.next(pin, HOST); // second question
      const t1 = (await meta()).questionStartedAt;
      await engine.submit(pin, 'p1', 1, snap.questions[1].options[0].id, t1 + 900);
      await engine.submit(pin, 'p2', 1, snap.questions[1].options[0].id, t1 + 200);
      await engine.reveal(pin, HOST);
      expect((await scoreOf('p1')).score).toBe((await scoreOf('p2')).score);
      expect(ann.of<QuestionRevealPayload>('question:reveal').at(-1)?.yourResult?.rank).toBe(2);
      expect(
        desk
          .of<{ rows: { playerId: string; quizRank: number; roomRank: number }[] }>('game:scores')
          .at(-1)?.rows,
      ).toContainEqual(expect.objectContaining({ playerId: 'p2', quizRank: 1, roomRank: 2 }));
      await engine.next(pin, HOST);
      expect(
        ann
          .of<{ podium: { nickname: string }[] }>('game:podium')
          .at(-1)
          ?.podium.map((p) => p.nickname),
      ).toEqual(['Bob', 'Ann']);
      expect((await scoreOf('p1')).answerTimeSavedMs).toBe(49_000);
      expect((await scoreOf('p2')).answerTimeSavedMs).toBe(49_200);
    });

    it('charges unanswered questions their full limit, even when revealed early', async () => {
      const snap = snapshotOf([question()]);
      const t0 = await startedAt(snap, {
        p1: player('Ann', { joinedAt: 1 }),
        p2: player('Bob', { joinedAt: 2 }),
      });
      // Both score zero. A wrong but prompt answer beats not answering.
      await engine.submit(pin, 'p2', 0, snap.questions[0].options[1].id, t0 + 1_000);
      expect(
        await engine.submit(pin, 'p2', 0, snap.questions[0].options[0].id, t0 + 500),
      ).toMatchObject({ accepted: false, reason: 'duplicate' });
      await engine.reveal(pin, HOST);
      expect((await game.rankedPlayers(pin, gameId)).map((p) => p.nickname)).toEqual([
        'Bob',
        'Ann',
      ]);
      expect((await scoreOf('p2')).answerTimeSavedMs).toBe(19_000);
      expect((await scoreOf('p1')).answerTimeSavedMs).toBe(0);
    });

    it('counts questions before a late join as unanswered', async () => {
      process.env.AUTH_MODE = 'none';
      const snap = snapshotOf([question(), question()]);
      const t0 = await startedAt(snap, { p1: player('Ann', { joinedAt: 1 }) });
      await engine.submit(pin, 'p1', 0, snap.questions[0].options[1].id, t0 + 1_000);
      await engine.reveal(pin, HOST);
      await engine.next(pin, HOST);
      await engine.next(pin, HOST);
      const late = await game.joinSession(pin, 'Late', null);
      const t1 = (await meta()).questionStartedAt;
      await engine.submit(pin, 'p1', 1, snap.questions[1].options[1].id, t1 + 1_000);
      await engine.submit(pin, late.playerId, 1, snap.questions[1].options[1].id, t1 + 10);
      await engine.reveal(pin, HOST);
      // Sum of actual answers alone would reward Late (10ms vs Ann's 2000ms).
      expect((await game.rankedPlayers(pin, gameId)).map((p) => p.nickname)).toEqual([
        'Ann',
        'Late',
      ]);
      expect((await game.getScore(gameId, late.playerId))?.answerTimeSavedMs).toBe(19_990);
    });

    it('caps grace-period answer time at the full limit and falls back to arrival', async () => {
      const snap = snapshotOf([question()]);
      const t0 = await startedAt(snap, {
        p1: player('Ann', { joinedAt: 1 }),
        p2: player('Bob', { joinedAt: 2 }),
      });
      await engine.submit(pin, 'p2', 0, snap.questions[0].options[1].id, t0 + 20_200);
      expect(
        await engine.submit(pin, 'p1', 0, snap.questions[0].options[1].id, t0 + 20_301),
      ).toMatchObject({ accepted: false, reason: 'late' });
      await engine.reveal(pin, HOST);
      expect((await game.rankedPlayers(pin, gameId)).map((p) => p.nickname)).toEqual([
        'Ann',
        'Bob',
      ]);
      expect((await scoreOf('p2')).answerTimeSavedMs).toBe(0);
    });

    it('upgrades old scores from retained answers once and preserves them across later submissions', async () => {
      const snap = snapshotOf([question(), question()]);
      const t0 = await startedAt(snap, {
        p1: player('Ann', { joinedAt: 1 }),
        p2: player('Bob', { joinedAt: 2 }),
      });
      await redis.hset(gameKeys.scores(gameId), 'p1', JSON.stringify({ score: 0, streak: 0 }));
      await redis.hset(
        gameKeys.answers(gameId, 0),
        'p1',
        JSON.stringify({
          answer: snap.questions[0].options[1].id,
          isCorrect: false,
          pointsAwarded: 0,
          tMs: 2_000,
          receivedAt: t0 + 2_000,
        }),
      );
      const ranked = await game.rankedPlayers(pin, gameId);
      expect(ranked[0]).toMatchObject({ id: 'p1', answerTimeSavedMs: 18_000 });
      // Once upgraded, ranking and score reads no longer look through the answers.
      const evalSpy = jest.spyOn(redis, 'eval');
      const snapshotSpy = jest.spyOn(game, 'getSnapshot');
      await game.rankedPlayers(pin, gameId);
      expect(await scoreOf('p1')).toEqual({ score: 0, streak: 0, answerTimeSavedMs: 18_000 });
      expect(evalSpy).not.toHaveBeenCalled();
      expect(snapshotSpy).not.toHaveBeenCalled();
      evalSpy.mockRestore();
      snapshotSpy.mockRestore();
      await engine.reveal(pin, HOST);
      await engine.next(pin, HOST);
      await engine.next(pin, HOST);
      const t1 = (await meta()).questionStartedAt;
      await engine.submit(pin, 'p1', 1, snap.questions[1].options[1].id, t1 + 3_000);
      expect((await scoreOf('p1')).answerTimeSavedMs).toBe(35_000);
      await redis.hdel(gameKeys.scores(gameId), 'p1');
      expect(await scoreOf('p1')).toBeNull();
    });
  });

  describe('answers and reveal', () => {
    it('scores the first answer only, within the window, and reveals once everyone answered', async () => {
      const ann = join('p1');
      const t0 = await startedAt(snapshotOf([question()]), {
        p1: player('Ann'),
        p2: player('Bob'),
      });
      const right = await rightOption();

      const refusal = async (...args: [string, number, string, number]) =>
        (await engine.submit(pin, args[0], args[1], args[2], args[3])).reason;
      expect(await refusal('p1', 0, right, t0 - 1)).toBe('early');
      expect(await refusal('p1', 1, right, t0 + 1)).toBe('closed');
      expect(await refusal('p1', 0, right, t0 + 60_000)).toBe('late');
      expect(await refusal('ghost', 0, right, t0 + 1)).toBe('unknown');
      expect((await engine.submit(pin, 'p1', 0, right, t0 + 1)).accepted).toBe(true);
      expect(await refusal('p1', 0, right, t0 + 2)).toBe('duplicate');
      expect(roomOf('answer:count').at(-1)).toEqual({ answered: 1, total: 2 });
      expect(await state()).toBe('ANSWERING');

      await engine.submit(pin, 'p2', 0, await wrongOption(), t0 + 1);
      await revealed();
      const reveals = roomOf<{ state: string }>('game:state').filter((s) => s.state === 'REVEAL');
      expect(reveals).toHaveLength(1);
      const reveal = ann.of<{ yourResult: { correct: boolean; points: number; rank: number } }>(
        'question:reveal',
      )[0];
      expect(reveal.yourResult).toMatchObject({ correct: true, rank: 1 });
      expect(reveal.yourResult.points).toBeGreaterThan(900);
      expect((await scoreOf('p1')).streak).toBe(1);
    });

    it('reveals once whoever gets there first (the host twice, everyone answered)', async () => {
      process.env.GAME_ALL_ANSWERED_DELAY_MS = '60000'; // the second path is called below
      const t0 = await startedAt(snapshotOf([question()]), { p1: player('Ann') });
      expect((await engine.submit(pin, 'p1', 0, await wrongOption(), t0 + 1)).accepted).toBe(true);
      await Promise.all([
        engine.reveal(pin, HOST),
        engine.advanceToReveal(pin, 0, 'all', gameId),
        engine.reveal(pin, HOST),
      ]);
      const reveals = roomOf<{ state: string }>('game:state').filter((s) => s.state === 'REVEAL');
      expect(reveals).toHaveLength(1);
    });

    it('numeric closest: the points are settled at the reveal, by distance', async () => {
      const ann = join('p1');
      const q = question({
        type: QuestionType.Numeric,
        scoring: 'closest',
        numericValue: 100,
        numericTolerance: 0,
        options: [],
      });
      const t0 = await startedAt(snapshotOf([q]), {
        p1: player('Ann'),
        p2: player('Bob'),
        p3: player('Cid'),
      });
      await engine.submit(pin, 'p1', 0, 100, t0 + 1);
      await engine.submit(pin, 'p2', 0, 90, t0 + 1);
      expect((await scoreOf('p1')).score).toBe(0); // nothing before every answer is in
      await engine.submit(pin, 'p3', 0, 130, t0 + 1);
      await revealed();

      expect(await Promise.all(['p1', 'p2', 'p3'].map(scoreOf))).toEqual([
        { score: 1000, streak: 1, answerTimeSavedMs: 19_999 },
        { score: 750, streak: 0, answerTimeSavedMs: 19_999 },
        { score: 500, streak: 0, answerTimeSavedMs: 19_999 },
      ]);
      const reveal = ann.of<{
        closest: { nickname: string; rank: number }[];
        yourResult: object;
      }>('question:reveal')[0];
      expect(reveal.closest.map((r) => [r.nickname, r.rank])).toEqual([
        ['Ann', 1],
        ['Bob', 2],
        ['Cid', 3],
      ]);
      expect(reveal.yourResult).toMatchObject({ correct: true, points: 1000, closestRank: 1 });
    });
  });

  describe('hints (SPECIFICATIONS-HINTS)', () => {
    // Fixed points: the answers' speed (real time, a few ms apart) never blurs the hint's share.
    const hinted = (afterS: number) =>
      snapshotOf([
        question({
          pointsMode: PointsMode.Fixed,
          hint: { text: 'Choisie en 1923', afterS, penaltyPct: 25 },
        }),
      ]);

    it('comes at its time; the answers after it lose its share, not those before', async () => {
      const t0 = await startedAt(hinted(0), {
        p1: player('Ann'),
        p2: player('Bob'),
        p3: player('Cy'),
      });
      // Its text only goes out with it: the question carries when, not what.
      expect(roomOf<{ hint?: unknown }>('question:start')[0].hint).toEqual({
        afterS: 0,
        penaltyPct: 25,
      });
      const right = await rightOption();
      expect((await engine.submit(pin, 'p1', 0, right, t0)).accepted).toBe(true);
      await eventually(async () => roomOf('question:hint').length > 0);
      const hint = roomOf<{ text: string; revealedAt: number; shown: boolean }>('question:hint')[0];
      expect(hint).toMatchObject({ text: 'Choisie en 1923', shown: true });
      // A timer may fire a millisecond or two before its time: never answer before the question opens.
      const afterHint = Math.max(t0, hint.revealedAt) + 1;
      expect((await engine.submit(pin, 'p2', 0, right, afterHint)).accepted).toBe(true);
      const answers = await game.answers(gameId, 0);
      // The one after the hint gets 75 % of the same points.
      expect(answers.get('p1')!.hinted).toBeUndefined();
      expect(answers.get('p2')).toMatchObject({ hinted: true });
      expect(answers.get('p2')!.pointsAwarded).toBe(
        Math.round(answers.get('p1')!.pointsAwarded * 0.75),
      );
      expect(answers.get('p2')!.hintLost).toBe(
        answers.get('p1')!.pointsAwarded - answers.get('p2')!.pointsAwarded,
      );
    });

    it('a 50:50 strikes its answers at its time; the answers after it lose its share too', async () => {
      const wrong = option(false);
      const q = question({
        pointsMode: PointsMode.Fixed,
        options: [option(true), wrong, option(false)],
        hint: { text: 'Choisie en 1923', afterS: 0, penaltyPct: 25 },
        fifty: { afterS: 0, penaltyPct: 25, struck: [wrong.id] },
      });
      const t0 = await startedAt(snapshotOf([q]), { p1: player('Ann'), p2: player('Bob') });
      // When it comes and what it costs, never what it strikes, before it is out.
      const start = roomOf<{ fifty?: unknown }>('question:start')[0];
      expect(start.fifty).toEqual({ afterS: 0, penaltyPct: 25 });
      expect(JSON.stringify(start)).not.toContain('struck');
      const right = await rightOption();
      await engine.submit(pin, 'p1', 0, right, t0);
      // One event for the hint family, told apart by its kind.
      const ofKind = (kind: string) =>
        roomOf<{ kind: string; struck?: string[]; revealedAt: number }>('question:hint').filter(
          (p) => p.kind === kind,
        );
      await eventually(async () => ofKind('fifty').length > 0);
      await eventually(async () => ofKind('hint').length > 0);
      const fifty = ofKind('fifty')[0];
      expect(fifty).toMatchObject({ questionIndex: 0, struck: [wrong.id], penaltyPct: 25 });
      const after = Math.max(fifty.revealedAt, ofKind('hint')[0].revealedAt);
      await engine.submit(pin, 'p2', 0, right, after + 1);
      const answers = await game.answers(gameId, 0);
      // After both: half the points, each share told apart.
      expect(answers.get('p2')).toMatchObject({ hinted: true, fiftied: true });
      const full = answers.get('p1')!.pointsAwarded;
      expect(answers.get('p2')!.pointsAwarded).toBe(Math.round(full * 0.5));
      expect(answers.get('p2')!.hintLost! + answers.get('p2')!.fiftyLost!).toBe(
        full - answers.get('p2')!.pointsAwarded,
      );
      // What the report keeps: when each came, after the answers opened.
      const at = await game.hintsAt(gameId);
      expect(at.has('h0') && at.has('f0')).toBe(true);
    });

    it('hints off: no 50:50 either', async () => {
      const wrong = option(false);
      const q = question({
        options: [option(true), wrong, option(false)],
        fifty: { afterS: 0, penaltyPct: 25, struck: [wrong.id] },
      });
      const t0 = await startedAt(snapshotOf([q]), { p1: player('Ann') });
      await engine.setHints(pin, HOST, false);
      await past(t0);
      expect(roomOf('question:hint')).toHaveLength(0);
    });

    it('time taken by the host moves the clock on: a hint now due comes at once', async () => {
      const t0 = await startedAt(hinted(15), { p1: player('Ann') });
      expect(roomOf('question:hint')).toHaveLength(0);
      await engine.adjustTime(pin, HOST, -10);
      const m = await meta();
      // The whole stays 20 s: the opening went back with the end.
      expect(m.questionEndsAt - m.questionStartedAt).toBe(20_000);
      expect(m.questionStartedAt).toBe(t0 - 10_000);
      await engine.adjustTime(pin, HOST, -6);
      await eventually(async () => roomOf('question:hint').length > 0);
    });

    it('a hint’s sound starts on one instant, takes the time it needs, and moves with a pause', async () => {
      const sounding = snapshotOf([
        question({
          hint: {
            text: '',
            audioMediaId: 'a'.repeat(26),
            audio: { url: '/m/hint.m4a', durationMs: 30_000, peaks: [], gainDb: 0 },
            holdMs: 31_000,
            afterS: 0,
            penaltyPct: 25,
          },
        }),
      ]);
      await startedAt(sounding, { p1: player('Ann') });
      await eventually(async () => roomOf('question:hint').length > 0);
      const hint = roomOf<{ revealedAt: number; mediaStartAt: number; audio?: unknown }>(
        'question:hint',
      )[0];
      expect(hint.audio).toBeTruthy();
      expect(hint.mediaStartAt).toBeGreaterThanOrEqual(hint.revealedAt);
      // 30 s of sound and the quiz's pause, from its start: past the 20 s, the question waits.
      const m = await meta();
      expect(m.questionEndsAt).toBe(hint.mediaStartAt + 31_000);
      expect(roomOf<{ endsAt: number }>('question:time').at(-1)?.endsAt).toBe(m.questionEndsAt);
      // Paused, then resumed: its start moves with the clock.
      await engine.setPaused(pin, HOST, true);
      await new Promise((r) => setTimeout(r, 30));
      await engine.setPaused(pin, HOST, false);
      const moved = roomOf<{ mediaStartAt: number }>('question:hint').at(-1)!;
      expect(moved.mediaStartAt).toBeGreaterThan(hint.mediaStartAt);
    });

    it('a hint’s video plays as its sound would: one start, the question held its length', async () => {
      const watching = snapshotOf([
        question({
          hint: {
            text: 'Regardez',
            videoMediaId: 'v'.repeat(26),
            video: { url: '/m/hint.mp4', gainDb: -6, durationMs: 30_000 },
            holdMs: 31_000,
            afterS: 0,
            penaltyPct: 25,
          },
        }),
      ]);
      await startedAt(watching, { p1: player('Ann') });
      await eventually(async () => roomOf('question:hint').length > 0);
      const hint = roomOf<{ revealedAt: number; mediaStartAt: number; video?: unknown }>(
        'question:hint',
      )[0];
      expect(hint.video).toEqual({ url: '/m/hint.mp4', gainDb: -6, durationMs: 30_000 });
      expect(hint.mediaStartAt).toBeGreaterThanOrEqual(hint.revealedAt);
      const m = await meta();
      expect(m.questionEndsAt).toBe(hint.mediaStartAt + 31_000);
      const before = Date.now();
      await engine.replayHint(pin, HOST);
      expect(
        roomOf<{ mediaStartAt: number }>('question:hint').at(-1)!.mediaStartAt,
      ).toBeGreaterThanOrEqual(before);
    });

    it('hidden, a hint’s sound waits; shown, it goes on; replayed, it starts again', async () => {
      const sounding = snapshotOf([
        question({
          hint: {
            text: '',
            audioMediaId: 'a'.repeat(26),
            audio: { url: '/m/hint.m4a', durationMs: 5_000, peaks: [], gainDb: 0 },
            holdMs: 6_000,
            afterS: 0,
            penaltyPct: 25,
          },
        }),
      ]);
      await startedAt(sounding, { p1: player('Ann') });
      await eventually(async () => roomOf('question:hint').length > 0);
      type Hint = { revealedAt: number; mediaStartAt: number; shown: boolean };
      const first = roomOf<Hint>('question:hint')[0];
      await engine.setHintShown(pin, HOST, false);
      await new Promise((r) => setTimeout(r, 40));
      await engine.setHintShown(pin, HOST, true);
      const resumed = roomOf<Hint>('question:hint').at(-1)!;
      // Its start moved by the time it was hidden; its reveal, the points' reference, did not.
      expect(resumed.shown).toBe(true);
      expect(resumed.mediaStartAt - first.mediaStartAt).toBeGreaterThanOrEqual(40);
      expect(resumed.revealedAt).toBe(first.revealedAt);
      const before = Date.now();
      await engine.replayHint(pin, HOST);
      const replayed = roomOf<Hint>('question:hint').at(-1)!;
      expect(replayed.mediaStartAt).toBeGreaterThanOrEqual(before);
      expect(replayed.revealedAt).toBe(first.revealedAt);
    });

    it('off, it waits; on late, it comes at once', async () => {
      const host = join();
      await seed(hinted(0), {}, { p1: player('Ann') });
      await engine.setHints(pin, HOST, false);
      await engine.start(pin, HOST);
      await past((await meta()).questionStartedAt);
      expect(roomOf('question:hint')).toHaveLength(0);
      expect(roomOf('game:hints')).toEqual([{ enabled: false }]);
      await engine.setHints(pin, HOST, true);
      await eventually(async () => roomOf('question:hint').length > 0);
      // A screen (re)attaching sees it, as the host left it on the projection.
      await engine.setHintShown(pin, HOST, false);
      await engine.sendStateTo(host as never, pin);
      expect(host.of<{ shown: boolean }>('question:hint').at(-1)).toMatchObject({ shown: false });
      expect(host.of('game:hints').at(-1)).toEqual({ enabled: true });
    });
  });

  describe('players leaving', () => {
    it('host:ban kicks the player’s sockets and reveals if they were the last one awaited', async () => {
      const bob = join('p2');
      const t0 = await startedAt(snapshotOf([question()]), {
        p1: player('Ann'),
        p2: player('Bob'),
      });
      await engine.submit(pin, 'p1', 0, await wrongOption(), t0 + 1);
      await engine.banPlayer(pin, HOST, 'p2', 5);

      expect(bob.of('kicked')).toEqual([{ minutes: 5 }]);
      expect(bob.leave).toHaveBeenCalledWith(pin);
      expect(roomOf('player:left')).toEqual([{ playerId: 'p2', playerCount: 1 }]);
      expect(roomOf('answer:count').at(-1)).toEqual({ answered: 1, total: 1 });
      expect(await state()).toBe('REVEAL');
      expect(await game.getScore(gameId, 'p2')).toBeNull();
    });

    it('host:ban of someone already gone does nothing', async () => {
      await seed(snapshotOf([question()]));
      await engine.banPlayer(pin, HOST, 'ghost', 5);
      expect(room).toHaveLength(0);
    });

    it('a disconnect completes the answers of those still connected', async () => {
      const t0 = await startedAt(snapshotOf([question()]), {
        p1: player('Ann'),
        p2: player('Bob'),
      });
      await engine.submit(pin, 'p1', 0, await wrongOption(), t0 + 1);
      await engine.handlePlayerDisconnect(pin, 'p2');
      expect(roomOf('player:left')).toEqual([{ playerId: 'p2', playerCount: 1 }]);
      expect(await state()).toBe('REVEAL');
    });
  });

  describe('chrono', () => {
    it('host:adjust-time moves the end, and reveals when nothing is left', async () => {
      await startedAt(snapshotOf([question()]), { p1: player('Ann') });
      const before = (await meta()).questionEndsAt;
      await engine.adjustTime(pin, HOST, 5);
      expect((await meta()).questionEndsAt).toBe(before + 5_000);
      expect(roomOf<{ endsAt: number }>('question:time').at(-1)?.endsAt).toBe(before + 5_000);

      await engine.adjustTime(pin, HOST, -60);
      expect(await state()).toBe('REVEAL');
      await expect(engine.adjustTime(pin, HOST, 5)).rejects.toThrow('session.timer_not_adjustable');
    });

    it('paused, the frozen remainder is adjusted instead, never below the floor', async () => {
      await startedAt(snapshotOf([question()]), { p1: player('Ann') });
      await engine.setPaused(pin, HOST, true);
      const frozen = (await meta()).pausedRemainingMs!;
      expect(frozen).toBeGreaterThan(19_000);

      await engine.adjustTime(pin, HOST, 10);
      expect((await meta()).pausedRemainingMs).toBe(frozen + 10_000);
      await engine.adjustTime(pin, HOST, -120);
      expect((await meta()).pausedRemainingMs).toBe(1_000);
      expect(roomOf<{ remainingMs: number }>('game:mode').at(-1)?.remainingMs).toBe(1_000);
      expect(await state()).toBe('ANSWERING');
    });

    it('keeps time added while the game resumes: the host’s clock commands run one after the other', async () => {
      await startedAt(snapshotOf([question()]), { p1: player('Ann') });
      await engine.setPaused(pin, HOST, true);
      const frozen = (await meta()).pausedRemainingMs!;
      // Sent back to back, as a quick "resume, +10 s": the second reads what the first wrote.
      await Promise.all([engine.setPaused(pin, HOST, false), engine.adjustTime(pin, HOST, 10)]);
      const m = await meta();
      expect(m.clockFrozen).toBe(false);
      expect(m.questionEndsAt - Date.now()).toBeGreaterThan(frozen + 9_000);
      // And two quick +1 add up.
      const before = m.questionEndsAt;
      await Promise.all([engine.adjustTime(pin, HOST, 1), engine.adjustTime(pin, HOST, 1)]);
      expect((await meta()).questionEndsAt).toBe(before + 2_000);
    });

    it('resuming thaws the chrono on the frozen remainder', async () => {
      await startedAt(snapshotOf([question()]), { p1: player('Ann') });
      await engine.setPaused(pin, HOST, true);
      await setGame({ pausedRemainingMs: 8000 }); // as if paused 8 s before the end
      const endsAt = Date.now() + 8_000;
      await engine.setPaused(pin, HOST, false);
      const m = await meta();
      expect(m.clockFrozen).toBe(false);
      const time = roomOf<{ startedAt: number; endsAt: number }>('question:time').at(-1)!;
      expect(time.endsAt).toBe(m.questionEndsAt);
      expect(Math.abs(m.questionEndsAt - endsAt)).toBeLessThan(500);
    });
  });

  describe('auto mode', () => {
    it('arms the next step on a reveal, and manual mode cancels it', async () => {
      await startedAt(snapshotOf([question(), question()]), { p1: player('Ann') });
      await engine.setMode(pin, HOST, 'auto');
      await engine.reveal(pin, HOST);
      const armed = await meta();
      expect(armed.autoNextAt).toBeGreaterThan(Date.now());
      expect(roomOf<{ autoNextAt?: number }>('game:mode').at(-1)?.autoNextAt).toBe(
        armed.autoNextAt,
      );

      await engine.setMode(pin, HOST, 'manual');
      expect(roomOf<{ autoNextAt?: number }>('game:mode').at(-1)?.autoNextAt).toBeUndefined();
    });

    it('moves on alone after the question’s own reveal delay', async () => {
      await startedAt(snapshotOf([question({ revealDelayS: 0.05 }), question()]), {
        p1: player('Ann'),
      });
      await engine.setMode(pin, HOST, 'auto');
      await engine.reveal(pin, HOST);
      await eventually(async () => (await meta()).state === 'LEADERBOARD');
    });

    it('a slide with a zero delay waits for the host even in auto mode', async () => {
      await seed(snapshotOf([question()], [slide(0, 0)]), { mode: 'auto' });
      await engine.start(pin, HOST);
      expect((await meta()).autoNextAt).toBe(0);
    });

    it('counts down on a slide as on a reveal', async () => {
      await seed(snapshotOf([question()], [slide(0, 5)]), { mode: 'auto' });
      await engine.start(pin, HOST);
      const armed = await meta();
      expect(armed.autoNextAt).toBeGreaterThan(Date.now());
      expect(roomOf<{ autoNextAt?: number }>('game:mode').at(-1)?.autoNextAt).toBe(
        armed.autoNextAt,
      );
    });

    it('paused on a slide, says the time that starts again, with no deadline', async () => {
      await seed(snapshotOf([question()], [slide(0, 5)]), { mode: 'auto' });
      await engine.start(pin, HOST);
      await engine.setPaused(pin, HOST, true);
      const paused = roomOf<{ autoNextAt?: number; autoNextMs?: number }>('game:mode').at(-1);
      expect(paused).toMatchObject({ paused: true, autoNextMs: 5_000 });
      expect(paused).not.toHaveProperty('autoNextAt');
    });

    it('leaves a slide after its own display time, else at the default pace', async () => {
      await seed(snapshotOf([question()], [slide(0), slide(0, 0.2)]), { mode: 'auto' });
      await engine.start(pin, HOST);
      expect((await meta()).autoNextMs).toBe(60_000); // GAME_AUTO_ADVANCE_MS

      await engine.next(pin, HOST);
      expect((await meta()).autoNextMs).toBe(200);
      await eventually(async () => (await meta()).state === 'ANSWERING');
    });

    it('holds a slide until what it plays is over, its display time shorter or not (#125)', async () => {
      const audio = { url: '/media/a.mp3', durationMs: 2_000, peaks: [], gainDb: 0 };
      const playing: SnapshotSlide = { ...slide(0, 0.1), audio, mediaHoldMs: 2_000 };
      await seed(snapshotOf([question()], [playing]), { mode: 'auto' });
      const before = Date.now();
      await engine.start(pin, HOST);
      // From now to the common start of its sound, then its length.
      const { autoNextMs, slideMediaStartAt } = await meta();
      expect(slideMediaStartAt).toBeGreaterThan(before);
      expect(autoNextMs).toBeGreaterThan(1_000);
    });

    it('paused in the middle of its sound, says what is left of it', async () => {
      const audio = { url: '/media/a.mp3', durationMs: 60_000, peaks: [], gainDb: 0 };
      const playing: SnapshotSlide = { ...slide(0, 10), audio, mediaHoldMs: 60_000 };
      await seed(snapshotOf([question()], [playing]), { mode: 'auto' });
      await engine.start(pin, HOST);
      // Forty seconds in.
      const { id, slideMediaStartAt } = await meta();
      await redis.hset(gameKeys.game(id), {
        slideMediaStartAt: String((slideMediaStartAt ?? 0) - 40_000),
      });
      await engine.setPaused(pin, HOST, true);
      const paused = roomOf<{ autoNextMs?: number }>('game:mode').at(-1)?.autoNextMs ?? 0;
      expect(paused).toBeGreaterThan(18_000);
      expect(paused).toBeLessThan(25_000);
      await engine.setPaused(pin, HOST, false);
      expect(Math.abs(((await meta()).autoNextMs ?? 0) - paused)).toBeLessThan(500);
    });

    it('tells a slide’s time before the slide, never drawn with the clock of the step left', async () => {
      await seed(snapshotOf([question()], [slide(0, 5)]), { mode: 'auto' });
      await engine.start(pin, HOST);
      const names = room.map(([event]) => event);
      const shown = names.indexOf('slide:show');
      const said = room
        .slice(0, shown)
        .filter(([event]) => event === 'game:mode')
        .at(-1)?.[1];
      expect(said).toMatchObject({ autoNextMs: 5_000 });
    });

    it('moves on alone from the standings too, at the default pace', async () => {
      process.env.GAME_AUTO_ADVANCE_MS = '50';
      await startedAt(snapshotOf([question(), question()]), { p1: player('Ann') });
      await engine.setMode(pin, HOST, 'auto');
      await engine.reveal(pin, HOST);
      await eventually(async () => {
        const m = await meta();
        return m.state === 'ANSWERING' && m.currentIndex === 1;
      });
    });
  });

  describe('what comes next: fetched ahead, waited for', () => {
    const audio = { url: '/media/a.mp3', durationMs: 2_000, peaks: [], gainDb: 0 };
    const pictured = (url: string) =>
      question({ media: { visual: { kind: 'image', url, alt: null }, audio: null } });
    const picturedSlide = (beforeQuestionIndex: number, url: string): SnapshotSlide => ({
      ...slide(beforeQuestionIndex),
      image: { url, alt: null },
    });

    type Step = { questionIndex: number; slideIndex?: number };
    /** The step `socket` was last told about by `event` (`media:preload`, `media:readiness`). */
    const lastStep = (socket: FakeSocket, event: string): Step | undefined => {
      const last = socket.of<Step>(event).at(-1);
      if (!last) return undefined;
      return last.slideIndex === undefined
        ? { questionIndex: last.questionIndex }
        : { questionIndex: last.questionIndex, slideIndex: last.slideIndex };
    };
    /** What a change of the room's sound makes `socket` fetch. */
    const afterSoundChange = async (socket: FakeSocket) => {
      socket.sent.length = 0;
      await engine.roomTargetChanged(pin);
      return lastStep(socket, 'media:preload');
    };

    it('in the lobby: the first step, the slide opening the quiz before its first question', async () => {
      await seed(snapshotOf([pictured('/q0')], [picturedSlide(0, '/s0')]));
      const screen = join();
      await engine.sendStateTo(screen, pin);
      expect(lastStep(screen, 'media:preload')).toEqual({ questionIndex: 0, slideIndex: 0 });
      expect(await afterSoundChange(screen)).toEqual({ questionIndex: 0, slideIndex: 0 });
    });

    it('on a slide: the next slide before the same question, else that question', async () => {
      await seed(
        snapshotOf([pictured('/q0'), pictured('/q1')], [slide(0), picturedSlide(0, '/s1')]),
      );
      const screen = join();
      await engine.start(pin, HOST);
      expect(lastStep(screen, 'media:preload')).toEqual({ questionIndex: 0, slideIndex: 1 });
      expect(lastStep(screen, 'media:readiness')).toEqual({ questionIndex: 0, slideIndex: 1 });
      const late = new FakeSocket();
      await engine.sendStateTo(late, pin);
      expect(lastStep(late, 'media:preload')).toEqual({ questionIndex: 0, slideIndex: 1 });
      expect(await afterSoundChange(screen)).toEqual({ questionIndex: 0, slideIndex: 1 });

      await engine.next(pin, HOST); // the second slide
      expect(lastStep(screen, 'media:preload')).toEqual({ questionIndex: 0 });
      expect(lastStep(screen, 'media:readiness')).toEqual({ questionIndex: 0 });
      expect(await afterSoundChange(screen)).toEqual({ questionIndex: 0 });
    });

    it('from a question to the standings: the first step of the next question', async () => {
      await seed(
        snapshotOf([question(), pictured('/q1'), pictured('/q2')], [picturedSlide(1, '/s0')]),
        {},
        { p1: player('Ann') },
      );
      const screen = join();
      await engine.start(pin, HOST);
      // Mid-question, a change of the room's sound already fetches what follows it.
      expect(await afterSoundChange(screen)).toEqual({ questionIndex: 1, slideIndex: 0 });

      await engine.reveal(pin, HOST);
      expect(lastStep(screen, 'media:preload')).toEqual({ questionIndex: 1, slideIndex: 0 });
      expect(lastStep(screen, 'media:readiness')).toEqual({ questionIndex: 1, slideIndex: 0 });
      expect(await afterSoundChange(screen)).toEqual({ questionIndex: 1, slideIndex: 0 });

      await engine.next(pin, HOST); // the quiz's standings
      expect(await afterSoundChange(screen)).toEqual({ questionIndex: 1, slideIndex: 0 });

      await engine.next(pin, HOST); // the slide
      await engine.next(pin, HOST); // question 1
      await engine.reveal(pin, HOST);
      expect(lastStep(screen, 'media:preload')).toEqual({ questionIndex: 2 });
      expect(lastStep(screen, 'media:readiness')).toEqual({ questionIndex: 2 });
    });

    it('waits for the devices that play a step, a question or a slide; a silent step starts at once', async () => {
      process.env.GAME_MEDIA_WAIT_S = '5';
      const sounding = question({ media: { visual: null, audio } });
      await seed(snapshotOf([sounding, question()], [{ ...slide(1), audio }]));
      const projection = new FakeSocket({ projection: true });
      sockets.push(projection);

      await engine.start(pin, HOST);
      expect(await position()).toEqual(['MEDIA_LOADING', -1, 0]);
      expect(roomOf<Step>('media:wait').at(-1)).toMatchObject({ questionIndex: 0 });
      expect(roomOf<Step>('media:wait').at(-1)?.slideIndex).toBeUndefined();
      await engine.next(pin, HOST); // the host starts anyway
      expect(await position()).toEqual(['ANSWERING', -1, 0]);

      await engine.reveal(pin, HOST);
      await engine.next(pin, HOST); // the quiz's standings
      await engine.next(pin, HOST);
      expect(await position()).toEqual(['MEDIA_LOADING', 0, 1]);
      expect(roomOf<Step>('media:wait').at(-1)).toMatchObject({ questionIndex: 1, slideIndex: 0 });
      await engine.markMediaReady(pin, projection, 1, 0); // the last device waited for
      await eventually(async () => (await state()) === 'SLIDE_SHOW');
      expect(await position()).toEqual(['SLIDE_SHOW', 0, 1]);

      await engine.next(pin, HOST); // a question without sound
      expect(await position()).toEqual(['ANSWERING', -1, 1]);
    });
  });

  describe('looking back', () => {
    /** Question 0 answered right and revealed, then the slide before question 1. */
    async function onSecondSlide() {
      const t0 = await startedAt(snapshotOf([question(), question()], [slide(1)]), {
        p1: player('Ann'),
      });
      await engine.submit(pin, 'p1', 0, await rightOption(), t0 + 1);
      await revealed();
      await engine.next(pin, HOST); // the quiz's standings
      await engine.next(pin, HOST);
    }

    it('is refused mid-question, and for a step not played yet', async () => {
      await startedAt(snapshotOf([question(), question()]), { p1: player('Ann') });
      await expect(engine.review(pin, HOST, { questionIndex: 0 })).rejects.toThrow(
        'session.review_unavailable',
      );
      await engine.reveal(pin, HOST);
      await expect(engine.review(pin, HOST, { questionIndex: 1 })).rejects.toThrow(
        'session.step_not_played',
      );
    });

    it('shows a played question again on every screen, host:next goes back live', async () => {
      await onSecondSlide();
      const ann = join('p1');
      await engine.review(pin, HOST, { questionIndex: 0 });

      expect((await meta()).reviewStep).toBe('q0');
      expect(ann.of<{ questionIndex: number }>('question:start')[0].questionIndex).toBe(0);
      const reveal = ann.of<{ yourResult: { correct: boolean } }>('question:reveal')[0];
      expect(reveal.yourResult.correct).toBe(true);
      expect(ann.of<{ nav: { review: boolean } }>('game:state')[0].nav.review).toBe(true);

      await engine.next(pin, HOST);
      const m = await meta();
      expect([m.reviewStep, m.state]).toEqual(['', 'SLIDE_SHOW']);
      expect(ann.of('slide:show')).toHaveLength(1); // the live slide, sent again
    });

    it('in a paused question: a played step shown, answers refused, the resume comes back', async () => {
      const t0 = await startedAt(snapshotOf([question(), question()]), { p1: player('Ann') });
      await engine.submit(pin, 'p1', 0, await rightOption(), t0 + 1);
      await revealed();
      while ((await meta()).state !== 'ANSWERING') await engine.next(pin, HOST);
      await expect(engine.review(pin, HOST, { questionIndex: 0 })).rejects.toThrow(
        'session.review_unavailable',
      );
      await engine.setPaused(pin, HOST, true);
      const ann = join('p1');
      await engine.review(pin, HOST, { questionIndex: 0 });
      expect((await meta()).reviewStep).toBe('q0');
      expect(ann.of('question:reveal')).toHaveLength(1);
      const now = (await meta()).questionStartedAt + 1;
      expect((await engine.submit(pin, 'p1', 1, 'x', now)).reason).toBe('closed');

      await engine.setPaused(pin, HOST, false);
      const m = await meta();
      expect([m.reviewStep, m.state, m.currentIndex, m.clockFrozen]).toEqual([
        '',
        'ANSWERING',
        1,
        false,
      ]);
      expect(ann.of<{ questionIndex: number }>('question:start').at(-1)?.questionIndex).toBe(1);
    });

    it('reviewing a slide shows it; reviewing the live step resumes', async () => {
      await onSecondSlide();
      await engine.next(pin, HOST); // question 1
      await engine.reveal(pin, HOST);
      const screen = join();
      await engine.review(pin, HOST, { slideIndex: 0 });
      expect(screen.of<{ slideIndex: number }>('slide:show')).toEqual([
        expect.objectContaining({ slideIndex: 0, questionIndex: 1 }),
      ]);

      await engine.review(pin, HOST, { questionIndex: 1 });
      expect((await meta()).reviewStep).toBe('');
    });
  });

  describe('state sent to a (re)attached screen', () => {
    it('at a reveal: the question first, then the personal result and the leaderboard', async () => {
      const t0 = await startedAt(snapshotOf([question()]), { p1: player('Ann') });
      await engine.submit(pin, 'p1', 0, await wrongOption(), t0 + 1);
      await revealed();
      const back = new FakeSocket({ playerId: 'p1' });
      await engine.sendStateTo(back, pin);

      const events = back.sent.map(([e]) => e);
      expect(events.slice(0, 2)).toEqual(['notice', 'room:info']);
      expect(events.slice(-3)).toEqual(['question:start', 'question:reveal', 'leaderboard']);
      expect(back.of<{ yourResult: object }>('question:reveal')[0].yourResult).toMatchObject({
        correct: false,
        rank: 1,
      });
    });

    it('mid-question: the question with its timing and the answer count', async () => {
      await startedAt(snapshotOf([question()]), { p1: player('Ann') });
      const screen = new FakeSocket();
      await engine.sendStateTo(screen, pin);
      expect(screen.of('game:media')).toHaveLength(1);
      expect(screen.of('answer:count')).toEqual([{ answered: 0, total: 1 }]);
      const m = await meta();
      expect(screen.of<{ endsAt: number }>('question:start')[0].endsAt).toBe(m.questionEndsAt);
    });

    it('on a slide, at the podium, while looking back, and during a wait for media', async () => {
      await seed(snapshotOf([question()], [slide(0)]));
      await engine.start(pin, HOST);
      const onSlide = new FakeSocket();
      await engine.sendStateTo(onSlide, pin);
      expect(onSlide.of('slide:show')).toHaveLength(1);

      await setGame({ state: 'PODIUM' });
      const atPodium = new FakeSocket({ playerId: 'p1' });
      await engine.sendStateTo(atPodium, pin);
      expect(atPodium.of('game:podium')).toHaveLength(1);
      expect(atPodium.of('leaderboard')).toHaveLength(1);

      await setGame({ reviewStep: 's0' });
      const reviewing = new FakeSocket();
      await engine.sendStateTo(reviewing, pin);
      expect(reviewing.of('slide:show')).toHaveLength(1);
      expect(reviewing.of('game:podium')).toHaveLength(0);

      await setGame({
        state: 'MEDIA_LOADING',
        reviewStep: '',
        slideIndex: -1,
        mediaWaitUntil: 12345,
      });
      const waiting = new FakeSocket();
      await engine.sendStateTo(waiting, pin);
      expect(waiting.of('media:wait')).toEqual([{ questionIndex: 0, until: 12345 }]);
    });

    it('in the lobby: whether this participant already said they are ready', async () => {
      await seed(snapshotOf([question()]), {}, { p1: player('Ann') });
      await engine.setReady(pin, 'p1', true);
      const back = new FakeSocket({ playerId: 'p1' });
      await engine.sendStateTo(back, pin);
      expect(back.of('lobby:you')).toEqual([{ ready: true }]);
    });
  });

  describe('host away', () => {
    it('back on a slide: the slide is sent again', async () => {
      await seed(snapshotOf([question()], [slide(0)]), {
        state: 'HOST_DISCONNECTED',
        prevState: 'SLIDE_SHOW',
        currentIndex: 0,
        slideIndex: 0,
      });
      await engine.onHostAttached(pin);
      expect(await state()).toBe('SLIDE_SHOW');
      expect(roomOf('slide:show')).toHaveLength(1);
    });

    it('back mid-question: the chrono thaws and the question is sent again', async () => {
      await startedAt(snapshotOf([question()]), { p1: player('Ann') });
      const endsAt = Date.now() + 8_000;
      await setGame({
        state: 'HOST_DISCONNECTED',
        prevState: 'ANSWERING',
        clockFrozen: true,
        pausedRemainingMs: 8000,
      });
      room.length = 0;
      await engine.onHostAttached(pin);
      const m = await meta();
      expect([m.state, m.clockFrozen]).toEqual(['ANSWERING', false]);
      expect(Math.abs(m.questionEndsAt - endsAt)).toBeLessThan(500);
      expect(roomOf('question:start')).toHaveLength(1);
    });
  });

  describe('end', () => {
    it('ends even when the quiz was deleted meanwhile, and says so', async () => {
      await seed(snapshotOf([question()]));
      archive.archive.mockRejectedValueOnce(Object.assign(new Error('fk'), { code: 'P2003' }));
      await engine.end(pin, HOST, true);
      expect(await state()).toBe('ENDED');
      expect(roomOf('error')).toEqual([{ code: 'session.archive_quiz_gone' }]);
      expect(roomOf('game:ended')).toEqual([{ feedbackEnabled: true, quizId: 'quiz-1' }]);
    });

    it('keeps the game when the archive fails otherwise, so the host can retry', async () => {
      await seed(snapshotOf([question()]));
      archive.archive.mockRejectedValueOnce(new Error('db down'));
      await expect(engine.end(pin, HOST, true)).rejects.toThrow('db down');
      expect(await state()).toBe('LOBBY');
    });

    it.each([
      ['with a question still to come', { state: 'ANSWERING', currentIndex: 0 }, true],
      ['on its last question', { state: 'REVEAL', currentIndex: 1 }, false],
      ['on its podium', { state: 'PODIUM', currentIndex: 1 }, false],
    ])('archives a quiz closed %s: interrupted or not', async (_when, at, interrupted) => {
      await seed(snapshotOf([question(), question()]), at as Partial<GameMeta>);
      await engine.end(pin, HOST, true);
      expect(archive.archive.mock.calls[0][2]).toEqual({ interrupted });
    });

    it('ends once: a second host:end neither archives nor broadcasts again', async () => {
      await seed(snapshotOf([question()]));
      await engine.end(pin, HOST, true);
      await engine.end(pin, HOST, true);
      expect(archive.archive).toHaveBeenCalledTimes(1);
      expect(roomOf('game:ended')).toHaveLength(1);
    });
  });

  describe('next quiz in the room', () => {
    const nextQuiz = () => snapshotOf([question({ prompt: 'Next ?' })]);

    it('stopped mid-quiz without archive: back to a lobby with no quiz, the players at 0', async () => {
      const t0 = await startedAt(snapshotOf([question()]), { p1: player('Ann') });
      await engine.submit(pin, 'p1', 0, await rightOption(), t0 + 1);
      const previous = gameId;

      await engine.backToLobby(pin, HOST);
      const m = await meta();
      gameId = m.id; // cleaned up with the rest
      await redis.del(...(await redis.keys(`*${previous}*`)));
      expect(m.id).not.toBe(previous);
      expect([m.state, m.quizId, m.totalQuestions]).toEqual(['LOBBY', '', 0]);
      expect(await game.getScore(m.id, 'p1')).toEqual({
        score: 0,
        streak: 0,
        answerTimeSavedMs: 0,
      });
      expect(archive.archive).not.toHaveBeenCalled();
      expect((await game.standings(pin)).quizzesPlayed).toBe(0); // nothing of it kept
      // Nothing to start until a quiz is picked; the next quiz is picked there only.
      await expect(engine.start(pin, HOST)).rejects.toThrow('session.quiz_required');
    });

    it('picks the next quiz in the lobby only', async () => {
      await startedAt(snapshotOf([question()]), { p1: player('Ann') });
      jest.spyOn(game, 'snapshotFor').mockResolvedValue(nextQuiz());
      await expect(engine.nextQuiz(pin, HOST, 'quiz-2')).rejects.toThrow(
        'session.next_quiz_from_lobby',
      );
    });

    it('keeps the quiz as it was when archiving it fails', async () => {
      await startedAt(snapshotOf([question()]), { p1: player('Ann') });
      jest.spyOn(game, 'snapshotFor').mockResolvedValue(nextQuiz());
      archive.archive.mockRejectedValueOnce(new Error('db down'));
      await expect(engine.backToLobby(pin, HOST, true)).rejects.toThrow('db down');
      const m = await meta();
      expect([m.id, m.state]).toEqual([gameId, 'ANSWERING']);
    });

    it('from a podium, the quiz picked in the lobby starts on its own; everyone ready starts it (#198)', async () => {
      const ann = join('p1');
      await seed(
        snapshotOf([question()]),
        { state: 'PODIUM', currentIndex: 0 },
        {
          p1: player('Ann'),
        },
      );
      jest.spyOn(game, 'snapshotFor').mockResolvedValue(nextQuiz());
      const previous = gameId;
      await engine.backToLobby(pin, HOST);
      const empty = (await meta()).id;
      expect((await meta()).lobbyStartAt).toBe(0); // no quiz yet: no countdown
      await engine.nextQuiz(pin, HOST, 'quiz-2');
      const m = await meta();
      gameId = m.id;
      await redis.del(...(await redis.keys(`*${previous}*`)), ...(await redis.keys(`*${empty}*`)));
      expect(m.lobbyStartAt).toBeGreaterThan(Date.now());
      expect(ann.of<{ startAt: number | null }>('lobby:countdown').at(-1)!.startAt).toBe(
        m.lobbyStartAt,
      );
      await engine.setReady(pin, 'p1', true);
      expect(await state()).toBe('ANSWERING');
      expect((await meta()).lobbyStartAt).toBe(0);
    });

    it('a start that finds the host gone leaves Start free for their return', async () => {
      await seed(snapshotOf([question()]), { state: 'HOST_DISCONNECTED', prevState: 'LOBBY' });
      // What the countdown or the last Ready! runs, the host lost meanwhile.
      const internal = engine as unknown as {
        startQuiz(ref: { pin: string; id: GameId }, counting: boolean): Promise<void>;
      };
      await internal.startQuiz({ pin, id: gameId }, true);
      expect(await redis.exists(gameKeys.advanceLock(gameId, 'start'))).toBe(0);
      await engine.onHostAttached(pin);
      await engine.start(pin, HOST);
      expect(await state()).toBe('ANSWERING');
    });

    it('the host can stop the countdown; the quiz then waits for Start (#198)', async () => {
      await seed(
        snapshotOf([question()]),
        { lobbyStartAt: Date.now() + 30_000 },
        {
          p1: player('Ann'),
        },
      );
      await engine.stopLobbyCountdown(pin, HOST);
      expect((await meta()).lobbyStartAt).toBe(0);
      await engine.setReady(pin, 'p1', true);
      expect(await state()).toBe('LOBBY');
    });

    it("the room's language for the audience's screens, else the quiz's (#209)", async () => {
      const screen = join();
      await seed(snapshotOf([question()]));
      await engine.sendStateTo(screen, pin);
      expect(screen.of<{ language: string }>('game:media').at(-1)!.language).toBe('en');
      await engine.setOptions(pin, HOST, { audienceLanguage: 'tr' });
      expect(roomOf<{ language: string; roomLanguage: string }>('game:media').at(-1)).toMatchObject(
        {
          language: 'tr',
          roomLanguage: 'tr',
        },
      );
      await engine.setOptions(pin, HOST, { audienceLanguage: 'not a tag!' }); // ignored
      expect((await game.getRoom(pin))!.audienceLanguage).toBe('tr');
    });

    it('the presence ticked ahead on the join form: told to all, during a quiz too', async () => {
      await seed(snapshotOf([question()]));
      await engine.start(pin, HOST);
      await engine.setOptions(pin, HOST, { defaultPresence: 'remote' });
      expect((await game.getRoom(pin))!.defaultPresence).toBe('remote');
      expect(roomOf<{ defaultPresence: string }>('notice').at(-1)!.defaultPresence).toBe('remote');
      await engine.setOptions(pin, HOST, { defaultPresence: 'moon' as never }); // ignored
      expect((await game.getRoom(pin))!.defaultPresence).toBe('remote');
      await setGame({ state: 'ENDED' });
      await expect(engine.setOptions(pin, HOST, { defaultPresence: 'room' })).rejects.toThrow(
        'session.ended',
      );
    });

    it("the audience's language changes during a quiz too, never in an ended room", async () => {
      await seed(snapshotOf([question()]));
      await engine.start(pin, HOST);
      await engine.setOptions(pin, HOST, { audienceLanguage: 'de' });
      expect((await game.getRoom(pin))!.audienceLanguage).toBe('de');
      expect(roomOf<{ language: string }>('game:media').at(-1)!.language).toBe('de');
      await setGame({ state: 'ENDED' });
      await expect(engine.setOptions(pin, HOST, { audienceLanguage: 'tr' })).rejects.toThrow(
        'session.ended',
      );
    });

    it('is refused once the room has ended', async () => {
      await seed(snapshotOf([question()]), { state: 'ENDED' });
      await expect(engine.nextQuiz(pin, HOST, 'quiz-2')).rejects.toThrow(
        'session.next_quiz_unavailable',
      );
    });
  });

  /**
   * What keeps every device of a room in step: one server clock, the same
   * common content for everyone, a screen arriving late told exactly what the
   * others were, stale timers doing nothing, and a fixed order of events.
   */
  describe('sync between devices', () => {
    const audio = { url: '/media/a.mp3', durationMs: 2_000, peaks: [], gainDb: 0 };
    const withSound = (over: Partial<SnapshotQuestion> = {}) =>
      question({ media: { visual: null, audio }, ...over });

    type Timing = { startedAt: number; endsAt: number; mediaStartAt?: number };
    const timingOf = ({ startedAt, endsAt, mediaStartAt }: Timing): Timing => ({
      startedAt,
      endsAt,
      mediaStartAt,
    });

    /** A screen (re)attaching now, and what it is sent. */
    async function reattach(playerId?: string): Promise<FakeSocket> {
      const socket = new FakeSocket(playerId ? { playerId } : {});
      await engine.sendStateTo(socket, pin);
      return socket;
    }

    /** The reveal a socket got, without its own result: what every device shares. */
    const commonReveal = (socket: FakeSocket) => {
      const reveal = { ...socket.of<{ yourResult?: object }>('question:reveal')[0] };
      delete reveal.yourResult;
      return reveal;
    };

    /** The event names sent to the room, then to `socket`, since `from` / `fromSocket`. */
    const roomNames = (from = 0) => room.slice(from).map(([e]) => e);
    const socketNames = (socket: FakeSocket, from = 0) =>
      socket.sent
        .slice(from)
        .map(([e]) => e)
        .filter((e) => e !== 'media:preload'); // what to fetch next is per device

    describe('a screen arriving late gets the clock the room has', () => {
      it('mid-question, with the common start of the sound', async () => {
        await startedAt(snapshotOf([withSound()]), { p1: player('Ann') });
        const live = roomOf<Timing>('question:start')[0];
        expect(live.mediaStartAt).toBeDefined();
        const late = await reattach('p1');
        expect(timingOf(late.of<Timing>('question:start')[0])).toEqual(timingOf(live));
      });

      it('after a pause and its resume', async () => {
        await startedAt(snapshotOf([withSound()]), { p1: player('Ann') });
        await engine.setPaused(pin, HOST, true);
        await new Promise((r) => setTimeout(r, 30));
        await engine.setPaused(pin, HOST, false);
        const live = roomOf<Timing>('question:time').at(-1)!;
        const late = await reattach();
        expect(timingOf(late.of<Timing>('question:start')[0])).toEqual(timingOf(live));
      });

      it('after the host moved the end', async () => {
        await startedAt(snapshotOf([withSound()]), { p1: player('Ann') });
        await engine.adjustTime(pin, HOST, 7);
        const live = roomOf<Timing>('question:time').at(-1)!;
        const late = await reattach();
        expect(timingOf(late.of<Timing>('question:start')[0])).toEqual(timingOf(live));
      });

      it('while paused: the frozen remainder, whenever the screen arrives', async () => {
        await startedAt(snapshotOf([question()]), { p1: player('Ann') });
        await engine.setPaused(pin, HOST, true);
        const { remainingMs } = roomOf<{ remainingMs: number }>('game:mode').at(-1)!;
        for (const wait of [0, 60]) {
          await new Promise((r) => setTimeout(r, wait));
          // The end is the remainder from the moment the screen attached: bracketed by
          // the clock before and after, so a slow run never fails it.
          const before = Date.now();
          const shown = (await reattach()).of<Timing>('question:start')[0];
          const after = Date.now();
          expect(shown.endsAt - remainingMs).toBeGreaterThanOrEqual(before);
          expect(shown.endsAt - remainingMs).toBeLessThanOrEqual(after);
        }
      });

      it('on a slide that plays, its start moved by a pause like everyone’s', async () => {
        const sounding = { ...slide(0), audio };
        await seed(snapshotOf([question()], [sounding]));
        await engine.start(pin, HOST);
        const first = roomOf<{ mediaStartAt: number }>('slide:show')[0].mediaStartAt;
        expect(first).toBeGreaterThan(0);
        await engine.setPaused(pin, HOST, true);
        await new Promise((r) => setTimeout(r, 50));
        await engine.setPaused(pin, HOST, false);

        const live = roomOf<{ mediaStartAt: number }>('slide:show').at(-1)!.mediaStartAt;
        expect(live - first).toBeGreaterThanOrEqual(50);
        const late = await reattach();
        expect(late.of<{ mediaStartAt: number }>('slide:show')[0].mediaStartAt).toBe(live);
      });

      it('at a reveal: the same common result and leaderboard', async () => {
        const [ann, screen] = [join('p1'), join()];
        const t0 = await startedAt(snapshotOf([question()]), {
          p1: player('Ann'),
          p2: player('Bob'),
        });
        await engine.submit(pin, 'p1', 0, await rightOption(), t0 + 1);
        await engine.reveal(pin, HOST);

        const late = await reattach('p2');
        expect(commonReveal(late)).toEqual(commonReveal(ann));
        expect(late.of<{ top: object }>('leaderboard')[0].top).toEqual(
          screen.of<{ top: object }>('leaderboard')[0].top,
        );
      });
    });

    it('every device gets the same common content, only its own line differs', async () => {
      const devices = [join('p1'), join('p2'), join()];
      const t0 = await startedAt(snapshotOf([question()]), {
        p1: player('Ann'),
        p2: player('Bob'),
      });
      await engine.submit(pin, 'p1', 0, await rightOption(), t0 + 1);
      await engine.submit(pin, 'p2', 0, await wrongOption(), t0 + 1);
      await revealed();
      await engine.next(pin, HOST); // podium

      const reveals = devices.map(commonReveal);
      expect(reveals[1]).toEqual(reveals[0]);
      expect(reveals[2]).toEqual(reveals[0]);
      const podiums = devices.map((d) => d.of<{ podium: object }>('game:podium')[0].podium);
      expect(podiums[1]).toEqual(podiums[0]);
      expect(podiums[2]).toEqual(podiums[0]);
      // Each player's own line, and none for the screen.
      const yous = devices.map((d) => d.of<{ you?: { rank: number } }>('game:podium')[0].you);
      expect(yous.map((y) => y?.rank)).toEqual([1, 2, undefined]);
    });

    describe('a timer of a step left behind does nothing', () => {
      it('the end of the question before does not reveal the one after', async () => {
        await startedAt(snapshotOf([question({ timeLimitS: 0.5 }), question()]), {
          p1: player('Ann'),
        });
        const firstEnd = (await meta()).questionEndsAt + GRACE_MS;
        await engine.reveal(pin, HOST);
        await engine.next(pin, HOST); // the quiz's standings
        await engine.next(pin, HOST);
        await past(firstEnd);
        const m = await meta();
        expect([m.state, m.currentIndex]).toEqual(['ANSWERING', 1]);
      });

      it('a reveal fired for another question, or another game of the room, is ignored', async () => {
        // What a stale timer calls; the single timer per room and the reveal lock
        // usually stop it first, this is the last guard.
        await startedAt(snapshotOf([question(), question()]), { p1: player('Ann') });
        const otherGame = randomBytes(16).toString('hex') as GameId;
        const from = room.length;
        await engine.advanceToReveal(pin, 1, 'timer', gameId);
        await engine.advanceToReveal(pin, 0, 'timer', otherGame);
        expect(await state()).toBe('ANSWERING');
        expect(roomNames(from)).toEqual([]); // no device was told anything
        await engine.advanceToReveal(pin, 0, 'timer', gameId);
        expect(await state()).toBe('REVEAL');
      });

      it('the auto pace of a slide does not move on from the question after it', async () => {
        await seed(snapshotOf([question()], [slide(0, 0.6)]), { mode: 'auto' });
        await engine.start(pin, HOST);
        const autoAt = (await meta()).autoNextAt!;
        expect(autoAt).toBeGreaterThan(Date.now());
        await engine.next(pin, HOST); // the host is faster than the slide's timer
        await past(autoAt);
        const m = await meta();
        expect([m.state, m.currentIndex]).toEqual(['ANSWERING', 0]);
      });

      it('the auto pace of a reveal does not skip the question after it', async () => {
        await startedAt(snapshotOf([question({ revealDelayS: 0.6 }), question(), question()]), {
          p1: player('Ann'),
        });
        await engine.setMode(pin, HOST, 'auto');
        await engine.reveal(pin, HOST);
        const autoAt = (await meta()).autoNextAt!;
        expect(autoAt).toBeGreaterThan(Date.now());
        await engine.next(pin, HOST); // the host moves on before the auto pace
        await past(autoAt);
        const m = await meta();
        expect([m.state, m.currentIndex]).toEqual(['LEADERBOARD', 0]);
      });
    });

    describe('the order of events on each transition', () => {
      it('a question starts: its state, the question, then the pace', async () => {
        await seed(snapshotOf([question()]), {}, { p1: player('Ann') });
        await engine.start(pin, HOST);
        expect(roomNames()).toEqual(['game:state', 'question:start', 'game:mode']);
      });

      it('a reveal: its state, each device its result then the leaderboard, then the pace', async () => {
        const ann = join('p1');
        await startedAt(snapshotOf([question(), question()]), { p1: player('Ann') });
        const [atRoom, atAnn] = [room.length, ann.sent.length];
        await engine.reveal(pin, HOST);
        expect(roomNames(atRoom)).toEqual(['game:state', 'game:mode']);
        expect(socketNames(ann, atAnn)).toEqual(['question:reveal', 'leaderboard']);
      });

      it('a slide: the pace, its state, then the slide', async () => {
        await seed(snapshotOf([question()], [slide(0)]));
        await engine.start(pin, HOST);
        expect(roomNames()).toEqual(['game:mode', 'game:state', 'slide:show']);
      });

      it('the podium: its state, then each device its podium, leaderboard and standings', async () => {
        const ann = join('p1');
        await startedAt(snapshotOf([question()]), { p1: player('Ann') });
        await engine.reveal(pin, HOST);
        const [atRoom, atAnn] = [room.length, ann.sent.length];
        await engine.next(pin, HOST);
        expect(roomNames(atRoom)).toEqual(['game:state']);
        expect(socketNames(ann, atAnn)).toEqual(['game:podium', 'leaderboard', 'room:standings']);
      });

      it('a pause and its resume: the pace, then the new clock before the pace', async () => {
        await startedAt(snapshotOf([question()]), { p1: player('Ann') });
        const from = room.length;
        await engine.setPaused(pin, HOST, true);
        await engine.setPaused(pin, HOST, false);
        expect(roomNames(from)).toEqual(['game:mode', 'question:time', 'game:mode']);
      });
    });
  });

  /** Bugs found by the audit (docs/dev/audit-2026-09.md), each reproduced before its fix. */
  describe('the readiness (performance roadmap 3.3)', () => {
    it('a lobby getting ready at once gets one count per window, the last one always', async () => {
      const ann = join('p1');
      const console = join();
      const players = Object.fromEntries(
        ['p1', 'p2', 'p3', 'p4'].map((id, i) => [id, player(`P${i}`)]),
      );
      await seed(snapshotOf([question()]), {}, players);
      const counts = () => ann.of<{ ready: number; total: number }>('lobby:count');
      const before = counts().length;
      // All four within one window whatever the machine's speed: the clock held still.
      const now = Date.now();
      const clock = jest.spyOn(Date, 'now').mockReturnValue(now);
      try {
        for (const id of ['p1', 'p2', 'p3', 'p4']) await engine.setReady(pin, id, true);
      } finally {
        clock.mockRestore();
      }
      // One at most at once (the first, in a quiet moment), then the rest together.
      expect(counts().length - before).toBeLessThanOrEqual(1);
      await eventually(async () => counts().at(-1)?.ready === 4);
      expect(counts().length - before).toBeLessThanOrEqual(2);
      expect(counts().at(-1)).toEqual({ ready: 4, total: 4 });
      expect(console.of('media:readiness').at(-1)).toMatchObject({ ready: 4, total: 4 });
    });

    it('the participants hear how many are here in a quiz without media too', async () => {
      const ann = join('p1');
      const console = join();
      await startedAt(snapshotOf([question()]), { p1: player('Ann'), p2: player('Bob') });
      await engine.handlePlayerDisconnect(pin, 'p2');
      await eventually(async () => ann.of<{ total: number }>('lobby:count').at(-1)?.total === 1);
      expect(ann.of('lobby:count').at(-1)).toEqual({ ready: 0, total: 1 });
      expect(console.of('lobby:count')).toEqual([]);
    });

    it('a player thrown out leaves the count', async () => {
      const ann = join('p1');
      await seed(snapshotOf([question()]), {}, { p1: player('Ann'), p2: player('Bob') });
      await engine.banPlayer(pin, HOST, 'p2', 5);
      await eventually(async () => ann.of<{ total: number }>('lobby:count').at(-1)?.total === 1);
      expect(ann.of('lobby:count').at(-1)).toEqual({ ready: 0, total: 1 });
    });

    it('a lobby count still waiting when the game starts never goes out after it', async () => {
      const ann = join('p1');
      const console = join();
      // A slide first, then a question with a sound: the console hears its readiness on the slide.
      const audio = { url: '/media/a.mp3', durationMs: 2_000, peaks: [], gainDb: 0 };
      const sounding = question({ media: { visual: null, audio } });
      await seed(snapshotOf([sounding], [slide(0)]), {}, { p1: player('Ann') });
      const now = Date.now();
      const clock = jest.spyOn(Date, 'now').mockReturnValue(now);
      try {
        await engine.setReady(pin, 'p1', true);
        await engine.setReady(pin, 'p1', false); // waits for the end of the window
        await engine.start(pin, HOST);
      } finally {
        clock.mockRestore();
      }
      // The start sent its own, in place of the one waiting: nothing more at the window's end.
      const heard = () => [console.of('media:readiness').length, ann.of('lobby:count').length];
      expect(console.of<{ lobby?: boolean }>('media:readiness').at(-1)?.lobby).toBeUndefined();
      const atStart = heard();
      await past(Date.now() + READINESS_EVERY_MS);
      expect(heard()).toEqual(atStart);
    });
  });

  describe('the answer count (performance roadmap 3.0)', () => {
    it('answers pouring in go out as one count, the last one always, before the reveal', async () => {
      const players = Object.fromEntries(
        ['p1', 'p2', 'p3', 'p4'].map((id, i) => [id, player(`P${i}`)]),
      );
      const t0 = await startedAt(snapshotOf([question()]), players);
      const counts = () => roomOf<{ answered: number; total: number }>('answer:count');
      const before = counts().length;
      // The three within one window whatever the machine's speed: the clock held still
      // while they come in (a busy run took over the window between two of them).
      const now = Date.now();
      const clock = jest.spyOn(Date, 'now').mockReturnValue(now);
      try {
        await engine.submit(pin, 'p1', 0, await wrongOption(), t0 + 1);
        await engine.submit(pin, 'p2', 0, await wrongOption(), t0 + 1);
        await engine.submit(pin, 'p3', 0, await wrongOption(), t0 + 1);
      } finally {
        clock.mockRestore();
      }
      // The first at once; the two that follow within the window, together at its end.
      expect(counts().slice(before)).toEqual([{ answered: 1, total: 4 }]);
      await eventually(async () => counts().length === before + 2);
      expect(counts().at(-1)).toEqual({ answered: 3, total: 4 });
      // The last one in: everyone answered, its count goes out, then the reveal.
      await engine.submit(pin, 'p4', 0, await wrongOption(), t0 + 1);
      await revealed();
      const reveal = room.findIndex(
        ([e, p]) => e === 'game:state' && (p as { state: string }).state === 'REVEAL',
      );
      const sent = room.slice(0, reveal).filter(([e]) => e === 'answer:count');
      expect(sent.at(-1)?.[1]).toEqual({ answered: 4, total: 4 });
    });

    it('the host revealing early still sends the count that was waiting', async () => {
      const players = Object.fromEntries(['p1', 'p2', 'p3'].map((id, i) => [id, player(`P${i}`)]));
      const t0 = await startedAt(snapshotOf([question()]), players);
      await engine.submit(pin, 'p1', 0, await wrongOption(), t0 + 1);
      await engine.submit(pin, 'p2', 0, await wrongOption(), t0 + 1);
      await engine.reveal(pin, HOST);
      await revealed();
      // Before the reveal, or just after when the window ended as the host clicked.
      await eventually(
        async () => roomOf<{ answered: number }>('answer:count').at(-1)?.answered === 2,
      );
    });
  });

  describe('audit fixes', () => {
    it('a screen reattaching while closest points are settled never sees them unsettled', async () => {
      const q = question({
        type: QuestionType.Numeric,
        scoring: 'closest',
        numericValue: 10,
        numericTolerance: 0,
        options: [],
      });
      const t0 = await startedAt(snapshotOf([q, question()]), { p1: player('Ann') });
      await engine.submit(pin, 'p1', 0, 10, t0 + 1);
      // Hold the settlement on its first score read, and reattach a screen meanwhile.
      let release!: () => void;
      const gate = new Promise<void>((r) => (release = r));
      const getScore = game.getScore.bind(game);
      jest.spyOn(game, 'getScore').mockImplementationOnce(async (...args) => {
        await gate;
        return getScore(...args);
      });
      const revealing = engine.reveal(pin, HOST);
      await new Promise((r) => setTimeout(r, 30));
      const back = new FakeSocket({ playerId: 'p1' });
      await engine.sendStateTo(back, pin);
      release();
      await revealing;

      const seen = back.of<{ yourResult?: { points: number } }>('question:reveal');
      // Either still answering (the reveal reaches it with the room), or settled.
      for (const reveal of seen) expect(reveal.yourResult?.points).toBe(1000);
    });

    it('refuses an answer once the reveal has started, so the reveal counts every answer it shows', async () => {
      const t0 = await startedAt(snapshotOf([question()]), {
        p1: player('Ann'),
        p2: player('Bob'),
      });
      // The reveal took its lock and has not written its state yet.
      await redis.set(gameKeys.revealLock(gameId, 0), '1');
      const ack = await engine.submit(pin, 'p1', 0, await rightOption(), t0 + 1);
      expect(ack).toMatchObject({ accepted: false, reason: 'closed' });
      expect(await redis.hlen(gameKeys.answers(gameId, 0))).toBe(0);
    });

    it('a player still connected on another socket is not marked gone when an old one drops', async () => {
      await startedAt(snapshotOf([question()]), { p1: player('Ann'), p2: player('Bob') });
      join('p1'); // the player's new socket, after a network switch
      await engine.handlePlayerDisconnect(pin, 'p1'); // the old one times out
      const record = JSON.parse((await redis.hget(gameKeys.players(pin), 'p1'))!) as PlayerRecord;
      expect(record.connected).toBe(true);
      expect(roomOf('player:left')).toHaveLength(0);
    });

    it('an unknown game is not found (404), not a bad request (audit G7)', async () => {
      await expect(engine.requireHost(pin, HOST)).rejects.toBeInstanceOf(NotFoundException);
      await seed(snapshotOf([question()]));
      await expect(engine.requireHost(pin, 'someone-else')).rejects.toThrow('host.forbidden');
      await expect(engine.requireHost(pin, HOST)).resolves.toMatchObject({ hostUserId: HOST });
    });

    it('refuses a ban or a time adjustment that is not a number, changing nothing', async () => {
      await startedAt(snapshotOf([question()]), { p1: player('Ann') });
      const before = await meta();
      await expect(engine.banPlayer(pin, HOST, 'p1', 'ten' as unknown as number)).rejects.toThrow(
        'validation',
      );
      expect(await redis.hexists(gameKeys.players(pin), 'p1')).toBe(1);
      await expect(engine.adjustTime(pin, HOST, Number.NaN)).rejects.toThrow('validation');
      expect((await meta()).questionEndsAt).toBe(before.questionEndsAt);
    });
  });
});
