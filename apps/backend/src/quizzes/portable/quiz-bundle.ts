import type { Prisma, Quiz } from '@prisma/client';
import {
  type BackgroundStyle,
  edgeOf,
  type MediaFocus,
  mediaStyleSchema,
  type FieldValues,
  type OwnField,
  type StepZones,
  questionFiftySchema,
  questionHintSchema,
  MEDIA_TAIL_DEFAULT_S,
  audienceOf,
  capabilitiesOf,
  difficultyOf,
  fieldsOf,
  ownFieldsOf,
  readLanguage,
  SLUG_MAX_LENGTH,
} from '@quiz-dock/contracts';
import { ZodError } from 'zod';
import {
  type QuestionContent,
  questionContentSchema,
} from '../../questions/dto/question-content.schema';
import {
  loadStepRows,
  type QuestionView,
  type SlideView,
  splitSteps,
  type StepRow,
} from '../../steps/step-rows';
import { type SlideContent, slideContentSchema } from '../../slides/dto/slide-content.schema';
import {
  BUNDLE_FORMAT,
  bundleVersionOf,
  type QuestionBundleItem,
  type QuizBundle,
  type BundleMediaMeta,
  type SlideBundleItem,
  type StepBackgroundBundle,
  type ThemeBlock,
} from './quiz-bundle.schema';
import { splitTypography } from '../../themes/theme-typography';
import { instanceLanguage } from '../../common/instance-language';
import { mediaUrl } from '../../media/media.config';

/**
 * A quiz with what its export reads: its steps as its questions and slides, and as
 * they are stored (`steps`), for what only a step holds (`step-bundle.ts`).
 */
export type ExportableQuiz = Quiz & {
  questions: QuestionView[];
  slides: SlideView[];
  steps?: StepRow[];
};

/** The quizzes matching `where`, ready to export (their steps read). */
export async function loadExportable(
  db: Pick<Prisma.TransactionClient, 'quiz' | 'step'>,
  where: Prisma.QuizWhereInput,
): Promise<ExportableQuiz[]> {
  const quizzes = await db.quiz.findMany({ where });
  const steps = await loadStepRows(
    db,
    quizzes.map((q) => q.id),
  );
  return quizzes.map((q) => {
    const rows = steps.get(q.id)!;
    return { ...q, ...splitSteps(rows), steps: rows };
  });
}

/** Inline images typed in Markdown fields point at the media route (`components/markdown.tsx`). */
const MEDIA_URL_RE = /\/api\/v1\/media\/([0-9A-Za-z]{26})/g;
const BUNDLE_URL_RE = /\]\((media\/[A-Za-z0-9][A-Za-z0-9._-]{0,120})\)/g;

/** ASCII, lowercase, dash-separated: a bundle `slug` (and file stem) derived from a title. */
export function slugify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');
}

/**
 * A name none of the others has: the same one would replace theirs in the collection. A number is
 * added to it, cut so that the whole stays a name a store takes.
 */
export function freeSlug(wanted: string, taken: ReadonlySet<string>): string {
  const numbered = (n: number) => {
    const end = `-${n}`;
    return wanted.slice(0, SLUG_MAX_LENGTH - end.length).replace(/-+$/, '') + end;
  };
  if (!taken.has(wanted)) return wanted;
  let n = 2;
  while (taken.has(numbered(n))) n++;
  return numbered(n);
}

/** The slug a quiz travels under: its own, or one derived from the title. */
export function slugOf(quiz: Pick<ExportableQuiz, 'slug' | 'title'>): string {
  return quiz.slug ?? (slugify(quiz.title) || 'quiz');
}

/** Raised when the bundle is structurally fine but an item fails the API content rules. */
export class BundleContentError extends Error {
  constructor(
    readonly item: number,
    readonly issues: { field: string; code: string }[],
  ) {
    super(`bundle item ${item} rejected`);
  }
}

