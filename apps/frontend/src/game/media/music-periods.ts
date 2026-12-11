import { GameState, type MusicPeriod, type MusicPeriods, resolveMusic } from '@quiz-dock/contracts';

/**
 * Which period of the game the music follows (SPECIFICATIONS-MEDIA §9.3): `silent`
 * where no music ever plays (no game, a host gone, a closed room, a pause), `carry`
 * while the room waits for a media: the period before it goes on.
 */
export function musicPeriodOf(
  state: string | null,
  answersOpen: boolean,
  paused: boolean,
): MusicPeriod | 'silent' | 'carry' {
  if (paused) return 'silent';
  switch (state) {
    case GameState.Lobby:
      return 'lobby';
    case GameState.QuestionShow:
      return 'reading';
    case GameState.Answering:
      return answersOpen ? 'answers' : 'reading';
    case GameState.Reveal:
    case GameState.Leaderboard:
      return 'reveal';
    case GameState.SlideShow:
      return 'slide';
    case GameState.Podium:
      return 'podium';
    case GameState.MediaLoading:
      return 'carry';
    default:
      return 'silent';
  }
}

/** What the view tells of when a period ends, known ahead. */
export interface PeriodTimes {
  /** When the answers open (server ms): the reading's end. */
  startedAt?: number | null;
  /** When the time runs out (server ms): the answers' end. */
  endsAt?: number | null;
  /** When auto mode moves on (server ms), and the period it leads to. */
  autoNextAt?: number | null;
  autoNextPeriod?: MusicPeriod | null;
}

/**
 * A period's end known ahead, and the period that follows it: the reading ends on the
 * answers' opening, the answers on their time; a reveal, the standings or a slide on
 * auto mode's deadline. Null where it comes unforeseen (the host's click, the lobby).
 */
export function knownEnd(
  period: MusicPeriod,
  times: PeriodTimes,
): { at: number; next: MusicPeriod } | null {
  if (period === 'reading' && times.startedAt) return { at: times.startedAt, next: 'answers' };
  if (period === 'answers' && times.endsAt) return { at: times.endsAt, next: 'reveal' };
  if ((period === 'reveal' || period === 'slide') && times.autoNextAt && times.autoNextPeriod) {
    return { at: times.autoNextAt, next: times.autoNextPeriod };
  }
  return null;
}

/**
 * Whether the music of `period` must fade out before its end: the next period plays
 * another music, none, or restarts it; and the period's *Fade out at the end* is on.
 * The same music going on is never faded.
 */
export function fadesBeforeEnd(
  periods: MusicPeriods,
  period: MusicPeriod,
  next: MusicPeriod,
): boolean {
  const now = resolveMusic(periods, period);
  if (!now?.fadeOut) return false;
  const after = resolveMusic(periods, next);
  return !after || after.url !== now.url || after.restart;
}
