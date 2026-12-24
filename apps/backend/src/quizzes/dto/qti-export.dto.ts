import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { QTI_STRICTER } from '../../qti/item-export';

/** `GET /quizzes/:id/qti`: what a QTI package takes of the quiz, and what stays. */
export const qtiExportReportSchema = z.object({
  /** The questions that go. */
  questions: z.number().int(),
  pictures: z.boolean(),
  sounds: z.boolean(),
  videos: z.boolean(),
  explanations: z.boolean(),
  /** Left out, by their place in the quiz (1, 2…), with the codes of what each still needs. */
  incomplete: z.array(z.object({ question: z.number().int(), issues: z.array(z.string()) })),
  /** Graded more strictly by another tool, and on what. */
  stricter: z.array(
    z.object({ question: z.number().int(), reasons: z.array(z.enum(QTI_STRICTER)) }),
  ),
  slides: z.number().int(),
  hints: z.number().int(),
  fifties: z.number().int(),
  /** It has a theme of its own. */
  theme: z.boolean(),
});

export class QtiExportReportDto extends createZodDto(qtiExportReportSchema) {}
