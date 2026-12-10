import {
  MUSIC_FADE_KNOWN_END_S,
  MUSIC_FADE_UNFORESEEN_S,
  MUSIC_PERIODS,
  type LiveQuestionMedia,
  type MediaAnchor,
  type MusicPeriod,
  type RoomSoundsPayload,
  type SlideShowPayload,
  mediaDurationMs,
  resolveMusic,
  slideSoundMedia,
} from '@quiz-dock/contracts';
import { serverNow } from '../clock';
import { unlockAudio } from './audio-unlock';
import { useEffect, useRef, useState } from 'react';
import { fadesBeforeEnd, knownEnd, musicPeriodOf } from './music-periods';
import {
  FADE_OUT_S,
  TRACK_FADE_S,
  busInput,
  getMixer,
  loopTrack,
  playBuffer,
  setBusDuck,
  setRoomLevel,
  setRoomMaster,
} from './audio-mixer';

/**
 * The game's sounds (#93, SPECIFICATIONS-MEDIA §9): a tick at each answer, a
 * gong when a question ends, a music per period (§9.3). The
 * effects are synthesised here unless the room gave a sample; everything plays
 * into the SFX and MUSIC buses, never straight to the speakers.
 */

/** Whether a question plays a sound or a video of its own: the track then steps aside. */
export function questionHasOwnSound(media: LiveQuestionMedia | null | undefined): boolean {
  return !!media?.audio || media?.visual?.kind === 'video';
}

/** Answers counted together: their ticks this far apart, a handful at most. */
const TICK_SPACING_S = 0.08;
const MAX_TICKS_AT_ONCE = 5;

/**
 * Each answer's tick a little higher or lower than the last, by its rank in the
 * question — never twice the same in a row, so a burst of answers is not a
 * machine gun. Within ±10 %: still the same tick.
 */
const TICK_PITCHES = [1, 1.07, 0.94, 1.1, 0.97, 1.04, 0.91];
export const tickPitch = (answer: number) =>
  TICK_PITCHES[(((answer - 1) % TICK_PITCHES.length) + TICK_PITCHES.length) % TICK_PITCHES.length];

/** A short, dry click: a triangle wave with a fast decay; `at` on the context's clock. */
export function synthTick(at?: number, pitch = 1): void {
  const mixer = getMixer();
  const into = busInput('sfx');
  if (!mixer || !into) return;
  const { ctx } = mixer;
  const t = Math.max(at ?? 0, ctx.currentTime);
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(1400 * pitch, t);
  osc.frequency.exponentialRampToValueAtTime(900 * pitch, t + 0.05);
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(0.5, t + 0.004);
  env.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
  osc.connect(env).connect(into);
  osc.start(t);
  osc.stop(t + 0.08);
}

const noop = () => undefined;

/**
 * A gong: eight inharmonic sine partials, slightly detuned for a metallic sheen,
 * the low ones louder, under a low-pass that darkens from 7 kHz to 500 Hz. No
 * mallet noise: struck after a countdown, a noise attack reads as one click too
 * many. `at` on the context's clock (now when omitted); the cancel stops it if it
 * has not started yet.
 */
export function synthGong(at?: number): () => void {
  const mixer = getMixer();
  const into = busInput('sfx');
  if (!mixer || !into) return noop;
  const { ctx } = mixer;
  const t = Math.max(at ?? 0, ctx.currentTime);
  const out = ctx.createGain();
  out.gain.value = 0.8;
  const lowpass = ctx.createBiquadFilter();
  lowpass.type = 'lowpass';
  lowpass.frequency.setValueAtTime(7000, t);
  lowpass.frequency.exponentialRampToValueAtTime(500, t + 2.5);
  out.connect(lowpass).connect(into);
  const oscs: OscillatorNode[] = [];
  [105, 168, 211, 337, 480, 551, 719, 890].forEach((freq, i) => {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq * (1 + (Math.random() - 0.5) * 0.01);
    const g = ctx.createGain();
    const level = 0.75 / (i * 0.5 + 1);
    const duration = 1.4 + Math.random() * 0.6;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + duration);
    osc.connect(g).connect(out);
    osc.start(t);
    osc.stop(t + duration + 0.1);
    oscs.push(osc);
  });
  return () => {
    if (ctx.currentTime < t) oscs.forEach((o) => o.stop());
  };
}

