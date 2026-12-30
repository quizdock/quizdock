import { Prisma, type PrismaClient } from '@prisma/client';
import {
  isQuestionStep,
  placeSteps,
  type QuestionView,
  quizSteps,
  type SlideView,
  STEP_INCLUDE,
  withQuestionAdded,
} from '../src/steps/step-rows';
import { itemOfRows } from '../src/steps/step-item';
import {
  questionElements,
  questionStepColumns,
  type QuestionColumns,
  slideElements,
  slideStepColumns,
  type SlideColumns,
} from '../src/steps/step-writes';

/** The sequence a seed describes: slides before their question, the unanchored ones at the end. */
function sequenceOf(
  questions: { id: string }[],
  slides: { id: string; beforeQuestionId: string | null; orderIndex: number }[],
): string[] {
  const before = (anchor: string | null) =>
    slides
      .filter((s) => s.beforeQuestionId === anchor)
      .sort((a, b) => a.orderIndex - b.orderIndex)
      .map((s) => s.id);
  return [...questions.flatMap((q) => [...before(q.id), q.id]), ...before(null)];
}

/**
 * Tests write questions and slides as they read them, the columns they always had;
 * stored as steps and elements (SPECIFICATIONS-STEP-MODEL §7), as the services do.
 */

type Db = Pick<PrismaClient, 'step' | 'mediaAsset' | '$executeRaw' | '$transaction'>;

/** A question as a test writes it: any of its columns, its answers to create. */
export type QuestionSeed = Partial<Omit<QuestionColumns, 'hint' | 'fifty' | 'mediaStyle'>> & {
  type: QuestionColumns['type'];
  prompt: string;
  orderIndex?: number;
  hint?: unknown;
  fifty?: unknown;
  mediaStyle?: unknown;
  options?: {
    create:
      | Prisma.AnswerOptionUncheckedCreateWithoutStepInput[]
      | Prisma.AnswerOptionUncheckedCreateWithoutStepInput;
  };
  acceptedAnswers?: {
    create:
      | Prisma.AcceptedAnswerUncheckedCreateWithoutStepInput[]
      | Prisma.AcceptedAnswerUncheckedCreateWithoutStepInput;
  };
};

/** A slide as a test writes it: any of its columns. */
export type SlideSeed = Partial<SlideColumns> & { blocks?: unknown };

const listOf = <T>(x: T | T[] | undefined): T[] =>
  x === undefined ? [] : Array.isArray(x) ? x : [x];

/** A question's columns, the defaults of its table filled in. */
function questionColumns(q: QuestionSeed): QuestionColumns {
  return {
    type: q.type,
    prompt: q.prompt,
    answerExplanation: q.answerExplanation ?? null,
    backgroundMediaId: q.backgroundMediaId ?? null,
    backgroundGradient: q.backgroundGradient ?? Prisma.JsonNull,
    backgroundStyle: q.backgroundStyle ?? Prisma.JsonNull,
    textTone: q.textTone ?? 'light',
    textOutline: q.textOutline ?? true,
    timeLimitS: q.timeLimitS ?? 20,
    revealDelayS: q.revealDelayS ?? null,
    waveformSize: q.waveformSize ?? 'M',
    mediaPosition: q.mediaPosition ?? 'bottom',
    mediaStyle: (q.mediaStyle ?? Prisma.JsonNull) as QuestionColumns['mediaStyle'],
    hint: (q.hint ?? Prisma.JsonNull) as QuestionColumns['hint'],
    fifty: (q.fifty ?? Prisma.JsonNull) as QuestionColumns['fifty'],
    timerAfterMedia: q.timerAfterMedia ?? false,
    pointsMode: q.pointsMode ?? 'standard',
    scoring: q.scoring ?? 'standard',
    numericValue: q.numericValue ?? null,
    numericTolerance: q.numericTolerance ?? null,
    multiSelect: q.multiSelect ?? false,
    visualMediaId: q.visualMediaId ?? null,
    audioMediaId: q.audioMediaId ?? null,
  };
}

/** A slide's columns, the defaults of its table filled in. */
function slideColumns(s: SlideSeed): SlideColumns {
  return {
    blocks: (s.blocks ?? []) as Prisma.InputJsonValue,
    mediaId: s.mediaId ?? null,
    gradient: s.gradient ?? Prisma.JsonNull,
    backgroundStyle: s.backgroundStyle ?? Prisma.JsonNull,
    imageMediaId: s.imageMediaId ?? null,
    videoMediaId: s.videoMediaId ?? null,
    mediaPosition: s.mediaPosition ?? 'behind',
    mediaStyle: s.mediaStyle ?? Prisma.JsonNull,
    videoLoop: s.videoLoop ?? true,
    videoSound: s.videoSound ?? true,
    audioMediaId: s.audioMediaId ?? null,
    waveformSize: s.waveformSize ?? 'hidden',
    textTone: s.textTone ?? 'light',
    textOutline: s.textOutline ?? true,
    displayDelayS: s.displayDelayS ?? null,
  } as SlideColumns;
}

