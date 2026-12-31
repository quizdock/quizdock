import type { Quiz } from '@prisma/client';
import {
  isSlideArrangement,
  type MediaStyle,
  mediaStyleSchema,
  type StepZones,
} from '@quiz-dock/contracts';
import type { z } from 'zod';
import { QUESTION_TYPES } from '../../questions/dto/question-content.schema';
import { laidOut, SLIDE_TYPE, type StepRow } from '../../steps/step-rows';
import {
  blocksOut,
  BundleContentError,
  type ExportableQuiz,
  type ItemsBundle,
  focusOut,
  mdOut,
  mediaOut,
  mediaStyleOut,
  fieldsOut,
  optionsOut,
  type PathFor,
  quizOut,
  toBundle,
} from './quiz-bundle';
import {
  BUNDLE_FORMAT,
  BUNDLE_VERSION,
  holdsOwnFields,
  type BundleMediaMeta,
  ITEMS_BUNDLE_VERSION,
  STEPS_BUNDLE_VERSION,
  type QuizBundle,
  quizBundleSchema,
  type StepBackgroundBundle,
  type ThemeBlock,
} from './quiz-bundle.schema';
import {
  type ElementBundleItem,
  type StepBundle,
  type StepBundleItem,
  stepBundleSchema,
} from './step-bundle.schema';

/**
 * The bundle's versions 11 and 12 (SPECIFICATIONS-STEP-MODEL §7): a quiz written as its steps,
 * straight from the rows, and read back.
 *
 * Until the API speaks steps, an import validates questions and slides: a manifest of
 * steps is brought to them here (the reverse of `questionOf` and `slideOf`), each
 * step's layout and zones kept beside. What they cannot hold is refused by name, never dropped.
 */

type Json = Record<string, unknown>;

const objectOf = (value: unknown): Json =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : {};

// ---------------------------------------------------------------------------
// Export: stored steps → version 11 or 12
// ---------------------------------------------------------------------------

/** The kinds a picture's style is said on. */
const SHOWN = ['image', 'video'];
/** A background's style without its crop point, said beside it (`focusOut`). */
const omitFocus = (style: Json) =>
  Object.fromEntries(
    Object.entries(style).filter(([key]) => key !== 'focus'),
  ) as StepBackgroundBundle;

function elementOut(element: StepRow['elements'][number], pathFor: PathFor): ElementBundleItem {
  // A copy: the row is not the bundle's to rewrite.
  const data = { ...objectOf(element.data) };
  // An explanation's words are Markdown: its inline pictures travel as files.
  if (element.kind === 'explanation' && typeof data.text === 'string') {
    data.text = mdOut(data.text, pathFor);
  }
  if (SHOWN.includes(element.kind)) Object.assign(data, mediaStyleOut(data as MediaStyle));
  const anchor = objectOf(element.anchor);
  return {
    kind: element.kind,
    ...(Object.keys(anchor).length > 0 ? { anchor } : {}),
    ...(element.offsetS !== null ? { offsetS: element.offsetS } : {}),
    ...(Object.keys(data).length > 0 ? { data } : {}),
    ...(element.visualMediaId ? { visual: pathFor(element.visualMediaId) } : {}),
    ...(element.audioMediaId ? { audio: pathFor(element.audioMediaId) } : {}),
  };
}

/** A layout's zones, their Markdown's inline pictures as files of the bundle. */
function zonesOut(zones: StepZones, pathFor: PathFor): StepZones {
  const md = (text: string | undefined) => (text ? mdOut(text, pathFor) : text);
  return {
    ...zones,
    ...(zones.text !== undefined ? { text: md(zones.text) } : {}),
    ...(zones.source !== undefined ? { source: md(zones.source) } : {}),
    ...(zones.columns
      ? {
          columns: zones.columns.map((column) => ({
            ...column,
            ...(column.text !== undefined ? { text: md(column.text) } : {}),
          })),
        }
      : {}),
  };
}

