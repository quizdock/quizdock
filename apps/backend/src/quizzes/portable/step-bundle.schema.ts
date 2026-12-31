import { MEDIA_POSITIONS, stepZonesSchema } from '@quiz-dock/contracts';
import { z } from 'zod';
import {
  BUNDLE_FORMAT,
  BUNDLE_VERSION,
  focusBundleFields,
  STEPS_BUNDLE_VERSION,
  mediaPathSchema,
  fieldValuesBundleSchema,
  optionBundleSchema,
  quizBundleSchema,
  stepBackgroundBundleSchema,
} from './quiz-bundle.schema';

/**
 * The bundle's versions 11 and 12 (SPECIFICATIONS-STEP-MODEL §7): the quiz as its steps, each
 * with its elements, as the database holds them. `steps` takes the place of `items`;
 * the quiz, its media and its theme are said as before.
 *
 * Open where the model is: a step's type, an element's kind and their settings are
 * read as written. An instance imports what it knows and refuses the rest, by name.
 */

/** Something a step carries besides its answers: a picture, a sound, a hint… */
export const elementBundleSchema = z.object({
  /** `image`, `video`, `audio`, `reveal`, `hint`, `fifty`, `explanation`. */
  kind: z.string().min(1).max(80),
  /** Where it starts, when not where its kind says. */
  anchor: z.record(z.string(), z.unknown()).optional(),
  /** Seconds after its anchor. */
  offsetS: z.number().int().min(0).max(3600).optional(),
  /** Its kind's own settings. */
  data: z.record(z.string(), z.unknown()).optional(),
  /** Its picture or its video. */
  visual: mediaPathSchema.optional(),
  /** Its sound. */
  audio: mediaPathSchema.optional(),
});
export type ElementBundleItem = z.infer<typeof elementBundleSchema>;

export const stepBundleItemSchema = z.object({
  /** A question type (`single_choice`, `true_false`…), or `slide`. */
  type: z.string().min(1).max(80),
  prompt: z.string().optional(),
  /** How its zones are arranged; absent = its type's own. */
  layout: z.string().min(1).max(80).optional(),
  /** Where its picture or video sits; absent = below a question's text, behind a slide's. */
  mediaPosition: z.enum(MEDIA_POSITIONS).optional(),
  /** Its type's settings: a question's time, points and scoring, a slide's display time. */
  config: z.record(z.string(), z.unknown()).optional(),
  /** What the places of a slide's layout hold: its title, its text, its columns. */
  zones: stepZonesSchema.optional(),
  /** A slide's blocks, when it takes no layout. */
  blocks: z.array(z.unknown()).optional(),
  background: stepBackgroundBundleSchema.optional(),
  ...focusBundleFields,
  textOutline: z.boolean().optional(),
  elements: z.array(elementBundleSchema).max(50).optional(),
  options: z.array(optionBundleSchema).optional(),
  acceptedAnswers: z.array(z.string()).optional(),
  /** What its interaction alone has of a question (version 12). */
  fields: fieldValuesBundleSchema.optional(),
});
export type StepBundleItem = z.infer<typeof stepBundleItemSchema>;

export const stepBundleSchema = z.object({
  format: z.literal(BUNDLE_FORMAT),
  version: z.union([z.literal(STEPS_BUNDLE_VERSION), z.literal(BUNDLE_VERSION)]),
  quiz: quizBundleSchema.shape.quiz.omit({ loudnessTargetLufs: true, audioTarget: true }),
  media: quizBundleSchema.shape.media,
  theme: quizBundleSchema.shape.theme,
  /** The steps, in playing order. */
  steps: z.array(stepBundleItemSchema).max(500),
});
export type StepBundle = z.infer<typeof stepBundleSchema>;

/** A manifest of any version: its questions and slides (up to 10, and 12), or its steps (11 and 12). */
export const anyBundleSchema = z.union([quizBundleSchema, stepBundleSchema]);