/** Visits every leaf block of a slide, columns included (blocks are validated later, so stay lenient). */
function walkBlocks(blocks: unknown, visit: (b: Record<string, unknown>) => void): void {
  if (!Array.isArray(blocks)) return;
  for (const b of blocks) {
    if (!b || typeof b !== 'object') continue;
    const block = b as Record<string, unknown>;
    if (block.type === 'columns' && Array.isArray(block.columns)) {
      for (const column of block.columns) walkBlocks(column, visit);
    } else {
      visit(block);
    }
  }
}

// ---------------------------------------------------------------------------
// Export: rows → bundle
// ---------------------------------------------------------------------------

export type PathFor = (mediaId: string) => string;

export function mdOut(text: string, pathFor: PathFor): string {
  return text.replace(MEDIA_URL_RE, (_m, id: string) => pathFor(id));
}

export function blocksOut(blocks: unknown, pathFor: PathFor): unknown {
  if (Array.isArray(blocks)) return blocks.map((b) => blocksOut(b, pathFor));
  if (!blocks || typeof blocks !== 'object') return blocks;
  const b = blocks as Record<string, unknown>;
  if (b.type === 'image' && typeof b.mediaId === 'string') {
    const { mediaId, ...rest } = b;
    return { ...rest, media: pathFor(mediaId) };
  }
  if (b.type === 'text' && typeof b.md === 'string') return { ...b, md: mdOut(b.md, pathFor) };
  if (b.type === 'columns' && Array.isArray(b.columns)) {
    return { ...b, columns: b.columns.map((c) => blocksOut(c, pathFor)) };
  }
  return b;
}

/** Every media id the quiz refers to, direct references and inline Markdown images alike. */
export function collectMediaIds(quiz: ExportableQuiz): Set<string> {
  const ids = new Set<string>();
  const add = (id: string | null | undefined) => id && ids.add(id);
  const scan = (text: string | null | undefined) => {
    for (const m of (text ?? '').matchAll(MEDIA_URL_RE)) ids.add(m[1]);
  };
  add(quiz.coverMediaId);
  scan(quiz.description);
  for (const q of quiz.questions) {
    add(q.visualMediaId);
    add(q.audioMediaId);
    add(q.backgroundMediaId);
    const hint = q.hint as {
      imageMediaId?: string;
      videoMediaId?: string;
      audioMediaId?: string;
    } | null;
    add(hint?.imageMediaId);
    add(hint?.videoMediaId);
    add(hint?.audioMediaId);
    scan(q.prompt);
    scan(q.answerExplanation);
    for (const o of q.options) {
      add(o.mediaId);
      scan(o.text);
    }
  }
  for (const s of quiz.slides) {
    add(s.mediaId);
    add(s.imageMediaId);
    add(s.videoMediaId);
    add(s.audioMediaId);
    walkBlocks(s.blocks, (b) => {
      if (b.type === 'image' && typeof b.mediaId === 'string') add(b.mediaId);
      if (b.type === 'text' && typeof b.md === 'string') scan(b.md);
    });
  }
  // What an element holds that no question nor slide says (a kind of later).
  for (const step of quiz.steps ?? []) {
    for (const element of step.elements) {
      add(element.visualMediaId);
      add(element.audioMediaId);
    }
  }
  return ids;
}

/**
 * A step's background as one object (version 8), when it is laid by a style; null
 * otherwise, and the step keeps the older fields.
 */
function stepBackgroundOut(
  mediaId: string | null,
  gradient: unknown,
  style: unknown,
  textTone: 'light' | 'dark',
  pathFor: PathFor,
): StepBackgroundBundle | null {
  if (!style) return null;
  const { focus, ...laid } = style as BackgroundStyle;
  // Its crop alone, or nothing left of its style: the older fields say the rest.
  if (focus && Object.keys(laid).length === 0) return null;
  return {
    ...laid,
    ...(mediaId ? { image: pathFor(mediaId) } : {}),
    ...(gradient ? { gradient: gradient as StepBackgroundBundle['gradient'] } : {}),
    textTone,
  };
}

