import { isDeepStrictEqual } from 'node:util';
import {
  type FieldValues,
  layoutBlocks,
  type QuestionTypeName,
  type StepZones,
  stepZonesSchema,
} from '@quiz-dock/contracts';
import { withItem } from './step-item';
import { type PointsMode, Prisma, type QuestionScoring, type WaveformSize } from '@prisma/client';

/**
 * The quiz's steps read back as the questions and slides every caller knows
 * (SPECIFICATIONS-STEP-MODEL §7, lot 3): the storage changed, the shapes the
 * services, the snapshot, the formats and the API read did not. The screens move
 * to the step model itself with lot 6.
 */

/** Everything a step is read with: its elements and their media, its answers. */
export const STEP_INCLUDE = {
  elements: {
    orderBy: { orderIndex: 'asc' },
    include: { visualMedia: true, audioMedia: true },
  },
  backgroundMedia: true,
  options: { orderBy: { orderIndex: 'asc' }, include: { media: true } },
  acceptedAnswers: true,
} satisfies Prisma.StepInclude;

type StoredStep = Prisma.StepGetPayload<{ include: typeof STEP_INCLUDE }>;
/** What an interaction alone has, as the question's item says it: no column holds it. */
interface OwnFields {
  fields?: FieldValues;
}
/** The same on an option, with the place its item gives its other side. */
interface OptionFields extends OwnFields {
  place?: number;
}
export type StepRow = Omit<StoredStep, 'options'> &
  OwnFields & { options: (StoredStep['options'][number] & OptionFields)[] };
type ElementRow = StepRow['elements'][number];

/** The columns kept for an older release only (`@deprecated`): no step holds them. */
type Kept = 'audioTarget';

/** A question as it was stored, with every relation a reader asks for. */
export type QuestionView = Omit<StoredQuestion, 'options' | 'type'> & {
  type: QuestionTypeName;
  options: (StoredQuestion['options'][number] & OptionFields)[];
  /** What its interaction alone has, from its item. */
  fields: FieldValues;
  /** Its QTI item, its key included: for the server, never sent (`toQuestionOutput`). */
  item: string | null;
};
type StoredQuestion = Omit<
  Prisma.QuestionGetPayload<{
    include: {
      visualMedia: true;
      audioMedia: true;
      backgroundMedia: true;
      options: { include: { media: true } };
      acceptedAnswers: true;
    };
  }>,
  Kept
>;

/** A slide as it was stored, with its media; its layout and zones when it takes one. */
export type SlideView = Omit<
  Prisma.SlideGetPayload<{
    include: { media: true; imageMedia: true; videoMedia: true; audioMedia: true };
  }>,
  Kept
> & { layout?: string | null; zones?: StepZones | null };

/** A row without some of its keys: what the API never showed of it. */
export function without<T extends object, K extends keyof T>(row: T, ...keys: K[]): Omit<T, K> {
  const rest = { ...row };
  for (const key of keys) delete rest[key];
  return rest;
}

/** A question's typed configuration (`step.config`). */
export interface QuestionConfig {
  timeLimitS: number;
  revealDelayS: number | null;
  timerAfterMedia: boolean;
  pointsMode: PointsMode;
  scoring: QuestionScoring;
  numericValue: number | null;
  numericTolerance: number | null;
  multiSelect: boolean;
}

/** A slide's typed configuration (`step.config`). */
export interface SlideConfig {
  displayDelayS: number | null;
}

/** The step type a slide is. */
export const SLIDE_TYPE = 'slide';

/** Whether a step takes answers: every type but the slide, today. */
export const isQuestionStep = (step: { type: string }) => step.type !== SLIDE_TYPE;

const objectOf = (value: Prisma.JsonValue | null | undefined): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

const elementOf = (step: StepRow, ...kinds: string[]): ElementRow | undefined =>
  step.elements.find((e) => kinds.includes(e.kind));

const decimal = (value: unknown) =>
  typeof value === 'number' || typeof value === 'string' ? new Prisma.Decimal(value) : null;

