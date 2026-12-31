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

type Part = { kind: 'hint' | 'fifty' | 'streak'; by: number };

/**
 * An answer's points as they add up: what it earned, less what the hint and the 50:50 took,
 * plus its streak; `at`: when each starts to count, `end`: when it is all told.
 */
export function tallyOf(result: PersonalResult, motion: Motion) {
  const parts: Part[] = [
    ...(result.hint?.lost ? [{ kind: 'hint' as const, by: -result.hint.lost }] : []),
    ...(result.fifty?.lost ? [{ kind: 'fifty' as const, by: -result.fifty.lost }] : []),
    ...(result.streak ? [{ kind: 'streak' as const, by: result.streak.bonus }] : []),
  ];
  const stops = [0, result.points - parts.reduce((sum, part) => sum + part.by, 0)];
  const at = [motion.enter + motion.enterDelay];
  for (const part of parts) {
    stops.push(stops[stops.length - 1] + part.by);
    at.push(at[at.length - 1] + motion.count + motion.beat * 0.5);
  }
  return { parts, stops, at, end: at[at.length - 1] + motion.count };
}

/** The points an answer earned, counted up in front of the player, each part named as it counts. */
export function PointsTally({ result, playKey }: { result: PersonalResult; playKey: string }) {
  const { t } = useTranslation('live');
  const motion = useMotion();
  const { parts, stops, at, end } = tallyOf(result, motion);
  const fresh = useOnce(`${playKey}:points`, end);
  const shown = useSum(fresh ? stops : stops.slice(-1), at);
  const timeOf = (kind: Part['kind']) => {
    const i = parts.findIndex((p) => p.kind === kind);
    return fresh && i >= 0 ? at[i + 1] : null;
  };
  return (
    <>
      <p className="text-[1.75em] font-bold tabular-nums">
        {t('player.points', { points: shown })}
      </p>
      {result.hint ? (
        // What the hint took: its share, and the points it cost.
        <Line at={timeOf('hint')} className="text-warning-text">
          {t('hint.penaltyApplied', { penalty: result.hint.penaltyPct, lost: result.hint.lost })}
        </Line>
      ) : null}
      {result.fifty ? (
        <Line at={timeOf('fifty')} className="text-warning-text">
          {t('fifty.penaltyApplied', { penalty: result.fifty.penaltyPct, lost: result.fifty.lost })}
        </Line>
      ) : null}
      {result.streak ? (
        <Line at={timeOf('streak')} className="text-success-text">
          {t('player.streak', { length: result.streak.length, bonus: result.streak.bonus })}
        </Line>
      ) : null}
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
  const from = result && gain > 0 ? tallyOf(result, motion).end + motion.beat * 0.5 : 0;
  const fresh = useOnce(`${playKey}:score`, from + motion.count) && gain > 0;
  const score = useSum(fresh ? [you.score - gain, you.score] : [you.score], [from]);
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
