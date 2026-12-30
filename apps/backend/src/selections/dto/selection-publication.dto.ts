import { LANGUAGE_RE } from '@quiz-dock/contracts';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { SELECTION_ITEMS_MAX } from '../selection-access';

/**
 * `GET /selections/:id/publication`: by what the community store would know each of its quizzes. One
 * can be named when it is as its store has it (`store`, not `changed`), or once its owner published
 * it (`slug`).
 */
export const selectionPublicationSchema = z.object({
  /** When its last file was made; null = never published. */
  publishedAt: z.string().nullable(),
  quizzes: z.array(
    z.object({
      quizId: z.string(),
      title: z.string(),
      language: z.string(),
      coverMediaId: z.string().nullable(),
      /** The caller's; another host's is theirs alone to publish. */
      own: z.boolean(),
      /** Its id in the community store it was installed from. */
      store: z.string().nullable(),
      /** Changed since: no longer what that store has. */
      changed: z.boolean(),
      /** Its short name in the caller's collection, once they published it. */
      slug: z.string().nullable(),
    }),
  ),
});
export class SelectionPublicationDto extends createZodDto(selectionPublicationSchema) {}

/** `POST /selections/:id/publication/export`: a form, its picture (`preview`, WebP) beside. */
export class SelectionExportDto extends createZodDto(
  z.object({
    /** The language its name and description are written in. */
    language: z.string().regex(LANGUAGE_RE),
    /** The quizzes changed here for which the store's version is named: their ids, comma-separated. */
    fromStore: z
      .string()
      .max(SELECTION_ITEMS_MAX * 65)
      .optional(),
  }),
) {}
