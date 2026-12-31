import { useEffect, useState } from 'react';
import { serverNow } from './clock';

/**
 * Chrono visuel dérivé des **timestamps serveur** (P3-FRONT-4). On ne compte pas
 * un délai local : on calcule le restant depuis `endsAt` (ms epoch serveur) à
 * chaque tick, ce qui reste juste après un re-render, un late join ou une reprise.
 * `endsAt = null` (hors question) → `null`. Compensation de latence = P4 (`latencyMs=0`).
 */
export function useCountdown(endsAt: number | null): number | null {
  const [now, setNow] = useState(() => serverNow());

  useEffect(() => {
    if (endsAt === null) return;
    setNow(serverNow());
    // Once the deadline is past the display stays at 0: stop, or the page would
    // re-render four times a second until the end of the game (reveal, podium…).
    const id = setInterval(() => {
      const t = serverNow();
      setNow(t);
      if (t >= endsAt) clearInterval(id);
    }, 250);
    return () => clearInterval(id);
  }, [endsAt]);

  if (endsAt === null) return null;
  return Math.max(0, Math.ceil((endsAt - now) / 1000));
}

/** What a step's clock shows, a question's or a slide's. */
export interface StepClock {
  /** Stood still by the server (the game paused). */
  paused: boolean;
  /** Seconds left, rounded up. */
  remaining: number;
  /** The whole of what is counted, for the bar. */
  totalS: number;
}

/**
 * What a question's clock shows: the same on the screen, the phones and the console. Its
 * whole is the answers' window, or the listening.
 */
export interface QuestionClock extends StepClock {
  /** Listen first, before the answers open: the count is to their opening. */
  listening: boolean;
  /**
   * The reading window, before the answers open (no listening): the clock stands at
   * the answers' whole time, which only starts once they open.
   */
  reading: boolean;
}

/**
 * The clock of the question being answered, from the server's timestamps (so a
 * late join, a re-render or a resume shows the same as everyone): the answers'
 * window as it is now (lengthened by the host too), or, listen first, the
 * listening before it. Paused, what the server froze, which tells both apart.
 * Null out of a question being answered.
 */
export function useQuestionClock(view: {
  state: string | null;
  paused: boolean;
  pausedRemainingMs: number | null;
  /** Drawn with no game (a preview): the clock stands at its full time. */
  still?: boolean;
  /** Still, seconds from the answers' opening it stands at; negative, the reading. */
  stillAtS?: number;
  question: {
    startedAt: number;
    endsAt: number;
    listenFirst?: boolean;
    mediaStartAt?: number | null;
  } | null;
}): QuestionClock | null {
  const q = view.question;
  const live = view.state === 'ANSWERING' && !view.paused && !view.still && q !== null;
  const toEnd = useCountdown(live ? q.endsAt : null);
  const toOpen = useCountdown(live ? q.startedAt : null);
  const frozen = view.paused && view.pausedRemainingMs != null;
  const still = !!view.still && (view.state === 'QUESTION_SHOW' || view.state === 'ANSWERING');
  if (!q || (!live && !frozen && !still)) return null;
  const windowS = (q.endsAt - q.startedAt) / 1000;
  // A preview: standing at its moment (the whole time by default), neither counting nor paused.
  if (still) {
    const atS = view.stillAtS ?? 0;
    const before = atS < 0;
    return {
      listening: !!q.listenFirst && before,
      reading: !q.listenFirst && before,
      paused: false,
      remaining: before ? (q.listenFirst ? Math.ceil(-atS) : windowS) : Math.ceil(windowS - atS),
      totalS: before && q.listenFirst ? -atS : windowS,
    };
  }
  const listenS = (q.startedAt - (q.mediaStartAt ?? q.startedAt)) / 1000;
  if (frozen) {
    const leftS = (view.pausedRemainingMs ?? 0) / 1000;
    const before = leftS > windowS;
    const listening = !!q.listenFirst && before;
    const reading = !q.listenFirst && before;
    return {
      listening,
      reading,
      paused: true,
      remaining: Math.ceil(listening ? leftS - windowS : reading ? windowS : leftS),
      totalS: listening ? listenS : windowS,
    };
  }
  const before = (toOpen ?? 0) > 0;
  const listening = !!q.listenFirst && before;
  const reading = !q.listenFirst && before;
  return {
    listening,
    reading,
    paused: false,
    remaining: (listening ? toOpen : reading ? Math.ceil(windowS) : toEnd) ?? 0,
    totalS: listening ? listenS : windowS,
  };
}

/**
 * The clock of a slide the game leaves by itself (auto mode, a display time): what is left
 * of it, or, paused, its whole time, which starts again once resumed. Null when the host
 * is the one to go on, and in a preview.
 */
export function useSlideClock(view: {
  state: string | null;
  mode: string;
  paused: boolean;
  still?: boolean;
  autoNextAt: number | null;
  autoNextMs: number | null;
}): StepClock | null {
  const timed =
    view.state === 'SLIDE_SHOW' && view.mode === 'auto' && !view.still && !!view.autoNextMs;
  const left = useCountdown(timed && !view.paused ? view.autoNextAt : null);
  if (!timed) return null;
  const totalS = Math.ceil((view.autoNextMs ?? 0) / 1000);
  if (view.paused) return { paused: true, remaining: totalS, totalS };
  return left === null ? null : { paused: false, remaining: left, totalS };
}