/** A step that takes answers, as the question it was: `orderIndex` its rank among them. */
export function questionOf(step: StepRow, orderIndex: number): QuestionView {
  const config = objectOf(step.config) as Partial<QuestionConfig>;
  const visual = elementOf(step, 'image', 'video');
  const audio = elementOf(step, 'audio');
  const reveal = elementOf(step, 'reveal');
  const hint = elementOf(step, 'hint');
  const fifty = elementOf(step, 'fifty');
  const explanation = elementOf(step, 'explanation');
  const style = visual
    ? {
        ...objectOf(visual.data),
        ...(reveal ? { revealS: objectOf(reveal.data).revealS } : {}),
      }
    : {};
  return {
    id: step.id,
    quizId: step.quizId,
    orderIndex,
    type: step.type as QuestionTypeName,
    prompt: step.prompt,
    item: step.item,
    fields: step.fields ?? {},
    visualMediaId: visual?.visualMediaId ?? null,
    audioMediaId: audio?.audioMediaId ?? null,
    answerExplanation: (objectOf(explanation?.data).text as string | undefined) ?? null,
    backgroundMediaId: step.backgroundMediaId,
    backgroundGradient: step.backgroundGradient,
    backgroundStyle: step.backgroundStyle,
    textTone: step.textTone,
    textOutline: step.textOutline,
    timeLimitS: config.timeLimitS ?? 20,
    revealDelayS: config.revealDelayS ?? null,
    waveformSize: (objectOf(audio?.data).waveformSize as WaveformSize | undefined) ?? 'M',
    mediaPosition: step.mediaPosition,
    mediaStyle: Object.keys(style).length > 0 ? (style as Prisma.JsonObject) : null,
    hint: hint ? hintOf(hint) : null,
    fifty: fifty
      ? { afterS: fifty.offsetS ?? 0, penaltyPct: objectOf(fifty.data).penaltyPct as number }
      : null,
    timerAfterMedia: config.timerAfterMedia ?? false,
    pointsMode: config.pointsMode ?? 'standard',
    scoring: config.scoring ?? 'standard',
    numericValue: decimal(config.numericValue),
    numericTolerance: decimal(config.numericTolerance),
    multiSelect: config.multiSelect ?? false,
    createdAt: step.createdAt,
    updatedAt: step.updatedAt,
    visualMedia: visual?.visualMedia ?? null,
    audioMedia: audio?.audioMedia ?? null,
    backgroundMedia: step.backgroundMedia,
    options: step.options.map((o) => ({ ...o, questionId: step.id })),
    acceptedAnswers: step.acceptedAnswers.map((a) => ({ ...a, questionId: step.id })),
  };
}

/** A hint element as the question's `hint` JSON said it (SPECIFICATIONS-HINTS). */
function hintOf(hint: ElementRow): Prisma.JsonObject {
  const data = objectOf(hint.data);
  const kind = hint.visualMedia?.kind;
  return {
    text: (data.text as string | undefined) ?? '',
    afterS: hint.offsetS ?? 0,
    penaltyPct: (data.penaltyPct as number | undefined) ?? 0,
    ...(hint.visualMediaId && kind === 'image' ? { imageMediaId: hint.visualMediaId } : {}),
    ...(hint.visualMediaId && kind === 'video' ? { videoMediaId: hint.visualMediaId } : {}),
    ...(hint.audioMediaId ? { audioMediaId: hint.audioMediaId } : {}),
  };
}

/**
 * A slide step's zones when it still stands as its layout lays it out, null otherwise.
 * Its blocks are written with its zones (`slideData`); a release before the zones
 * edits the blocks alone, and the slide is then one of blocks, its layout left aside.
 * Changing what a layout lays out therefore comes with a rewrite of the stored blocks.
 */
export function laidOut(
  step: Pick<StepRow, 'type' | 'layout' | 'zones' | 'blocks'>,
): StepZones | null {
  if (step.type !== SLIDE_TYPE || !step.layout) return null;
  const zones = stepZonesSchema.safeParse(step.zones ?? {});
  if (!zones.success) return null;
  const blocks = layoutBlocks(step.layout, zones.data);
  return blocks && isDeepStrictEqual(blocks, step.blocks ?? []) ? zones.data : null;
}

/**
 * A slide step as the slide it was: anchored before the question that follows it
 * (`beforeQuestionId`, null at the end), `orderIndex` its rank among the slides of
 * that anchor.
 */
export function slideOf(
  step: StepRow,
  beforeQuestionId: string | null,
  orderIndex: number,
): SlideView {
  const config = objectOf(step.config) as Partial<SlideConfig>;
  const image = elementOf(step, 'image');
  const video = elementOf(step, 'video');
  const audio = elementOf(step, 'audio');
  const { loop, sound, ...style } = objectOf((image ?? video)?.data);
  const zones = laidOut(step);
  return {
    id: step.id,
    quizId: step.quizId,
    beforeQuestionId,
    orderIndex,
    blocks: step.blocks ?? [],
    layout: zones ? step.layout : null,
    zones,
    mediaId: step.backgroundMediaId,
    imageMediaId: image?.visualMediaId ?? null,
    videoMediaId: video?.visualMediaId ?? null,
    mediaPosition: step.mediaPosition,
    mediaStyle: Object.keys(style).length > 0 ? (style as Prisma.JsonObject) : null,
    videoLoop: video ? loop !== false : true,
    videoSound: video ? sound !== false : true,
    audioMediaId: audio?.audioMediaId ?? null,
    waveformSize: (objectOf(audio?.data).waveformSize as WaveformSize | undefined) ?? 'hidden',
    gradient: step.backgroundGradient,
    backgroundStyle: step.backgroundStyle,
    displayDelayS: config.displayDelayS ?? null,
    textTone: step.textTone,
    textOutline: step.textOutline,
    createdAt: step.createdAt,
    updatedAt: step.updatedAt,
    media: step.backgroundMedia,
    imageMedia: image?.visualMedia ?? null,
    videoMedia: video?.visualMedia ?? null,
    audioMedia: audio?.audioMedia ?? null,
  };
}

