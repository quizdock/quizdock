import type { Socket } from 'socket.io-client';
import type { SessionNotice } from '@quiz-dock/contracts';
import { type GameContext, nextEvent, settle, stateEvent } from '../game-harness';

type QuestionStart = { startedAt: number; options: Array<{ id: string; text: string }> };
type SoloStarted = { pin: string; sessionToken: string; playerId: string; nickname: string };

/**
 * A solo game (SPECIFICATIONS-SOLO): the host plays alone from one socket, the game
 * runs on its own, ends at the podium and keeps nothing; the device stands for the host.
 */
export function soloTests(ctx: GameContext): void {
  const connect = (auth?: Record<string, string>): Socket => ctx.h.connect(auth);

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
    const paris = q.options.find((o) => o.text === 'Paris')!.id;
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

  it('needs a host', async () => {
    const guest = connect();
    expect(await guest.emitWithAck('solo:start', { quizId: ctx.quizId })).toMatchObject({
      ok: false,
      error: { code: 'host.auth_required' },
    });
  });
}
