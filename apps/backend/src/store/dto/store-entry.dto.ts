import {
  MEDIA_POSITIONS,
  QUIZ_AUDIENCES,
  QUIZ_DIFFICULTIES,
  QUIZ_DOMAINS,
} from '@quiz-dock/contracts';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

/** A slide as the stage draws it, its media served by the catalogue. */
export const servedSlideSchema = z.object({
  /** Slide blocks, image URLs served by the catalogue (`SlideBlock[]`). */
  blocks: z.array(z.unknown()),
  background: z
    .union([
      z.object({ url: z.string() }),
      z.object({ gradient: z.object({ angle: z.number(), colors: z.array(z.string()) }) }),
    ])
    .nullable(),
  textTone: z.enum(['light', 'dark']),
  textOutline: z.boolean(),
  /** The slide's own picture, served by the catalogue, drawn where `position` puts it. */
  image: z.object({ url: z.string(), alt: z.string().nullable() }).nullable(),
  /** Where its picture sits against its blocks. */
  position: z.enum(MEDIA_POSITIONS),
});

/** What a store sorts a quiz by. */
export const storeDetailsSchema = z.object({
  /** A code of `QUIZ_DOMAINS` (`other` for one not in the list), whom it is for, how hard; null = not said. */
  domain: z.enum(QUIZ_DOMAINS).nullable(),
  audience: z.enum(QUIZ_AUDIENCES).nullable(),
  difficulty: z.enum(QUIZ_DIFFICULTIES).nullable(),
});

/** One template in the catalogue (#39) — what browsing shows without opening a bundle. */
export const storeEntrySchema = z.object({
  /** ULID of the template: names the entry and its folder, stable across a re-share. */
  id: z.string(),
  /**
   * The quiz's address in the community store (`github.com/quizdock/quizdock-store-samples/discover-japan`),
   * for one shipped with the application: the same quiz as the one published there. Null for a host's.
   */
  canonicalId: z.string().nullable(),
  title: z.string(),
  description: z.string().nullable(),
  language: z.string(),
  tags: z.array(z.string()),
  ...storeDetailsSchema.shape,
  questionCount: z.number().int(),
  license: z.string().nullable(),
  author: z.object({ name: z.string(), subject: z.string() }),
  revision: z.number().int(),
  sharedAt: z.string(),
  /** Vignette du modèle, servie par le catalogue ; null quand il n'y a pas de couverture. */
  coverUrl: z.string().nullable(),
  /** Premier élément du quiz, ce que la carte montre à défaut de couverture. */
  first: z
    .object({
      kind: z.enum(['question', 'slide']),
      text: z.string(),
      media: z.string().nullable(),
      gradient: z.object({ angle: z.number(), colors: z.array(z.string()) }).nullable(),
      /** Quand le premier élément est une diapositive : de quoi la dessiner telle quelle. */
      slide: servedSlideSchema.nullable(),
    })
    .nullable(),
});

export class StoreEntryDto extends createZodDto(storeEntrySchema) {}

const installedQuizSchema = z.object({
  /** The store's quiz: its address in the community store, shipped or not, or `local:<id>`. */
  source: z.string(),
  /** The caller's quiz: the last copy they installed of it, or the one they published. */
  quizId: z.string(),
  /** Whether it is the very quiz they published. */
  own: z.boolean(),
  /**
   * The version it was installed at, to compare with the one the store holds: a community quiz's
   * `version` (a SHA-256), a local or shipped one's `revision`. Null when not known, or for one's
   * own quiz.
   */
  version: z.string().nullable(),
  /** That version's number, when it is known: an older one is no update. */
  revision: z.number().int().nullable(),
});
export type InstalledQuiz = z.infer<typeof installedQuizSchema>;
export class InstalledQuizDto extends createZodDto(installedQuizSchema) {}

/** `POST /store/:id/take`. */
export class TakeTemplateQueryDto extends createZodDto(
  z.object({
    /** A new copy beside the one already installed. */
    another: z.enum(['true']).optional(),
  }),
) {}

/** `GET /store/of/:quizId`: where one's own quiz stands in the local store. */
export class StorePlaceDto extends createZodDto(
  z.object({
    /** Its entry; null = not published there. */
    entryId: z.string().nullable(),
    /** Whether the quiz changed since. */
    changed: z.boolean(),
  }),
) {}
