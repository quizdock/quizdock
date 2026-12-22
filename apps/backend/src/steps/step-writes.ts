import { Prisma } from '@prisma/client';
import { ulid } from 'ulid';
import { storedItem } from '../qti/question-item';
import type { questionData } from '../questions/question-data';
import type { slideData } from '../slides/slide-data';
import {
  isQuestionStep,
  type QuestionConfig,
  questionOf,
  type SlideConfig,
  SLIDE_TYPE,
  type StepRow,
} from './step-rows';

/**
 * A question's or a slide's columns, as every path writing one builds them
 * (`questionData`, `slideData`), written as a step and its elements
 * (SPECIFICATIONS-STEP-MODEL §7). The reverse of `questionOf` and `slideOf`.
 */

/** A question's columns with its two media slots. */
export type QuestionColumns = ReturnType<typeof questionData> & {
  visualMediaId: string | null;
  audioMediaId: string | null;
};

type ElementData = Omit<Prisma.StepElementCreateManyStepInput, 'orderIndex'>;

/** A JSON column's value, `Prisma.JsonNull` read as none. */
function jsonOf<T>(value: T | typeof Prisma.JsonNull | null | undefined): T | null {
  return value === Prisma.JsonNull || value === undefined ? null : (value as T | null);
}

/** An element's place: its order among the step's, as the registry lists the kinds. */
const ordered = (elements: ElementData[]): Prisma.StepElementCreateManyStepInput[] =>
  elements.map((e, orderIndex) => ({ ...e, orderIndex }));

/** A step's own columns, from a question's (its elements apart). */
export function questionStepColumns(q: QuestionColumns) {
  const config: QuestionConfig = {
    timeLimitS: q.timeLimitS,
    revealDelayS: q.revealDelayS,
    timerAfterMedia: q.timerAfterMedia,
    pointsMode: q.pointsMode,
    scoring: q.scoring,
    numericValue: q.numericValue,
    numericTolerance: q.numericTolerance,
    multiSelect: q.multiSelect,
  };
  return {
    type: q.type,
    prompt: q.prompt,
    mediaPosition: q.mediaPosition,
    config: config as unknown as Prisma.InputJsonObject,
    blocks: Prisma.DbNull,
    backgroundMediaId: q.backgroundMediaId,
    backgroundGradient: q.backgroundGradient,
    backgroundStyle: q.backgroundStyle,
    textTone: q.textTone,
    textOutline: q.textOutline,
  };
}

/** A question's elements: its visual and its sound, the reveal, the hint, the 50:50, the explanation. */
export function questionElements(
  q: QuestionColumns,
  visualKind: 'image' | 'video' | null,
): Prisma.StepElementCreateManyStepInput[] {
  const { revealS, ...style } = jsonOf<Prisma.JsonObject>(q.mediaStyle as never) ?? {};
  const hint = jsonOf<Record<string, unknown>>(q.hint as never);
  const fifty = jsonOf<Record<string, unknown>>(q.fifty as never);
  const visual = q.visualMediaId && visualKind ? visualKind : null;
  const elements: ElementData[] = [];
  if (visual) elements.push({ kind: visual, data: style, visualMediaId: q.visualMediaId });
  if (q.audioMediaId) {
    elements.push({
      kind: 'audio',
      data: { waveformSize: q.waveformSize },
      audioMediaId: q.audioMediaId,
    });
  }
  if (visual === 'image' && typeof revealS === 'number') {
    elements.push({ kind: 'reveal', data: { revealS } });
  }
  if (hint) {
    elements.push({
      kind: 'hint',
      offsetS: hint.afterS as number,
      data: {
        text: (hint.text as string | undefined) ?? '',
        penaltyPct: hint.penaltyPct as number,
      },
      visualMediaId:
        ((hint.imageMediaId ?? hint.videoMediaId) as string | null | undefined) ?? null,
      audioMediaId: (hint.audioMediaId as string | null | undefined) ?? null,
    });
  }
  if (fifty) {
    elements.push({
      kind: 'fifty',
      offsetS: fifty.afterS as number,
      data: { penaltyPct: fifty.penaltyPct as number },
    });
  }
  if (q.answerExplanation) {
    elements.push({ kind: 'explanation', data: { text: q.answerExplanation } });
  }
  return ordered(elements);
}

