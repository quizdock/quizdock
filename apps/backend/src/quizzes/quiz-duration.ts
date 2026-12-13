import {
  type QuizPace,
  questionDurationS,
  questionPhasesS,
  slideDisplayS,
} from '@quiz-dock/contracts';

/**
 * A quiz's length in auto mode, for the library (SPECIFICATIONS-QUESTION-TIMELINE): the
 * editor's timeline rule (`questionPhasesS`, `slideDisplayS`), with the media's lengths
 * as the library knows them — a video's included, which the editor does not read.
 */
export function quizDurationS(
  questions: {
    timeLimitS: number;
    timerAfterMedia: boolean;
    revealDelayS: number | null;
    visualMedia: { kind: string; durationMs: number | null } | null;
    audioMedia: { durationMs: number | null } | null;
  }[],
  slides: { displayDelayS: number | null }[],
  pace: QuizPace,
): number {
  const questionsS = questions.reduce((total, q) => {
    // A video carries its own sound; else the question's sound, if any.
    const mediaMs =
      q.visualMedia?.kind === 'video'
        ? (q.visualMedia.durationMs ?? null)
        : (q.audioMedia?.durationMs ?? null);
    return (
      total +
      questionDurationS(
        questionPhasesS(
          {
            timeLimitS: q.timeLimitS,
            timerAfterMedia: q.timerAfterMedia,
            mediaMs,
            revealDelayS: q.revealDelayS,
          },
          pace,
        ),
      )
    );
  }, 0);
  const slidesS = slides.reduce((total, s) => total + slideDisplayS(s.displayDelayS, pace), 0);
  return Math.round(questionsS + slidesS);
}

/** What a quiz's length is read from, per step (`timingsOf`). */
export const DURATION_STEP_SELECT = {
  type: true,
  config: true,
  elements: {
    select: {
      kind: true,
      visualMedia: { select: { kind: true, durationMs: true } },
      audioMedia: { select: { durationMs: true } },
    },
  },
} as const;

type TimedStep = {
  type: string;
  config: unknown;
  elements: {
    kind: string;
    visualMedia: { kind: string; durationMs: number | null } | null;
    audioMedia: { durationMs: number | null } | null;
  }[];
};

/** A quiz's steps as `quizDurationS` reads them: its questions' timings, its slides' display. */
export function timingsOf(steps: TimedStep[]) {
  const configOf = (s: TimedStep) => (s.config ?? {}) as Record<string, unknown>;
  const questions = steps
    .filter((s) => s.type !== 'slide')
    .map((s) => {
      const c = configOf(s);
      const visual = s.elements.find((e) => e.kind === 'image' || e.kind === 'video');
      const audio = s.elements.find((e) => e.kind === 'audio');
      return {
        timeLimitS: (c.timeLimitS as number | undefined) ?? 20,
        timerAfterMedia: (c.timerAfterMedia as boolean | undefined) ?? false,
        revealDelayS: (c.revealDelayS as number | null | undefined) ?? null,
        visualMedia: visual?.visualMedia ?? null,
        audioMedia: audio?.audioMedia ?? null,
      };
    });
  const slides = steps
    .filter((s) => s.type === 'slide')
    .map((s) => ({
      displayDelayS: (configOf(s).displayDelayS as number | null | undefined) ?? null,
    }));
  return { questions, slides };
}
