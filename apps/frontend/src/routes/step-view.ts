import {
  AUDIO_TARGET_DEFAULT,
  GameState,
  type LiveQuestionMedia,
  type PublicOption,
  type QuestionFifty,
  type QuestionFiftyPayload,
  type QuestionHintPayload,
  type QuestionMedia,
  type QuestionRevealPayload,
  type QuestionStartPayload,
  type MediaPosition,
  type MediaStyle,
  type WaveformSize,
  basePointsFor,
  normalizeAnswer,
  type ThemeValues,
} from '@quiz-dock/contracts';
import type { QuizItem } from '@/lib/quiz-items';
import type { MediaResolver } from '@/lib/media-url';
import { stepBackground } from '@/lib/step-background';
import type { QuizDetailDtoQuestionsItem } from '../api/generated/model';
import { type GameView, INITIAL_VIEW } from '../game/use-game-session';
import { READ_DELAY_DEFAULT_MS } from './question-form-model';
import { type StepQuiz, slideQuizFieldsOf, slideShowOf } from './quiz-stage-preview';
import { capsOf, severalRightIsSet } from '@/steps/step-caps';

/**
 * A moment of a question the preview stands on: its reading (or listening), its answers
 * open, its hint out, its 50:50 struck, its answer shown.
 */
export type PreviewStep = 'reading' | 'answers' | 'hint' | 'fifty' | 'answer';

type Timed = Pick<QuizDetailDtoQuestionsItem, 'hint' | 'fifty'>;

/** When the hint and the 50:50 come out, the ones the question has, in order. */
function timedOf(q: Timed): Array<{ step: 'hint' | 'fifty'; afterS: number }> {
  const fifty = q.fifty as QuestionFifty | null | undefined;
  return [
    ...(q.hint ? [{ step: 'hint' as const, afterS: q.hint.afterS }] : []),
    ...(fifty ? [{ step: 'fifty' as const, afterS: fifty.afterS }] : []),
  ].sort((a, b) => a.afterS - b.afterS);
}

/**
 * The moments a question goes through, in order: its hint's and its 50:50's only when it
 * has them. One out from the start opens the answers with it; two out at once are one moment.
 */
export function previewSteps(q: Timed): PreviewStep[] {
  const timed = timedOf(q).filter((e, i, all) => i === 0 || e.afterS !== all[i - 1].afterS);
  const answers: PreviewStep[] = timed[0]?.afterS === 0 ? [] : ['answers'];
  return ['reading', ...answers, ...timed.map((e) => e.step), 'answer'];
}

/**
 * A quiz's step as the live screens would receive it, with no game: the preview
 * draws the real projection and the real phone from it (UI system §3). A question
 * shows as it opens (`QUESTION_SHOW`), or with its answer (`REVEAL`); `step` stands it on
 * one of its moments instead.
 */
export function stepView(
  items: QuizItem[],
  index: number,
  quiz: StepQuiz,
  url: MediaResolver,
  {
    reveal = false,
    theme = null,
    step,
  }: { reveal?: boolean; theme?: ThemeValues | null; step?: PreviewStep } = {},
): GameView {
  const item = items[index];
  const questionIndex = items.slice(0, index).filter((i) => i.kind === 'question').length;
  const base: GameView = {
    ...INITIAL_VIEW,
    status: 'ready',
    questionIndex,
    totalQuestions: items.filter((i) => i.kind === 'question').length,
    quizTitle: quiz.title,
    quizDescription: quiz.description,
    // Not a room: no way in to show.
    joinLocked: true,
    // Its clock stands at the question's full time.
    still: true,
    // Drawn in the quiz's theme, as the room will see it (docs/themes.md).
    theme,
  };
  if (item.kind === 'slide') {
    const slide = slideShowOf(item.slide, index, slideQuizFieldsOf(quiz), url);
    return { ...base, state: GameState.SlideShow, slide: { ...slide, questionIndex } };
  }
  const question = liveQuestion(item.question, questionIndex, url);
  const fifty = item.question.fifty as QuestionFifty | null | undefined;
  if (step === 'answer' || (!step && reveal))
    return {
      ...base,
      state: GameState.Reveal,
      question,
      reveal: revealOf(item.question, question),
      // Its struck answers stay so under the answer, as on the screens.
      fifty: step && fifty ? liveFifty(item.question, fifty, questionIndex) : null,
    };
  if (!step) return { ...base, state: GameState.QuestionShow, question };
  const hint = item.question.hint;
  // The time it stands at: what came out by then is shown, the hint and the 50:50 alike.
  const atS = timedOf(item.question).find((e) => e.step === step)?.afterS ?? 0;
  // Past the answers' opening: on the moment of an element that comes out.
  const out = step !== 'reading' && step !== 'answers';
  return {
    ...base,
    state: GameState.QuestionShow,
    question,
    stillAtS: step === 'reading' ? -readingS(item.question) : atS,
    hint: out && hint && hint.afterS <= atS ? liveHint(hint, questionIndex, url) : null,
    fifty:
      out && fifty && fifty.afterS <= atS ? liveFifty(item.question, fifty, questionIndex) : null,
  };
}

/** The 50:50 as `question:hint` carries it (kind `fifty`): the answers the author struck. */
function liveFifty(
  q: QuizDetailDtoQuestionsItem,
  fifty: QuestionFifty,
  questionIndex: number,
): QuestionFiftyPayload {
  return {
    kind: 'fifty',
    questionIndex,
    struck: q.options.filter((o) => o.struck && !o.isCorrect).map((o) => o.id),
    penaltyPct: fifty.penaltyPct,
    revealedAt: Date.now(),
  };
}