/** The kind of the question's visual, read from its media. */
async function visualKindOf(db: Db, id: string | null): Promise<'image' | 'video' | null> {
  if (!id) return null;
  const media = await db.mediaAsset.findUnique({ where: { id }, select: { kind: true } });
  return media?.kind === 'video' ? 'video' : media?.kind === 'image' ? 'image' : null;
}

/** Writes a question's item from the rows just written, as the services do with them. */
async function writeItem(db: Db, stepId: string): Promise<void> {
  const step = await db.step.findUniqueOrThrow({ where: { id: stepId }, include: STEP_INCLUDE });
  await db.step.update({ where: { id: stepId }, data: { item: itemOfRows(step) } });
}

/** Writes a question's columns over a step (its elements replaced). */
async function writeQuestion(db: Db, stepId: string, columns: QuestionColumns): Promise<void> {
  await db.step.update({
    where: { id: stepId },
    data: {
      ...questionStepColumns(columns),
      elements: {
        deleteMany: {},
        createMany: {
          data: questionElements(columns, await visualKindOf(db, columns.visualMediaId)),
        },
      },
    },
  });
  await writeItem(db, stepId);
}

/** Adds questions at the end of a quiz, in their order (before the slides closing it). */
export async function seedQuestions(
  db: Db,
  quizId: string,
  seeds: QuestionSeed[],
): Promise<QuestionView[]> {
  let steps = await db.step.findMany({
    where: { quizId },
    orderBy: { orderIndex: 'asc' },
    select: { id: true, type: true, orderIndex: true },
  });
  let next = (steps.at(-1)?.orderIndex ?? -1) + 1;
  let order = steps.map((s) => s.id);
  for (const q of [...seeds].sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0))) {
    const columns = questionColumns(q);
    const created = await db.step.create({
      data: {
        quizId,
        orderIndex: next++,
        ...questionStepColumns(columns),
        elements: {
          createMany: {
            data: questionElements(columns, await visualKindOf(db, columns.visualMediaId)),
          },
        },
        options: { create: listOf(q.options?.create) },
        acceptedAnswers: { create: listOf(q.acceptedAnswers?.create) },
      },
      select: { id: true, type: true, orderIndex: true },
    });
    await writeItem(db, created.id);
    order = withQuestionAdded(steps, created.id);
    steps = order.map((id) => (id === created.id ? created : steps.find((s) => s.id === id)!));
  }
  // Slides closing the quiz: the new questions go before them.
  if (steps.some((s) => !isQuestionStep(s))) await placeSteps(db, order);
  return (await quizSteps(db, quizId)).questions;
}

/** Adds a slide before a question (or at the end), after the slides already there. */
export async function seedSlide(
  db: Db,
  quizId: string,
  beforeQuestionId: string | null,
  seed: SlideSeed,
): Promise<SlideView> {
  const columns = slideColumns(seed);
  const last = await db.step.aggregate({ where: { quizId }, _max: { orderIndex: true } });
  const { id } = await db.step.create({
    data: {
      quizId,
      orderIndex: (last._max.orderIndex ?? -1) + 1,
      ...slideStepColumns(columns),
      elements: { createMany: { data: slideElements(columns) } },
    },
    select: { id: true },
  });
  const { questions, slides } = await quizSteps(db, quizId);
  const placed = slides.map((s) =>
    s.id === id ? { ...s, beforeQuestionId, orderIndex: Number.MAX_SAFE_INTEGER } : s,
  );
  await placeSteps(db, sequenceOf(questions, placed));
  return (await quizSteps(db, quizId)).slides.find((s) => s.id === id)!;
}

/** Changes some of a question's columns, the rest kept. */
export async function editQuestion(
  db: Db,
  quizId: string,
  questionId: string,
  patch: Partial<QuestionSeed>,
): Promise<void> {
  const current = (await quizSteps(db, quizId)).questions.find((q) => q.id === questionId)!;
  const merged = questionColumns({
    ...current,
    numericValue: current.numericValue?.toNumber() ?? null,
    numericTolerance: current.numericTolerance?.toNumber() ?? null,
    options: undefined,
    acceptedAnswers: undefined,
    ...patch,
  } as QuestionSeed);
  await writeQuestion(db, questionId, merged);
}
