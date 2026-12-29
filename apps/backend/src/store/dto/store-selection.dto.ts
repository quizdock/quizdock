import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

/** A selection of the store the caller has: `source` is its id there, `version` the one installed. */
export const installedSelectionSchema = z.object({
  source: z.string(),
  selectionId: z.string(),
  version: z.string().nullable(),
});
export type InstalledSelection = z.infer<typeof installedSelectionSchema>;
export class InstalledSelectionDto extends createZodDto(installedSelectionSchema) {}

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
