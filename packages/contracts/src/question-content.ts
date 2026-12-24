import { z } from 'zod';
import { backgroundFields, noBackgroundConflict } from './background';
import { IMAGE_CHOICE_OPTION_COUNTS, OPTION_ALT_MAX } from './image-choice';
import {
  MEDIA_POSITIONS,
  mediaStyleSchema,
  WAVEFORM_SIZES,
  questionMediaSchema,
} from './question-media';
import {
  capabilitiesOf,
  fieldIssues,
  type FieldValues,
  fieldValuesSchema,
  interactions,
  ownFieldsOf,
  scoringsOf,
  stepFacts,
  stepTypes,
} from './steps';
import { RULES } from './steps/rules';

/**
 * A question's content, validated in two layers (UI system §1.5):
 *
 * - **structure** (`questionContentSchema`): what no question may break — bounds,
 *   enums, a field outside its type. Checked on every save; the editor makes it
 *   impossible to break, so an author never meets it.
 * - **completeness** (`questionIssues`): what a question needs to be played — a right
 *   answer ticked, two options, a target… A draft may miss it; a quiz needs it to be
 *   *ready*, and a ready quiz keeps it on every save.
 *
 * Every rule carries a domain code (`question.*`) with its own text in the editor.
 */

export const QUESTION_TYPES = [
  'single_choice',
  'multiple_choice',
  'true_false',
  'text_input',
  'numeric',
  'ordering',
  'matching',
  'poll',
  'image_choice',
] as const;
/** A type of question by its name (the `QuestionType` enum holds the same values). */
export type QuestionTypeName = (typeof QUESTION_TYPES)[number];

/** Answer colours and shapes: the values an option may take (see `OPTION_ORDER` for their order). */
export const OPTION_COLORS = [
  'red',
  'blue',
  'yellow',
  'green',
  'purple',
  'orange',
  'pink',
  'teal',
] as const;
export const OPTION_SHAPES = [
  'triangle',
  'diamond',
  'circle',
  'square',
  'star',
  'hexagon',
  'heart',
  'cross',
] as const;
/**
 * The colour and shape options 1 to 8 get, a pair per position: green first, then red, so
 * a true/false question reads true in green and false in red.
 */
export const OPTION_ORDER = [
  { color: 'green', shape: 'square' },
  { color: 'red', shape: 'triangle' },
  { color: 'blue', shape: 'diamond' },
  { color: 'yellow', shape: 'circle' },
  { color: 'purple', shape: 'star' },
  { color: 'orange', shape: 'hexagon' },
  { color: 'pink', shape: 'heart' },
  { color: 'teal', shape: 'cross' },
] as const satisfies readonly {
  color: (typeof OPTION_COLORS)[number];
  shape: (typeof OPTION_SHAPES)[number];
}[];

/** How many options a type with options takes. */
export const OPTIONS_MIN = 2;
export const OPTIONS_MAX = 8;
export const ACCEPTED_ANSWERS_MAX = 20;
export const PROMPT_MAX = 1000;
export const OPTION_TEXT_MAX = 500;
export const ACCEPTED_ANSWER_MAX = 200;
export const EXPLANATION_MAX = 2000;
/** A question's answering time, and the auto mode's pause on its answer (SQL CHECKs). */
export const TIME_LIMIT_S = { min: 5, max: 240, default: 20 } as const;

/**
 * The question types' reference (SPECIFICATIONS-QUESTION-TIMELINE §4): for each, the answer
 * time a new question starts from — a true or false reads at a glance, a typed answer
 * takes longer — and its icon, a Lucide name the screens draw. The builder's starting
 * point only; a question stored without a time keeps {@link TIME_LIMIT_S.default}.
 */
export const QUESTION_TYPE_INFO = Object.fromEntries(
  QUESTION_TYPES.map((type) => [type, stepTypes.get(type)!.defaults]),
) as unknown as Record<QuestionTypeName, { timeLimitS: number; icon: string; scoring?: Scoring }>;

/** The answer time a new question of each type starts from (see {@link QUESTION_TYPE_INFO}). */
export const TIME_LIMIT_BY_TYPE = Object.fromEntries(
  Object.entries(QUESTION_TYPE_INFO).map(([type, info]) => [type, info.timeLimitS]),
) as Record<QuestionTypeName, number>;
export const REVEAL_DELAY_S = { min: 1, max: 300 } as const;

/** A hint's text: readable before the time runs out (SPECIFICATIONS-HINTS §2). */
export const HINT_TEXT_MAX = 140;
/** The share of the question's points an answer given after the hint loses, by default (%). */
export const HINT_PENALTY_DEFAULT = 25;