/**
 * A step's two crop points beside their styles (`focusBundleFields`): the background's as it
 * is, the picture's only when its style cannot say it to an older reader.
 */
export function focusOut(
  backgroundStyle: unknown,
  mediaStyle: { focus?: MediaFocus } | null | undefined,
): { mediaFocus?: MediaFocus; backgroundFocus?: MediaFocus } {
  const background = (backgroundStyle as BackgroundStyle | null)?.focus;
  const media = mediaStyle?.focus;
  return {
    ...(media && edgeOf(media) !== media ? { mediaFocus: media } : {}),
    ...(background ? { backgroundFocus: background } : {}),
  };
}

/** A picture's style as every reader takes it, its crop at the nearest place it knows. */
export const mediaStyleOut = <T extends { focus?: MediaFocus }>(style: T) => {
  const { focus, ...rest } = style;
  return focus ? { ...rest, focus: edgeOf(focus) } : rest;
};

/** A picture's style read back, its exact crop put in place. */
const mediaStyleIn = (it: Pick<QuestionBundleItem, 'mediaStyle' | 'mediaFocus'>) =>
  it.mediaFocus ? { ...it.mediaStyle, focus: it.mediaFocus } : (it.mediaStyle ?? null);

/** A step's background read from either form: the object (version 8) or the older fields. */
function stepBackgroundIn(it: {
  background?: StepBackgroundBundle;
  backgroundImage?: string | null;
  backgroundGradient?: QuestionBundleItem['backgroundGradient'];
  textTone?: 'light' | 'dark';
  backgroundFocus?: MediaFocus;
}) {
  const focus = it.backgroundFocus ? { focus: it.backgroundFocus } : {};
  const styled = (style: BackgroundStyle) => (Object.keys(style).length > 0 ? style : null);
  if (!it.background) {
    return {
      image: it.backgroundImage,
      gradient: it.backgroundGradient,
      textTone: it.textTone,
      style: styled(focus),
    };
  }
  const { image, gradient, textTone, ...style } = it.background;
  return {
    image,
    gradient,
    textTone: textTone ?? it.textTone,
    style: styled({ ...style, ...focus }),
  };
}

/** An interaction's own fields as a bundle says them; undefined when they say nothing. */
export function fieldsOut(
  type: string,
  on: OwnField['on'],
  values: FieldValues | undefined,
  pathFor: PathFor,
): FieldValues | undefined {
  const own = ownFieldsOf(capabilitiesOf(type), on);
  const fields = fieldsOf(values, own, (text) => mdOut(text, pathFor));
  return Object.keys(fields).length > 0 ? fields : undefined;
}

/** A bundle's own fields read back; one the type does not have stays, for the question to refuse. */
function fieldsIn(
  type: string,
  on: OwnField['on'],
  values: FieldValues | undefined,
  idFor: IdFor,
): FieldValues | undefined {
  if (!values) return undefined;
  const own = ownFieldsOf(capabilitiesOf(type), on);
  return { ...values, ...fieldsOf(values, own, (text) => mdIn(text, idFor)) };
}

/** A step's answers, as a bundle says them. */
export function optionsOut(
  type: string,
  options: StepRow['options'],
  pathFor: PathFor,
): NonNullable<QuestionBundleItem['options']> {
  return options.map((o) => {
    const out: NonNullable<QuestionBundleItem['options']>[number] = {
      color: o.color,
      shape: o.shape,
      isCorrect: o.isCorrect,
    };
    if (o.text) out.text = mdOut(o.text, pathFor);
    if (o.mediaId) out.media = pathFor(o.mediaId);
    if (o.alt) out.alt = o.alt;
    if (o.correctOrderIndex !== null) out.correctOrderIndex = o.correctOrderIndex;
    const fields = fieldsOut(type, 'option', o.fields, pathFor);
    if (fields) out.fields = fields;
    if (o.struck) out.struck = true;
    return out;
  });
}