/**
 * The ding's low-pass, chosen by ear in the Ding Lab: far under the tone (300 Hz
 * for 880 Hz) on a gentle slope — a biquad, 12 dB per octave; Web Audio reads its
 * Q in dB: −3 dB is flat, no bump. Every partial comes out darker, the higher the
 * more; +2.6 dB after it, as set in the lab.
 */
const DING_SOFTEN_HZ = 300;
/** How long the ding takes to reach its level: soft enough not to snap. */
const DING_ATTACK_S = 0.008;
const DING_SOFTEN_Q = -3;
/** +2.6 dB after the filter, as set in the Ding Lab. */
const DING_MAKEUP = 1.35;

/**
 * A ding as a question starts: one clear tone (A5, 880 Hz — the first ding's
 * 1550 Hz pierced) with two discreet overtones for the
 * crystal (no low body, or it turns into a cowbell), an 8 ms attack and a faint
 * strike: struck, not snapped. All through a gentle low-pass.
 */
export function synthDing(at?: number): () => void {
  const mixer = getMixer();
  const into = busInput('sfx');
  if (!mixer || !into) return noop;
  const { ctx } = mixer;
  const t = Math.max(at ?? 0, ctx.currentTime);
  const out = ctx.createGain();
  out.gain.value = 0.7;
  const soften = ctx.createBiquadFilter();
  soften.type = 'lowpass';
  soften.frequency.value = DING_SOFTEN_HZ;
  soften.Q.value = DING_SOFTEN_Q;
  const makeup = ctx.createGain();
  makeup.gain.value = DING_MAKEUP;
  out.connect(soften).connect(makeup).connect(into);
  const sources: AudioScheduledSourceNode[] = [];
  for (const { freq, level, decay } of [
    { freq: 880, level: 1, decay: 1.2 },
    { freq: 1306, level: 0.14, decay: 0.6 },
    { freq: 1787, level: 0.05, decay: 0.35 },
  ]) {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + DING_ATTACK_S);
    g.gain.exponentialRampToValueAtTime(0.001, t + decay);
    osc.connect(g).connect(out);
    osc.start(t);
    osc.stop(t + decay + 0.1);
    sources.push(osc);
  }
  const noise = ctx.createBufferSource();
  noise.buffer = seededNoise(ctx, 0.015);
  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = 1500;
  band.Q.value = 0.5;
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(0.12, t);
  ng.gain.exponentialRampToValueAtTime(0.001, t + 0.015);
  noise.connect(band).connect(ng).connect(out);
  noise.start(t);
  sources.push(noise);
  return () => {
    if (ctx.currentTime < t) sources.forEach((s) => s.stop());
  };
}

/** One noise for every countdown click, drawn once from a fixed seed: each tic, each tac sounds the same. */
const noises = new WeakMap<BaseAudioContext, Map<number, AudioBuffer>>();
function seededNoise(ctx: BaseAudioContext, seconds = 0.03): AudioBuffer {
  const mine = noises.get(ctx) ?? new Map<number, AudioBuffer>();
  noises.set(ctx, mine);
  const known = mine.get(seconds);
  if (known) return known;
  const size = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, size, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let seed = 0x2f6b1d3a;
  for (let i = 0; i < size; i++) {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5; // xorshift32
    data[i] = ((seed >>> 0) / 0xffffffff) * 2 - 1;
  }
  mine.set(seconds, buffer);
  return buffer;
}

/** A mechanical click of the countdown: the fixed noise through a band-pass at `freq`, 30 ms. */
export function synthClick(at: number, freq: number): () => void {
  const mixer = getMixer();
  const into = busInput('sfx');
  if (!mixer || !into) return noop;
  const { ctx } = mixer;
  const t = Math.max(at, ctx.currentTime);
  const noise = ctx.createBufferSource();
  noise.buffer = seededNoise(ctx);
  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = freq;
  band.Q.value = 4;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.9, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
  noise.connect(band).connect(g).connect(into);
  noise.start(t);
  return () => {
    if (ctx.currentTime < t) noise.stop();
  };
}