/** A stored step as the bundle says it: what it holds, its defaults and its nulls left out. */
function stepOut(step: StepRow, pathFor: PathFor, styled: boolean): StepBundleItem {
  const slide = step.type === SLIDE_TYPE;
  const item: StepBundleItem = { type: step.type };
  if (step.prompt) item.prompt = mdOut(step.prompt, pathFor);
  if (step.layout) item.layout = step.layout;
  // A slide its layout lays out says its zones, in place of the blocks they make.
  const zones = slide ? laidOut(step) : null;
  if (zones) item.zones = zonesOut(zones, pathFor);
  if (step.mediaPosition !== (slide ? 'behind' : 'bottom')) item.mediaPosition = step.mediaPosition;
  const config = Object.fromEntries(
    Object.entries(objectOf(step.config)).filter(([, value]) => value !== null),
  );
  if (Object.keys(config).length > 0) item.config = config;
  if (step.blocks !== null && !zones) item.blocks = blocksOut(step.blocks, pathFor) as unknown[];
  item.background = {
    ...(styled ? omitFocus(objectOf(step.backgroundStyle)) : {}),
    ...(step.backgroundMediaId ? { image: pathFor(step.backgroundMediaId) } : {}),
    ...(step.backgroundGradient
      ? { gradient: step.backgroundGradient as StepBackgroundBundle['gradient'] }
      : {}),
    textTone: step.textTone,
  };
  const shown = step.elements.find((e) => SHOWN.includes(e.kind));
  Object.assign(
    item,
    focusOut(styled ? step.backgroundStyle : null, objectOf(shown?.data) as MediaStyle),
  );
  item.textOutline = step.textOutline;
  if (step.elements.length > 0) item.elements = step.elements.map((e) => elementOut(e, pathFor));
  if (step.options.length > 0) item.options = optionsOut(step.type, step.options, pathFor);
  if (step.acceptedAnswers.length > 0) {
    item.acceptedAnswers = step.acceptedAnswers.map((a) => a.text);
  }
  const fields = fieldsOut(step.type, 'question', step.fields, pathFor);
  if (fields) item.fields = fields;
  return item;
}

/** Serialises a quiz into a manifest of its stored steps. */
export function toStepBundle(
  quiz: Quiz & { steps: StepRow[] },
  pathFor: PathFor,
  mediaMeta: Record<string, BundleMediaMeta> = {},
  /** As `toBundle`: `styles` false leaves every background's style out. */
  options: { theme?: ThemeBlock; styles?: boolean } = {},
): StepBundle {
  const steps = [...quiz.steps].sort((a, b) => a.orderIndex - b.orderIndex);
  return {
    format: BUNDLE_FORMAT,
    // The lowest it needs, as for items (`bundleVersionOf`).
    version: steps.some((step) => holdsOwnFields(step.type))
      ? BUNDLE_VERSION
      : STEPS_BUNDLE_VERSION,
    quiz: quizOut(quiz, pathFor),
    media: mediaOut(mediaMeta),
    ...(options.theme ? { theme: options.theme } : {}),
    steps: steps.map((step) => stepOut(step, pathFor, options.styles ?? true)),
  };
}

/**
 * A quiz's manifest in the lowest version it needs (`bundleVersionOf`): its steps
 * (version 11 or 12) only when one holds what no question nor slide can say.
 */
export function bundleOf(
  quiz: ExportableQuiz,
  pathFor: PathFor,
  mediaMeta: Record<string, BundleMediaMeta> = {},
  options: { theme?: ThemeBlock; styles?: boolean } = {},
): QuizBundle | StepBundle {
  if (quiz.steps) {
    const bundle = toStepBundle({ ...quiz, steps: quiz.steps }, pathFor, mediaMeta, options);
    if (bundle.steps.some((step) => step.layout || beyondItems(step))) return bundle;
  }
  return toBundle(quiz, pathFor, mediaMeta, options);
}

// ---------------------------------------------------------------------------
// Import: steps → questions and slides
// ---------------------------------------------------------------------------

