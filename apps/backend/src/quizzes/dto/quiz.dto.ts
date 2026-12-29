import { createZodDto } from 'nestjs-zod';
import { BUILTIN_THEMES } from '@quiz-dock/contracts';
import { z } from 'zod';
import { QTI_CHANGES, QTI_LEFT_REASONS } from '../../qti/item-reader';
import { KAHOOT_SKIP_REASONS } from '../portable/kahoot-spreadsheet';

/** Représentation d'un quiz exposée par l'API (§2.2). */
export const quizSchema = z.object({
  id: z.string(),
  ownerId: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  coverMediaId: z.string().nullable(),
  status: z.enum(['draft', 'ready', 'archived']),
  language: z.string(),
  feedbackEnabled: z.boolean(),
  /** Pause kept after a question's media before its time can run out (s). */
  mediaTailS: z.number().int(),
  /** Its theme of the library, or a shipped one by its key; both null: the instance's default. */
  themeId: z.string().nullable(),
  themeBuiltin: z.enum(BUILTIN_THEMES).nullable(),
  questionCount: z.number().int(),
  /** SPDX identifier, required to share the quiz; an imported one may be outside the list offered. */
  license: z.string().nullable(),
  tags: z.array(z.string()),
  /** A code of `QUIZ_DOMAINS`; an imported quiz may hold another value, shown as `other`. */
  domain: z.string().nullable(),
  audience: z.string().nullable(),
  difficulty: z.string().nullable(),
  /** Shared with the instance's other hosts (read-only for them, to copy from). */
  shared: z.boolean(),
  /** Offered to play alone from the home page (SPECIFICATIONS-SOLO, `SOLO_LISTING`). */
  soloListed: z.boolean(),
  /** Whether the caller may edit it: theirs. Absent on the answers that do not say. */
  editable: z.boolean().optional(),
  /** Nom du propriétaire — un quiz d'un autre (partagé, ou la vue d'un gestionnaire, RG-14). */
  ownerName: z.string().optional(),
  /** Its sessions kept (their results): on the library's list only. */
  sessionCount: z.number().int().optional(),
  /** Its length in auto mode, estimated (s): on the library's list only. */
  durationS: z.number().int().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
  archivedAt: z.string().nullable(),
});

export class QuizDto extends createZodDto(quizSchema) {}

const kahootReportSchema = z.object({
  source: z.literal('kahoot'),
  converted: z.number().int(),
  incomplete: z.array(z.number().int()),
  skipped: z.array(
    z.object({
      row: z.number().int(),
      reason: z.enum(KAHOOT_SKIP_REASONS),
    }),
  ),
});

const qtiReportSchema = z.object({
  source: z.literal('qti'),
  converted: z.number().int(),
  /** Questions that still lack something, by their place in the quiz (1, 2…). */
  incomplete: z.array(z.number().int()),
  /** Questions graded otherwise than in the file, and how. */
  simplified: z.array(
    z.object({
      /** The question's, to open it; `question` was its place in the quiz (1, 2…). */
      id: z.string(),
      question: z.number().int(),
      prompt: z.string(),
      changes: z.array(
        z.object({
          code: z.enum(QTI_CHANGES),
          answer: z.string().optional(),
          percent: z.number().int().optional(),
        }),
      ),
    }),
  ),
  /** Items left out, by the title the file gives them, and why. */
  left: z.array(
    z.object({
      title: z.string(),
      reason: z.enum(QTI_LEFT_REASONS),
      /** Its interaction's QTI name, when QuizDock has none for it. */
      interaction: z.string().optional(),
    }),
  ),
});

/** A quiz just imported; from a Kahoot sheet or a QTI package, with what became of each part. */
export class QuizImportDto extends createZodDto(
  quizSchema.extend({
    importReport: z.discriminatedUnion('source', [kahootReportSchema, qtiReportSchema]).optional(),
    /** What the import gave up, as domain codes (`theme.unknown`, `theme.fallback`). */
    importWarnings: z.array(z.string()).optional(),
  }),
) {}
