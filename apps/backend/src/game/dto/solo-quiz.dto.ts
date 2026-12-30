import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

/** A quiz the home page offers to play alone (`SOLO_LISTING`): what a passer-by needs to pick it. */
export const listedSoloQuizSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  /** Its cover, served at `/api/v1/media/<id>`; null: none. */
  coverMediaId: z.string().nullable(),
  language: z.string(),
  questionCount: z.number().int(),
  /** Its length at the auto pace, estimated (s). */
  durationS: z.number().int(),
  ownerName: z.string(),
});

/** A selection the home page offers to play alone: its quizzes anyone may play, in its order. */
export const listedSoloSelectionSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  /** The language it is in, its quizzes' unless its owner says another. */
  language: z.string(),
  /** Its own picture; null = the fan of its quizzes. */
  coverMediaId: z.string().nullable(),
  ownerName: z.string(),
  quizzes: z.array(listedSoloQuizSchema),
});

/** The home page's quizzes to play alone: whether the instance lists them at all, and those. */
export const soloListingSchema = z.object({
  /** `SOLO_LISTING=listed`. */
  listing: z.boolean(),
  quizzes: z.array(listedSoloQuizSchema),
  /** The selections to play alone, one quiz after the other. */
  selections: z.array(listedSoloSelectionSchema),
});

export class SoloListingDto extends createZodDto(soloListingSchema) {}
