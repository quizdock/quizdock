import { createZodDto } from 'nestjs-zod';
import {
  MEDIA_POSITIONS,
  WAVEFORM_SIZES,
  backgroundStyleSchema,
  mediaStyleSchema,
  stepZonesSchema,
} from '@quiz-dock/contracts';
import { z } from 'zod';
import { gradientSchema, slideBlockSchema } from './slide-content.schema';

/** A slide as returned by the API (#7). Position = `beforeQuestionId` (null = end) + `orderIndex`. */
export const slideSchema = z.object({
  id: z.string(),
  quizId: z.string(),
  beforeQuestionId: z.string().nullable(),
  orderIndex: z.number().int(),
  blocks: z.array(slideBlockSchema),
  /**
   * Its layout and what its zones hold, when it takes one (SPECIFICATIONS-STEP-MODEL §5):
   * its blocks are then those the layout lays out. Null for a slide written with blocks.
   */
  layout: z.string().nullable().optional(),
  zones: stepZonesSchema.nullable().optional(),
  /** Full-cover background image, if any. */
  mediaId: z.string().nullable(),
  gradient: gradientSchema.nullable(),
  /** How the background is laid (docs/themes.md); null: today's cover. */
  backgroundStyle: backgroundStyleSchema.nullable(),
  /** Its picture, placed by `mediaPosition` (never with a video). */
  imageMediaId: z.string().nullable(),
  videoMediaId: z.string().nullable(),
  /** Where its picture or video sits against its blocks; behind them by default. */
  mediaPosition: z.enum(MEDIA_POSITIONS),
  /** How its picture or video is framed; null = as its file is. */
  mediaStyle: mediaStyleSchema.nullable(),
  videoLoop: z.boolean(),
  videoSound: z.boolean(),
  audioMediaId: z.string().nullable(),
  waveformSize: z.enum(WAVEFORM_SIZES),
  textTone: z.enum(['light', 'dark']),
  textOutline: z.boolean(),
  displayDelayS: z.number().int().nullable(),
});

export class SlideDto extends createZodDto(slideSchema) {}