/** How long before the answers open: the media's length when they wait for it, else the reading. */
function readingS(q: QuizDetailDtoQuestionsItem): number {
  const media = q.media as QuestionMedia | null;
  const ms = q.timerAfterMedia ? media?.audio?.durationMs : null;
  return Math.ceil((ms ?? READ_DELAY_DEFAULT_MS) / 1000);
}

/** The hint as `question:hint` carries it, shown on the projection; it plays nothing here. */
function liveHint(
  hint: NonNullable<QuizDetailDtoQuestionsItem['hint']>,
  questionIndex: number,
  url: MediaResolver,
): QuestionHintPayload {
  return {
    kind: 'hint',
    questionIndex,
    text: hint.text ?? '',
    ...(hint.imageMediaId ? { image: { url: url(hint.imageMediaId) } } : {}),
    ...(hint.videoMediaId ? { video: { url: url(hint.videoMediaId), gainDb: 0 } } : {}),
    penaltyPct: hint.penaltyPct,
    revealedAt: Date.now(),
    shown: true,
  };
}

/**
 * A slide being written, as the room will see it (the step editor's preview): the slide
 * alone, still, in the quiz's theme.
 */
export function slidePreviewView(slide: GameView['slide'], theme: ThemeValues | null): GameView {
  return {
    ...INITIAL_VIEW,
    status: 'ready',
    joinLocked: true,
    still: true,
    theme,
    state: GameState.SlideShow,
    slide,
  };
}

/** The question as `question:start` carries it. */
function liveQuestion(
  q: QuizDetailDtoQuestionsItem,
  questionIndex: number,
  url: MediaResolver,
): QuestionStartPayload {
  const media = q.media as QuestionMedia | null;
  const now = Date.now();
  const live = liveMedia(
    media,
    url,
    q.waveformSize as WaveformSize,
    q.mediaPosition as MediaPosition,
    q.mediaStyle as MediaStyle | null | undefined,
  );
  return {
    questionIndex,
    type: q.type as QuestionStartPayload['type'],
    prompt: q.prompt,
    media: live,
    ...(live.audio || live.visual?.kind === 'video' ? { audioTarget: AUDIO_TARGET_DEFAULT } : {}),
    options:
      q.options.length > 0
        ? q.options.map(
            (o): PublicOption => ({
              id: o.id,
              text: capsOf(q).mediaOptions ? null : o.text,
              color: o.color as PublicOption['color'],
              shape: o.shape as PublicOption['shape'],
              media: o.mediaId ? { url: url(o.mediaId), kind: 'image', alt: o.alt } : null,
            }),
          )
        : undefined,
    multiSelect: severalRightIsSet(q.type) ? q.multiSelect : undefined,
    timeLimitS: q.timeLimitS,
    basePoints: basePointsFor(q.pointsMode),
    scoring: q.scoring as QuestionStartPayload['scoring'],
    startedAt: now,
    endsAt: now + q.timeLimitS * 1000,
    listenFirst: q.timerAfterMedia || undefined,
    background: stepBackground(q.backgroundMediaId, q.backgroundGradient, q.backgroundStyle, url),
    textTone: q.textTone,
    textOutline: q.textOutline,
  };
}

/** The media as the screens get them: addresses, at their own level. */
function liveMedia(
  media: QuestionMedia | null,
  url: MediaResolver,
  size: WaveformSize,
  position: MediaPosition | undefined,
  style: MediaStyle | null | undefined,
): LiveQuestionMedia {
  const visual = media?.visual;
  const audio = media?.audio;
  return {
    visual: !visual
      ? null
      : visual.kind === 'image'
        ? { kind: 'image', url: url(visual.assetId), alt: null }
        : visual.source === 'upload'
          ? { kind: 'video', source: 'upload', url: url(visual.assetId), gainDb: 0 }
          : visual,
    audio: audio
      ? {
          url: url(audio.assetId),
          durationMs: audio.durationMs,
          peaks: audio.peaks,
          gainDb: 0,
          size,
        }
      : null,
    // As the server sends it: only a visual has a place, the default goes without saying.
    ...(visual && position && position !== 'bottom' ? { position } : {}),
    // As the server sends it: none when empty, a video never revealed.
    ...(visual && style ? liveStyle(style, visual.kind === 'image') : {}),
  };
}

/** The answer as `question:reveal` carries it, nobody having answered (the server's rule). */
function revealOf(
  q: QuizDetailDtoQuestionsItem,
  live: QuestionStartPayload,
): QuestionRevealPayload {
  const caps = capsOf(q);
  const byOption = caps.answerMode === 'pick';
  const reveal: QuestionRevealPayload = {
    distribution: byOption
      ? Object.fromEntries((live.options ?? []).map((o) => [o.id, 0]))
      : { correct: 0, incorrect: 0 },
    ...(q.answerExplanation ? { answerExplanation: q.answerExplanation } : {}),
  };
  if (caps.answerMode === 'order') {
    reveal.correctValue = [...q.options]
      .sort((a, b) => (a.correctOrderIndex ?? 0) - (b.correctOrderIndex ?? 0))
      .map((o) => o.id);
  } else if (caps.inputType === 'number') {
    if (q.numericValue != null) reveal.correctValue = Number(q.numericValue);
  } else if (caps.inputType === 'text') {
    reveal.correctValue = q.acceptedAnswers.map((a) => a.normalized || normalizeAnswer(a.text));
  } else if (caps.graded) {
    reveal.correctOptionIds = q.options.filter((o) => o.isCorrect).map((o) => o.id);
  }
  return reveal;
}

function liveStyle(style: MediaStyle, image: boolean): { style?: MediaStyle } {
  const { revealS, ...rest } = style;
  const kept = image && revealS ? { ...rest, revealS } : rest;
  return Object.keys(kept).length > 0 ? { style: kept } : {};
}
