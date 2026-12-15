import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

const highlightSchema = z.object({ lead: z.string(), text: z.string() });

/**
 * What the running release brought (`GET /me/whats-new`), `news: null` when
 * there is nothing to show this account.
 */
export const whatsNewResponseSchema = z.object({
  news: z
    .object({
      version: z.string(),
      publishedAt: z.string(),
      url: z.string(),
      announcement: z.string(),
      highlights: z.array(highlightSchema),
    })
    .nullable(),
});

export class WhatsNewResponseDto extends createZodDto(whatsNewResponseSchema) {}
