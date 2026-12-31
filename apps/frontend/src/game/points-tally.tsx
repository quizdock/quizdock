import type { PersonalResult } from '@quiz-dock/contracts';
import { animate } from 'motion/react';
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { useMotionLevel } from './motion/level';
import { useAfterPodium, useSum } from './motion/primitives';
import { type Motion, useMotion } from './motion/tokens';

/** The sums already played, by question: a screen drawn again shows the result alone. */
const summed = new Set<string>();

/** Whether this sum is still to play; it counts as played once over, or left. */
function useOnce(key: string, seconds: number): boolean {
  const [fresh] = useState(() => !summed.has(key));
  useEffect(() => {
    const done = setTimeout(() => summed.add(key), seconds * 1000);
    return () => {
      clearTimeout(done);
      summed.add(key);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once a sum
  }, [key]);
  return fresh;
}

type Kind = 'double' | 'time' | 'credit' | 'hint' | 'fifty' | 'streak';
/** One operation of the calculation: what it adds to the points, or takes from them. */
interface Part {
  kind: Kind;
  by: number;
}

/** Points above which a question's are said to be doubled. */
const USUAL_POINTS = 1000;

/**
 * An answer's points as they are worked out (docs/scoring.md): the question's own, less what
 * the time, a partial credit, the hint and the 50:50 took, plus the streak. `at`: when each
 * operation starts to count, `end`: when it is all told. An older server says less of it: the
 * sum then starts from what is known.
 */
export function tallyOf(result: PersonalResult, motion: Motion) {
  const taken = (result.hint?.lost ?? 0) + (result.fifty?.lost ?? 0);
  const earned = result.points - (result.streak?.bonus ?? 0) + taken;
  const { base, timed } = result.sum ?? { base: earned, timed: earned };
  const usual = Math.min(base, USUAL_POINTS);
  const all: Part[] = [
    { kind: 'double', by: base - usual },
    { kind: 'time', by: timed - base },
    { kind: 'credit', by: earned - timed },
    { kind: 'hint', by: -(result.hint?.lost ?? 0) },
    { kind: 'fifty', by: -(result.fifty?.lost ?? 0) },
    { kind: 'streak', by: result.streak?.bonus ?? 0 },
  ];
  const parts = all.filter((part) => part.by !== 0);
  const stops = [0, usual];
  const at = [motion.enter];
  for (const part of parts) {
    stops.push(stops[stops.length - 1] + part.by);
    at.push(at[at.length - 1] + motion.part + motion.rest);
  }
  return { parts, stops, at, end: at[at.length - 1] + motion.part };
}

const TONE: Record<Kind, string> = {
  double: 'text-success-text',
  time: 'text-muted-foreground',
  credit: 'text-muted-foreground',
  hint: 'text-warning-text',
  fifty: 'text-warning-text',
  streak: 'text-success-text',
};

/** The points an answer earned, worked out in front of the player, each operation named. */
export function PointsTally({ result, playKey }: { result: PersonalResult; playKey: string }) {
  const { t } = useTranslation('live');
  const motion = useMotion();
  const { parts, stops, at, end } = tallyOf(result, motion);
  const fresh = useOnce(`${playKey}:points`, end);
  const shown = useSum(fresh ? stops : stops.slice(-1), at, motion.part);
  const words: Record<Kind, ((by: number) => string) | null> = {
    double: () => t('rules.double'),
    time: (by) => t('player.speed', { lost: -by }),
    credit: () =>
      result.closestRank
        ? t('player.yourClosest', {
            rank: result.closestRank,
            distance: +(result.distance ?? 0).toFixed(2),
          })
        : t('player.yourCredit', { percent: Math.round((result.credit ?? 0) * 100) }),
    hint: result.hint
      ? (by) => t('hint.penaltyApplied', { penalty: result.hint?.penaltyPct, lost: -by })
      : null,
    fifty: result.fifty
      ? (by) => t('fifty.penaltyApplied', { penalty: result.fifty?.penaltyPct, lost: -by })
      : null,
    streak: (by) => t('player.streak', { length: result.streak?.length, bonus: by }),
  };
  // Said even when they change nothing: a help that took no point, the place among the closest.
  const said: { kind: Kind; by: number; at: number | null }[] = [
    ...parts.map((part, i) => ({ ...part, at: fresh ? at[i + 1] : null })),
    ...(['credit', 'hint', 'fifty'] as const)
      .filter(
        (kind) =>
          !parts.some((part) => part.kind === kind) &&
          (kind === 'credit' ? result.closestRank : result[kind]),
      )
      .map((kind) => ({ kind, by: 0, at: null })),
  ];
  return (
    <>
      <p className="text-[1.75em] font-bold tabular-nums">
        {t('player.points', { points: shown })}
      </p>
      {said.map((part) => (
        <Line key={part.kind} at={part.at} className={TONE[part.kind]}>
          {words[part.kind]?.(part.by)}
        </Line>
      ))}
    </>
  );
}

/** A part of the sum, coming in as it counts (`at`, in seconds; null: there from the start). */
function Line({
  at,
  className,
  children,
}: {
  at: number | null;
  className: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLParagraphElement>(null);
  const still = useMotionLevel() !== 'full';
  const motion = useMotion();
  useLayoutEffect(() => {
    if (!ref.current || at === null || still) return;
    void animate(
      ref.current,
      { opacity: [0, 1], scale: [0.8, 1] },
      { delay: at, duration: motion.pop },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once a sum
  }, []);
  return (
    <p ref={ref} className={`text-[1em] ${className}`}>
      {children}
    </p>
  );
}

/** The score takes the points in quicker here than on the standings, which the whole room follows. */
const SCORE = 0.6;

/** The player's score and place after an answer: its points are added once they are told. */
export function ScoreLine({
  you,
  result,
  solo,
  playKey,
}: {
  you: { rank: number; score: number };
  result?: PersonalResult | null;
  solo: boolean;
  playKey: string;
}) {
  const { t } = useTranslation('live');
  const motion = useMotion();
  const gain = result?.points ?? 0;
  const from = result && gain > 0 ? tallyOf(result, motion).end + motion.rest : 0;
  const fresh = useOnce(`${playKey}:score`, from + SCORE * motion.count) && gain > 0;
  const score = useSum(
    fresh ? [you.score - gain, you.score] : [you.score],
    [from],
    SCORE * motion.count,
  );
  return (
    <p className="w-full border-t pt-[1em] text-[1.5em] tabular-nums">
      {solo ? (
        // Alone: no rank, the score so far.
        <Trans
          t={t}
          i18nKey="player.solo.score"
          values={{ score }}
          components={{ b: <span className="font-bold" /> }}
        />
      ) : (
        <Trans
          t={t}
          i18nKey="player.rankLineShort"
          values={{ rank: you.rank, score }}
          components={{
            b: <span className="font-bold" />,
            muted: <span className="text-muted-foreground" />,
          }}
        />
      )}
    </p>
  );
}

/** A player's own place at the podium: not before the projection has named the winner. */
export function AfterPodium({ steps, children }: { steps: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useAfterPodium(ref, steps, 'you');
  return <div ref={ref}>{children}</div>;
}
