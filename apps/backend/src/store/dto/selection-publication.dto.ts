import { LANGUAGE_RE } from '@quiz-dock/contracts';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { SELECTION_ITEMS_MAX } from '../../selections/selection-access';

const placeSchema = z.object({
  /** It changed since. */
  changed: z.boolean(),
});

/**
 * `GET /selections/:id/publication`: where it is published, and by what a store would know each of
 * its quizzes. One can be named when it is as its store has it (`store`, not `changed`); in the
 * community store, once its owner published it there (`slug`); here, once it is (`here`), which
 * publishing the selection does for its owner's.
 */
export const selectionPublicationSchema = z.object({
  /** In this server's store, by its entry; null = not there. */
  local: placeSchema.extend({ entryId: z.string() }).nullable(),
  /** In the community store, by its short name, as far as this server knows; null = not there. */
  community: placeSchema.extend({ at: z.string(), slug: z.string() }).nullable(),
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
      /** Its entry in this server's store. */
      here: z.string().nullable(),
      /** What keeps the caller's own from being published. */
      missing: z.array(z.enum(['not_ready', 'license', 'domain', 'audience', 'difficulty'])),
    }),
  ),
});
export class SelectionPublicationDto extends createZodDto(selectionPublicationSchema) {}

/** `POST /selections/:id/publication/here`: its entry there, and the caller's quizzes published with it. */
export class LocalPublicationDto extends createZodDto(
  z.object({ entryId: z.string(), quizzesPublished: z.number().int() }),
) {}

/** `POST /selections/:id/publication/export`, `…/here`: a form, its picture (`preview`, WebP) beside. */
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