function questionOut(
  q: ExportableQuiz['questions'][number],
  pathFor: PathFor,
  styled: boolean,
): QuestionBundleItem {
  const item: QuestionBundleItem = {
    kind: 'question',
    type: q.type,
    prompt: mdOut(q.prompt, pathFor),
    timeLimitS: q.timeLimitS,
    pointsMode: q.pointsMode,
    textTone: q.textTone,
    textOutline: q.textOutline,
  };
  if (q.visualMediaId) item.media = pathFor(q.visualMediaId);
  if (q.audioMediaId) item.audio = pathFor(q.audioMediaId);
  if (q.answerExplanation) item.answerExplanation = mdOut(q.answerExplanation, pathFor);
  const background = styled
    ? stepBackgroundOut(
        q.backgroundMediaId,
        q.backgroundGradient,
        q.backgroundStyle,
        q.textTone,
        pathFor,
      )
    : null;
  if (background) {
    item.background = background;
    delete item.textTone;
  } else {
    if (q.backgroundMediaId) item.backgroundImage = pathFor(q.backgroundMediaId);
    if (q.backgroundGradient)
      item.backgroundGradient = q.backgroundGradient as QuestionBundleItem['backgroundGradient'];
  }
  if (q.scoring !== 'standard') item.scoring = q.scoring;
  if (q.revealDelayS !== null) item.revealDelayS = q.revealDelayS;
  if (q.waveformSize && q.waveformSize !== 'M') item.waveformSize = q.waveformSize;
  if (q.mediaPosition && q.mediaPosition !== 'bottom') item.mediaPosition = q.mediaPosition;
  const style = mediaStyleSchema.safeParse(q.mediaStyle ?? {});
  if (style.success && Object.keys(style.data).length > 0)
    item.mediaStyle = mediaStyleOut(style.data);
  Object.assign(item, focusOut(styled ? q.backgroundStyle : null, style.data));
  const hint = questionHintSchema.safeParse(q.hint);
  if (hint.success) {
    // Its picture as a file of the bundle, as every other media.
    const { imageMediaId, videoMediaId, audioMediaId, ...rest } = hint.data;
    item.hint = {
      ...rest,
      ...(imageMediaId ? { image: pathFor(imageMediaId) } : {}),
      ...(videoMediaId ? { video: pathFor(videoMediaId) } : {}),
      ...(audioMediaId ? { audio: pathFor(audioMediaId) } : {}),
    };
  }
  const fifty = questionFiftySchema.safeParse(q.fifty);
  if (fifty.success) item.fifty = fifty.data;
  if (q.timerAfterMedia) item.timerAfterMedia = true;
  if (q.numericValue !== null) item.numericValue = Number(q.numericValue);
  if (q.numericTolerance !== null) item.numericTolerance = Number(q.numericTolerance);
  if (q.multiSelect) item.multiSelect = true;
  const fields = fieldsOut(q.type, 'question', q.fields, pathFor);
  if (fields) item.fields = fields;
  if (q.options.length > 0) item.options = optionsOut(q.type, q.options, pathFor);
  if (q.acceptedAnswers.length > 0) item.acceptedAnswers = q.acceptedAnswers.map((a) => a.text);
  return item;
}

