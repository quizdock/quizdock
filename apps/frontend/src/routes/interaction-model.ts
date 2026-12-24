import {
  type Capabilities,
  type FieldValues,
  type OPTION_COLORS,
  type OPTION_SHAPES,
  type LiveChoice,
  type LiveInteraction,
  type LiveValue,
  type QuestionMedia,
  fieldsOf,
  normalizeAnswer,
  ownFieldsOf,
  textField,
} from '@quiz-dock/contracts';
import type { MediaResolver } from '@/lib/media-url';
import type { QuizDetailDtoQuestionsItem } from '../api/generated/model';
import type { FormValues, OptionValue } from './question-form-model';

/**
 * What the editor knows of an interaction besides its components
 * (SPECIFICATIONS-ANSWER-MODEL §8 quater): what the question's form sends of its answers, how it
 * is answered and what is right as its preview shows them, how its options read in a
 * list. An interaction is said here once; the form's model, the preview and the lists ask this.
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
  /** What its interaction alone has of an option. */
  fields?: FieldValues;
  struck?: true;
}

/** What an interaction sends of its answers, over the question's own fields. */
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

/** How a question is answered and what is right, as a game's messages carry them. */
export interface AnswerLive {
  interaction: LiveInteraction;
  correct: LiveValue[];
}

export interface InteractionModel {
  /** Its options have a right order: a list shows them in it, each with its rank. */
  ranked: boolean;
  /** Its right options stand among the others: a list dims the wrong ones. */
  marksWrong: boolean;
  /** What its options are called over a list, by the key of its words: answers when not said. */
  legend?: string;
  /** What a list says of an option after its text: the other side of a pair. */
  after?: (o: { fields?: FieldValues }) => string;
  /** What the form sends of its answers; `struck` says the options the 50:50 strikes. */
  payload: (
    v: FormValues,
    caps: Capabilities,
    struck: (o: OptionValue) => boolean,
  ) => AnswerPayload;
  /** What the server reads from the question's item, for the preview (its options by their ids). */
  live: (q: QuizDetailDtoQuestionsItem, caps: Capabilities, url: MediaResolver) => AnswerLive;
}

/** The own fields worth sending: those the type has and the author filled. */
export function fieldsToSend(
  values: FieldValues,
  caps: Capabilities,
  on: 'option' | 'question',
): FieldValues | undefined {
  const fields = fieldsOf(values, ownFieldsOf(caps, on));
  return Object.keys(fields).length > 0 ? fields : undefined;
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
      fields: fieldsToSend(o.fields, caps, 'option'),
      struck: struck(o) || undefined,
    })),
  };
}

/** The options as live choices; a picture still to choose is there, empty: its tile is drawn. */
const liveChoices = (
  q: QuizDetailDtoQuestionsItem,
  caps: Capabilities,
  url: MediaResolver,
): LiveChoice[] =>
  q.options.map((o) => ({
    id: o.id,
    text: caps.mediaOptions ? '' : (o.text ?? ''),
    color: o.color as LiveChoice['color'],
    shape: o.shape as LiveChoice['shape'],
    ...(o.mediaId || caps.mediaOptions
      ? { picture: { src: o.mediaId ? url(o.mediaId) : '', alt: o.alt ?? '' } }
      : {}),
  }));

const interaction = (
  over: Partial<LiveInteraction> & Pick<LiveInteraction, 'kind'>,
): LiveInteraction => ({
  responseId: 'RESPONSE',
  cardinality: 'single',
  baseType: 'identifier',
  maxChoices: 1,
  choices: [],
  graded: true,
  ...over,
});