/** What an item holds of each kind of element: its settings, its media, a start of its own. */
interface KindInItems {
  data: readonly string[];
  media: readonly ('visual' | 'audio')[];
  offset?: true;
}
const STYLE = Object.keys(mediaStyleSchema.shape).filter((key) => key !== 'revealS');
const QUESTION_KINDS: Record<string, KindInItems> = {
  image: { data: STYLE, media: ['visual'] },
  video: { data: STYLE, media: ['visual'] },
  audio: { data: ['waveformSize'], media: ['audio'] },
  reveal: { data: ['revealS'], media: [] },
  hint: { data: ['text', 'penaltyPct'], media: ['visual', 'audio'], offset: true },
  fifty: { data: ['penaltyPct'], media: [], offset: true },
  explanation: { data: ['text'], media: [] },
};
const SLIDE_KINDS: Record<string, KindInItems> = {
  image: { data: STYLE, media: ['visual'] },
  video: { data: [...STYLE, 'loop', 'sound'], media: ['visual'] },
  audio: { data: ['waveformSize'], media: ['audio'] },
};
const QUESTION_CONFIG = [
  'timeLimitS',
  'revealDelayS',
  'timerAfterMedia',
  'pointsMode',
  'scoring',
  'numericValue',
  'numericTolerance',
  'multiSelect',
];
const SLIDE_CONFIG = ['displayDelayS'];

/**
 * Whether a slide is laid out by its layout, its zones its content: one of those that
 * arrange content, and no blocks of its own. With blocks, or under any other name, its
 * layout is only kept beside them.
 */
function laysOut(step: StepBundleItem): boolean {
  return (
    step.type === SLIDE_TYPE &&
    !!step.layout &&
    isSlideArrangement(step.layout) &&
    !step.blocks?.length
  );
}

/**
 * What a step holds that neither a question nor a slide can say, its layout apart
 * (kept beside): the field at fault, or null. An export then needs its steps; an
 * import refuses the step rather than lose a part of it.
 */
export function beyondItems(step: StepBundleItem): string | null {
  const slide = step.type === SLIDE_TYPE;
  if (!slide && !(QUESTION_TYPES as readonly string[]).includes(step.type)) return 'type';
  const kinds = slide ? SLIDE_KINDS : QUESTION_KINDS;
  const elements = step.elements ?? [];
  const names = elements.map((e) => e.kind);
  if (new Set(names).size !== names.length) return 'elements';
  if (names.includes('image') && names.includes('video')) return 'elements';
  for (const element of elements) {
    const kind = kinds[element.kind];
    if (!kind || element.anchor) return 'elements';
    if (element.offsetS !== undefined && !kind.offset) return 'elements';
    if (element.visual && !kind.media.includes('visual')) return 'elements';
    if (element.audio && !kind.media.includes('audio')) return 'elements';
    if (Object.keys(element.data ?? {}).some((key) => !kind.data.includes(key))) return 'elements';
  }
  const config = slide ? SLIDE_CONFIG : QUESTION_CONFIG;
  if (Object.keys(step.config ?? {}).some((key) => !config.includes(key))) return 'config';
  if (slide) {
    if (step.zones && !laysOut(step)) {
      return !step.layout ? 'zones' : isSlideArrangement(step.layout) ? 'blocks' : 'layout';
    }
    if (step.prompt) return 'prompt';
    if (step.options?.length) return 'options';
    if (step.acceptedAnswers?.length) return 'acceptedAnswers';
    if (Object.keys(step.fields ?? {}).length > 0) return 'fields';
  } else {
    if (step.zones) return 'zones';
    if (step.blocks?.length) return 'blocks';
  }
  return null;
}

/** A hint's picture and its video share one place: the file says which it is. */
const isVideo = (path: string) => /\.mp4$/i.test(path);

/** A value of a step's settings, null read as absent. */
const set = (value: unknown) => (value === null ? undefined : value);