/**
 * A question's hint (SPECIFICATIONS-HINTS): a text, a picture or a video, a sound, revealed
 * to the whole room `afterS` seconds after the answers open, when the host's hints are on.
 * Its sound — its own, or its video's — plays once at its reveal and takes over the
 * question's; longer than the answer time, it stretches the question. The answers given
 * after it lose `penaltyPct` % of the points they earn on the question; the streak bonus is
 * never touched.
 */
export const questionHintSchema = z
  .object({
    text: z.string().trim().max(HINT_TEXT_MAX).default(''),
    /** A picture of the library, shown with or without a text. */
    imageMediaId: z.string().length(26).nullable().optional(),
    /** A video in the picture's place, with its own sound. */
    videoMediaId: z.string().length(26).nullable().optional(),
    /** A sound, alone or with a text or a picture. */
    audioMediaId: z.string().length(26).nullable().optional(),
    afterS: z.number().int().min(0).max(240),
    penaltyPct: z.number().int().min(0).max(100),
  })
  .refine((h) => h.text.length > 0 || !!h.imageMediaId || !!h.videoMediaId || !!h.audioMediaId, {
    message: 'question.hint_empty',
    path: ['text'],
  })
  // One visual, one sound: as a question's media.
  .refine((h) => !(h.imageMediaId && h.videoMediaId), {
    message: 'question.hint_two_visuals',
    path: ['videoMediaId'],
  })
  .refine((h) => !(h.videoMediaId && h.audioMediaId), {
    message: 'question.hint_two_sounds',
    path: ['audioMediaId'],
  });
export type QuestionHint = z.infer<typeof questionHintSchema>;

/**
 * The share of the question's points an answer given after the 50:50 loses, by default (%):
 * half, as it leaves the right answer one chance in two.
 */
export const FIFTY_PENALTY_DEFAULT = 50;
/** The question types a 50:50 strikes answers of: graded picks with room for a wrong one to stay. */
export const FIFTY_TYPES: readonly QuestionTypeName[] = QUESTION_TYPES.filter((type) =>
  RULES.fiftyType.test(stepFacts({ step: 'question', type, elements: [] })),
);

/**
 * A question's 50:50 (SPECIFICATIONS-HINTS): apart from its hint, it strikes the wrong
 * answers the author marked (`struck` on its options) `afterS` seconds after the answers
 * open, when the host's hints are on. The answers given after it lose `penaltyPct` % of
 * the points they earn on the question, on top of the hint's.
 */
export const questionFiftySchema = z.object({
  afterS: z.number().int().min(0).max(240),
  penaltyPct: z.number().int().min(0).max(100),
});
export type QuestionFifty = z.infer<typeof questionFiftySchema>;

export const POINTS_MODES = ['standard', 'double', 'none', 'fixed'] as const;
export type PointsModeName = (typeof POINTS_MODES)[number];

/** A question's base points by its mode: 1000, 2000 when doubled, none in a poll. */
export function basePointsFor(mode: PointsModeName): number {
  return mode === 'double' ? 2000 : mode === 'none' ? 0 : 1000;
}

/**
 * A typed answer as it is compared (RG-06): lower case, no accents, spaces
 * collapsed. The server computes it; the screens show the accepted answers so.
 */
export function normalizeAnswer(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}
export const SCORINGS = ['standard', 'closest', 'partial', 'lenient'] as const;
export type Scoring = (typeof SCORINGS)[number];

/** Scoring variants each type accepts besides `standard`, whatever its configuration. */
export const SCORING_BY_TYPE = Object.fromEntries(
  QUESTION_TYPES.map((type) => [type, stepTypes.get(type)!.scorings.map((s) => s.scoring)]),
) as unknown as Record<QuestionTypeName, readonly Scoring[]>;

/** The variants a question offers: an image choice gives partial credit only with several right pictures. */
export const scoringsFor = (type: QuestionTypeName, multiSelect: boolean): readonly Scoring[] =>
  scoringsOf(type, { multiSelect });

/** Types built on a list of options. */
export const OPTION_TYPES: readonly QuestionTypeName[] = QUESTION_TYPES.filter(
  (type) => capabilitiesOf(type).options,
);

const optionInputSchema = z.object({
  text: z.string().trim().max(OPTION_TEXT_MAX).optional(),
  mediaId: z.string().length(26).optional(),
  // The picture's alternative text, in the quiz's language (image_choice).
  alt: z.string().trim().max(OPTION_ALT_MAX).optional(),
  color: z.enum(OPTION_COLORS),
  shape: z.enum(OPTION_SHAPES),
  isCorrect: z.boolean().default(false),
  correctOrderIndex: z.number().int().min(0).optional(),
  // What its interaction alone has of an option (a pair's other side).
  fields: fieldValuesSchema.optional(),
  // Struck by the question's 50:50: a wrong answer the author chose.
  struck: z.boolean().optional(),
});

