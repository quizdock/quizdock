import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { communitySelectionSchema } from '../community/community.dto';

/** A selection of this server's store: as a community store's, `id` being `local:<id>`, `source` empty. */
export const localSelectionSchema = communitySelectionSchema.extend({
  /** The caller published it. */
  own: z.boolean(),
});
export type LocalSelection = z.infer<typeof localSelectionSchema>;
export class LocalSelectionDto extends createZodDto(localSelectionSchema) {}

/** A selection of the store the caller has: `source` is its id there, `version` the one installed. */
export const installedSelectionSchema = z.object({
  source: z.string(),
  selectionId: z.string(),
  version: z.string().nullable(),
  revision: z.number().int().nullable(),
  /** The very one they published here. */
  own: z.boolean(),
  /** Its host changed it since: the store's never takes its place. */
  changed: z.boolean(),
  /**
   * What it holds, in order. `source` is a quiz's id in the store, null for one of another origin;
   * `version` and `revision` as an installed quiz's, null for an archived one: it is kept as it is.
   */
  quizzes: z.array(
    z.object({
      quizId: z.string(),
      title: z.string(),
      source: z.string().nullable(),
      version: z.string().nullable(),
      revision: z.number().int().nullable(),
    }),
  ),
});
export type InstalledSelection = z.infer<typeof installedSelectionSchema>;
export class InstalledSelectionDto extends createZodDto(installedSelectionSchema) {}

/** A quiz of a store's selection the caller has. */
export const selectionCopySchema = z.object({
  source: z.string(),
  quizId: z.string(),
  /** Its host changed it: a new version never takes its place. */
  changed: z.boolean(),
  /** Their other selections it is in, by name: updated here, it is there too. */
  alsoIn: z.array(z.string()),
});
export type SelectionCopy = z.infer<typeof selectionCopySchema>;
export class SelectionCopyDto extends createZodDto(selectionCopySchema) {}

export const selectionInstallSchema = z.object({
  selectionId: z.string(),
  /** Its quizzes left out, by their ids in the store: the caller does not have them. */
  missing: z.array(z.string()),
});
export type SelectionInstall = z.infer<typeof selectionInstallSchema>;
export class SelectionInstallDto extends createZodDto(selectionInstallSchema) {}

export class InstallSelectionDto extends createZodDto(
  z.object({
    /** Another one, beside the one already installed. */
    another: z.boolean().optional(),
  }),
) {}
