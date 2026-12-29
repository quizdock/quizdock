import { createZodDto } from 'nestjs-zod';
import {
  LANGUAGE_RE,
  QUIZ_AUDIENCES,
  QUIZ_DIFFICULTIES,
  QUIZ_DOMAINS,
  MEDIA_TAIL_MAX_S,
  QUIZ_LICENSES,
  QUIZ_MAX_TAGS,
  TAG_MAX_LENGTH,
  TAG_RE,
} from '@quiz-dock/contracts';
import { z } from 'zod';
import { themeRefSchema } from '../../themes/dto/theme.dto';
import { QUIZ_DESCRIPTION_MAX } from './create-quiz.dto';

/** Mise à jour partielle d'un quiz. `null` sur description/cover = effacement. */
export const updateQuizSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(QUIZ_DESCRIPTION_MAX).nullable().optional(),
  /** BCP 47 ("en", "zh-TW"). */
  language: z.string().trim().regex(LANGUAGE_RE).max(10).optional(),
  feedbackEnabled: z.boolean().optional(),
  /** Pause after a question's media before its time can run out (s). */
  mediaTailS: z.number().int().min(0).max(MEDIA_TAIL_MAX_S).optional(),
  coverMediaId: z.string().length(26).nullable().optional(),
  /** Its look on the live screens; `null`: the instance's default theme. */
  theme: themeRefSchema.nullable().optional(),
  /** Terms the quiz travels under when shared (#39, #21); `null` clears it. */
  license: z.enum(QUIZ_LICENSES).nullable().optional(),
  /** Shared with the instance's other hosts: read-only for them, to copy from. */
  shared: z.boolean().optional(),
  /** Offered to play alone from the home page (SPECIFICATIONS-SOLO). */
  soloListed: z.boolean().optional(),
  /** What it is about, whom it is for, how hard it is; `null` clears it. */
  domain: z.enum(QUIZ_DOMAINS).nullable().optional(),
  audience: z.enum(QUIZ_AUDIENCES).nullable().optional(),
  difficulty: z.enum(QUIZ_DIFFICULTIES).nullable().optional(),
  /**
   * Replaces the whole list; duplicates are dropped. Three at most
   * (`QUIZ_TAGS_TO_GIVE`), unless it only takes some away from an older quiz's five.
   */
  tags: z
    .array(z.string().regex(TAG_RE).max(TAG_MAX_LENGTH))
    .max(QUIZ_MAX_TAGS)
    .transform((tags) => [...new Set(tags)])
    .optional(),
});

export class UpdateQuizDto extends createZodDto(updateQuizSchema) {}
