import { act, renderHook } from '@testing-library/react';
import type { RoomSoundsPayload } from '@quiz-dock/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// A fake mixer: counts the oscillators each effect starts, records the buffers played.
/** The buses whose sample was stopped by its cancel. */
const stopped = vi.hoisted(() => [] as string[]);
const { mixer, oscillators, clicks, played, track, ducked, holdFades, levels, trackGains } =
  vi.hoisted(() => {
    const oscillators: string[] = [];
    const clicks: number[] = [];
    const param = () => ({
      value: 1,
      setValueAtTime: () => undefined,
      linearRampToValueAtTime: () => undefined,
      exponentialRampToValueAtTime: () => undefined,
    });
    const node = () => ({ connect: (n: unknown) => n, gain: param() });
    const ctx = {
      state: 'running',
      currentTime: 0,
      sampleRate: 8000,
      createGain: node,
      createBiquadFilter: () => ({ ...node(), type: '', frequency: param(), Q: param() }),
      createBuffer: (_c: number, size: number) => ({
        getChannelData: () => new Float32Array(size),
      }),
      createBufferSource: () => ({
        ...node(),
        buffer: null,
        start: (at: number) => clicks.push(at),
        stop: () => undefined,
      }),
      createOscillator: () => ({
        ...node(),
        type: '',
        frequency: param(),
        start: () => oscillators.push('osc'),
        stop: () => undefined,
      }),
      // The buffer tells which file it came from: each period's music is its own track.
      decodeAudioData: (bytes: ArrayBuffer) =>
        Promise.resolve({ duration: 30, url: new TextDecoder().decode(bytes) }),
    };
    return {
      mixer: { ctx },
      oscillators,
      clicks,
      played: [] as { bus: string; loop?: boolean }[],
      track: [] as string[],
      ducked: [] as number[],
      holdFades: [] as (number | undefined)[],
      levels: [] as [string, number][],
      trackGains: [] as [string, number][],
    };
  });

vi.mock('./audio-mixer', () => ({
  TRACK_FADE_S: 0.8,
  getMixer: () => mixer,
  busInput: () => ({}),
  playBuffer: (_b: unknown, bus: string, opts: { loop?: boolean } = {}) => {
    played.push({ bus, loop: opts.loop });
    return () => stopped.push(bus);
  },
  setBusDuck: (_bus: string, level: number) => ducked.push(level),
  FADE_OUT_S: 0.12,
  loopTrack: (buffer: { url: string }, _bus: string, opts: { gain?: number } = {}) => {
    trackGains.push([buffer.url, opts.gain ?? 1]);
    let on = false;
    return {
      play: () => {
        if (on) return;
        on = true;
        track.push(`play ${buffer.url}`);
      },
      hold: (fadeS?: number) => {
        if (!on) return;
        on = false;
        track.push(`hold ${buffer.url}`);
        holdFades.push(fadeS);
      },
      rewind: () => track.push(`rewind ${buffer.url}`),
    };
  },
  setRoomLevel: (bus: string, v: number) => levels.push([bus, v]),
  setRoomMaster: (v: number) => levels.push(['master', v]),
}));

import {
  MUSIC_FADE_UNFORESEEN_S,
  applyMusicPreset,
  silentMusic,
  type MusicPeriods,
} from '@quiz-dock/contracts';
import { MAKE_WAY_FADE_S, slideOwnSound, tickPitch, useGameSounds } from './game-sounds';

const SOUNDS: RoomSoundsPayload = {
  tick: true,
  gong: true,
  countdown: true,
  ding: false, // its own test below: the counts of the others stay theirs
  tickUrl: null,
  gongUrl: null,
  dingUrl: null,
  countdownUrl: null,
  hint: false,
  fifty: false,
  hintSynth: 'notes',
  fiftySynth: 'strokes',
  hintUrl: null,
  fiftyUrl: null,
  music: silentMusic(0.4),
  musicPreset: 'answers',
  musicUnderStep: 0,
  sfxLevel: 0.7,
  musicMuted: false,
  sfxMuted: false,
  mediaLevel: 1,
  mediaMuted: false,
  muted: false,
  masterLevel: 1,
  musicLevel: 1,
  musicSetting: null,
  gains: {},
  audioTarget: 'projection_remote' as const,
  loudnessTargetLufs: -16 as const,
};
const game = (over: Partial<Parameters<typeof useGameSounds>[1]> = {}) => ({
  state: 'ANSWERING',
  questionIndex: 0,
  answered: 0,
  paused: false,
  media: { visual: null, audio: null },
  ...over,
});