/** A quiz's steps, in their order, read as its questions and its slides. */
export function splitSteps(steps: StepRow[]): { questions: QuestionView[]; slides: SlideView[] } {
  const questions: QuestionView[] = [];
  const slides: SlideView[] = [];
  let pending: StepRow[] = [];
  for (const step of [...steps].sort((a, b) => a.orderIndex - b.orderIndex)) {
    if (!isQuestionStep(step)) {
      pending.push(step);
      continue;
    }
    pending.forEach((s, i) => slides.push(slideOf(s, step.id, i)));
    pending = [];
    questions.push(questionOf(step, questions.length));
  }
  pending.forEach((s, i) => slides.push(slideOf(s, null, i)));
  return { questions, slides };
}

/** Reads the steps of the given quizzes, their questions as their items say, in their order, by quiz. */
export async function loadStepRows(
  db: Pick<Prisma.TransactionClient, 'step'>,
  quizIds: string[],
): Promise<Map<string, StepRow[]>> {
  const steps = await db.step.findMany({
    where: { quizId: { in: quizIds } },
    orderBy: { orderIndex: 'asc' },
    include: STEP_INCLUDE,
  });
  const byQuiz = new Map<string, StepRow[]>(quizIds.map((id) => [id, []]));
  for (const s of steps) byQuiz.get(s.quizId)?.push(withItem(s));
  return byQuiz;
}

/** Reads the steps of the given quizzes, as their questions and slides, by quiz. */
export async function loadQuizSteps(
  db: Pick<Prisma.TransactionClient, 'step'>,
  quizIds: string[],
): Promise<Map<string, { questions: QuestionView[]; slides: SlideView[] }>> {
  const byQuiz = await loadStepRows(db, quizIds);
  return new Map([...byQuiz].map(([id, rows]) => [id, splitSteps(rows)]));
}

/** One quiz's questions and slides. */
export async function quizSteps(
  db: Pick<Prisma.TransactionClient, 'step'>,
  quizId: string,
): Promise<{ questions: QuestionView[]; slides: SlideView[] }> {
  return (await loadQuizSteps(db, [quizId])).get(quizId)!;
}

/** A quiz's steps as its sequence is written: which they are, in their order. */
export interface SequenceStep {
  id: string;
  type: string;
}

type SequenceDb = Pick<Prisma.TransactionClient, 'step' | '$queryRaw'>;

/**
 * A quiz's sequence, held for the transaction: its steps are added and moved by one
 * writer at a time (`step_quiz_id_order_index_key`), each reading it as the one before
 * left it. Ids and types only: one query at a time on the transaction's connection.
 */
export async function heldSequence(tx: SequenceDb, quizId: string): Promise<SequenceStep[]> {
  await tx.$queryRaw`SELECT 1 FROM "quiz" WHERE "id" = ${quizId}::char(26) FOR UPDATE`;
  return tx.step.findMany({
    where: { quizId },
    orderBy: { orderIndex: 'asc' },
    select: { id: true, type: true },
  });
}

/** A position nothing takes, for a step on its way to its place (`placeSteps`). */
const parked = (pos: number) => -1 - pos;

/**
 * Puts a quiz's steps in the order given (`step_quiz_id_order_index_key`): parked
 * on negative places first, then on their own, so no two meet on the way.
 */
export async function placeSteps(
  db: Pick<Prisma.TransactionClient, '$executeRaw'>,
  ids: string[],
): Promise<void> {
  if (ids.length === 0) return;
  const parkedAt = ids.map((_, i) => parked(i) - ids.length);
  const finalAt = ids.map((_, i) => i);
  for (const places of [parkedAt, finalAt]) {
    await db.$executeRaw`
      UPDATE "step" s SET "order_index" = v.pos
      FROM unnest(${ids}::char(26)[], ${places}::int[]) AS v(id, pos)
      WHERE s."id" = v.id`;
  }
}

/** A sequence with a new question at the end of its questions, before the slides closing it. */
export function withQuestionAdded(steps: SequenceStep[], id: string): string[] {
  const after = steps.map(isQuestionStep).lastIndexOf(true) + 1;
  return [...steps.slice(0, after).map((s) => s.id), id, ...steps.slice(after).map((s) => s.id)];
}

/**
 * A sequence with its questions in the order given, each keeping the slides before it;
 * the slides closing the quiz stay last.
 */
export function withQuestionsOrdered(steps: SequenceStep[], questionIds: string[]): string[] {
  const groups = new Map<string, string[]>();
  let pending: string[] = [];
  for (const step of steps) {
    pending.push(step.id);
    if (!isQuestionStep(step)) continue;
    groups.set(step.id, pending);
    pending = [];
  }
  return [...questionIds.flatMap((id) => groups.get(id) ?? []), ...pending];
}

/** The legacy sequence's view: slides before their question, the unanchored ones at the end. */
export function sequenceOf(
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