/** A typed answer, by what is typed. */
const TYPED: Record<string, Pick<InteractionModel, 'payload' | 'live'>> = {
  string: {
    payload: (v) => ({
      acceptedAnswers: v.acceptedAnswers
        .filter((a) => a.text.trim())
        .map((a) => ({ text: a.text })),
    }),
    live: (q) => ({
      interaction: interaction({ kind: 'textEntry', baseType: 'string' }),
      correct: q.acceptedAnswers.map((a) => a.normalized || normalizeAnswer(a.text)),
    }),
  },
  float: {
    payload: (v) => ({
      numericValue: v.numericValue ?? undefined,
      numericTolerance: v.numericTolerance == null ? undefined : Math.max(0, v.numericTolerance),
    }),
    live: (q) => ({
      interaction: interaction({ kind: 'textEntry', baseType: 'float' }),
      correct: q.numericValue != null ? [Number(q.numericValue)] : [],
    }),
  },
};

/** The second list's name for an option in a preview: a part of the option's row in the form. */
export const matchKey = (optionId: string) => `match:${optionId}`;

const BUILT_IN: Record<'choice' | 'order' | 'match' | 'textEntry', InteractionModel> = {
  choice: {
    ranked: false,
    marksWrong: true,
    payload: (v, caps, struck) => optionsPayload(v, caps, struck, false),
    live: (q, caps, url) => ({
      interaction: interaction({
        kind: 'choice',
        ...(caps.severalRight ? { cardinality: 'multiple', maxChoices: 0 } : {}),
        choices: liveChoices(q, caps, url),
        graded: caps.graded,
      }),
      // Ungraded (a poll), no option is the right one.
      correct: caps.graded ? q.options.filter((o) => o.isCorrect).map((o) => o.id) : [],
    }),
  },
  order: {
    ranked: true,
    marksWrong: false,
    payload: (v, caps, struck) => optionsPayload(v, caps, struck, true),
    live: (q, caps, url) => ({
      interaction: interaction({
        kind: 'order',
        cardinality: 'ordered',
        maxChoices: q.options.length,
        choices: liveChoices(q, caps, url),
      }),
      correct: [...q.options]
        .sort((a, b) => (a.correctOrderIndex ?? 0) - (b.correctOrderIndex ?? 0))
        .map((o) => o.id),
    }),
  },
  match: {
    ranked: false,
    marksWrong: false,
    legend: 'questionForm.pairsLegend',
    after: (o) => ` → ${textField(o.fields, 'match') || '—'}`,
    payload: (v, caps, struck) => optionsPayload(v, caps, struck, false),
    live: (q, caps, url) => {
      const rights = q.options.map((o) => ({
        id: matchKey(o.id),
        text: textField(o.fields, 'match'),
        set: 1 as const,
      }));
      return {
        interaction: interaction({
          kind: 'match',
          cardinality: 'multiple',
          baseType: 'directedPair',
          maxChoices: q.options.length,
          choices: [
            ...liveChoices(q, caps, url).map((c) => ({ ...c, set: 0 as const })),
            // Turned by one: no item stands beside its own. The game has its own order.
            ...rights.slice(1),
            ...rights.slice(0, 1),
          ],
        }),
        correct: q.options.map((o) => `${o.id} ${matchKey(o.id)}`),
      };
    },
  },
  textEntry: {
    ranked: false,
    marksWrong: false,
    payload: (v, caps, struck) => TYPED[caps.baseType ?? '']?.payload(v, caps, struck) ?? {},
    live: (q, caps, url) => (TYPED[caps.baseType ?? ''] ?? UNKNOWN).live(q, caps, url),
  },
};

const registered = new Map<string, InteractionModel>(Object.entries(BUILT_IN));

/** Adds what the editor knows of an interaction; one already taken is refused. */
export function registerInteractionModel(kind: string, model: InteractionModel): void {
  if (registered.has(kind)) throw new Error(`interaction: "${kind}" is already registered`);
  registered.set(kind, model);
}

/** An interaction the editor was not told of: it sends no answers, and its preview says it cannot draw it. */
const UNKNOWN: InteractionModel = {
  ranked: false,
  marksWrong: false,
  payload: () => ({}),
  live: () => ({ interaction: interaction({ kind: '', graded: false }), correct: [] }),
};

/** What the editor knows of an interaction, by its kind. */
export function interactionModel(kind: string | null): InteractionModel {
  return (kind && registered.get(kind)) || UNKNOWN;
}