describe('game sounds (#93)', () => {
  beforeEach(() => {
    oscillators.length = 0;
    played.length = 0;
    stopped.length = 0;
    track.length = 0;
    clicks.length = 0;
    ducked.length = 0;
    holdFades.length = 0;
    levels.length = 0;
    trackGains.length = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => Promise.resolve(new Response(new TextEncoder().encode(url)))),
    );
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('on the projection, the console sets the media bus and mutes the whole room (#150)', () => {
    const { rerender } = renderHook(({ s }) => useGameSounds(s, game(), true, true), {
      initialProps: { s: { ...SOUNDS, mediaLevel: 0.6 } },
    });
    expect(levels).toContainEqual(['quiz', 0.6]);
    // The room's master (the console's volume button), over every bus.
    expect(levels).toContainEqual(['master', 1]);
    rerender({ s: { ...SOUNDS, mediaLevel: 0.6, masterLevel: 0.5 } });
    expect(levels).toContainEqual(['master', 0.5]);
    levels.length = 0;
    rerender({ s: { ...SOUNDS, mediaLevel: 0.6, muted: true } });
    expect(levels).toEqual(
      expect.arrayContaining([
        ['music', 0],
        ['sfx', 0],
        ['quiz', 0],
      ]),
    );
  });

  it("elsewhere (a remote participant), the room's mute and media bus do not apply", () => {
    renderHook(() => useGameSounds({ ...SOUNDS, muted: true, mediaLevel: 0.2 }, game(), true));
    expect(levels.some(([bus]) => bus === 'quiz' || bus === 'master')).toBe(false);
    expect(levels).toContainEqual(['sfx', 0.7]);
  });

  it('ticks at each new answer, and strikes the gong when the question ends', () => {
    const { rerender } = renderHook(({ g }) => useGameSounds(SOUNDS, g, true), {
      initialProps: { g: game() },
    });
    expect(levels).toContainEqual(['sfx', 0.7]);
    rerender({ g: game({ answered: 1 }) });
    expect(oscillators).toHaveLength(1); // the tick
    rerender({ g: game({ answered: 1 }) });
    expect(oscillators).toHaveLength(1); // no new answer, no tick
    rerender({ g: game({ state: 'REVEAL', answered: 1 }) });
    expect(oscillators).toHaveLength(9); // the gong's eight partials
    // A new question starting at 0 answers: no tick for the count going back.
    rerender({ g: game({ questionIndex: 1, answered: 0 }) });
    expect(oscillators).toHaveLength(9);
  });

  it('each answer’s tick a little higher or lower than the last, never twice the same in a row', () => {
    const pitches = Array.from({ length: 20 }, (_, i) => tickPitch(i + 1));
    for (let i = 1; i < pitches.length; i++) expect(pitches[i]).not.toBe(pitches[i - 1]);
    for (const p of pitches) expect(Math.abs(p - 1)).toBeLessThanOrEqual(0.1 + 1e-9);
  });

  it('a tick for every answer, one after the other', () => {
    const { rerender } = renderHook(({ g }) => useGameSounds(SOUNDS, g, true), {
      initialProps: { g: game() },
    });
    for (let n = 1; n <= 5; n++) rerender({ g: game({ answered: n }) });
    expect(oscillators).toHaveLength(5);
    // Three answers counted in one update: three ticks, not one.
    rerender({ g: game({ answered: 8 }) });
    expect(oscillators).toHaveLength(8);
  });

  it('the last answer, which ends the question, still gets its tick before the gong', () => {
    const { rerender } = renderHook(({ g }) => useGameSounds(SOUNDS, g, true), {
      initialProps: { g: game() },
    });
    // A question that ends on its time: the gong alone.
    rerender({ g: game({ state: 'REVEAL' }) });
    const gong = oscillators.length;
    expect(gong).toBeGreaterThan(0);
    oscillators.length = 0;
    // One player: their answer and the reveal arrive together — the tick too.
    rerender({ g: game({ questionIndex: 1 }) });
    rerender({ g: game({ questionIndex: 1, state: 'REVEAL', answered: 1 }) });
    expect(oscillators).toHaveLength(gong + 1);
  });

  it('the countdown: tic… tac… over the last five seconds, no last tac, the gong on zero', () => {
    // The clock held still while the countdown is laid out: a busy run must not lose a beat.
    const start = vi.spyOn(Date, 'now').mockReturnValue(Date.now());
    const endsAt = Date.now() + 5000;
    let rerender: (props: { g: ReturnType<typeof game> }) => void;
    try {
      ({ rerender } = renderHook(({ g }) => useGameSounds(SOUNDS, g, true), {
        initialProps: { g: game({ endsAt }) },
      }));
    } finally {
      start.mockRestore();
    }
    // Nine clicks (ten half-beats, the last tac left out) and the gong scheduled on zero.
    expect(clicks).toHaveLength(9);
    const gong = oscillators.length;
    expect(gong).toBeGreaterThan(0);
    // The time runs out, then the reveal comes: the gong was struck on zero, not again.
    const now = vi.spyOn(Date, 'now').mockReturnValue(endsAt + 400);
    try {
      rerender({ g: game({ endsAt, state: 'REVEAL' }) });
    } finally {
      now.mockRestore();
    }
    expect(oscillators).toHaveLength(gong);
  });

  it('everyone answered before zero: the countdown is called off, the reveal strikes the gong', () => {
    const endsAt = Date.now() + 3000;
    const { rerender } = renderHook(({ g }) => useGameSounds(SOUNDS, g, true), {
      initialProps: { g: game({ endsAt }) },
    });
    const scheduled = oscillators.length;
    rerender({ g: game({ endsAt, state: 'REVEAL' }) });
    // The scheduled gong is called off (before it sounds), a new one struck now.
    expect(oscillators.length).toBe(scheduled * 2);
  });

  it('a sample for the gong, struck on zero, plays on through the reveal', async () => {
    const start = vi.spyOn(Date, 'now').mockReturnValue(Date.now());
    const endsAt = Date.now() + 5000;
    let rerender: (props: { g: ReturnType<typeof game> }) => void;
    try {
      ({ rerender } = renderHook(
        ({ g }) => useGameSounds({ ...SOUNDS, gongUrl: '/m/gong' }, g, true),
        { initialProps: { g: game({ endsAt }) } },
      ));
    } finally {
      start.mockRestore();
    }
    await vi.waitFor(() => expect(played).toHaveLength(1));
    // The time ran out, the sample is playing; the reveal comes a moment later.
    const now = vi.spyOn(Date, 'now').mockReturnValue(endsAt + 400);
    try {
      rerender({ g: game({ endsAt, state: 'REVEAL' }) });
    } finally {
      now.mockRestore();
    }
    expect(stopped).toEqual([]);
    expect(played).toHaveLength(1);
  });

  it('a sample for the gong is called off when everyone answered before zero', async () => {
    const endsAt = Date.now() + 3000;
    const { rerender } = renderHook(
      ({ g }) => useGameSounds({ ...SOUNDS, gongUrl: '/m/gong' }, g, true),
      { initialProps: { g: game({ endsAt }) } },
    );
    await vi.waitFor(() => expect(played).toHaveLength(1));
    rerender({ g: game({ endsAt, state: 'REVEAL' }) });
    // The one booked for zero is stopped, the reveal strikes its own.
    expect(stopped).toEqual(['sfx']);
    await vi.waitFor(() => expect(played).toHaveLength(2));
  });

  it('no countdown when the room switched it off', () => {
    renderHook(() =>
      useGameSounds({ ...SOUNDS, countdown: false }, game({ endsAt: Date.now() + 5000 }), true),
    );
    expect(clicks).toHaveLength(0);
  });

  it('the hint’s and the 50:50’s effects as each comes out, once; not over the hint’s own sound', () => {
    const on = { ...SOUNDS, tick: false, gong: false, countdown: false, hint: true, fifty: true };
    const { rerender } = renderHook(({ g }) => useGameSounds(on, g, true), {
      initialProps: { g: game() },
    });
    oscillators.length = 0;
    const fifty = { questionIndex: 0, revealedAt: Date.now() };
    rerender({ g: game({ fifty }) });
    expect(oscillators).toHaveLength(2); // two strokes
    oscillators.length = 0;
    const hint = { questionIndex: 0, revealedAt: Date.now(), ownSound: false };
    rerender({ g: game({ fifty, hint }) });
    expect(oscillators).toHaveLength(6); // two notes, three partials each
    oscillators.length = 0;
    // Shown again by the host, the same hint: nothing more.
    rerender({ g: game({ fifty, hint: { ...hint } }) });
    expect(oscillators).toHaveLength(0);
    // The next question's hint plays its own sound: no chime over it.
    rerender({
      g: game({
        questionIndex: 1,
        hint: { questionIndex: 1, revealedAt: Date.now(), ownSound: true },
      }),
    });
    expect(oscillators).toHaveLength(0);
  });

  it('a hint out long before (a screen attaching) comes silently', () => {
    const on = { ...SOUNDS, tick: false, gong: false, countdown: false, hint: true };
    renderHook(() =>
      useGameSounds(
        on,
        game({ hint: { questionIndex: 0, revealedAt: Date.now() - 10_000, ownSound: false } }),
        true,
      ),
    );
    expect(oscillators).toHaveLength(0);
  });

  it('a ding as a question starts, not over a question with its own sound', () => {
    const withDing = { ...SOUNDS, ding: true };
    const { rerender } = renderHook(({ g }) => useGameSounds(withDing, g, true), {
      initialProps: { g: game({ state: 'LOBBY' }) },
    });
    expect(oscillators).toHaveLength(0);
    rerender({ g: game() }); // question 0 starts
    const ding = oscillators.length;
    expect(ding).toBeGreaterThan(0);
    rerender({ g: game({ answered: 1, state: 'REVEAL' }) });
    oscillators.length = 0;
    rerender({
      g: game({ questionIndex: 1, media: { visual: null, audio: { url: '/a.m4a' } } as never }),
    });
    expect(oscillators).toHaveLength(0); // its own sound: no ding over it
  });

  it('never strikes the gong as a question starts (the last question’s end still in the view)', () => {
    // The new question's state arrives before its question:start: the end known is the last one's.
    renderHook(() => useGameSounds(SOUNDS, game({ endsAt: Date.now() - 2000 }), true));
    expect(oscillators).toHaveLength(0);
    expect(clicks).toHaveLength(0);
  });

  it('plays nothing on a device that does not play the game’s sounds, nor what is switched off', () => {
    const { rerender } = renderHook(({ g, s, on }) => useGameSounds(s, g, on), {
      initialProps: { g: game(), s: SOUNDS, on: false },
    });
    rerender({ g: game({ answered: 1 }), s: SOUNDS, on: false });
    expect(oscillators).toHaveLength(0);
    const off = { ...SOUNDS, tick: false, gong: false };
    rerender({ g: game({ answered: 1 }), s: off, on: true });
    rerender({ g: game({ answered: 2 }), s: off, on: true });
    rerender({ g: game({ state: 'REVEAL', answered: 2 }), s: off, on: true });
    expect(oscillators).toHaveLength(0);
  });

  describe('the music by period (SPECIFICATIONS-MEDIA §9.3)', () => {
    const ownSound = { visual: null, audio: { url: '/a.m4a', durationMs: 60_000 } } as never;
    /** The room's sounds with these periods. */
    const withMusic = (music: MusicPeriods, over: Partial<RoomSoundsPayload> = {}) => ({
      ...SOUNDS,
      music,
      ...over,
    });
    const preset = (name: 'answers' | 'allGame' | 'allGameQuieter', url: string) =>
      applyMusicPreset(name, { url }, silentMusic(0.6));
    /** Renders the music, its files loaded and what that changes done: it plays now, or is held. */
    async function play(sounds: RoomSoundsPayload, first: ReturnType<typeof game>) {
      const hook = renderHook(({ g, s }) => useGameSounds(s, g, true), {
        initialProps: { g: first, s: sounds },
      });
      const files = Object.values(sounds.music).flatMap(({ source }) =>
        source.kind === 'sound' ? source.url : [],
      );
      await act(async () => {
        await vi.waitFor(() =>
          expect(trackGains.map(([url]) => url)).toEqual(expect.arrayContaining(files)),
        );
      });
      return hook;
    }

    it('While players answer (#93): held anywhere else, never from the top again', async () => {
      const sounds = withMusic(preset('answers', '/m/a1'));
      const { rerender } = await play(sounds, game({ media: ownSound, mediaStartAt: Date.now() }));
      // A question whose own sound plays now: no music over it.
      expect(track).toEqual([]);
      rerender({ g: game({ questionIndex: 1 }), s: sounds });
      await vi.waitFor(() => expect(track).toEqual(['play /m/a1']));
      rerender({ g: game({ questionIndex: 1, state: 'REVEAL' }), s: sounds });
      rerender({ g: game({ questionIndex: 2 }), s: sounds });
      await vi.waitFor(() => expect(track).toHaveLength(3));
      // One track, held and played again (it keeps its place): never a new one per question.
      expect(track).toEqual(['play /m/a1', 'hold /m/a1', 'play /m/a1']);
      expect(played).toEqual([]);
    });

    it('plays each track at its loudness correction, as a quiz’s media', async () => {
      const sounds = withMusic(preset('answers', '/m/quiet'), { gains: { '/m/quiet': 6 } });
      await play(sounds, game({ questionIndex: 1 }));
      await vi.waitFor(() => expect(trackGains.some(([u]) => u === '/m/quiet')).toBe(true));
      const [, gain] = trackGains.find(([u]) => u === '/m/quiet')!;
      expect(gain).toBeCloseTo(10 ** (6 / 20));
    });

    it('waits for the answers to open: never over the reading of the question', async () => {
      const sounds = withMusic(preset('answers', '/m/a2'));
      vi.useFakeTimers();
      await play(sounds, game({ startedAt: Date.now() + 10_000 }));
      await act(async () => vi.advanceTimersByTime(9000));
      expect(track).toEqual([]); // still reading
      await act(async () => vi.advanceTimersByTime(1000));
      expect(track).toEqual(['play /m/a2']);
    });

    it('comes back once the question’s own sound is over, not while the host holds it', async () => {
      const sounds = withMusic(preset('answers', '/m/a3'));
      const short = { visual: null, audio: { url: '/a.m4a', durationMs: 2000 } } as never;
      const { rerender } = await play(
        sounds,
        // Held by the host at 0:01: not over, the music stays out.
        game({
          media: short,
          mediaStartAt: Date.now() - 10_000,
          anchor: { t: 1, at: Date.now(), playing: false },
        }),
      );
      expect(track).toEqual([]);
      // Played to its end (started 10 s ago, 2 s long): the music comes back.
      rerender({ g: game({ media: short, mediaStartAt: Date.now() - 10_000 }), s: sounds });
      await vi.waitFor(() => expect(track).toEqual(['play /m/a3']));
    });

    it('All game: one music from the lobby to the podium, never held between periods', async () => {
      const sounds = withMusic(preset('allGame', '/m/g1'));
      const { rerender } = await play(sounds, game({ state: 'LOBBY' }));
      await vi.waitFor(() => expect(track).toEqual(['play /m/g1']));
      for (const state of ['QUESTION_SHOW', 'ANSWERING', 'REVEAL', 'LEADERBOARD', 'PODIUM']) {
        rerender({ g: game({ state }), s: sounds });
      }
      expect(track).toEqual(['play /m/g1']);
    });

    it('silent during a pause, once the host is gone, and in a closed room', async () => {
      const sounds = withMusic(preset('allGame', '/m/g2'));
      const { rerender } = await play(sounds, game({ state: 'LEADERBOARD' }));
      await vi.waitFor(() => expect(track).toEqual(['play /m/g2']));
      rerender({ g: game({ state: 'LEADERBOARD', paused: true }), s: sounds });
      expect(track.at(-1)).toBe('hold /m/g2');
      rerender({ g: game({ state: 'LEADERBOARD' }), s: sounds });
      await vi.waitFor(() => expect(track.at(-1)).toBe('play /m/g2'), { timeout: 2000 });
      rerender({ g: game({ state: 'HOST_DISCONNECTED' }), s: sounds });
      expect(track.at(-1)).toBe('hold /m/g2');
      rerender({ g: game({ state: 'ENDED' }), s: sounds });
      expect(track.at(-1)).toBe('hold /m/g2');
    });

    it('waiting for a media carries the period before it on', async () => {
      const music = preset('answers', '/m/c1');
      music.reveal = { ...music.reveal, source: { kind: 'like', period: 'answers' } };
      const sounds = withMusic(music);
      const { rerender } = await play(sounds, game({ state: 'LEADERBOARD' }));
      await vi.waitFor(() => expect(track).toEqual(['play /m/c1']));
      rerender({ g: game({ state: 'MEDIA_LOADING' }), s: sounds });
      expect(track).toEqual(['play /m/c1']);
    });

    it('each period at its own volume, under the room’s mute', async () => {
      const sounds = withMusic(preset('allGameQuieter', '/m/v1'));
      const { rerender } = await play(sounds, game({ state: 'LOBBY' }));
      await vi.waitFor(() => expect(track).toEqual(['play /m/v1']));
      expect(levels.filter(([bus]) => bus === 'music').at(-1)?.[1]).toBeCloseTo(0.6 * 0.7);
      rerender({ g: game({ state: 'ANSWERING' }), s: sounds });
      expect(levels.filter(([bus]) => bus === 'music').at(-1)?.[1]).toBe(0.6);
      rerender({ g: game({ state: 'ANSWERING' }), s: { ...sounds, musicMuted: true } });
      expect(levels.filter(([bus]) => bus === 'music').at(-1)?.[1]).toBe(0);
    });

    it('another music: the first fades out as its period ends unforeseen, then the next', async () => {
      const music = preset('answers', '/m/x1');
      music.lobby = { ...music.lobby, source: { kind: 'sound', url: '/m/x2' } };
      const sounds = withMusic(music);
      const { rerender } = await play(sounds, game({ state: 'LOBBY' }));
      await vi.waitFor(() => expect(track).toEqual(['play /m/x2']));
      // The host starts the quiz: no fade-out ahead, a short one now; never crossed.
      rerender({ g: game({ state: 'ANSWERING' }), s: sounds });
      await vi.waitFor(() => expect(track).toHaveLength(2));
      expect(track).toEqual(['play /m/x2', 'hold /m/x2']);
      expect(holdFades.at(-1)).toBe(MUSIC_FADE_UNFORESEEN_S);
      await vi.waitFor(() => expect(track).toEqual(['play /m/x2', 'hold /m/x2', 'play /m/x1']), {
        timeout: 2000,
      });
    });

    it('a known end: fades out ahead to end on it, and the next starts on the change', async () => {
      const music = preset('answers', '/m/k1');
      music.reveal = { ...music.reveal, source: { kind: 'sound', url: '/m/k2' } };
      const sounds = withMusic(music);
      const endsAt = Date.now() + 1000; // shorter than the fade: it fades from now
      const { rerender } = await play(sounds, game({ endsAt }));
      await vi.waitFor(() => expect(track).toContain('hold /m/k1'));
      expect(holdFades.at(-1)).toBeLessThanOrEqual(1);
      rerender({ g: game({ state: 'REVEAL', endsAt }), s: sounds });
      await vi.waitFor(() => expect(track.at(-1)).toBe('play /m/k2'), { timeout: 2000 });
      expect(track.filter((e) => e.startsWith('hold'))).toEqual(['hold /m/k1']);
    });

    it('a fade ahead that came before its music started: the music is still held at the change', async () => {
      const music = preset('answers', '/m/w1');
      music.lobby = { ...music.lobby, source: { kind: 'sound', url: '/m/w2' } };
      music.reveal = { ...music.reveal, source: { kind: 'sound', url: '/m/w3' } };
      const sounds = withMusic(music);
      const { rerender } = await play(sounds, game({ state: 'LOBBY' }));
      await vi.waitFor(() => expect(track).toEqual(['play /m/w2']));
      // The quiz starts on a short question: its music waits for the lobby's to fade out,
      // and its end is so near that the fade ahead comes before it has started.
      const endsAt = Date.now() + 1000;
      rerender({ g: game({ endsAt }), s: sounds });
      await vi.waitFor(() => expect(track.at(-1)).toBe('play /m/w1'), { timeout: 2000 });
      // The host reveals: the answers' music goes, then the reveal's.
      rerender({ g: game({ state: 'REVEAL', endsAt }), s: sounds });
      await vi.waitFor(() => expect(track.at(-1)).toBe('play /m/w3'), { timeout: 2000 });
      const lastPlay = track.lastIndexOf('play /m/w1');
      expect(track.slice(lastPlay)).toContain('hold /m/w1');
    });

    it('the same music in the next period is never faded ahead', async () => {
      const sounds = withMusic(preset('allGame', '/m/k3'));
      await play(sounds, game({ endsAt: Date.now() + 500 }));
      await vi.waitFor(() => expect(track).toEqual(['play /m/k3']));
      await new Promise((r) => setTimeout(r, 600));
      expect(track).toEqual(['play /m/k3']);
    });

    it('Fade out at the end off: plays up to the end, then the click-free stop', async () => {
      const music = preset('answers', '/m/f1');
      music.lobby = { ...music.lobby, source: { kind: 'sound', url: '/m/f2' }, fadeOut: false };
      const sounds = withMusic(music);
      const { rerender } = await play(sounds, game({ state: 'LOBBY' }));
      await vi.waitFor(() => expect(track).toEqual(['play /m/f2']));
      rerender({ g: game({ state: 'ANSWERING' }), s: sounds });
      expect(holdFades.at(-1)).toBe(0.12);
    });

    it('Restart from the beginning: the music starts from its top each time', async () => {
      const music = preset('answers', '/m/r1');
      music.answers = { ...music.answers, restart: true };
      const sounds = withMusic(music);
      const { rerender } = await play(sounds, game({ state: 'REVEAL' }));
      rerender({ g: game({ questionIndex: 1 }), s: sounds });
      await vi.waitFor(() => expect(track).toContain('play /m/r1'));
      expect(track).toContain('rewind /m/r1');
    });

    it('under a step’s own sound: out by default, at the room’s level when raised', async () => {
      const music = preset('allGame', '/m/u1');
      const sounds = withMusic(music);
      const { rerender } = await play(sounds, game({ startedAt: Date.now() + 60_000 }));
      await vi.waitFor(() => expect(track).toEqual(['play /m/u1']));
      rerender({
        g: game({ questionIndex: 1, media: ownSound, mediaStartAt: Date.now() + 200 }),
        s: sounds,
      });
      expect(track).toEqual(['play /m/u1', 'hold /m/u1']);
      expect(holdFades.at(-1)).toBe(MAKE_WAY_FADE_S);
      // Its reveal takes its period's music back, whatever the media's length.
      rerender({ g: game({ questionIndex: 1, state: 'REVEAL', media: ownSound }), s: sounds });
      await vi.waitFor(() => expect(track.at(-1)).toBe('play /m/u1'), { timeout: 2000 });
      // Raised by the host: it plays on, lowered to that level.
      const raised = { ...sounds, musicUnderStep: 0.3 };
      rerender({
        g: game({ questionIndex: 2, media: ownSound, mediaStartAt: Date.now() }),
        s: raised,
      });
      expect(track.at(-1)).toBe('play /m/u1');
      expect(ducked.at(-1)).toBe(0.3);
    });

    it('on a slide: out for its own sound, on under a muted video', async () => {
      const slide = {
        slideIndex: 0,
        questionIndex: 0,
        blocks: [],
        background: null,
        textTone: 'auto',
        textOutline: false,
        displayDelayS: null,
        mediaStartAt: Date.now(),
      } as never as Parameters<typeof slideOwnSound>[0];
      const video = { url: '/v.mp4', loop: false, gainDb: 0, durationMs: 60_000 };
      const muted = slideOwnSound({ ...slide, video: { ...video, sound: false } }, null);
      const sounding = slideOwnSound({ ...slide, video: { ...video, sound: true } }, null);
      const sounds = withMusic(preset('allGame', '/m/s1'));
      const { rerender } = await play(sounds, game({ state: 'SLIDE_SHOW', slide: muted }));
      await vi.waitFor(() => expect(track).toEqual(['play /m/s1']));
      rerender({ g: game({ state: 'SLIDE_SHOW', slide: sounding }), s: sounds });
      expect(track).toEqual(['play /m/s1', 'hold /m/s1']);
    });

    it('a slide’s looped video with its sound has no end: the music stays out all the slide', () => {
      const slide = { mediaStartAt: 1 } as never as Parameters<typeof slideOwnSound>[0];
      const video = { url: '/v.mp4', gainDb: 0, durationMs: 5000, sound: true };
      const looped = slideOwnSound({ ...slide, video: { ...video, loop: true } }, null);
      expect(looped.media?.visual).toEqual({
        kind: 'video',
        source: 'upload',
        url: '/v.mp4',
        gainDb: 0,
      });
      const once = slideOwnSound({ ...slide, video: { ...video, loop: false } }, null);
      expect(once.media?.visual).toMatchObject({ durationMs: 5000 });
      expect(
        slideOwnSound({ ...slide, video: { ...video, sound: false, loop: true } }, null).media,
      ).toBeNull();
    });
  });
});
