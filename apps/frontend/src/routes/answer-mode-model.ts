import {
  type Capabilities,
  type OPTION_COLORS,
  type OPTION_SHAPES,
  type QuestionMedia,
  type QuestionRevealPayload,
  type QuestionStartPayload,
  normalizeAnswer,
} from '@quiz-dock/contracts';
import type { QuizDetailDtoQuestionsItem } from '../api/generated/model';
import type { FormValues, OptionValue } from './question-form-model';

/**
 * What the editor knows of an answer mode besides its components
 * (SPECIFICATIONS-STEP-MODEL §3): what the question's form sends of its answers, the
 * right answer as its preview reveals it, how its options read in a list. A mode is
 * said here once; the form's model, the preview and the lists ask this.
 */

/** An option as the form sends it. */
export interface OptionPayload {
  text?: string;
  mediaId?: string;
  alt?: string;
  color: (typeof OPTION_COLORS)[number];
  shape: (typeof OPTION_SHAPES)[number];
  isCorrect: boolean;
  correctOrderIndex?: number;
  struck?: true;
}

/** What a mode sends of its answers, over the question's own fields. */
export interface AnswerPayload {
  options?: OptionPayload[];
  /** Whether several options may be right, where the author sets it. */
  multiSelect?: boolean;
  /** The question's media, when its answers take the place of its visual. */
  media?: QuestionMedia;
  acceptedAnswers?: { text: string }[];
  numericValue?: number;
  numericTolerance?: number;
}

/** The right answer as `question:reveal` carries it. */
export type AnswerReveal = Pick<
  QuestionRevealPayload,
  'distribution' | 'correctValue' | 'correctOptionIds'
>;

export interface AnswerModeModel {
  /** Its options have a right order: a list shows them in it, each with its rank. */
  ranked: boolean;
  /** Its right options stand among the others: a list dims the wrong ones. */
  marksWrong: boolean;
  /** What the form sends of its answers; `struck` says the options the 50:50 strikes. */
  payload: (
    v: FormValues,
    caps: Capabilities,
    struck: (o: OptionValue) => boolean,
  ) => AnswerPayload;
  /** The right answer, nobody having answered (the server's rule). */
  reveal: (
    q: QuizDetailDtoQuestionsItem,
    live: QuestionStartPayload,
    caps: Capabilities,
  ) => AnswerReveal;
}

/** The options a type has, as pictures or as texts; `ranked` sends their right order too. */
function optionsPayload(
  v: FormValues,
  caps: Capabilities,
  struck: (o: OptionValue) => boolean,
  ranked: boolean,
): AnswerPayload {
  if (caps.mediaOptions) {
    return {
      // The answers are the pictures: no visual of the question's own.
      media: { visual: null, audio: v.media.audio } as QuestionMedia,
      multiSelect: v.multiSelect,
      options: v.options.map((o) => ({
        mediaId: o.mediaId ?? undefined,
        alt: o.alt.trim(),
        color: o.color as OptionPayload['color'],
        shape: o.shape as OptionPayload['shape'],
        isCorrect: o.isCorrect,
        struck: struck(o) || undefined,
      })),
    };
  }
  if (!caps.options) return {};
  return {
    options: v.options.map((o) => ({
      text: o.text || undefined,
      // A picture an answer already holds (an imported quiz) is kept, not lost on save.
      mediaId: o.mediaId ?? undefined,
      color: o.color as OptionPayload['color'],
      shape: o.shape as OptionPayload['shape'],
      isCorrect: o.isCorrect,
      correctOrderIndex: ranked ? o.correctOrderIndex : undefined,
      struck: struck(o) || undefined,
    })),
  };
}

/** Right or wrong, with no option to count the answers by. */
const RIGHT_OR_WRONG = () => ({ correct: 0, incorrect: 0 });

const BUILT_IN: Record<'pick' | 'order' | 'input', AnswerModeModel> = {
  pick: {
    ranked: false,
    marksWrong: true,
    payload: (v, caps, struck) => optionsPayload(v, caps, struck, false),
    reveal: (q, live, caps) => ({
      distribution: Object.fromEntries((live.options ?? []).map((o) => [o.id, 0])),
      // Ungraded (a poll), no option is the right one.
      ...(caps.graded
        ? { correctOptionIds: q.options.filter((o) => o.isCorrect).map((o) => o.id) }
        : {}),
    }),
  },
  order: {
    ranked: true,
    marksWrong: false,
    payload: (v, caps, struck) => optionsPayload(v, caps, struck, true),
    reveal: (q) => ({
      distribution: RIGHT_OR_WRONG(),
      correctValue: [...q.options]
        .sort((a, b) => (a.correctOrderIndex ?? 0) - (b.correctOrderIndex ?? 0))
        .map((o) => o.id),
    }),
  },
  input: {
    ranked: false,
    marksWrong: false,
    payload: (v, caps) => {
      if (caps.inputType === 'text') {
        return {
          acceptedAnswers: v.acceptedAnswers
            .filter((a) => a.text.trim())
            .map((a) => ({ text: a.text })),
        };
      }
      if (caps.inputType === 'number') {
        return {
          numericValue: v.numericValue ?? undefined,
          numericTolerance:
            v.numericTolerance == null ? undefined : Math.max(0, v.numericTolerance),
        };
      }
      return {};
    },
    reveal: (q, _live, caps) => ({
      distribution: RIGHT_OR_WRONG(),
      ...(caps.inputType === 'number'
        ? q.numericValue != null
          ? { correctValue: Number(q.numericValue) }
          : {}
        : caps.inputType === 'text'
          ? {
              correctValue: q.acceptedAnswers.map((a) => a.normalized || normalizeAnswer(a.text)),
            }
          : {}),
    }),
  },
};

const registered = new Map<string, AnswerModeModel>(Object.entries(BUILT_IN));

/** Adds what the editor knows of a mode; a name already taken is refused. */
export function registerAnswerModeModel(mode: string, model: AnswerModeModel): void {
  if (registered.has(mode)) throw new Error(`answer mode: "${mode}" is already registered`);
  registered.set(mode, model);
}

/** A mode the editor was not told of: it sends no answers and reveals none. */
const UNKNOWN: AnswerModeModel = {
  ranked: false,
  marksWrong: false,
  payload: () => ({}),
  reveal: () => ({ distribution: RIGHT_OR_WRONG() }),
};

/** What the editor knows of a mode, by its name. */
export function answerModeModel(mode: string | null): AnswerModeModel {
  return (mode && registered.get(mode)) || UNKNOWN;
}