/** A slide's columns, as `slideData` writes them. */
export type SlideColumns = ReturnType<typeof slideData>;

/** A step's own columns, from a slide's (its elements apart). */
export function slideStepColumns(s: SlideColumns) {
  const config: SlideConfig = { displayDelayS: s.displayDelayS };
  return {
    type: SLIDE_TYPE,
    prompt: '',
    mediaPosition: s.mediaPosition,
    config: config as unknown as Prisma.InputJsonObject,
    blocks: s.blocks,
    backgroundMediaId: s.mediaId,
    backgroundGradient: s.gradient,
    backgroundStyle: s.backgroundStyle,
    textTone: s.textTone,
    textOutline: s.textOutline,
  };
}

/**
 * A slide's layout and zones. An update writes them always, to clear them when the
 * slide is one of blocks again; a creation only when it has a layout.
 */
export function slideLayoutColumns(s: SlideColumns) {
  return { layout: s.layout, zones: s.zones };
}

/** A slide's elements: its picture or its video (with how it plays), its sound. */
export function slideElements(s: SlideColumns): Prisma.StepElementCreateManyStepInput[] {
  const style = jsonOf<Prisma.JsonObject>(s.mediaStyle as never) ?? {};
  const elements: ElementData[] = [];
  if (s.imageMediaId) {
    elements.push({ kind: 'image', data: style, visualMediaId: s.imageMediaId });
  } else if (s.videoMediaId) {
    elements.push({
      kind: 'video',
      data: { ...style, loop: s.videoLoop, sound: s.videoSound },
      visualMediaId: s.videoMediaId,
    });
  }
  if (s.audioMediaId) {
    elements.push({
      kind: 'audio',
      data: { waveformSize: s.waveformSize },
      audioMediaId: s.audioMediaId,
    });
  }
  return ordered(elements);
}

/** A stored step's item, written from its rows; null for a slide. */
export const itemOfRows = (step: StepRow): string | null =>
  isQuestionStep(step) ? storedItem(questionOf(step, 0)) : null;

/** A stored step, to be created again in another quiz (a copy): the same, under new ids. */
export function copiedStep(step: StepRow, orderIndex: number) {
  const json = (v: Prisma.JsonValue | null) => (v === null ? Prisma.JsonNull : v);
  // Its item names the step and its options: written again with the copy's own ids.
  const id = ulid();
  const options = step.options.map((o) => ({ ...o, id: ulid() }));
  return {
    id,
    item: itemOfRows({ ...step, id, options }),
    orderIndex,
    type: step.type,
    prompt: step.prompt,
    layout: step.layout,
    mediaPosition: step.mediaPosition,
    config: step.config as Prisma.InputJsonValue,
    blocks: step.blocks === null ? Prisma.DbNull : (step.blocks as Prisma.InputJsonValue),
    zones: step.zones == null ? Prisma.DbNull : (step.zones as Prisma.InputJsonValue),
    backgroundMediaId: step.backgroundMediaId,
    backgroundGradient: json(step.backgroundGradient),
    backgroundStyle: json(step.backgroundStyle),
    textTone: step.textTone,
    textOutline: step.textOutline,
    elements: {
      createMany: {
        data: step.elements.map((e) => ({
          kind: e.kind,
          orderIndex: e.orderIndex,
          anchor: e.anchor === null ? Prisma.DbNull : (e.anchor as Prisma.InputJsonValue),
          offsetS: e.offsetS,
          data: e.data as Prisma.InputJsonValue,
          visualMediaId: e.visualMediaId,
          audioMediaId: e.audioMediaId,
        })),
      },
    },
    options: {
      createMany: {
        data: options.map((o) => ({
          id: o.id,
          orderIndex: o.orderIndex,
          text: o.text,
          mediaId: o.mediaId,
          alt: o.alt,
          color: o.color,
          shape: o.shape,
          isCorrect: o.isCorrect,
          correctOrderIndex: o.correctOrderIndex,
          struck: o.struck,
        })),
      },
    },
    acceptedAnswers: {
      createMany: {
        data: step.acceptedAnswers.map((a) => ({ text: a.text, normalized: a.normalized })),
      },
    },
  } satisfies Prisma.StepUncheckedCreateWithoutQuizInput;
}