const acceptedAnswerInputSchema = z.object({
  text: z.string().trim().min(1).max(ACCEPTED_ANSWER_MAX),
});

/** The structure of a question (always required). Bounds match the SQL CHECKs. */
export const questionContentSchema = z
  .object({
    type: z.enum(QUESTION_TYPES),
    // May be empty in a draft: a question also asks through its media.
    prompt: z.string().trim().max(PROMPT_MAX),
    // Markdown, shown at REVEAL only (#5). `null` clears it.
    answerExplanation: z.string().trim().max(EXPLANATION_MAX).nullable().optional(),
    ...backgroundFields,
    // Visual + audio slots (shared contract: never a video with an audio track).
    media: questionMediaSchema.optional(),
    // Where the visual sits against the text on the projection.
    mediaPosition: z.enum(MEDIA_POSITIONS).default('bottom'),
    // How the visual is framed and revealed; null or absent = as its file is.
    mediaStyle: mediaStyleSchema.nullable().optional(),
    // A clue revealed during the question, for part of its points; null = none.
    hint: questionHintSchema.nullable().optional(),
    // Wrong answers struck during the question, for part of its points; null = none.
    fifty: questionFiftySchema.nullable().optional(),
    timeLimitS: z
      .number()
      .int()
      .min(TIME_LIMIT_S.min)
      .max(TIME_LIMIT_S.max)
      .default(TIME_LIMIT_S.default),
    // Auto-mode delay on REVEAL (#6); null = engine default.
    revealDelayS: z
      .number()
      .int()
      .min(REVEAL_DELAY_S.min)
      .max(REVEAL_DELAY_S.max)
      .nullable()
      .optional(),
    // How thick its waveform is drawn on the screens.
    waveformSize: z.enum(WAVEFORM_SIZES).default('M'),
    // Listen first: the timer starts when the media ends (a known duration is needed).
    timerAfterMedia: z.boolean().default(false),
    pointsMode: z.enum(POINTS_MODES).default('standard'),
    // Per-type scoring rule (see `SCORING_BY_TYPE`); `standard` everywhere by default.
    scoring: z.enum(SCORINGS).default('standard'),
    numericValue: z.number().optional(),
    numericTolerance: z.number().min(0).optional(),
    // image_choice: several pictures may be right.
    multiSelect: z.boolean().default(false),
    options: z.array(optionInputSchema).max(OPTIONS_MAX).default([]),
    acceptedAnswers: z.array(acceptedAnswerInputSchema).max(ACCEPTED_ANSWERS_MAX).default([]),
    // What its interaction alone has of a question (a scale's bounds).
    fields: fieldValuesSchema.optional(),
  })
  .superRefine((d, ctx) => {
    const add = (issue: { message: string; path: (string | number)[] }) =>
      ctx.addIssue({ code: 'custom', ...issue });
    // What the type offers, its configuration read: no field is tested against a type's name.
    const caps = capabilitiesOf(d.type, { multiSelect: d.multiSelect });
    const facts = stepFacts({ step: 'question', type: d.type, elements: [] });
    if (!noBackgroundConflict(d)) {
      add({ message: 'slide.background_conflict', path: ['backgroundGradient'] });
    }
    if (d.scoring !== 'standard' && !scoringsFor(d.type, d.multiSelect).includes(d.scoring)) {
      add({ message: 'question.scoring.not_available', path: ['scoring'] });
    }
    // Fields outside their type.
    if (!caps.options && d.options.length > 0) {
      add({ message: 'question.options.not_allowed', path: ['options'] });
    }
    if (!caps.fields.has('acceptedAnswers') && d.acceptedAnswers.length > 0) {
      add({ message: 'question.accepted_answers.not_allowed', path: ['acceptedAnswers'] });
    }
    if (!caps.fields.has('numeric') && (d.numericValue != null || d.numericTolerance != null)) {
      add({ message: 'question.numeric.not_allowed', path: ['numericValue'] });
    }
    if (stepTypes.get(d.type)?.options?.severalRight !== 'configurable' && d.multiSelect) {
      add({ message: 'question.multi_select.not_allowed', path: ['multiSelect'] });
    }
    if (caps.options && !caps.graded && d.options.some((o) => o.isCorrect)) {
      add({ message: 'question.poll.no_correct', path: ['options'] });
    }
    if (d.fifty && !RULES.fiftyType.test(facts)) {
      add({ message: 'question.fifty.not_allowed', path: ['fifty'] });
    }
    if (!d.fifty && d.options.some((o) => o.struck)) {
      add({ message: 'question.fifty.struck_without', path: ['options'] });
    }
    if (caps.fixedOptions !== null && d.options.length > caps.fixedOptions) {
      add({ message: 'question.true_false.two_options', path: ['options'] });
    }
    if (caps.maxOptions !== null && d.options.length > caps.maxOptions) {
      add({ message: 'question.options.too_many', path: ['options'] });
    }
    // Its interaction's own fields: none it does not declare.
    for (const { code, name } of fieldIssues(d.fields, ownFieldsOf(caps, 'question'))) {
      add({ message: code, path: ['fields', name] });
    }
    d.options.forEach((o, i) => {
      for (const { code, name } of fieldIssues(o.fields, ownFieldsOf(caps, 'option'))) {
        add({ message: code, path: ['options', i, 'fields', name] });
      }
    });
    // What its interaction refuses of its own fields.
    const interaction = interactions.get(caps.interaction ?? '');
    for (const { code, path } of interaction?.refused?.(d, caps) ?? []) {
      add({ message: code, path });
    }
    if (caps.mediaOptions) {
      d.options.forEach((o, i) => {
        if (o.text) add({ message: 'question.image.no_text', path: ['options', i, 'text'] });
      });
      // The answers are the pictures: no picture or video of the question's own.
      if (d.media?.visual && !RULES.mediaZone.test(facts)) {
        add({ message: 'question.image.no_visual', path: ['media'] });
      }
    }
  });