function questionItemOf(step: StepBundleItem): Json {
  const element = (...kinds: string[]) => step.elements?.find((e) => kinds.includes(e.kind));
  const visual = element('image', 'video');
  const audio = element('audio');
  const reveal = element('reveal');
  const hint = element('hint');
  const fifty = element('fifty');
  const explanation = element('explanation');
  const style = visual
    ? { ...visual.data, ...(reveal ? { revealS: reveal.data?.revealS } : {}) }
    : {};
  const config = step.config ?? {};
  return {
    kind: 'question',
    type: step.type,
    prompt: step.prompt ?? '',
    media: visual?.visual,
    audio: audio?.audio,
    answerExplanation: explanation?.data?.text,
    background: step.background,
    backgroundFocus: step.backgroundFocus,
    mediaFocus: step.mediaFocus,
    textOutline: step.textOutline,
    timeLimitS: set(config.timeLimitS),
    revealDelayS: set(config.revealDelayS),
    waveformSize: audio?.data?.waveformSize,
    mediaPosition: step.mediaPosition,
    mediaStyle: Object.keys(style).length > 0 ? style : undefined,
    hint: hint && {
      text: hint.data?.text ?? '',
      afterS: hint.offsetS ?? 0,
      penaltyPct: hint.data?.penaltyPct,
      ...(hint.visual ? { [isVideo(hint.visual) ? 'video' : 'image']: hint.visual } : {}),
      audio: hint.audio,
    },
    fifty: fifty && { afterS: fifty.offsetS ?? 0, penaltyPct: fifty.data?.penaltyPct },
    timerAfterMedia: set(config.timerAfterMedia),
    pointsMode: set(config.pointsMode),
    scoring: set(config.scoring),
    numericValue: set(config.numericValue),
    numericTolerance: set(config.numericTolerance),
    multiSelect: set(config.multiSelect),
    options: step.options,
    acceptedAnswers: step.acceptedAnswers,
    fields: step.fields,
  };
}

function slideItemOf(step: StepBundleItem): Json {
  const element = (kind: string) => step.elements?.find((e) => e.kind === kind);
  const image = element('image');
  const video = element('video');
  const audio = element('audio');
  const { loop, sound, ...style } = (image ?? video)?.data ?? {};
  return {
    kind: 'slide',
    blocks: step.blocks,
    background: step.background,
    backgroundFocus: step.backgroundFocus,
    mediaFocus: step.mediaFocus,
    textOutline: step.textOutline,
    image: image?.visual,
    video: video?.visual,
    mediaPosition: step.mediaPosition,
    mediaStyle: Object.keys(style).length > 0 ? style : undefined,
    videoLoop: video && loop === false ? false : undefined,
    videoSound: video && sound === false ? false : undefined,
    audio: audio?.audio,
    waveformSize: audio?.data?.waveformSize,
    displayDelayS: set(step.config?.displayDelayS),
  };
}

/**
 * A manifest of steps as its questions and slides, each step's layout beside.
 * Throws `BundleContentError` on a step they cannot hold, or whose settings are not
 * what an item takes.
 */
export function itemsBundleOf(bundle: StepBundle): ItemsBundle {
  const items = bundle.steps.map((step, index) => {
    const field = beyondItems(step);
    if (field) throw new BundleContentError(index, [{ field, code: 'step.unsupported' }]);
    return step.type === SLIDE_TYPE ? slideItemOf(step) : questionItemOf(step);
  });
  const parsed = quizBundleSchema.safeParse({
    format: bundle.format,
    // Read by its steps already: the items' own version says no more.
    version: ITEMS_BUNDLE_VERSION,
    quiz: bundle.quiz,
    media: bundle.media,
    theme: bundle.theme,
    items,
  });
  if (!parsed.success) {
    const issue = parsed.error.issues.find((i) => i.path[0] === 'items') ?? parsed.error.issues[0];
    const [, index, ...field] = issue.path;
    throw new BundleContentError(typeof index === 'number' ? index : 0, [
      { field: field.join('.') || '_', code: issue.code },
    ]);
  }
  return {
    ...parsed.data,
    layouts: bundle.steps.map((step) => step.layout ?? null),
    zones: bundle.steps.map((step) => (laysOut(step) ? (step.zones ?? {}) : null)),
  };
}

/**
 * Reads a manifest of any version, as the import takes it. Throws `BundleContentError`
 * when a step cannot be read (`itemsBundleOf`).
 */
export function parseBundle(
  json: unknown,
): { success: true; data: ItemsBundle } | { success: false; error: z.ZodError } {
  const { version, steps } = objectOf(json);
  // Version 12 takes both forms: its content tells which.
  const asSteps =
    version === STEPS_BUNDLE_VERSION || (version === BUNDLE_VERSION && steps !== undefined);
  if (!asSteps) return quizBundleSchema.safeParse(json);
  const parsed = stepBundleSchema.safeParse(json);
  if (!parsed.success) return { success: false, error: parsed.error };
  return { success: true, data: itemsBundleOf(parsed.data) };
}
