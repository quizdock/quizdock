import { Prisma } from '@prisma/client';
import {
  capabilitiesOf,
  questionFiftySchema,
  stepTypes,
  type QuestionIssue,
} from '@quiz-dock/contracts';
import { ulid } from 'ulid';
import { storedItem } from '../qti/question-item';
import type { QuestionContent } from './dto/question-content.schema';
import { normalizeAnswer, questionIssues } from './dto/question-content.schema';
import { questionElements, questionStepColumns } from '../steps/step-writes';

/**
 * A question's content as rows, one way for every path that writes one: the
 * editor, an import, the samples, a copy. A new column or rule is added here.
 */

/** The question's own columns (its media slots aside: resolved by their caller). */
export function questionData(dto: QuestionContent) {
  const caps = capabilitiesOf(dto.type);
  const isNumeric = caps.fields.has('numeric');
  return {
    type: dto.type,
    prompt: dto.prompt,
    answerExplanation: dto.answerExplanation || null,
    backgroundMediaId: dto.backgroundMediaId || null,
    backgroundGradient: dto.backgroundGradient ?? Prisma.JsonNull,
    backgroundStyle: dto.backgroundStyle ?? Prisma.JsonNull,
    textTone: dto.textTone,
    textOutline: dto.textOutline,
    timeLimitS: dto.timeLimitS,
    revealDelayS: dto.revealDelayS ?? null,
    waveformSize: dto.waveformSize,
    mediaPosition: dto.mediaPosition,
    mediaStyle: dto.mediaStyle ?? Prisma.JsonNull,
    hint: dto.hint ?? Prisma.JsonNull,
    fifty: dto.fifty ?? Prisma.JsonNull,
    timerAfterMedia: dto.timerAfterMedia,
    // A step without a right answer (a poll) earns no points (technique §4).
    pointsMode: caps.graded ? dto.pointsMode : 'none',
    scoring: dto.scoring,
    // A draft may leave them unset: null, not "unchanged" on an update.
    numericValue: isNumeric ? (dto.numericValue ?? null) : null,
    numericTolerance: isNumeric ? (dto.numericTolerance ?? null) : null,
    // Kept only where the author sets it; elsewhere the type says it.
    multiSelect:
      stepTypes.get(dto.type)?.options?.severalRight === 'configurable' && dto.multiSelect,
  };
}

/**
 * The places of a match's second side, by pair: mixed once, when it is written, so that
 * every screen shows the same order. Never each in front of its own, except between two:
 * always crossed would tell the answer.
 */
export function mixedPlaces(count: number, random: () => number = Math.random): number[] {
  const places = Array.from({ length: count }, (_, i) => i);
  do {
    for (let i = count - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      [places[i], places[j]] = [places[j], places[i]];
    }
  } while (count > 2 && places.every((place, i) => place === i));
  return places;
}

export function optionsData(dto: QuestionContent) {
  return dto.options.map((o, orderIndex) => ({
    // Given here, not by the database: the question's item names its options by it.
    id: ulid(),
    orderIndex,
    text: o.text,
    mediaId: o.mediaId,
    alt: o.alt || null,
    color: o.color,
    shape: o.shape,
    isCorrect: o.isCorrect,
    correctOrderIndex: o.correctOrderIndex,
    // Only with a 50:50, and never a right answer.
    struck: !!dto.fifty && !!o.struck && !o.isCorrect,
  }));
}

export function acceptedAnswersData(dto: QuestionContent) {
  return dto.acceptedAnswers.map((a) => ({ text: a.text, normalized: normalizeAnswer(a.text) }));
}

/**
 * A question's answers, written whole: its item, and the rows that say the same for the
 * releases that do not read it (SPECIFICATIONS-ANSWER-MODEL §8 bis). From one content, in
 * one write: they cannot differ.
 */
export function questionAnswers(id: string, dto: QuestionContent) {
  const options = optionsData(dto);
  const places = mixedPlaces(options.length);
  const { type, prompt, scoring, numericValue, numericTolerance, multiSelect } = questionData(dto);
  const item = storedItem({
    id,
    type,
    prompt,
    scoring,
    multiSelect,
    numericValue,
    numericTolerance,
    options: options.map((o, i) => ({
      ...o,
      text: o.text ?? null,
      mediaId: o.mediaId ?? null,
      correctOrderIndex: o.correctOrderIndex ?? null,
      match: { text: dto.options[i].match ?? '', place: places[i] },
    })),
    acceptedAnswers: dto.acceptedAnswers,
  });
  return { item, options, acceptedAnswers: acceptedAnswersData(dto) };
}

/** The media ids a question's content points at, as they are stored. */
export function questionMediaIds(dto: QuestionContent) {
  const visual = dto.media?.visual;
  return {
    visualMediaId: visual && 'assetId' in visual ? visual.assetId : null,
    audioMediaId: dto.media?.audio?.assetId ?? null,
  };
}

/** Every media a question holds: its two slots, its background, its answers' pictures. */
export function questionMediaHeld(q: {
  visualMediaId: string | null;
  audioMediaId: string | null;
  backgroundMediaId: string | null;
  options: { mediaId?: string | null }[];
}): (string | null | undefined)[] {
  return [q.visualMediaId, q.audioMediaId, q.backgroundMediaId, ...q.options.map((o) => o.mediaId)];
}

/** Everything to create a question at `orderIndex` as a step, with its elements and answers. */
export function questionStepCreate(
  dto: QuestionContent,
  orderIndex: number,
  media: { visualMediaId: string | null; audioMediaId: string | null },
) {
  const columns = { ...questionData(dto), ...media };
  const id = ulid();
  const { item, options, acceptedAnswers } = questionAnswers(id, dto);
  return {
    id,
    orderIndex,
    ...questionStepColumns(columns),
    elements: { createMany: { data: questionElements(columns, dto.media?.visual?.kind ?? null) } },
    item,
    options: { create: options },
    acceptedAnswers: { create: acceptedAnswers },
  };
}

/** What a stored question still needs to be played (`questionIssues` on its row). */
export function storedQuestionIssues(q: {
  type: QuestionContent['type'];
  prompt: string;
  visualMediaId: string | null;
  audioMediaId: string | null;
  multiSelect: boolean;
  numericValue: Prisma.Decimal | null;
  numericTolerance: Prisma.Decimal | null;
  options: {
    text: string | null;
    mediaId: string | null;
    alt: string | null;
    isCorrect: boolean;
    struck: boolean;
    match?: { text: string };
  }[];
  acceptedAnswers: { text: string }[];
  fifty: Prisma.JsonValue;
}): QuestionIssue[] {
  const fifty = questionFiftySchema.safeParse(q.fifty);
  return questionIssues({
    ...q,
    options: q.options.map((o) => ({ ...o, match: o.match?.text })),
    fifty: fifty.success ? fifty.data : null,
    media: { visual: q.visualMediaId, audio: q.audioMediaId },
    numericValue: q.numericValue?.toNumber() ?? null,
    numericTolerance: q.numericTolerance?.toNumber() ?? null,
  });
}