export type QuestionContent = z.infer<typeof questionContentSchema>;

/** A rule of completeness a question misses, and where. */
export interface QuestionIssue {
  code: string;
  path: (string | number)[];
}

/** What completeness reads of a question: its payload, or a stored row mapped to it. */
export interface QuestionCompletenessInput {
  type: QuestionTypeName;
  prompt: string;
  media?: { visual?: unknown; audio?: unknown } | null;
  multiSelect?: boolean;
  numericValue?: number | null;
  numericTolerance?: number | null;
  options?: {
    text?: string | null;
    mediaId?: string | null;
    alt?: string | null;
    fields?: FieldValues | null;
    isCorrect?: boolean;
    struck?: boolean;
  }[];
  acceptedAnswers?: { text: string }[];
  fields?: FieldValues | null;
  fifty?: QuestionFifty | null;
}

/**
 * The answers a 50:50 may strike: a wrong one each, and never every wrong one. What it
 * strikes, by index, or null when it strikes none it may (SPECIFICATIONS-HINTS).
 */
export function fiftyStruck(
  options: readonly { isCorrect?: boolean; struck?: boolean }[],
): number[] | null {
  const wrong = options.filter((o) => !o.isCorrect).length;
  const struck = options.flatMap((o, i) => (o.struck && !o.isCorrect ? [i] : []));
  return struck.length > 0 && struck.length < wrong ? struck : null;
}

/**
 * What a question still needs to be played (level 3). Empty when it is complete.
 * A draft saves without it; becoming *ready* requires it of every question.
 */
export function questionIssues(q: QuestionCompletenessInput): QuestionIssue[] {
  const issues: QuestionIssue[] = [];
  const miss = (issue: QuestionIssue) => issues.push(issue);
  const options = q.options ?? [];

  if (!q.prompt.trim() && !q.media?.visual && !q.media?.audio) {
    miss({ code: 'question.prompt.required', path: ['prompt'] });
  }
  const caps = capabilitiesOf(q.type, { multiSelect: q.multiSelect });
  if (caps.options && !caps.mediaOptions) {
    if (options.length < OPTIONS_MIN)
      miss({ code: 'question.options.not_enough', path: ['options'] });
  }
  if (
    caps.mediaOptions &&
    !(IMAGE_CHOICE_OPTION_COUNTS as readonly number[]).includes(options.length)
  ) {
    miss({ code: 'question.image.count', path: ['options'] });
  }
  // What its interaction needs: a choice's right answers, a text's accepted ones, a number.
  issues.push(...(interactions.get(caps.interaction ?? '')?.missing?.(q, caps) ?? []));
  if (caps.mediaOptions) {
    options.forEach((o, i) => {
      if (!o.mediaId)
        miss({ code: 'question.image.picture_required', path: ['options', i, 'mediaId'] });
      if (!o.alt?.trim())
        miss({ code: 'question.image.alt_required', path: ['options', i, 'alt'] });
    });
  }
  if (q.fifty) {
    const wrong = options.filter((o) => !o.isCorrect).length;
    const struck = options.filter((o) => o.struck);
    if (struck.some((o) => o.isCorrect)) {
      miss({ code: 'question.fifty.struck_correct', path: ['options'] });
    } else if (struck.length === 0) {
      miss({ code: 'question.fifty.none_struck', path: ['options'] });
    } else if (struck.length >= wrong) {
      miss({ code: 'question.fifty.one_wrong_stays', path: ['options'] });
    }
  }
  return issues;
}
