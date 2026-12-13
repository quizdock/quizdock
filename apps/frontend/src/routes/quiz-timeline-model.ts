import {
  elementAllowed,
  type QuestionMedia,
  type QuizPace,
  type SlideBlock,
  questionDurationS,
  questionPhasesS,
  slideDisplayS,
  stepFacts,
} from '@quiz-dock/contracts';
import { kindStart } from './step-timeline-model';
import type { QuizItem } from '@/lib/quiz-items';

/** What a step carries, drawn as icons on its block. */
export type StepMark = 'image' | 'video' | 'audio' | 'hint' | 'fifty' | 'explanation';

/** One step of the quiz on its timeline, its length as the auto mode plays it. */
export interface QuizTimelineStep {
  id: string;
  kind: 'question' | 'slide';
  /** A question's type (its icon); none for a slide. */
  type?: string;
  /** Seconds, from its display to the next step (auto mode). */
  totalS: number;
  /** Its phases, in seconds, for the thin band under the block. */
  phases: { kind: 'reading' | 'answers' | 'stretch' | 'shown' | 'display'; s: number }[];
  marks: StepMark[];
  /**
   * The same elements placed in time (s from the step's display), on two rows: what
   * shows (a picture, a video, the hint, the explanation) and what sounds. A length
   * unknown here (a video's is the library's) runs to the end of the step's media time.
   */
  elements: { kind: StepMark; row: 'visual' | 'audio'; from: number; to: number }[];
}

/**
 * The whole quiz as the auto mode plays it (the quiz timeline), each step by the rule the
 * server's estimate uses too (`questionPhasesS`, `slideDisplayS` in @quiz-dock/contracts).
 */
export function quizTimeline(items: QuizItem[], pace: QuizPace): QuizTimelineStep[] {
  return items.map((item): QuizTimelineStep => {
    if (item.kind === 'slide') {
      const s = item.slide;
      const display = slideDisplayS(s.displayDelayS ?? null, pace);
      return {
        id: item.id,
        kind: 'slide',
        totalS: display,
        phases: [{ kind: 'display', s: display }],
        marks: [
          ...((s.blocks as SlideBlock[])
            .flatMap((b) => (b.type === 'columns' ? b.columns.flat() : [b]))
            .some((b) => b.type === 'image') || s.imageMediaId
            ? (['image'] as const)
            : []),
          ...(s.videoMediaId ? (['video'] as const) : []),
          ...(s.audioMediaId ? (['audio'] as const) : []),
        ],
        // A slide shows and plays its media from its display, the whole of it.
        elements: [
          ...((s.blocks as SlideBlock[])
            .flatMap((b) => (b.type === 'columns' ? b.columns.flat() : [b]))
            .some((b) => b.type === 'image') || s.imageMediaId
            ? [{ kind: 'image' as const, row: 'visual' as const, from: 0, to: display }]
            : []),
          ...(s.videoMediaId
            ? [{ kind: 'video' as const, row: 'visual' as const, from: 0, to: display }]
            : []),
          ...(s.audioMediaId
            ? [{ kind: 'audio' as const, row: 'audio' as const, from: 0, to: display }]
            : []),
        ],
      };
    }
    const q = item.question;
    const media = (q.media as QuestionMedia | null) ?? { visual: null, audio: null };
    // The sound's length is on the question; a video's is the library's (unknown here).
    const p = questionPhasesS(
      {
        timeLimitS: q.timeLimitS,
        timerAfterMedia: q.timerAfterMedia,
        mediaMs: media.audio?.durationMs ?? null,
        revealDelayS: q.revealDelayS ?? null,
      },
      pace,
    );
    const hint = q.hint as
      | {
          afterS?: number;
          text?: string;
          imageMediaId?: string | null;
          videoMediaId?: string | null;
          audioMediaId?: string | null;
        }
      | null
      | undefined;
    // A 50:50 plays only on a type it strikes answers of.
    // What the question's type allows (a 50:50 strikes a choice's answers; a poll explains
    // nothing): its kinds' rules say it.
    const facts = stepFacts({ step: 'question', type: q.type, elements: [] });
    const fifty = elementAllowed('fifty', facts)
      ? (q.fifty as { afterS?: number } | null | undefined)
      : null;
    const explains = elementAllowed('explanation', facts) && !!q.answerExplanation?.trim();
    return {
      id: item.id,
      kind: 'question',
      type: q.type,
      totalS: questionDurationS(p),
      phases: [
        { kind: 'reading' as const, s: p.readingS },
        { kind: 'answers' as const, s: p.answersS },
        { kind: 'stretch' as const, s: p.stretchS },
        { kind: 'shown' as const, s: p.shownS },
      ].filter((ph) => ph.s > 0),
      marks: [
        ...(media.visual ? ([media.visual.kind] as const) : []),
        ...(media.audio ? (['audio'] as const) : []),
        ...(hint?.text || hint?.imageMediaId || hint?.videoMediaId || hint?.audioMediaId
          ? (['hint'] as const)
          : []),
        ...(fifty ? (['fifty'] as const) : []),
        ...(explains ? (['explanation'] as const) : []),
      ],
      elements: questionElements(
        media,
        hint?.text || hint?.imageMediaId || hint?.videoMediaId || hint?.audioMediaId ? hint : null,
        explains,
        p,
        fifty,
      ),
    };
  });
}

/**
 * A question's elements in time, by the phases the room plays (`questionPhasesS`): its
 * picture or video from the display to the answers' end, its sound for its length, the
 * hint `afterS` after the answers open, the explanation with the right answer.
 */
function questionElements(
  media: QuestionMedia,
  hint: { afterS?: number } | null | undefined,
  explains: boolean,
  p: ReturnType<typeof questionPhasesS>,
  fifty?: { afterS?: number } | null,
): QuizTimelineStep['elements'] {
  const open = p.readingS;
  const closed = open + p.answersS + p.stretchS;
  const end = closed + p.shownS;
  // The phases the elements hang on, by their kinds' anchors.
  const at = { start: 0, answersOpen: open, answersClosed: closed, answerShown: closed };
  const out: QuizTimelineStep['elements'] = [];
  if (media.visual) {
    out.push({ kind: media.visual.kind, row: 'visual', from: 0, to: closed });
    // A video's sound plays with it.
    if (media.visual.kind === 'video')
      out.push({ kind: 'video', row: 'audio', from: 0, to: closed });
  }
  if (media.audio) {
    const len = media.audio.durationMs ? media.audio.durationMs / 1000 : closed;
    out.push({ kind: 'audio', row: 'audio', from: 0, to: Math.min(len, end) });
  }
  if (hint && typeof hint.afterS === 'number') {
    out.push({
      kind: 'hint',
      row: 'visual',
      from: kindStart('hint', at, hint.afterS, closed),
      to: closed,
    });
  }
  if (fifty && typeof fifty.afterS === 'number') {
    out.push({
      kind: 'fifty',
      row: 'visual',
      from: kindStart('fifty', at, fifty.afterS, closed),
      to: closed,
    });
  }
  if (explains && p.shownS > 0) {
    out.push({ kind: 'explanation', row: 'visual', from: kindStart('explanation', at), to: end });
  }
  return out;
}