/** The countdown: tic on the second, tac on the half, over its last seconds. */
const COUNTDOWN_S = 5;
const TIC_HZ = 1800;
const TAC_HZ = 1100;

/**
 * The room's loudness corrections (dB, by URL), from its last `room:sounds`: its music
 * and its effects sound at the same loudness, as a quiz's media do.
 */
const loudness = new Map<string, number>();

/** A sound's own level: its loudness correction as a linear gain (1 when none). */
export function soundGain(url: string): number {
  return 10 ** ((loudness.get(url) ?? 0) / 20);
}

/** Decoded samples and tracks, fetched once per URL. */
const decoded = new Map<string, Promise<AudioBuffer | null>>();

export function loadSound(url: string): Promise<AudioBuffer | null> {
  const cached = decoded.get(url);
  if (cached) return cached;
  const ctx = getMixer()?.ctx;
  const loading = ctx
    ? fetch(url)
        .then((res) => (res.ok ? res.arrayBuffer() : Promise.reject(new Error(String(res.status)))))
        .then((bytes) => ctx.decodeAudioData(bytes))
        .catch(() => null)
    : Promise.resolve(null);
  decoded.set(url, loading);
  return loading;
}

/**
 * Plays an effect: its sample when the room gave one, else the synthesised one —
 * now, or at `at` on the context's clock. Returns how to cancel it before it starts.
 */
function playEffect(
  url: string | null,
  synth: (at?: number) => (() => void) | void,
  at?: number,
  rate = 1,
): () => void {
  if (!url) return synth(at) ?? noop;
  let cancelled = false;
  let cancel: () => void = noop;
  void loadSound(url).then((buffer) => {
    if (cancelled) return;
    // A sample that does not load: the room still hears something.
    cancel = buffer
      ? playBuffer(buffer, 'sfx', { at, rate, gain: soundGain(url) })
      : (synth(at) ?? noop);
  });
  return () => {
    cancelled = true;
    cancel();
  };
}

/** The room's effects, by their switch in the room's sounds. */
export type RoomEffect = 'ding' | 'tick' | 'countdown' | 'gong';

/**
 * Plays one of the room's effects here, for the host to hear it before the room
 * does (the console plays nothing of the game otherwise): its sample when the room
 * has one, else the synthesised one. The countdown: tic, tac, tic, a beat of
 * silence, then the gong.
 */
export async function previewEffect(effect: RoomEffect, sounds: RoomSoundsPayload): Promise<void> {
  await unlockAudio();
  const ctx = getMixer()?.ctx;
  if (!ctx) return;
  if (ctx.state === 'suspended') await ctx.resume().catch(() => undefined);
  if (effect === 'ding') playEffect(sounds.dingUrl, synthDing);
  else if (effect === 'tick') playEffect(sounds.tickUrl, synthTick);
  else if (effect === 'gong') playEffect(sounds.gongUrl, synthGong);
  else {
    const t = ctx.currentTime + 0.05;
    for (const [slot, tic] of [
      [0, true],
      [1, false],
      [2, true],
    ] as const) {
      playEffect(
        sounds.countdownUrl,
        (when) => synthClick(when ?? t + slot * 0.5, tic ? TIC_HZ : TAC_HZ),
        t + slot * 0.5,
        tic ? 1 : TAC_HZ / TIC_HZ,
      );
    }
    playEffect(sounds.gongUrl, synthGong, t + 2);
  }
}

/** What the game's sounds follow of a live view. */
export interface GameSoundsState {
  state: string | null;
  questionIndex: number;
  answered: number;
  paused: boolean;
  media: LiveQuestionMedia | null | undefined;
  /** When the question's media starts, on the server's clock (`question:start`). */
  mediaStartAt?: number | null;
  /** Where the host put it from the console, for this question. */
  anchor?: MediaAnchor | null;
  /** When the question's time runs out, on the server's clock (`question:start`). */
  endsAt?: number | null;
  /** When the answers open, on the server's clock: the reading (or listening) comes first. */
  startedAt?: number | null;
  /** The slide on screen (`SLIDE_SHOW`): its own sound, as {@link slideOwnSound} gives it. */
  slide?: StepSound | null;
  /** When auto mode moves on (server ms), and the music period it leads to (§9.3). */
  autoNextAt?: number | null;
  autoNextPeriod?: MusicPeriod | null;
}