function slideOut(
  s: ExportableQuiz['slides'][number],
  pathFor: PathFor,
  styled: boolean,
): SlideBundleItem {
  const item: SlideBundleItem = {
    kind: 'slide',
    blocks: blocksOut(s.blocks, pathFor) as unknown[],
    textTone: s.textTone,
    textOutline: s.textOutline,
  };
  const background = styled
    ? stepBackgroundOut(s.mediaId, s.gradient, s.backgroundStyle, s.textTone, pathFor)
    : null;
  if (background) {
    item.background = background;
    delete item.textTone;
  } else {
    if (s.mediaId) item.backgroundImage = pathFor(s.mediaId);
    if (s.gradient) item.backgroundGradient = s.gradient as SlideBundleItem['backgroundGradient'];
  }
  // Its picture, and where it or its video sits (version 9): behind the blocks unless said.
  if (s.imageMediaId) item.image = pathFor(s.imageMediaId);
  if ((s.imageMediaId || s.videoMediaId) && s.mediaPosition !== 'behind') {
    item.mediaPosition = s.mediaPosition;
  }
  const slideStyle = mediaStyleSchema.safeParse(s.mediaStyle ?? {});
  if (slideStyle.success && Object.keys(slideStyle.data).length > 0) {
    item.mediaStyle = mediaStyleOut(slideStyle.data);
  }
  Object.assign(item, focusOut(styled ? s.backgroundStyle : null, slideStyle.data));
  // Media (#125): looped with its sound, a waveform hidden, unless said otherwise.
  if (s.videoMediaId) {
    item.video = pathFor(s.videoMediaId);
    if (!s.videoLoop) item.videoLoop = false;
    if (!s.videoSound) item.videoSound = false;
  }
  if (s.audioMediaId) {
    item.audio = pathFor(s.audioMediaId);
    if (s.waveformSize !== 'hidden') item.waveformSize = s.waveformSize;
  }
  if (s.displayDelayS !== null) item.displayDelayS = s.displayDelayS;
  return item;
}

/** Serialises a quiz into its bundle manifest; `pathFor` names the media file for each id. */
export function toBundle(
  quiz: ExportableQuiz,
  pathFor: PathFor,
  /** What each media carries beyond its bytes, by bundle path (alt, a sound's measures). */
  mediaMeta: Record<string, BundleMediaMeta> = {},
  /**
   * `theme`: the quiz's theme block (version 8); `styles`: false writes every step's
   * background in the older fields, its style dropped (an export for an instance
   * before version 8).
   */
  options: { theme?: ThemeBlock; styles?: boolean } = {},
): QuizBundle {
  const styled = options.styles ?? true;
  const items: QuizBundle['items'] = [];
  const slidesBefore = new Map<string | null, ExportableQuiz['slides']>();
  for (const s of quiz.slides) {
    const list = slidesBefore.get(s.beforeQuestionId) ?? [];
    list.push(s);
    slidesBefore.set(s.beforeQuestionId, list);
  }
  for (const q of quiz.questions) {
    for (const s of slidesBefore.get(q.id) ?? []) items.push(slideOut(s, pathFor, styled));
    items.push(questionOut(q, pathFor, styled));
  }
  for (const s of slidesBefore.get(null) ?? []) items.push(slideOut(s, pathFor, styled));
  return {
    format: BUNDLE_FORMAT,
    version: bundleVersionOf(items, options.theme),
    quiz: quizOut(quiz, pathFor),
    media: mediaOut(mediaMeta),
    ...splitTypography(options.theme),
    items,
  };
}

/** What a bundle says of the quiz itself, whatever its version. */
export function quizOut(quiz: Quiz, pathFor: PathFor) {
  return {
    slug: slugOf(quiz),
    namespace: quiz.namespace,
    revision: quiz.revision,
    updatedAt: quiz.updatedAt.toISOString(),
    title: quiz.title,
    description: quiz.description ? mdOut(quiz.description, pathFor) : null,
    language: quiz.language,
    domain: quiz.domain,
    // Only when set: absent as before, so an older copy is still known as untouched.
    ...(quiz.audience ? { audience: quiz.audience } : {}),
    ...(quiz.difficulty ? { difficulty: quiz.difficulty } : {}),
    tags: quiz.tags,
    license: quiz.license,
    feedbackEnabled: quiz.feedbackEnabled,
    mediaTailS: quiz.mediaTailS,
    cover: quiz.coverMediaId ? pathFor(quiz.coverMediaId) : null,
  };
}

/** What a bundle says of its media files, the empty entries left out. */
export function mediaOut(mediaMeta: Record<string, BundleMediaMeta>) {
  return Object.fromEntries(
    Object.entries(mediaMeta)
      .map(([path, meta]) => [path, compactMeta(meta)] as const)
      .filter(([, meta]) => Object.keys(meta).length > 0),
  );
}

