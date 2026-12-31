import type { MotionStyle } from '@quiz-dock/contracts';
import { useLiveTheme } from '../theme';

/**
 * How the live screens move (UI system §1.8), in seconds: the one place to tune
 * the pace. Short on purpose — nothing in the game waits for an animation.
 */
export const MOTION = {
  /** The previous step's background fading out over the new one. */
  fade: 0.5,
  /** Each top-level element of a step coming in… */
  enter: 0.35,
  /** …after the background has started to change… */
  enterDelay: 0.2,
  /** …one after the other. */
  stagger: 0.08,
  /** A row sliding to its new place, a bar filling. */
  move: 0.7,
  /** A score counting up to its new value. */
  count: 0.9,
  /** A count that changes, a mark that appears. */
  pop: 0.3,
  /** One operation of an answer's points counting (the time's share, a hint's, the streak's)… */
  part: 0.36,
  /** …and the rest before the next. */
  rest: 0.14,
  /** How long what a player has just earned is read before it is added to their score. */
  beat: 0.6,
  /** Between two steps of the final podium; the winner is waited for longer. */
  podium: 1.4,
  /** How far below its place a step's element starts, in the text's own size (em). */
  rise: 0.75,
};
export type Motion = typeof MOTION;

/**
 * The pace each motion style of a quiz theme sets (docs/themes.md); `standard` is the
 * one above. The room's *Animations* switch and the device's reduced motion still win.
 */
export const MOTION_BY_STYLE: Record<MotionStyle, Motion> = {
  standard: MOTION,
  sober: {
    fade: 0.4,
    enter: 0.25,
    enterDelay: 0.1,
    stagger: 0,
    move: 0.5,
    count: 0.5,
    pop: 0.2,
    part: 0.28,
    rest: 0.1,
    beat: 0.4,
    podium: 0.9,
    rise: 0,
  },
  dynamic: {
    fade: 0.35,
    enter: 0.3,
    enterDelay: 0.1,
    stagger: 0.06,
    move: 0.55,
    count: 0.7,
    pop: 0.35,
    part: 0.3,
    rest: 0.1,
    beat: 0.5,
    podium: 1.2,
    rise: 1.1,
  },
  festive: {
    fade: 0.6,
    enter: 0.45,
    enterDelay: 0.2,
    stagger: 0.12,
    move: 0.8,
    count: 1.1,
    pop: 0.45,
    part: 0.42,
    rest: 0.18,
    beat: 0.7,
    podium: 1.7,
    rise: 1.5,
  },
};

/** The pace of the live screen this is drawn in: its quiz theme's style. */
export function useMotion(): Motion {
  return MOTION_BY_STYLE[useLiveTheme()?.motion.style ?? 'standard'];
}

/** Fast out, soft landing: what comes in settles instead of stopping. */
export const EASE_OUT = [0.22, 1, 0.36, 1] as const;

/**
 * When each step of the final podium starts to rise, from the last to the first, and when
 * it has all been seen: what would tell the winner (the standings beside it, a phone's own
 * rank) waits for that.
 */
export function podiumTimes(motion: Motion, count: number): { steps: number[]; end: number } {
  const steps: number[] = [];
  let at = motion.enterDelay + 0.2;
  for (let i = 0; i < count; i++) {
    // The winner last, after a longer wait, unless there is nobody else to wait after.
    if (i > 0) at += motion.podium * (i === count - 1 ? 1.5 : 1);
    steps.push(at);
  }
  return { steps, end: count ? at + 0.9 : 0 };
}

/** When each row of a list comes in, one by one, faster and faster (s, from its start). */
export function rowTimes(motion: Motion, count: number): number[] {
  const times: number[] = [];
  let at = 0;
  let gap = motion.podium * 0.32;
  for (let i = 0; i < count; i++) {
    times.push(at);
    at += gap;
    gap = Math.max(0.06, gap * 0.75);
  }
  return times;
}
