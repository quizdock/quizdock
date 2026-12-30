import { createZodDto } from 'nestjs-zod';
import {
  languageSchema,
  PARTICIPANT_ACCESS,
  STEP_VIEWS,
  lobbyPreferencesSchema,
  userPreferencesSchema,
} from '@quiz-dock/contracts';
import { z } from 'zod';

/** What the account remembers (`GET /me/preferences`); an absent key is the default. */
export class UserPreferencesDto extends createZodDto(userPreferencesSchema) {}

/**
 * Partial change (`PATCH /me/preferences`): a key left out is kept, `null` goes
 * back to the default. Unknown keys are refused rather than stored unread.
 */
export const updatePreferencesSchema = z
  .object({
    participantAccess: z.enum(PARTICIPANT_ACCESS).nullable().optional(),
    language: languageSchema.nullable().optional(),
    stepView: z.enum(STEP_VIEWS).nullable().optional(),
    whatsNewSeen: z.string().max(40).nullable().optional(),
    storeCollection: z
      .url({ protocol: /^https?$/ })
      .max(300)
      .nullable()
      .optional(),
    lobby: lobbyPreferencesSchema.strict().nullable().optional(),
  })
  .strict();

export class UpdatePreferencesDto extends createZodDto(updatePreferencesSchema) {}