/** A media entry without its empty fields (an image with no alt has none left). */
function compactMeta(meta: BundleMediaMeta): BundleMediaMeta {
  return Object.fromEntries(
    Object.entries(meta).filter(
      ([, v]) => v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && v.length === 0),
    ),
  ) as BundleMediaMeta;
}

// ---------------------------------------------------------------------------
// Import: bundle → API content (validated)
// ---------------------------------------------------------------------------

type IdFor = (path: string) => string;

/** A media uploaded from the bundle: its id, the kind its content turned out to be. */
export interface ImportedAsset {
  id: string;
  kind: 'image' | 'video' | 'audio';
}

export interface ImportedQuiz {
  title: string;
  description: string | null;
  language: string;
  feedbackEnabled: boolean;
  mediaTailS: number;
  coverMediaId: string | null;
  /** Store fields, defaulted when the bundle predates them (`docs/quiz-bundle.md`). */
  slug: string;
  namespace: string | null;
  revision: number;
  domain: string | null;
  audience: string | null;
  difficulty: string | null;
  tags: string[];
  license: string | null;
  questions: QuestionContent[];
  /** Each question's layout (version 11), by its index; absent when none has one. */
  questionLayouts?: Array<string | null>;
  /**
   * `beforeQuestion` indexes `questions`; `null` anchors the slide at the end.
   * `layout`: one kept beside its blocks (version 11); a slide laid out by its layout
   * says it in its content, with its zones.
   */
  slides: {
    content: SlideContent;
    beforeQuestion: number | null;
    orderIndex: number;
    layout?: string;
  }[];
}

/**
 * A manifest as the import reads it: its questions and slides. One written as steps
 * (version 11) is brought to them (`step-bundle.ts`), each step's layout kept beside,
 * and the zones of a slide its layout lays out (null for every other step).
 */
export type ItemsBundle = QuizBundle & {
  layouts?: Array<string | null>;
  zones?: Array<StepZones | null>;
};

