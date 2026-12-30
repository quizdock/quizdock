import type { Socket } from 'socket.io-client';
import type { SessionNotice } from '@quiz-dock/contracts';
import { RedisService } from '../../src/redis/redis.service';
import { SAMPLES_SUBJECT } from '../../src/quizzes/quiz-access';
import { SOLO_STARTS_MAX } from '../../src/game/solo-starts';
import { type GameContext, nextEvent, settle, stateEvent } from '../game-harness';

type QuestionStart = {
  startedAt: number;
  interaction: { choices: Array<{ id: string; text: string }> };
};
type SoloStarted = { pin: string; sessionToken: string; playerId: string; nickname: string };

/**
 * A solo game (SPECIFICATIONS-SOLO): the host plays alone from one socket, the game
 * runs on its own, ends at the podium and keeps nothing; the device stands for the host.
 */
export function soloTests(ctx: GameContext): void {
  const connect = (auth?: Record<string, string>): Socket => ctx.h.connect(auth);

  // All from one address, whose starts are counted.
  beforeEach(async () => {
    const redis = ctx.h.app.get(RedisService);
    for (const key of await redis.scanKeys('solo-starts:*')) await redis.del(key);
  });

  /** Opens a solo game of the main quiz; resolves with its ack and its first question. */
  async function startSolo(host: Socket) {
    const first = nextEvent<QuestionStart>(host, 'question:start');
    const res = (await host.emitWithAck('solo:start', { quizId: ctx.quizId })) as SoloStarted;
    return { res, q: await first };
  }

  it('starts at once, closed to anyone else, and says it is a solo game that keeps nothing', async () => {
    const host = ctx.h.connectHost();
    const { res } = await startSolo(host);
    expect(res.pin).toMatch(/^\d{6}$/);
    expect(res.sessionToken).toBeTruthy();

    const other = connect();
    expect(
      await other.emitWithAck('player:join', { pin: res.pin, nickname: 'Intrus' }),
    ).toMatchObject({ ok: false, error: { code: 'session.locked' } });

    // The participant's page follows it as a player: the notice tells it.
    const page = connect();
    const notice = nextEvent<SessionNotice>(page, 'notice');
    expect(await page.emitWithAck('player:reconnect', { sessionToken: res.sessionToken })).toEqual({
      ok: true,
    });
    expect(await notice).toMatchObject({ solo: true, keepResults: false, joinLocked: true });
  });

  it('runs on its own to the podium, then ends with nothing archived', async () => {
    const host = ctx.h.connectHost();
    const { res, q } = await startSolo(host);
    const podium = nextEvent<{ you?: { score: number } }>(host, 'game:podium');
    const ended = stateEvent(host, 'ENDED');
    await settle(Math.max(0, q.startedAt - Date.now()) + 50);
    const paris = q.interaction.choices.find((o) => o.text === 'Paris')!.id;
    host.emit('player:submit', { pin: res.pin, questionIndex: 0, answer: paris });
    // No one clicks: the reveal, then the auto pace, lead to the podium.
    expect((await podium).you?.score).toBeGreaterThan(0);
    await ended;
    await settle();
    expect(await ctx.h.prisma.gameSessionLog.count({ where: { pin: res.pin } })).toBe(0);
  });

  it('its device stands for the host: gone, the game freezes; back with its token, it resumes', async () => {
    const host = ctx.h.connectHost();
    const { res } = await startSolo(host);
    const watcher = connect();
    await watcher.emitWithAck('spectator:join', { pin: res.pin, follow: true });

    const frozen = stateEvent(watcher, 'HOST_DISCONNECTED');
    host.disconnect();
    await frozen;

    const back = connect();
    const resumed = stateEvent(watcher, 'ANSWERING');
    expect(await back.emitWithAck('player:reconnect', { sessionToken: res.sessionToken })).toEqual({
      ok: true,
    });
    await resumed;
    // Back in time: the host's window does not end it.
    await settle(Number(process.env.GAME_HOST_WINDOW_MS) + 200);
    const page = connect();
    expect(await page.emitWithAck('player:peek', { pin: res.pin })).toMatchObject({
      joinLocked: true,
    });
  });

  it('a visitor plays no quiz that is not offered on the home page', async () => {
    const guest = connect();
    expect(
      await guest.emitWithAck('solo:start', { quizId: ctx.quizId, nickname: 'Zoé' }),
    ).toMatchObject({
      ok: false,
      error: { code: 'quiz.not_found' },
    });
  });

  describe('offered on the home page (SOLO_LISTING)', () => {
    const env = process.env;
    let offeredId: string;
    const listing = async () =>
      (await (await fetch(`http://127.0.0.1:${ctx.h.port}/games/solo`)).json()) as {
        listing: boolean;
        quizzes: Array<{ id: string; title: string; questionCount: number; durationS: number }>;
      };

    beforeAll(async () => {
      offeredId = (await ctx.h.seedQuiz({ title: 'Offered alone', soloListed: true })).id;
    });
    afterEach(() => {
      process.env = env;
    });

    it('lists nothing, and lets no visitor in, while the instance lists none', async () => {
      process.env = { ...env, SOLO_LISTING: 'unlisted' };
      expect(await listing()).toEqual({ listing: false, quizzes: [], selections: [] });
      const guest = connect();
      expect(
        await guest.emitWithAck('solo:start', { quizId: offeredId, nickname: 'Zoé' }),
      ).toMatchObject({
        ok: false,
        error: { code: 'quiz.not_found' },
      });
    });

    it('lists the quizzes offered unless told otherwise, and a visitor plays one under a nickname', async () => {
      const { listing: on, quizzes } = await listing();
      expect(on).toBe(true);
      expect(quizzes.map((q) => q.id)).toEqual([offeredId]);
      expect(quizzes[0]).toMatchObject({ title: 'Offered alone', questionCount: 1 });
      expect(quizzes[0].durationS).toBeGreaterThan(0);

      const guest = connect();
      const first = nextEvent(guest, 'question:start');
      const res = (await guest.emitWithAck('solo:start', {
        quizId: offeredId,
        nickname: 'Zoé',
      })) as SoloStarted;
      expect(res.nickname).toBe('Zoé');
      await first;
    });

    it('lists the shipped samples after the hosts’ quizzes, and only while SOLO_SAMPLES does', async () => {
      const { prisma } = ctx.h;
      const owner = await prisma.user.upsert({
        where: { oidcSubject: SAMPLES_SUBJECT },
        create: { oidcSubject: SAMPLES_SUBJECT, displayName: 'QuizDock', roles: [] },
        update: {},
      });
      const sample = await ctx.h.seedQuiz({ title: 'A sample', soloListed: true });
      await prisma.quiz.update({ where: { id: sample.id }, data: { ownerId: owner.id } });
      try {
        expect((await listing()).quizzes.map((q) => q.id)).toEqual([offeredId]);
        const guest = connect();
        expect(
          await guest.emitWithAck('solo:start', { quizId: sample.id, nickname: 'Zoé' }),
        ).toMatchObject({ ok: false, error: { code: 'quiz.not_found' } });
        process.env = { ...env, SOLO_SAMPLES: 'listed' };
        // The most recent of all, yet last.
        expect((await listing()).quizzes.map((q) => q.id)).toEqual([offeredId, sample.id]);
      } finally {
        await prisma.quiz.delete({ where: { id: sample.id } });
      }
    });

    describe('a selection', () => {
      const selections = async () =>
        (
          (await (await fetch(`http://127.0.0.1:${ctx.h.port}/games/solo`)).json()) as {
            selections: Array<{ id: string; quizzes: Array<{ id: string }> }>;
          }
        ).selections;
      const start = (quizId: string, selectionId?: string) =>
        connect().emitWithAck('solo:start', { quizId, selectionId, nickname: 'Zoé' });
      const refused = { ok: false, error: { code: 'quiz.not_found' } };

      it('opens its owner’s quizzes to anyone while it is offered, another host’s only if they offer it', async () => {
        const { prisma } = ctx.h;
        const mine = await ctx.h.seedQuiz({ title: 'Mine, not offered' });
        const draft = await ctx.h.seedQuiz({ title: 'Mine, a draft' });
        await prisma.quiz.update({ where: { id: draft.id }, data: { status: 'draft' } });
        const other = await prisma.user.create({
          data: { oidcSubject: 'local:solo-other', displayName: 'Other', roles: ['host'] },
        });
        const theirs = await ctx.h.seedQuiz({ title: 'Theirs' });
        await prisma.quiz.update({ where: { id: theirs.id }, data: { ownerId: other.id } });
        const { ownerId } = await prisma.quiz.findUniqueOrThrow({ where: { id: mine.id } });
        const { id } = await prisma.selection.create({
          data: {
            ownerId,
            name: 'Tour',
            items: {
              create: [mine, draft, theirs, { id: offeredId }].map((quiz, orderIndex) => ({
                quizId: quiz.id,
                orderIndex,
              })),
            },
          },
        });
        try {
          expect(await selections()).toEqual([]);
          expect(await start(mine.id, id)).toMatchObject(refused);

          await prisma.selection.update({ where: { id }, data: { soloListed: true } });
          expect((await selections()).map((s) => [s.id, s.quizzes.map((q) => q.id)])).toEqual([
            [id, [mine.id, offeredId]],
          ]);
          expect(await start(mine.id, id)).toHaveProperty('pin');
          // Through its selection alone, and only what is in it.
          expect(await start(mine.id)).toMatchObject(refused);
          expect(await start(theirs.id, id)).toMatchObject(refused);
          expect(await start(draft.id, id)).toMatchObject(refused);
          expect(await start(ctx.quizId, id)).toMatchObject(refused);

          process.env = { ...env, SOLO_LISTING: 'unlisted' };
          expect(await selections()).toEqual([]);
          expect(await start(mine.id, id)).toMatchObject(refused);
        } finally {
          await prisma.selection.delete({ where: { id } });
          await prisma.quiz.deleteMany({
            where: { id: { in: [mine.id, draft.id, theirs.id] } },
          });
          await prisma.user.delete({ where: { id: other.id } });
        }
      });
    });

    it('counts the starts of an address', async () => {
      const guest = connect();
      for (let i = 0; i < SOLO_STARTS_MAX; i++) {
        const res = await guest.emitWithAck('solo:start', { quizId: offeredId, nickname: `P${i}` });
        expect(res).toHaveProperty('pin');
      }
      expect(
        await guest.emitWithAck('solo:start', { quizId: offeredId, nickname: 'Again' }),
      ).toMatchObject({
        ok: false,
        error: { code: 'solo.too_many_starts' },
      });
    }, 30_000);
  });
}
