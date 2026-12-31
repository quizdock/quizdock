import { animate, stagger } from 'motion/react';
import { useMotionLevel } from './level';
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { EASE_OUT, podiumTimes, rowTimes, useMotion } from './tokens';

/** A count that beats when it changes (answers coming in). */
export function Pulse({ value, className }: { value: number | string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const last = useRef(value);
  const level = useMotionLevel();
  const motion = useMotion();
  const reduced = level !== 'full';
  useEffect(() => {
    if (last.current === value || reduced || !ref.current) {
      last.current = value;
      return;
    }
    last.current = value;
    void animate(ref.current, { scale: [1.3, 1] }, { duration: motion.pop, ease: 'easeOut' });
  }, [value, reduced, motion]);
  return (
    <span ref={ref} className={className} style={{ display: 'inline-block' }}>
      {value}
    </span>
  );
}

/** The last standings a list showed, by what it tracks: where each player comes from. */
const shownStandings = new Map<string, Map<string, { rank: number; score: number }>>();

/**
 * A ranked list (`[data-row]` items keyed by player, `[data-score]` inside): each
 * row slides from its previous place to the new one, what it has just earned shows
 * (`[data-gain]`) and is added to its score, the score's bar (`[data-bar]`) growing along. The
 * list is rebuilt at every step, so the previous standings are remembered here,
 * per `track`, from one showing to the next. A leader set apart (`data-place="top"`)
 * does not slide: it rises into its place when it has just taken it.
 */
export function useStandingsMotion(
  ref: RefObject<HTMLElement | null>,
  rows: { nickname: string; rank: number; score: number }[],
  track = 'standings',
  /** The quiz's first standings: everybody comes from 0. */
  first = false,
) {
  const level = useMotionLevel();
  const motion = useMotion();
  const reduced = level !== 'full';
  const signature = rows.map((r) => `${r.nickname}:${r.rank}:${r.score}`).join('|');
  useLayoutEffect(() => {
    const before = shownStandings.get(track);
    shownStandings.set(
      track,
      new Map(rows.map((r) => [r.nickname, { rank: r.rank, score: r.score }])),
    );
    const list = ref.current;
    if (!list || reduced || (!before && !first)) return;
    const items = Array.from(list.querySelectorAll<HTMLElement>('[data-row]'));
    const listed = items.filter((el) => el.dataset.place !== 'top');
    if (items.length < 2) return;
    const pitch = listed.length > 1 ? listed[1].offsetTop - listed[0].offsetTop : 0;
    const last = rows.length;
    const top = Math.max(0, ...rows.map((r) => r.score));
    const topBefore = first
      ? top
      : Math.max(1, ...[...(before?.values() ?? [])].map((r) => r.score));
    // The rows' places by rank: in one column or several, a row moves from its old rank's.
    const places = new Map(
      listed.map((el) => [Number(el.dataset.rank), { x: el.offsetLeft, y: el.offsetTop }]),
    );
    items.forEach((el) => {
      const row = rows.find((r) => r.nickname === el.dataset.row);
      if (!row) return;
      const was = first ? undefined : before?.get(row.nickname);
      const scored = first ? 0 : was?.score;
      if (el.dataset.place === 'top') {
        if (was?.rank !== row.rank) {
          void animate(
            el,
            { opacity: [0, 1], y: [`${motion.rise * 2}em`, '0em'] },
            { duration: motion.move, ease: EASE_OUT },
          );
        }
      } else {
        const from = was && places.get(was.rank);
        if (from) {
          const x = from.x - el.offsetLeft;
          const y = from.y - el.offsetTop;
          if (x || y) {
            void animate(el, { x: [x, 0], y: [y, 0] }, { duration: motion.move, ease: EASE_OUT });
          }
        } else if (!first) {
          // A newcomer to the list comes from just below it; a former leader, from above.
          const shift = (was ? Math.min(was.rank, last + 1) : last + 1) - row.rank;
          if (shift !== 0 && pitch > 0) {
            void animate(el, { y: [shift * pitch, 0] }, { duration: motion.move, ease: EASE_OUT });
          }
        }
      }
      const score = el.querySelector<HTMLElement>('[data-score]');
      if (!score || scored === undefined || scored === row.score) return;
      const gained = row.score - scored;
      const gain = el.querySelector<HTMLElement>('[data-gain]');
      // Read first, then added.
      const delay = gain && gained > 0 ? motion.move + motion.beat : 0;
      if (gain && gained > 0) {
        gain.textContent = `+${gained}`;
        void animate(
          gain,
          { opacity: [0, 1, 1, 0], scale: [0.6, 1, 1, 0.8] },
          {
            delay: motion.move * 0.5,
            duration: motion.beat + motion.move,
            times: [0, 0.2, 0.75, 1],
          },
        );
      }
      score.textContent = String(scored);
      void animate(scored, row.score, {
        delay,
        duration: motion.count,
        ease: 'easeOut',
        onUpdate: (v) => (score.textContent = String(Math.round(v))),
      });
      const bar = el.querySelector<HTMLElement>('[data-bar]');
      if (bar && top > 0) {
        void animate(
          bar,
          { width: [`${(scored / topBefore) * 100}%`, bar.style.width] },
          { delay, duration: motion.count, ease: 'easeOut' },
        );
      }
    });
    // Only a new showing of the standings moves; a re-render with the same rows does not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, track, reduced, motion]);
}

/**
 * A reveal (`[data-fill]` bars, `[data-dim]` rows, `[data-mark]` ticks): the bars
 * fill from zero together, then the wrong answers step back and the tick pops.
 */
export function useRevealMotion(ref: RefObject<HTMLElement | null>, key: string) {
  const level = useMotionLevel();
  const motion = useMotion();
  const reduced = level !== 'full';
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root || reduced) return;
    const fills = Array.from(root.querySelectorAll<HTMLElement>('[data-fill]'));
    fills.forEach((el, i) => {
      const width = el.style.width || '0%';
      void animate(
        el,
        { width: ['0%', width] },
        { duration: motion.move, delay: 0.05 * i, ease: EASE_OUT },
      );
    });
    const after = motion.move;
    const dim = root.querySelectorAll<HTMLElement>('[data-dim]');
    if (dim.length)
      void animate(dim, { opacity: [1, 0.5] }, { delay: after, duration: motion.pop });
    const marks = root.querySelectorAll<HTMLElement>('[data-mark]');
    if (marks.length) {
      void animate(
        marks,
        { scale: [0, 1.25, 1], opacity: [0, 1] },
        { delay: after, duration: motion.pop },
      );
    }
  }, [key, reduced, ref, motion]);
}