/** A layout's zones, their Markdown's files resolved to the media uploaded for them. */
function zonesIn(zones: StepZones, idFor: IdFor): StepZones {
  const md = (text: string | undefined) => (text ? mdIn(text, idFor) : text);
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

function mdIn(text: string, idFor: IdFor): string {
  return text.replace(BUNDLE_URL_RE, (_m, path: string) => `](${mediaUrl(idFor(path))})`);
}

function blocksIn(blocks: unknown, idFor: IdFor): unknown {
  if (Array.isArray(blocks)) return blocks.map((b) => blocksIn(b, idFor));
  if (!blocks || typeof blocks !== 'object') return blocks;
  const b = blocks as Record<string, unknown>;
  if (b.type === 'image' && typeof b.media === 'string') {
    const { media, ...rest } = b;
    return { ...rest, mediaId: idFor(media) };
  }
  if (b.type === 'text' && typeof b.md === 'string') return { ...b, md: mdIn(b.md, idFor) };
  if (b.type === 'columns' && Array.isArray(b.columns)) {
    return { ...b, columns: b.columns.map((c) => blocksIn(c, idFor)) };
  }
  return b;
}

/** Every media path the bundle refers to, so the caller can check and upload them first. */
export function collectMediaPaths(bundle: QuizBundle): Set<string> {
  const paths = new Set<string>();
  const add = (p: string | null | undefined) => p && paths.add(p);
  const scan = (text: string | null | undefined) => {
    for (const m of (text ?? '').matchAll(BUNDLE_URL_RE)) paths.add(m[1]);
  };
  add(bundle.quiz.cover);
  scan(bundle.quiz.description);
  for (const it of bundle.items) {
    add(it.backgroundImage);
    add(it.background?.image);
    if (it.kind === 'slide') {
      add(it.video);
      add(it.audio);
    }
    if (it.kind === 'slide') add(it.image);
    if (it.kind === 'question') {
      add(it.media);
      add(it.audio);
      add(it.hint?.image);
      add(it.hint?.video);
      add(it.hint?.audio);
      scan(it.prompt);
      scan(it.answerExplanation);
      for (const o of it.options ?? []) {
        add(o.media);
        scan(o.text);
      }
    } else {
      walkBlocks(it.blocks, (b) => {
        if (b.type === 'image' && typeof b.media === 'string') add(b.media);
        if (b.type === 'text' && typeof b.md === 'string') scan(b.md);
      });
    }
  }
  return paths;
}

/** The two media slots of a bundle item, in the contract's shape (validated by the question schema). */
function questionMediaIn(
  bundle: QuizBundle,
  it: QuestionBundleItem,
  idFor: IdFor,
  kindFor: (path: string) => ImportedAsset['kind'],
): unknown {
  const visual = it.media
    ? kindFor(it.media) === 'video'
      ? { kind: 'video', source: 'upload', assetId: idFor(it.media) }
      : { kind: kindFor(it.media), assetId: idFor(it.media) }
    : null;
  const meta = it.audio ? bundle.media?.[it.audio] : undefined;
  const audio = it.audio
    ? {
        assetId: idFor(it.audio),
        origin: meta?.origin ?? 'upload',
        durationMs: meta?.durationMs,
        peaks: meta?.peaks,
      }
    : null;
  return { visual, audio };
}

function parseOrThrow<T>(parse: () => T, item: number): T {
  try {
    return parse();
  } catch (err) {
    if (err instanceof ZodError) {
      throw new BundleContentError(
        item,
        err.issues.map((i) => ({ field: i.path.join('.') || '_', code: i.code })),
      );
    }
    throw err;
  }
}

/**
 * Turns a validated manifest into API-shaped content, `idFor` resolving each
 * media path to an uploaded media id. Items are re-validated with the API
 * content schemas so a hand-written bundle obeys the same rules as the builder.
 */
export function fromBundle(
  bundle: ItemsBundle,
  idFor: IdFor,
  /** Kind of each uploaded media (a question's visual may be an image or a video). */
  kindFor: (path: string) => ImportedAsset['kind'] = () => 'image',
): ImportedQuiz {
  const questions: QuestionContent[] = [];
  const slides: ImportedQuiz['slides'] = [];
  const questionLayouts: Array<string | null> = [];
  let pending: { content: SlideContent; layout: string | null }[] = [];
  const placed = (
    { content, layout }: (typeof pending)[number],
    beforeQuestion: number | null,
    orderIndex: number,
  ) => ({ content, beforeQuestion, orderIndex, ...(layout ? { layout } : {}) });
  bundle.items.forEach((it, index) => {
    const layout = bundle.layouts?.[index] ?? null;
    if (it.kind === 'slide') {
      const zones = bundle.zones?.[index] ?? null;
      // A video holds a video, a sound a sound (#125); the one-sound rule is the schema's.
      if (
        (it.video && kindFor(it.video) !== 'video') ||
        (it.audio && kindFor(it.audio) !== 'audio')
      ) {
        throw new BundleContentError(index, [{ field: 'media', code: 'media.wrong_kind' }]);
      }
      const bg = stepBackgroundIn(it);
      const content = parseOrThrow(
        () =>
          slideContentSchema.parse({
            blocks: blocksIn(it.blocks ?? [], idFor),
            // Laid out by its layout (version 11): its zones are its content.
            ...(zones ? { layout, zones: zonesIn(zones, idFor) } : {}),
            mediaId: bg.image ? idFor(bg.image) : null,
            gradient: bg.gradient ?? null,
            backgroundStyle: bg.style,
            imageMediaId: it.image ? idFor(it.image) : null,
            videoMediaId: it.video ? idFor(it.video) : null,
            mediaPosition: it.mediaPosition,
            mediaStyle: mediaStyleIn(it),
            videoLoop: it.videoLoop,
            videoSound: it.videoSound,
            audioMediaId: it.audio ? idFor(it.audio) : null,
            waveformSize: it.waveformSize,
            textTone: bg.textTone,
            textOutline: it.textOutline,
            displayDelayS: it.displayDelayS,
          }),
        index,
      );
      pending.push({ content, layout: zones ? null : layout });
      return;
    }
    // An answer's media is a picture.
    if ((it.options ?? []).some((o) => o.media && kindFor(o.media) !== 'image')) {
      throw new BundleContentError(index, [{ field: 'options', code: 'media.wrong_kind' }]);
    }
    const bg = stepBackgroundIn(it);
    const q = parseOrThrow(
      () =>
        questionContentSchema.parse({
          type: it.type,
          prompt: mdIn(it.prompt, idFor),
          answerExplanation: it.answerExplanation ? mdIn(it.answerExplanation, idFor) : null,
          media: questionMediaIn(bundle, it, idFor, kindFor),
          backgroundMediaId: bg.image ? idFor(bg.image) : null,
          backgroundGradient: bg.gradient ?? null,
          backgroundStyle: bg.style,
          textTone: bg.textTone,
          textOutline: it.textOutline,
          timeLimitS: it.timeLimitS,
          revealDelayS: it.revealDelayS,
          waveformSize: it.waveformSize,
          mediaPosition: it.mediaPosition,
          mediaStyle: mediaStyleIn(it),
          hint: it.hint
            ? {
                text: it.hint.text,
                afterS: it.hint.afterS,
                penaltyPct: it.hint.penaltyPct,
                imageMediaId: it.hint.image ? idFor(it.hint.image) : null,
                videoMediaId: it.hint.video ? idFor(it.hint.video) : null,
                audioMediaId: it.hint.audio ? idFor(it.hint.audio) : null,
              }
            : null,
          fifty: it.fifty ?? null,
          timerAfterMedia: it.timerAfterMedia,
          pointsMode: it.pointsMode,
          scoring: it.scoring,
          numericValue: it.numericValue,
          numericTolerance: it.numericTolerance,
          multiSelect: it.multiSelect,
          options: (it.options ?? []).map((o) => ({
            text: o.text ? mdIn(o.text, idFor) : undefined,
            mediaId: o.media ? idFor(o.media) : undefined,
            alt: o.alt,
            color: o.color,
            shape: o.shape,
            isCorrect: o.isCorrect,
            correctOrderIndex: o.correctOrderIndex,
            fields: fieldsIn(it.type, 'option', o.fields, idFor),
            struck: !!o.struck,
          })),
          acceptedAnswers: (it.acceptedAnswers ?? []).map((text) => ({ text })),
          fields: fieldsIn(it.type, 'question', it.fields, idFor),
        }),
      index,
    );
    pending.forEach((slide, orderIndex) =>
      slides.push(placed(slide, questions.length, orderIndex)),
    );
    pending = [];
    questions.push(q);
    questionLayouts.push(layout);
  });
  pending.forEach((slide, orderIndex) => slides.push(placed(slide, null, orderIndex)));
  const { quiz } = bundle;
  return {
    title: quiz.title,
    description: quiz.description ? mdIn(quiz.description, idFor) : null,
    language: quiz.language ? readLanguage(quiz.language) : instanceLanguage(),
    feedbackEnabled: quiz.feedbackEnabled ?? true,
    mediaTailS: quiz.mediaTailS ?? MEDIA_TAIL_DEFAULT_S,
    coverMediaId: quiz.cover ? idFor(quiz.cover) : null,
    slug: quiz.slug ?? slugOf({ slug: null, title: quiz.title }),
    namespace: quiz.namespace ?? null,
    revision: quiz.revision ?? 0,
    domain: quiz.domain ?? null,
    audience: audienceOf(quiz.audience),
    difficulty: difficultyOf(quiz.difficulty),
    tags: quiz.tags ?? [],
    license: quiz.license ?? null,
    questions,
    ...(questionLayouts.some(Boolean) ? { questionLayouts } : {}),
    slides,
  };
}
