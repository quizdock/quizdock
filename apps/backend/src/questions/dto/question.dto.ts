import { createZodDto } from 'nestjs-zod';
import {
  MEDIA_POSITIONS,
  mediaStyleSchema,
  questionFiftySchema,
  questionHintSchema,
  WAVEFORM_SIZES,
  questionMediaSchema,
} from '@quiz-dock/contracts';
import { z } from 'zod';
import { backgroundOutputFields } from '../../common/background.schema';

/** The own fields of an interaction, by name: the interaction says which. */
const fieldValuesDto = z.record(z.string(), z.union([z.string(), z.number()]));

// ⚠️ DTO **builder** (animateur, propriétaire) : expose `isCorrect` /
// `correctOrderIndex`. NE PAS réutiliser tel quel pour le payload joueur
// `question:start` (v0.3.0) — anti-triche §7 : la bonne réponse n'est jamais
// transmise avant le reveal.
export const answerOptionSchema = z.object({
  id: z.string(),
  orderIndex: z.number().int(),
  text: z.string().nullable(),
  mediaId: z.string().nullable(),
  /** The picture's alternative text, in the quiz's language (image_choice). */
  alt: z.string().nullable(),
  color: z.enum(['red', 'blue', 'yellow', 'green', 'purple', 'orange', 'pink', 'teal']),
  shape: z.enum(['triangle', 'diamond', 'circle', 'square', 'star', 'hexagon', 'heart', 'cross']),
  isCorrect: z.boolean(),
  correctOrderIndex: z.number().int().nullable(),
  /** What its interaction alone has of an option (a pair's other side). */
  fields: fieldValuesDto,
  /** Struck by the question's 50:50. */
  struck: z.boolean(),
});

export const acceptedAnswerSchema = z.object({
  id: z.string(),
  text: z.string(),
  normalized: z.string(),
});

export const questionSchema = z.object({
  id: z.string(),
  quizId: z.string(),
  orderIndex: z.number().int(),
  type: z.enum([
    'single_choice',
    'multiple_choice',
    'true_false',
    'text_input',
    'numeric',
    'ordering',
    'poll',
    'image_choice',
    'matching',
  ]),
  prompt: z.string(),
  media: questionMediaSchema,
  answerExplanation: z.string().nullable(),
  ...backgroundOutputFields,
  timeLimitS: z.number().int(),
  revealDelayS: z.number().int().nullable(),
  /** How thick its waveform is drawn on the screens. */
  waveformSize: z.enum(WAVEFORM_SIZES),
  /** Where its picture or video sits against its text on the projection. */
  mediaPosition: z.enum(MEDIA_POSITIONS),
  /** How its picture or video is framed and revealed; null = as its file is. */
  mediaStyle: mediaStyleSchema.nullable(),
  /** Its hint; null = none. */
  hint: questionHintSchema.nullable(),
  /** Its 50:50; null = none. */
  fifty: questionFiftySchema.nullable(),
  /** The timer starts when the media ends. */
  timerAfterMedia: z.boolean(),
  pointsMode: z.enum(['standard', 'double', 'none', 'fixed']),
  scoring: z.enum(['standard', 'closest', 'partial', 'lenient']),
  numericValue: z.string().nullable(),
  numericTolerance: z.string().nullable(),
  /** image_choice: several pictures may be right. */
  multiSelect: z.boolean(),
  options: z.array(answerOptionSchema),
  acceptedAnswers: z.array(acceptedAnswerSchema),
  /** What its interaction alone has of a question. */
  fields: fieldValuesDto,
});

export class QuestionDto extends createZodDto(questionSchema) {}
