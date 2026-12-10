import { createZodDto } from 'nestjs-zod';
import { LANGUAGE_RE, MEDIA_TAIL_MAX_S } from '@quiz-dock/contracts';
import { z } from 'zod';

/** A quiz's description, at most: in the editor, an import, a template. */
export const QUIZ_DESCRIPTION_MAX = 2000;

/** Création d'un quiz (RG-01/02). Le propriétaire vient du JWT, jamais du corps. */
export const createQuizSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(QUIZ_DESCRIPTION_MAX).optional(),
  /** BCP 47; the instance's language when omitted (#83). */
  language: z.string().trim().regex(LANGUAGE_RE).max(10).optional(),
  feedbackEnabled: z.boolean().optional(),
  mediaTailS: z.number().int().min(0).max(MEDIA_TAIL_MAX_S).optional(),
  coverMediaId: z.string().length(26).optional(),
});

export class CreateQuizDto extends createZodDto(createQuizSchema) {}