/** A step's own sound, when it starts and where the host put it: what the track makes way for. */
export interface StepSound {
  media: LiveQuestionMedia | null;
  mediaStartAt: number | null | undefined;
  anchor: MediaAnchor | null | undefined;
}

/**
 * A slide's own sound (#125): its audio, or its video when it plays its sound — a
 * looped one never ends, so it is given no length (the track stays out all the slide).
 * None for a muted video: the track plays on.
 */
export function slideOwnSound(slide: SlideShowPayload, anchor: MediaAnchor | null): StepSound {
  const media = slideSoundMedia(slide);
  const looped = !slide.audio && !!slide.video?.loop;
  const visual = media?.visual;
  return {
    media:
      looped && visual?.kind === 'video' && visual.source === 'upload'
        ? {
            visual: { kind: 'video', source: 'upload', url: visual.url, gainDb: visual.gainDb },
            audio: null,
          }
        : media,
    mediaStartAt: slide.mediaStartAt ?? null,
    anchor,
  };
}

/** Its fade out when a step's own sound comes up: quick, not to lie over its start (s). */
export const MAKE_WAY_FADE_S = MUSIC_FADE_UNFORESEEN_S;

/**
 * Whether the page's audio runs, followed: unlocked later, the track starts then. Only
 * when `wanted`: a page that plays no track builds no context for it.
 */
function useContextRunning(wanted: boolean): boolean {
  const [running, setRunning] = useState(false);
  useEffect(() => {
    if (!wanted) return;
    const ctx = getMixer()?.ctx;
    if (!ctx) return;
    const update = () => setRunning(ctx.state === 'running');
    update();
    if (typeof ctx.addEventListener !== 'function') return;
    ctx.addEventListener('statechange', update);
    return () => ctx.removeEventListener('statechange', update);
  }, [wanted]);
  return running;
}

/**
 * When the question's own sound or video is over, on the server's clock: from
 * its common start, or from the host's last command on it. `null` while it
 * cannot be said to end — held by the host, or of unknown length.
 */
export function mediaEndsAt(
  media: LiveQuestionMedia | null | undefined,
  mediaStartAt: number | null | undefined,
  anchor: MediaAnchor | null | undefined,
): number | null {
  const durationMs = mediaDurationMs(media);
  if (!durationMs) return null;
  if (anchor) return anchor.playing ? anchor.at + durationMs - anchor.t * 1000 : null;
  return mediaStartAt != null ? mediaStartAt + durationMs : null;
}

/**
 * The game's sounds on this device, when `audible` (the projection; a remote
 * participant's phone or copy — SPECIFICATIONS-MEDIA §9). Only once the page's
 * audio runs: before its unlocking click, nothing plays.
 */