/**
 * A podium (`[data-podium-step]` blocks with their rank, `[data-podium-who]` above them),
 * taken slowly: the third, the second, then the first after a longer wait, each winner
 * arriving once their step has risen.
 */
export function usePodiumMotion(ref: RefObject<HTMLElement | null>, key: string) {
  const level = useMotionLevel();
  const motion = useMotion();
  const reduced = level !== 'full';
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root || reduced) return;
    const steps = Array.from(root.querySelectorAll<HTMLElement>('[data-podium-step]')).sort(
      (a, b) => Number(b.dataset.podiumStep) - Number(a.dataset.podiumStep),
    );
    const times = podiumTimes(motion, steps.length).steps;
    steps.forEach((step, i) => {
      const at = times[i];
      const block = step.querySelector<HTMLElement>('[data-podium-block]');
      if (block) {
        block.style.transformOrigin = 'bottom';
        void animate(block, { scaleY: [0, 1] }, { delay: at, duration: 0.6, ease: EASE_OUT });
      }
      const who = step.querySelectorAll<HTMLElement>('[data-podium-who]');
      if (who.length) {
        void animate(
          who,
          { opacity: [0, 1], y: ['-1em', '0em'] },
          {
            delay: stagger(0.05, { startDelay: at + 0.4 }),
            duration: 0.4,
            ease: 'easeOut',
          },
        );
      }
    });
    // Its pace is the theme's, known with the podium: never played again for it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, reduced, ref]);
}

/**
 * What follows a podium: it comes in once its `count` steps have been seen, a list
 * (`[data-row]`) row by row, faster and faster.
 */
export function useAfterPodium(ref: RefObject<HTMLElement | null>, count: number, key: string) {
  const level = useMotionLevel();
  const motion = useMotion();
  const reduced = level !== 'full';
  useLayoutEffect(() => {
    if (!ref.current || reduced || count === 0) return;
    const { end } = podiumTimes(motion, count);
    void animate(ref.current, { opacity: [0, 1] }, { delay: end, duration: motion.enter });
    const rows = Array.from(ref.current.querySelectorAll<HTMLElement>('[data-row]'));
    const times = rowTimes(motion, rows.length);
    rows.forEach((row, i) => {
      void animate(
        row,
        { opacity: [0, 1], x: [`${motion.rise * 2}em`, '0em'] },
        { delay: end + motion.enter + times[i], duration: motion.pop, ease: EASE_OUT },
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once a podium, as its steps
  }, [key, reduced, ref]);
}

/** Where a sum stands `now`: at a stop, or on its way to the next, quick then slowing. */
export function sumAt(
  stops: number[],
  times: { from: number; lasts: number }[],
  now: number,
): number {
  let value = stops[0];
  times.forEach(({ from, lasts }, i) => {
    if (now <= from) return;
    const part = Math.min(1, (now - from) / lasts);
    value = stops[i] + (stops[i + 1] - stops[i]) * (1 - (1 - part) ** 3);
  });
  return Math.round(value);
}

/**
 * A number that goes through `stops`, one after the other: what an answer earned, less
 * what a hint took, plus its streak. `at`: when each starts, `lasts`: how long it
 * counts (s). The last one at once
 * without motion.
 */
export function useSum(stops: number[], at: number[], lasts: number): number {
  const level = useMotionLevel();
  const reduced = level !== 'full';
  const last = stops[stops.length - 1] ?? 0;
  const [shown, setShown] = useState(reduced ? last : (stops[0] ?? 0));
  const key = stops.join('|');
  useEffect(() => {
    if (reduced) return setShown(last);
    if (stops.length < 2) return setShown(last);
    // One clock for the whole sum: each part counts within its own time.
    const times = stops.slice(1).map((_, i) => ({
      from: at[i] ?? 0,
      lasts,
    }));
    const end = Math.max(...times.map((time) => time.from + time.lasts));
    const run = animate(0, end, {
      duration: end,
      ease: 'linear',
      onUpdate: (now) => setShown(sumAt(stops, times, now)),
    });
    return () => run.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new sum only
  }, [key, reduced]);
  return shown;
}
