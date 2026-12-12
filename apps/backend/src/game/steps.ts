import {
  GameState,
  capabilitiesOf,
  type GameStatePayload,
  type GameStep,
  type MusicPeriod,
} from '@quiz-dock/contracts';
import type { GameMeta, QuizSnapshot } from './game.types';
import type { PreloadStep } from './preload';

/**
 * The steps of a game's sequence — slides and questions — as the host
 * navigates them and as their media are keyed. Pure: read from the game's
 * state and its snapshot.
 */

/**
 * The game's sequence, in the order it is played: each question after the slides
 * that precede it, the slides closing the quiz last. Past its end, the podium.
 */
export function sequenceOf(snapshot: QuizSnapshot): PreloadStep[] {
  const steps: PreloadStep[] = [];
  for (let questionIndex = 0; questionIndex <= snapshot.questions.length; questionIndex++) {
    snapshot.slides.forEach((slide, slideIndex) => {
      if (slide.beforeQuestionIndex === questionIndex) steps.push({ questionIndex, slideIndex });
    });
    if (questionIndex < snapshot.questions.length) steps.push({ questionIndex });
  }
  return steps;
}

/**
 * The step played after `step` (a slide is told by its own index); null after the
 * last one, where the podium follows, and for a step the sequence does not hold.
 */
export function stepAfter(snapshot: QuizSnapshot, step: GameStep): PreloadStep | null {
  const steps = sequenceOf(snapshot);
  const at = steps.findIndex((s) =>
    'slideIndex' in step
      ? s.slideIndex === step.slideIndex
      : s.slideIndex === undefined && s.questionIndex === step.questionIndex,
  );
  return at < 0 ? null : (steps[at + 1] ?? null);
}

/** `q<i>` / `s<i>` ↔ GameStep. */
export function stepKey(step: GameStep): string {
  return 'slideIndex' in step ? `s${step.slideIndex}` : `q${step.questionIndex}`;
}

export function parseStepKey(key: string): GameStep | null {
  const m = /^([qs])(\d+)$/.exec(key);
  if (!m) return null;
  return m[1] === 's' ? { slideIndex: Number(m[2]) } : { questionIndex: Number(m[2]) };
}

/** The Redis key part of a step: a question's index, or `s<i>` for a slide (#125). */
export function mediaStepKey(step: PreloadStep): number | string {
  return step.slideIndex === undefined ? step.questionIndex : `s${step.slideIndex}`;
}

/** A step's reference in a payload: the question index, and the slide's when it is one. */
export function stepRef(step: PreloadStep): {
  questionIndex: number;
  slideIndex?: number;
} {
  return step.slideIndex === undefined
    ? { questionIndex: step.questionIndex }
    : { questionIndex: step.questionIndex, slideIndex: step.slideIndex };
}

/** The step a media wait holds back: the slide it precedes when set, else the question. */
export function waitedStep(meta: GameMeta): PreloadStep {
  return (meta.slideIndex ?? -1) >= 0
    ? { questionIndex: meta.currentIndex, slideIndex: meta.slideIndex }
    : { questionIndex: meta.currentIndex };
}

/** The slide on screen as a media step (its sound, its anchor). */
export function slideStep(meta: GameMeta): PreloadStep {
  return { questionIndex: meta.currentIndex, slideIndex: meta.slideIndex ?? 0 };
}

/** A question that is over: its reveal, or the quiz's standings that follow it (#198). */
export function isSettled(state: string): boolean {
  return state === GameState.Reveal || state === GameState.Leaderboard;
}

/**
 * Whether the quiz's standings get a step of their own after question `index` (#198):
 * not after the last question (the podium follows), nor after one that scores nothing.
 */
export function standingsFollow(snapshot: QuizSnapshot, index: number): boolean {
  const question = snapshot.questions[index];
  return (
    index + 1 < snapshot.questions.length &&
    question !== undefined &&
    capabilitiesOf(question.type).graded &&
    question.basePoints > 0
  );
}

/** The step the live position sits on (`q<i>` / `s<i>`), '' in the lobby or at the podium. */
export function liveStepKey(meta: GameMeta): string {
  if (meta.state === GameState.SlideShow) return `s${meta.slideIndex ?? 0}`;
  if (isSettled(meta.state) || meta.state === GameState.Answering) {
    return `q${meta.currentIndex}`;
  }
  return '';
}

/**
 * Every step shown so far, in sequence order: slides anchored before a
 * question come first, then the question once its reveal happened.
 */
export function playedSteps(meta: GameMeta, snapshot: QuizSnapshot): string[] {
  const steps = sequenceOf(snapshot).map((step) =>
    step.slideIndex === undefined ? `q${step.questionIndex}` : `s${step.slideIndex}`,
  );
  const liveKey = liveStepKey(meta);
  if (meta.state === GameState.Podium) return steps;
  const at = steps.indexOf(liveKey);
  if (at < 0) return [];
  // A question counts as played once revealed; mid-question it is not a target.
  return steps.slice(0, isSettled(meta.state) ? at + 1 : at + (liveKey.startsWith('s') ? 1 : 0));
}

/** Previous / next targets for the host, around the reviewed step or the live position. */
export function navFor(
  meta: GameMeta,
  snapshot: QuizSnapshot,
): NonNullable<GameStatePayload['nav']> {
  const played = playedSteps(meta, snapshot);
  const review = Boolean(meta.reviewStep);
  const here = review ? (meta.reviewStep as string) : liveStepKey(meta);
  const at = review || here ? played.indexOf(here) : played.length;
  const prev = at > 0 ? played[at - 1] : at < 0 && played.length ? played[played.length - 1] : null;
  const next = review && at >= 0 && at < played.length - 1 ? played[at + 1] : null;
  return {
    prev: prev ? parseStepKey(prev) : null,
    next: next ? parseStepKey(next) : null,
    review,
  };
}

/**
 * The music period the step after this one plays (SPECIFICATIONS-MEDIA §9.3), as
 * `next` would go: a slide, the standings (still the reveal's period), a question's
 * reading, or the podium. '' when the step cannot be said.
 */
export function nextMusicPeriod(meta: GameMeta, snapshot: QuizSnapshot): MusicPeriod | '' {
  const periodOf = (step: PreloadStep | null): MusicPeriod =>
    !step ? 'podium' : step.slideIndex === undefined ? 'reading' : 'slide';
  if (meta.state === GameState.SlideShow) {
    return periodOf(stepAfter(snapshot, { slideIndex: meta.slideIndex ?? 0 }));
  }
  if (meta.state === GameState.Reveal && standingsFollow(snapshot, meta.currentIndex)) {
    return 'reveal';
  }
  if (meta.state === GameState.Reveal || meta.state === GameState.Leaderboard) {
    return periodOf(stepAfter(snapshot, { questionIndex: meta.currentIndex }));
  }
  return '';
}