export function useGameSounds(
  sounds: RoomSoundsPayload | null,
  game: GameSoundsState,
  audible: boolean,
  /** The projection, whose whole sound the console controls (#150): media and master too. */
  room = false,
): void {
  const on = audible && !!sounds;
  // Each sound's loudness correction, kept for the samples and tracks it plays next.
  const gainsKey = JSON.stringify(sounds?.gains ?? {});
  useEffect(() => {
    loudness.clear();
    for (const [url, db] of Object.entries(JSON.parse(gainsKey) as Record<string, number>)) {
      loudness.set(url, db);
    }
  }, [gainsKey]);
  // The levels of the two buses follow the room's settings.
  useEffect(() => {
    if (!on || !sounds) return;
    // A bus the host switched off plays at 0; its level comes back with it — and the
    // console's master mute silences the projection's all at once.
    const silent = room && sounds.muted;
    setRoomLevel('sfx', silent || sounds.sfxMuted ? 0 : sounds.sfxLevel);
  }, [on, sounds, room]);
  // The room's master (the console's volume button), on the projection only.
  const masterLevel = sounds?.masterLevel ?? 1;
  useEffect(() => {
    if (!room) return;
    setRoomMaster(masterLevel);
    return () => setRoomMaster(1);
  }, [room, masterLevel]);
  // The quiz's own sound (a question's, a slide's, a video's): the MEDIA bus, on the
  // projection only — a remote participant still hears the question at home.
  useEffect(() => {
    if (!room || !sounds) return;
    setRoomLevel('quiz', sounds.muted || sounds.mediaMuted ? 0 : sounds.mediaLevel);
  }, [room, sounds]);

  const last = useRef<{ state: string | null; questionIndex: number; answered: number }>({
    state: null,
    questionIndex: -1,
    answered: 0,
  });
  const running = () => getMixer()?.ctx.state === 'running';
  // The gong the countdown struck on zero, so the reveal does not strike it again.
  const countdownGong = useRef<{ questionIndex: number; at: number } | null>(null);

  // The tick and the gong: from the changes of the view, not events of their own.
  useEffect(() => {
    const prev = last.current;
    last.current = {
      state: game.state,
      questionIndex: game.questionIndex,
      answered: game.answered,
    };
    if (!on || !sounds || !running()) return;
    const sameQuestion = prev.questionIndex === game.questionIndex;
    // The last answer moves the question to its reveal: its count arrives with the
    // new state, and it still gets its tick (before the gong).
    const answering =
      game.state === 'ANSWERING' || (game.state === 'REVEAL' && prev.state === 'ANSWERING');
    if (sounds.tick && answering && sameQuestion && game.answered > prev.answered) {
      // One tick per answer counted: answers that come in together arrive in one update
      // (the count jumps), and each still gets its own tick, a hair apart.
      const now = getMixer()!.ctx.currentTime;
      const count = Math.min(game.answered - prev.answered, MAX_TICKS_AT_ONCE);
      for (let i = 0; i < count; i++) {
        const pitch = tickPitch(game.answered - count + 1 + i);
        playEffect(sounds.tickUrl, (at) => synthTick(at, pitch), now + i * TICK_SPACING_S, pitch);
      }
    }
    // The ding: a new question starts (not over its own sound or video).
    if (
      sounds.ding &&
      game.state === 'ANSWERING' &&
      (!sameQuestion || prev.state !== 'ANSWERING') &&
      !questionHasOwnSound(game.media)
    ) {
      playEffect(sounds.dingUrl, synthDing);
    }
    // The gong at the reveal — unless the countdown already struck it at zero.
    const struck = countdownGong.current?.questionIndex === game.questionIndex;
    if (
      sounds.gong &&
      !struck &&
      prev.state === 'ANSWERING' &&
      game.state === 'REVEAL' &&
      sameQuestion
    ) {
      playEffect(sounds.gongUrl, synthGong);
    }
  }, [on, sounds, game.state, game.questionIndex, game.answered, game.media]);

  // The countdown: tic… tac… over the last five seconds of the time, on the server's
  // clock, the last tac left out so a clear silence leads to the gong, struck on zero
  // itself (the reveal comes a moment later). Everyone answered before the end, or a
  // pause: what has not sounded yet is called off — the reveal brings the gong.
  useEffect(() => {
    const endsAt = game.endsAt;
    if (!on || !sounds?.countdown || game.state !== 'ANSWERING' || game.paused || !endsAt) {
      return;
    }
    // An end already gone by: the previous question's, until this one's `question:start`
    // arrives — nothing to count down (it would strike the gong now).
    if (endsAt <= serverNow()) return;
    const ctx = getMixer()?.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const toCtx = (serverMs: number) => ctx.currentTime + (serverMs - serverNow()) / 1000;
    const cancels: (() => void)[] = [];
    const first = endsAt - COUNTDOWN_S * 1000;
    // Ten half-beats, the last (a tac) left out.
    for (let slot = 0; slot < COUNTDOWN_S * 2 - 1; slot++) {
      const at = first + slot * 500;
      // Already gone by (a question shorter than the countdown); one just due still sounds.
      if (at < serverNow() - 50) continue;
      const tic = slot % 2 === 0;
      // A sample of the room's: its tic as it is, its tac lower.
      cancels.push(
        playEffect(
          sounds.countdownUrl,
          (when) => synthClick(when ?? toCtx(at), tic ? TIC_HZ : TAC_HZ),
          toCtx(at),
          tic ? 1 : TAC_HZ / TIC_HZ,
        ),
      );
    }
    if (sounds.gong) {
      cancels.push(playEffect(sounds.gongUrl, synthGong, toCtx(endsAt)));
      countdownGong.current = { questionIndex: game.questionIndex, at: endsAt };
    }
    return () => {
      cancels.forEach((cancel) => cancel());
      // Called off before zero: the gong was not struck, the reveal strikes it.
      if (countdownGong.current && countdownGong.current.at > serverNow()) {
        countdownGong.current = null;
      }
    };
  }, [on, sounds, game.state, game.paused, game.endsAt, game.questionIndex]);

  // The music by period (SPECIFICATIONS-MEDIA §9.3): each period of the game plays its
  // music, none, or another period's, at its own volume. The same music goes on from one
  // period to the next; another one never crosses it: the first fades out before its
  // period ends (3 s, when the end is known ahead) or as it ends unforeseen (0.5 s), then
  // the next starts. A music held keeps its place, and comes back where it was unless
  // its period restarts it. Under a step's own sound it makes way (§9), or plays at the
  // room's level for it.
  const periods = on ? (sounds?.music ?? null) : null;
  // The answers open: not before the reading of the question (nor its listening).
  const [answersOpen, setAnswersOpen] = useState(false);
  useEffect(() => {
    const opens = game.startedAt;
    if (opens == null) {
      setAnswersOpen(true);
      return;
    }
    const left = opens - serverNow();
    setAnswersOpen(left <= 0);
    if (left <= 0) return;
    const timer = setTimeout(() => setAnswersOpen(true), left);
    return () => clearTimeout(timer);
  }, [game.startedAt]);
  // The step on screen whose own sound the music makes way for: the slide, or the
  // question while it is up (its reveal and standings take their period's music back).
  const step =
    game.state === 'SLIDE_SHOW'
      ? (game.slide ?? null)
      : game.state === 'ANSWERING' || game.state === 'QUESTION_SHOW'
        ? { media: game.media, mediaStartAt: game.mediaStartAt, anchor: game.anchor }
        : null;
  const ownSound = questionHasOwnSound(step?.media);
  const mediaEnd = ownSound ? mediaEndsAt(step?.media, step?.mediaStartAt, step?.anchor) : null;
  const [mediaOver, setMediaOver] = useState(false);
  useEffect(() => {
    setMediaOver(false);
    if (mediaEnd === null) return;
    const left = mediaEnd - serverNow();
    if (left <= 0) {
      setMediaOver(true);
      return;
    }
    const timer = setTimeout(() => setMediaOver(true), left);
    return () => clearTimeout(timer);
  }, [mediaEnd]);
  const makingWay = ownSound && !mediaOver;
  const underStep = sounds?.musicUnderStep ?? 0;
  const outForStep = makingWay && underStep === 0;

  // The period: waiting for a media carries the one before it on.
  const raw = musicPeriodOf(game.state, answersOpen, game.paused);
  const carried = useRef<MusicPeriod | 'silent'>('silent');
  const period = raw === 'carry' ? carried.current : raw;
  useEffect(() => {
    if (raw !== 'carry') carried.current = raw;
  }, [raw]);
  const target = periods && period !== 'silent' ? resolveMusic(periods, period) : null;

  // Every music a period plays, loaded once and kept: each keeps its own place.
  const urls = periods
    ? [...new Set(MUSIC_PERIODS.map((p) => resolveMusic(periods, p)?.url).filter(Boolean))]
    : [];
  const urlsKey = urls.join('\n');
  const tracks = useRef(new Map<string, ReturnType<typeof loopTrack>>());
  const [loaded, setLoaded] = useState(0);
  useEffect(() => {
    let cancelled = false;
    for (const url of urlsKey ? urlsKey.split('\n') : []) {
      if (tracks.current.has(url)) continue;
      void loadSound(url).then((buffer) => {
        if (cancelled || !buffer || tracks.current.has(url)) return;
        tracks.current.set(
          url,
          loopTrack(buffer, 'music', {
            fadeInS: TRACK_FADE_S,
            fadeOutS: TRACK_FADE_S,
            gain: soundGain(url),
          }),
        );
        setLoaded((n) => n + 1);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [urlsKey]);
  useEffect(() => {
    const all = tracks.current;
    return () => {
      all.forEach((t) => t.hold());
      all.clear();
    };
  }, []);
  // Sound unlocked while the music should already play (the lobby): it starts then.
  const contextRunning = useContextRunning(urls.length > 0);

  // What plays now, and until when a fade-out ahead of a known end lasts (server ms).
  const playing = useRef<{ url: string; period: MusicPeriod; fadeOut: boolean } | null>(null);
  const fadedUntil = useRef(0);
  const volume = useRef(0);
  const mute = !!sounds && ((room && sounds.muted) || sounds.musicMuted);
  // The channel's level, over the period's own volume.
  const channel = sounds?.musicLevel ?? 1;
  const applyVolume = (v: number) => {
    volume.current = v;
    setRoomLevel('music', mute ? 0 : v * channel);
  };
  useEffect(() => {
    setRoomLevel('music', mute ? 0 : volume.current * channel);
  }, [mute, channel]);

  const want = target && !outForStep && contextRunning && period !== 'silent' ? target : null;
  useEffect(() => {
    const cur = playing.current;
    const changed = !!cur && cur.period !== period;
    if (want && cur && cur.url === want.url && !(changed && want.restart)) {
      // The same music goes on: only its volume moves.
      tracks.current.get(want.url)?.play();
      playing.current = { url: want.url, period: period as MusicPeriod, fadeOut: want.fadeOut };
      applyVolume(want.volume);
      return;
    }
    let delayS = 0;
    if (cur) {
      const ahead = (fadedUntil.current - serverNow()) / 1000;
      // Already fading out before a known end: the next waits for it, not longer than
      // an unforeseen end would.
      delayS =
        ahead > 0
          ? Math.min(ahead, MUSIC_FADE_UNFORESEEN_S)
          : outForStep || cur.fadeOut
            ? MUSIC_FADE_UNFORESEEN_S
            : FADE_OUT_S;
      // Held in every case: a fade ahead under way has nothing left to hold, but one
      // that came while the music waited to start found nothing to fade, and the music
      // started after it — it would play on under the next one.
      tracks.current.get(cur.url)?.hold(delayS);
      playing.current = null;
    }
    fadedUntil.current = 0;
    if (!want || !period || period === 'silent') return;
    const track = tracks.current.get(want.url);
    if (!track) return; // still loading: this runs again once it is
    const start = () => {
      if (want.restart && cur?.period !== period) track.rewind();
      applyVolume(want.volume);
      track.play();
    };
    playing.current = { url: want.url, period, fadeOut: want.fadeOut };
    if (delayS <= 0) {
      start();
      return;
    }
    const timer = setTimeout(start, delayS * 1000);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `want` is read through its fields
  }, [want?.url, want?.restart, want?.fadeOut, want?.volume, period, outForStep, loaded]);

  // A period's end known ahead, the next playing another music: fade out to end on it.
  const end =
    periods && period !== 'silent'
      ? knownEnd(period, {
          startedAt: game.startedAt,
          endsAt: game.endsAt,
          autoNextAt: game.autoNextAt,
          autoNextPeriod: game.autoNextPeriod,
        })
      : null;
  const fadeAhead = !!end && !!periods && fadesBeforeEnd(periods, period as MusicPeriod, end.next);
  useEffect(() => {
    if (!end || !fadeAhead) return;
    const go = () => {
      const cur = playing.current;
      if (!cur) return;
      const leftS = Math.max((end.at - serverNow()) / 1000, FADE_OUT_S);
      tracks.current.get(cur.url)?.hold(Math.min(MUSIC_FADE_KNOWN_END_S, leftS));
      fadedUntil.current = serverNow() + Math.min(MUSIC_FADE_KNOWN_END_S, leftS) * 1000;
    };
    const wait = end.at - MUSIC_FADE_KNOWN_END_S * 1000 - serverNow();
    if (wait <= 0) {
      go();
      return;
    }
    const timer = setTimeout(go, wait);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `end` is read through its fields
  }, [end?.at, end?.next, fadeAhead, period, loaded]);

  // Under a step's own sound at the room's level for it, when the host raised it (§9.3).
  useEffect(() => {
    if (!on) return;
    setBusDuck('music', makingWay && underStep > 0 ? underStep : 1);
  }, [on, makingWay, underStep]);
  useEffect(() => {
    if (!on) return;
    return () => setBusDuck('music', 1);
  }, [on]);
}
