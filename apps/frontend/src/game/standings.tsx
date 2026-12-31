import type { LeaderboardRow, RoomStandingsPayload } from '@quiz-dock/contracts';
import { type ReactNode, type Ref, type RefObject, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { Avatar } from './avatar';
import { useAfterPodium, usePodiumMotion, useStandingsMotion } from './motion/primitives';
import { BACKDROP_EDGE, BACKDROP_PANEL } from './surface';

/**
 * Rankings on the live screens and the console, drawn from the same pieces: a row
 * (`StandingsRow`), the steps of the first three (`Steps`), one beside the other
 * (`BesidePodium`). `StandingsBoard` is what shows between two questions, `PodiumBoard` the
 * end of a quiz.
 */

/** Points just earned, beside the score they go to: written and shown by the motion alone. */
const GAIN = 'text-success-text font-bold tabular-nums opacity-0';

/** One player of a ranked list: rank, avatar, nickname, score, on a bar as long as the score. */
function StandingsRow({
  row,
  topScore,
  me,
}: {
  row: LeaderboardRow;
  topScore: number;
  me: boolean;
}) {
  const { t } = useTranslation('live');
  const pct = topScore > 0 ? Math.round((row.score / topScore) * 100) : 0;
  return (
    <li
      // A player keeps their row from one showing to the next: it slides to its new place.
      data-row={row.nickname}
      data-rank={row.rank}
      data-you={me || undefined}
      className={cn(
        // Its own band under the score's bar: a row stays a row at 0 points, in either mode.
        'qd-leaderboard-row bg-muted/50 relative flex items-center gap-[0.5em] overflow-hidden rounded-[0.3em] px-[0.75em] py-[0.4em]',
        me ? 'ring-primary font-semibold ring-2' : '',
      )}
    >
      {/* Barre de progression (fond) : largeur ∝ score / score du leader. */}
      <div
        data-bar
        className={cn('absolute inset-y-0 left-0', me ? 'bg-primary/25' : 'bg-primary/15')}
        style={{ width: `${pct}%` }}
        aria-hidden
      />
      {/* The same room for one figure or two: the avatars stand in a line. */}
      <span className="text-muted-foreground relative w-[1.6em] shrink-0 text-right tabular-nums">
        {row.rank}.
      </span>
      <Avatar
        name={row.avatar || row.nickname}
        size="1.75em"
        remote={row.remote ? t('control.remote') : undefined}
      />
      <span className="relative min-w-0 flex-1 truncate text-left" title={row.nickname}>
        {row.nickname}
      </span>
      {/* What it has just earned, while it is being added. */}
      <span data-gain className={cn(GAIN, 'relative')} aria-hidden />
      <span data-score className="relative tabular-nums">
        {row.score}
      </span>
    </li>
  );
}

/**
 * A ranking as rows, the first `max` at most: each on a bar as long as its score against the
 * leader's, the player of `highlightRank` outlined.
 */
export function LeaderboardList({
  rows,
  highlightRank,
  max = 10,
  track,
  best = 0,
  moves = true,
}: {
  rows: LeaderboardRow[];
  /** The leader's score, when they stand elsewhere: the bars are measured against it. */
  best?: number;
  /** Off when what holds the list moves its rows itself. */
  moves?: boolean;
  highlightRank?: number;
  max?: number;
  /** Which standings these are, for the rows to slide from their previous place. */
  track?: string;
}) {
  const shown = rows.slice(0, max);
  const topScore = Math.max(best, ...shown.map((r) => r.score));
  const ref = useRef<HTMLOListElement>(null);
  useStandingsMotion(ref, moves ? shown : NO_ROWS, moves ? track : 'none');
  return (
    <ol
      ref={ref}
      data-motion="own"
      className={cn('qd-leaderboard flex w-full flex-col gap-[0.4em]', BACKDROP_PANEL)}
    >
      {shown.map((r) => (
        <StandingsRow key={r.nickname} row={r} topScore={topScore} me={r.rank === highlightRank} />
      ))}
    </ol>
  );
}

const NO_ROWS: LeaderboardRow[] = [];

/** A ranking, under its title if it has one: as many whole rows as the height it is given holds. */
function FittedStandings({
  title,
  rows,
  max = 10,
  track,
  best,
  moves,
}: {
  title?: ReactNode;
  rows: LeaderboardRow[];
  best?: number;
  max?: number;
  track?: string;
  moves?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const fit = useRowsThatFit(ref, Math.min(rows.length, max));
  return (
    <div
      ref={ref}
      className="qd-standings-list flex min-h-0 w-full flex-1 flex-col justify-center gap-[0.6em]"
    >
      {/* Without the height for a single row, nothing: it keeps its place, to be measured. */}
      {title ? (
        <h3
          className={cn(
            'text-muted-foreground text-[1.1em] font-semibold landscape:text-left',
            fit > 0 || 'invisible',
          )}
        >
          {title}
        </h3>
      ) : null}
      {fit > 0 ? (
        <LeaderboardList rows={rows} max={fit} track={track} best={best} moves={moves} />
      ) : null}
    </div>
  );
}

/**
 * How many of `count` rows the box's list (`.qd-leaderboard`) has the height for, under the
 * box's other children: all of them until the box is laid out.
 */
function useRowsThatFit(ref: RefObject<HTMLElement | null>, count: number): number {
  const [fit, setFit] = useState(count);
  // A row's size, kept for when none is shown to measure.
  const size = useRef({ row: 0, gap: 0, chrome: 0 });
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box || typeof ResizeObserver === 'undefined') return setFit(count);
    const measure = () => {
      const list = box.querySelector<HTMLElement>(':scope > .qd-leaderboard');
      const items = list ? list.querySelectorAll<HTMLElement>('[data-row]') : [];
      if (list && items.length) {
        const row = items[0].offsetHeight;
        const gap = parseFloat(getComputedStyle(list).rowGap) || 0;
        const chrome = list.offsetHeight - items.length * row - (items.length - 1) * gap;
        size.current = { row, gap, chrome };
      }
      const { row, gap, chrome } = size.current;
      if (!row) return setFit(count);
      const boxGap = parseFloat(getComputedStyle(box).rowGap) || 0;
      const above = Array.from(box.children)
        .filter((child) => child !== list)
        .reduce((sum, child) => sum + (child as HTMLElement).offsetHeight + boxGap, 0);
      const room = box.clientHeight - above - chrome;
      setFit(Math.min(count, Math.max(0, Math.floor((room + gap) / (row + gap)))));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, [ref, count]);
  return Math.min(fit, count);
}

/** The step of each rank. */
const STEP_BLOCK: Record<number, string> = {
  1: 'h-[6.85em] bg-podium-1',
  2: 'h-[5.15em] bg-podium-2',
  3: 'h-[4.3em] bg-podium-3',
};

/** A player on their step: who they are over it, its rank and their score on it. */
function PodiumStep({ row }: { row: LeaderboardRow }) {
  const { t } = useTranslation('live');
  return (
    <>
      <span data-podium-who>
        <Avatar
          name={row.avatar || row.nickname}
          size="3em"
          remote={row.remote ? t('control.remote') : undefined}
        />
      </span>
      <span data-podium-who className="max-w-full truncate font-semibold" title={row.nickname}>
        {row.nickname}
      </span>
      <div
        data-podium-block
        className={cn(
          'flex w-full flex-col items-center justify-between pb-[0.35em] rounded-t-[0.5em] pt-[0.35em] text-[1.75em] leading-none font-black text-white [-webkit-text-stroke:0.06em_currentColor] [text-shadow:none]',
          BACKDROP_EDGE,
          STEP_BLOCK[row.rank] ?? STEP_BLOCK[3],
        )}
      >
        {row.rank}
        <span
          data-podium-who
          data-score
          className="text-[0.6em] leading-none font-bold tabular-nums [-webkit-text-stroke:0]"
        >
          {row.score}
        </span>
      </div>
    </>
  );
}

/** Where each of the first three stands: the leader in the middle. */
const PLACES = ['col-start-2', 'col-start-1', 'col-start-3'];

/** The steps of the first three, second, first and third from left to right. */
function Steps({
  rows,
  ref,
  className,
  stepClass,
}: {
  rows: LeaderboardRow[];
  ref?: Ref<HTMLOListElement>;
  className: string;
  stepClass: string;
}) {
  return (
    <ol
      ref={ref}
      data-motion="own"
      className={cn('grid w-[27em] max-w-full grid-cols-3 items-end gap-[0.75em]', className)}
    >
      {rows.slice(0, 3).map((row, i) => (
        <li
          key={row.nickname}
          data-row={row.nickname}
          data-rank={row.rank}
          data-place="top"
          data-podium-step={i + 1}
          className={cn(
            'row-start-1 flex min-w-0 flex-col items-center gap-[0.25em]',
            PLACES[i],
            stepClass,
          )}
        >
          <span data-gain className={GAIN} aria-hidden />
          <PodiumStep row={row} />
        </li>
      ))}
    </ol>
  );
}

/** A podium, its steps rising one after the other (§5.5). */
export function Podium({ rows }: { rows: LeaderboardRow[] }) {
  const ref = useRef<HTMLOListElement>(null);
  usePodiumMotion(ref, rows.map((r) => r.nickname).join('|'));
  return <Steps ref={ref} rows={rows} className="qd-podium" stepClass="qd-podium-step" />;
}

/**
 * A podium and the ranking that goes with it: side by side on any landscape screen, one
 * under the other on an upright one, or where there is no width for two.
 */
function BesidePodium({
  podium,
  list,
  className,
  ref,
}: {
  podium: ReactNode;
  list: ReactNode;
  className?: string;
  ref?: Ref<HTMLDivElement>;
}) {
  return (
    <div
      ref={ref}
      className={cn(
        'flex min-h-0 w-full flex-1 flex-col items-center justify-center gap-[1.5em]',
        !!list &&
          'landscape:@min-[24em]:flex-row landscape:@min-[24em]:items-stretch landscape:@min-[24em]:gap-[2em]',
        className,
      )}
    >
      <div
        className={cn(
          'flex max-w-full shrink-0 flex-col items-center justify-center gap-[1.25em]',
          // The steps first: a name and a score need less.
          !!list &&
            'landscape:@min-[24em]:max-w-[27em] landscape:@min-[24em]:min-w-0 landscape:@min-[24em]:flex-3',
        )}
      >
        {podium}
      </div>
      {list ? (
        <div className="flex min-h-0 w-full max-w-[36em] min-w-0 flex-1 flex-col landscape:@min-[24em]:max-w-[19em] landscape:@min-[24em]:flex-2">
          {list}
        </div>
      ) : null}
    </div>
  );
}

/**
 * The projection's standings between two questions (SPECIFICATIONS-LIVE §11.2): the first
 * three on their steps, the next ones as rows down to the `max`th, as many as the height
 * holds. What each has just earned is added in front of the room.
 */
export function StandingsBoard({
  rows,
  max = 10,
  track,
  first,
}: {
  rows: LeaderboardRow[];
  max?: number;
  /** The quiz's first standings: everybody's points are added from 0. */
  first?: boolean;
  /** Which standings these are, for the players to move from their previous place. */
  track?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const shown = rows.slice(0, max);
  const others = shown.slice(3);
  // One motion for the steps and the rows: a player goes from the ones to the others.
  useStandingsMotion(ref, shown, track, first);
  return (
    <div className="@container flex min-h-0 w-full flex-1 flex-col">
      <BesidePodium
        ref={ref}
        className="qd-standings"
        podium={<Steps rows={shown} className="qd-standings-top" stepClass="qd-standings-leader" />}
        list={
          others.length ? (
            <FittedStandings rows={others} best={shown[0].score} moves={false} />
          ) : null
        }
      />
    </div>
  );
}

/**
 * The end of a quiz, on the projection and the console: its podium, and beside it, or under it
 * on an upright or a narrow one, the standings it closes: the room's (#89) once it has
 * played more than one quiz, else the quiz's from the fourth on.
 */
export function PodiumBoard({
  podium,
  leaderboard = [],
  standings,
  title,
  className,
}: {
  podium: LeaderboardRow[];
  /** The quiz's standings. */
  leaderboard?: LeaderboardRow[];
  standings?: RoomStandingsPayload | null;
  /** Over the podium. */
  title?: ReactNode;
  className?: string;
}) {
  const { t } = useTranslation('live');
  // The standings name the winner: after the podium has.
  const after = useRef<HTMLDivElement>(null);
  useAfterPodium(after, Math.min(podium.length, 3), podium.map((r) => r.nickname).join('|'));
  const ranking =
    standings && standings.quizzesPlayed > 1
      ? {
          rows: standings.top,
          track: 'room',
          title: (
            <>
              {t('room.standingsTitle')}{' '}
              <span className="font-normal">
                · {t('room.afterQuizzes', { count: standings.quizzesPlayed })}
              </span>
            </>
          ),
        }
      : leaderboard.length > 3
        ? { rows: leaderboard, track: undefined, title: t('screen.overallRanking') }
        : null;
  // Those on the steps are not told twice, when the list is the ranking the steps are cut
  // from: the room's, under a quiz's podium, is another one.
  const onSteps = (row: LeaderboardRow) =>
    podium.some((p) => p.nickname === row.nickname && p.rank === row.rank && p.score === row.score);
  const same =
    !!ranking &&
    podium.every((p) => ranking.rows.some((row) => row.nickname === p.nickname && onSteps(row)));
  const rows = ranking ? (same ? ranking.rows.filter((row) => !onSteps(row)) : ranking.rows) : [];
  const list =
    ranking && rows.length > 0 ? { ...ranking, rows, best: ranking.rows[0]?.score } : null;
  return (
    <div className={cn('@container flex min-h-0 w-full flex-1 flex-col', className)}>
      <BesidePodium
        podium={
          <>
            {title}
            <Podium rows={podium} />
          </>
        }
        list={
          list ? (
            <div ref={after} className="flex min-h-0 w-full flex-1 flex-col">
              <FittedStandings {...list} />
            </div>
          ) : null
        }
      />
    </div>
  );
}
