import type { StepRow } from '../step-rows';

/**
 * Stored steps for the services' unit tests: a question or a slide as the database
 * gives it back (`STEP_INCLUDE`), from the few columns a test cares about.
 */

interface QuestionFixture {
  id?: string;
  quizId?: string;
  orderIndex?: number;
  type?: string;
  prompt?: string;
  visualMediaId?: string | null;
  visualKind?: 'image' | 'video';
  audioMediaId?: string | null;
  backgroundMediaId?: string | null;
  hint?: { text?: string; afterS: number; penaltyPct: number; imageMediaId?: string } | null;
  options?: { mediaId?: string | null; text?: string | null; isCorrect?: boolean }[];
  acceptedAnswers?: { text: string; normalized: string }[];
  config?: Record<string, unknown>;
}

const media = (id: string, kind: string) =>
  ({ id, kind, url: `/m/${id}`, durationMs: null, peaks: [], audioOrigin: null }) as never;

const base = (id: string, quizId: string, orderIndex: number) => ({
  id,
  quizId,
  orderIndex,
  layout: null,
  zones: null,
  item: null,
  mediaPosition: 'bottom' as const,
  blocks: null,
  backgroundGradient: null,
  backgroundStyle: null,
  textTone: 'light' as const,
  textOutline: true,
  createdAt: new Date(0),
  updatedAt: new Date(0),
  backgroundMedia: null,
});

const element = (stepId: string, kind: string, orderIndex: number, over: object = {}) => ({
  id: `${stepId}-${kind}`,
  stepId,
  kind,
  orderIndex,
  anchor: null,
  offsetS: null,
  data: {},
  visualMediaId: null,
  audioMediaId: null,
  visualMedia: null,
  audioMedia: null,
  ...over,
});

/** A question step. */
export function questionStep(f: QuestionFixture = {}): StepRow {
  const id = f.id ?? 'q1';
  const elements = [];
  if (f.visualMediaId) {
    const kind = f.visualKind ?? 'image';
    elements.push(
      element(id, kind, 0, {
        visualMediaId: f.visualMediaId,
        visualMedia: media(f.visualMediaId, kind),
      }),
    );
  }
  if (f.audioMediaId) {
    elements.push(
      element(id, 'audio', 1, {
        audioMediaId: f.audioMediaId,
        audioMedia: media(f.audioMediaId, 'audio'),
      }),
    );
  }
  if (f.hint) {
    elements.push(
      element(id, 'hint', 3, {
        offsetS: f.hint.afterS,
        data: { text: f.hint.text ?? '', penaltyPct: f.hint.penaltyPct },
        visualMediaId: f.hint.imageMediaId ?? null,
        visualMedia: f.hint.imageMediaId ? media(f.hint.imageMediaId, 'image') : null,
      }),
    );
  }
  return {
    ...base(id, f.quizId ?? 'quiz-1', f.orderIndex ?? 0),
    type: f.type ?? 'single_choice',
    prompt: f.prompt ?? 'Q ?',
    config: f.config ?? { timeLimitS: 20, pointsMode: 'standard', scoring: 'standard' },
    backgroundMediaId: f.backgroundMediaId ?? null,
    elements,
    options: (f.options ?? []).map((o, i) => ({
      id: `${id}-o${i}`,
      questionId: null,
      stepId: id,
      orderIndex: i,
      text: o.text ?? null,
      mediaId: o.mediaId ?? null,
      alt: null,
      color: 'red',
      shape: 'triangle',
      isCorrect: o.isCorrect ?? false,
      correctOrderIndex: null,
      struck: false,
      media: o.mediaId ? media(o.mediaId, 'image') : null,
    })),
    acceptedAnswers: (f.acceptedAnswers ?? []).map((a, i) => ({
      id: `${id}-a${i}`,
      questionId: null,
      stepId: id,
      ...a,
    })),
  } as StepRow;
}

interface SlideFixture {
  id?: string;
  quizId?: string;
  orderIndex?: number;
  blocks?: unknown[];
  mediaId?: string | null;
  imageMediaId?: string | null;
  videoMediaId?: string | null;
  audioMediaId?: string | null;
  displayDelayS?: number | null;
}

/** A slide step. */
export function slideStep(f: SlideFixture = {}): StepRow {
  const id = f.id ?? 's1';
  const elements = [];
  if (f.imageMediaId) {
    elements.push(
      element(id, 'image', 0, {
        visualMediaId: f.imageMediaId,
        visualMedia: media(f.imageMediaId, 'image'),
      }),
    );
  } else if (f.videoMediaId) {
    elements.push(
      element(id, 'video', 0, {
        visualMediaId: f.videoMediaId,
        visualMedia: media(f.videoMediaId, 'video'),
        data: { loop: true, sound: true },
      }),
    );
  }
  if (f.audioMediaId) {
    elements.push(
      element(id, 'audio', 1, {
        audioMediaId: f.audioMediaId,
        audioMedia: media(f.audioMediaId, 'audio'),
      }),
    );
  }
  return {
    ...base(id, f.quizId ?? 'quiz-1', f.orderIndex ?? 0),
    mediaPosition: 'behind',
    type: 'slide',
    prompt: '',
    config: { displayDelayS: f.displayDelayS ?? null },
    blocks: (f.blocks ?? []) as never,
    backgroundMediaId: f.mediaId ?? null,
    elements,
    options: [],
    acceptedAnswers: [],
  } as StepRow;
}

/** A Prisma double's `$transaction`: an array of operations, or a callback given the double. */
export function transactionOf<T extends object>(db: T) {
  return async (ops: unknown) =>
    typeof ops === 'function'
      ? (ops as (tx: T) => unknown)(db)
      : Promise.all(ops as Promise<unknown>[]);
}
