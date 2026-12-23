import type { MediaAsset, Prisma, Quiz } from '@prisma/client';
import type {
  LiveQuestionMedia,
  OptionColor,
  OptionShape,
  PointsMode,
  PublicOption,
  QuestionScoring,
  QuestionStartPayload,
  QuestionType,
  BackgroundStyle,
  SlideBackground,
} from '@quiz-dock/contracts';
import {
  mediaStyleSchema,
  fiftyStruck,
  questionFiftySchema,
  questionHintSchema,
  type AudioTarget,
  LOUDNESS_TARGET_LUFS,
  effectiveTimeLimitS,
  fillSlideBlocks,
  fillVariables,
  quizVariables,
  mediaDurationMs,
  playbackGainDb,
  slideHasPlayback,
  slideSoundMedia,
  slideMediaHoldMs,
  SETTINGS,
} from '@quiz-dock/contracts';
import { liveMediaOf } from '../questions/question-media';
import { MEDIA_LEAD_MS } from './game.keys';
import { settings } from '../admin/settings/settings.service';
import { basePointsFor } from './scoring';
import { choiceId } from '../qti/preset-item';
import { qtiRuntime } from '../qti/qti-runtime';
import { liveOf, withLive } from './live-question';
import { SNAPSHOT_VERSION } from './snapshot-version';
import type {
  QuizSnapshot,
  SnapshotFifty,
  SnapshotHint,
  SnapshotQuestion,
  SnapshotSlide,
} from './game.types';
import type {
  SlideBlock,
  SlideGradient,
  SlideLeafBlock,
  SlideShowPayload,
  SlideTextTone,
} from '@quiz-dock/contracts';
import { mediaUrl } from '../media/media.config';
import { type QuestionView, quizSteps, type SlideView } from '../steps/step-rows';

/** Whether media hold a sound or a video — what a device is waited for (an image is not). */
export function hasSoundOrVideo(media: LiveQuestionMedia | null | undefined): boolean {
  return !!media?.audio || media?.visual?.kind === 'video';
}

/** Whether a question plays a sound: an MP3, or a video's own track. */
export function questionHasSound(q: SnapshotQuestion): boolean {
  return hasSoundOrVideo(q.media);
}

/** Whether a slide plays a sound: its own, or its video's (#125). */
export function slideHasSound(slide: SnapshotSlide): boolean {
  return slideSoundMedia(slide) !== null;
}

/** Whether a question's hint plays a sound: its own, or its video's (SPECIFICATIONS-HINTS). */
function hintHasSound(q: SnapshotQuestion): boolean {
  return !!q.hint?.audio || !!q.hint?.video;
}

/**
 * Whether any question, hint or slide plays a sound or a video: the screens ask for
 * sound, players pick a presence. A hint counts: its sound alone needs the projection's
 * unlocking click as much as a question's.
 */
export function snapshotHasSound(snapshot: QuizSnapshot): boolean {
  return (
    snapshot.questions.some((q) => questionHasSound(q) || hintHasSound(q)) ||
    snapshot.slides.some(slideHasPlayback)
  );
}

/** What a snapshot is built from: the quiz, its questions and slides, its owner's name (slides may say `{author}`). */
export type QuizWithContent = Quiz & {
  questions: QuestionView[];
  slides: SlideView[];
  owner: { displayName: string } | null;
};

/**
 * A quiz with everything its snapshot is built from: its steps read as its questions
 * and slides (SPECIFICATIONS-STEP-MODEL §7), its owner's name. Null when none matches.
 */
export async function loadQuizWithContent(
  db: Pick<Prisma.TransactionClient, 'quiz' | 'step'>,
  where: Prisma.QuizWhereInput,
): Promise<QuizWithContent | null> {
  const quiz = await db.quiz.findFirst({
    where,
    include: { owner: { select: { displayName: true } } },
  });
  return quiz ? { ...quiz, ...(await quizSteps(db, quiz.id)) } : null;
}

/**
 * An option's picture. `alt` travels with it (#43): the screens have no other
 * description. The option's own, in the quiz's language, before the asset's.
 */
const optionImageOf = (
  m: { url: string; kind: string; alt?: string | null } | null,
  optionAlt: string | null = null,
) =>
  m?.kind === 'image'
    ? { url: m.url, kind: 'image' as const, alt: optionAlt || m.alt || null }
    : null;

/** Reading window before the answers open (configurable, like the engine reads it). */
const readDelayMs = () => settings.get(SETTINGS.GAME_READ_DELAY_MS);

/**
 * Construit le snapshot serveur figé d'un quiz (SPECIFICATIONS §8). Fonction pure :
 * résout les points de base depuis `pointsMode`, embarque les bonnes réponses
 * (secret serveur) et les réponses texte normalisées. La boucle live ne touche
 * plus la base après cet appel.
 */
export function buildSnapshot(
  quiz: QuizWithContent,
  /** The media its hints hold, by id (they live in the hints, not in a relation). */
  hintMedia: Map<string, MediaAsset> = new Map(),
  /** The room's loudness target (SPECIFICATIONS-MEDIA §11). */
  targetLufs: number = LOUDNESS_TARGET_LUFS,
): QuizSnapshot {
  // A prompt naming the quiz (`{title}`, `{questions}`…) reads its current values;
  // the room's are filled by each screen.
  const variables = quizVariables(slideQuizFields(quiz));
  return {
    version: SNAPSHOT_VERSION,
    quizId: quiz.id,
    title: quiz.title,
    description: quiz.description,
    language: quiz.language,
    feedbackEnabled: quiz.feedbackEnabled,
    questions: quiz.questions.map((q): SnapshotQuestion => {
      const media = liveMediaOf(q, targetLufs);
      const durationMs = mediaDurationMs(media);
      // Listen first applies only when the media's length is known (else: the usual timing).
      const listensFirst = q.timerAfterMedia && durationMs !== null;
      return withLive({
        id: q.id,
        orderIndex: q.orderIndex,
        type: q.type as QuestionType,
        prompt: fillVariables(q.prompt, variables),
        media,
        answerExplanation: q.answerExplanation ?? null,
        background: backdropOf(q.backgroundMedia, q.backgroundGradient, q.backgroundStyle),
        textTone: q.textTone as SlideTextTone,
        textOutline: q.textOutline,
        // Stretched when the media would still be playing (quiz-wide pause after it):
        // the timer, the display and the speed weighting all read this one value.
        // Listen first: the timer only starts once the media has played, nothing to stretch.
        timeLimitS: listensFirst
          ? q.timeLimitS
          : effectiveTimeLimitS(
              q.timeLimitS,
              durationMs,
              quiz.mediaTailS,
              // The media starts MEDIA_LEAD_MS after the question: that much less of it
              // plays during the reading.
              readDelayMs() - MEDIA_LEAD_MS,
            ),
        timerAfterMedia: listensFirst,
        ...hintOf(q.hint, hintMedia, targetLufs, quiz.mediaTailS),
        ...fiftyOf(q.fifty, q.options),
        revealDelayS: q.revealDelayS ?? null,
        basePoints: basePointsFor(q.pointsMode as PointsMode),
        pointsMode: q.pointsMode as PointsMode,
        scoring: q.scoring as QuestionScoring,
        numericValue: q.numericValue === null ? null : Number(q.numericValue),
        numericTolerance: q.numericTolerance === null ? null : Number(q.numericTolerance),
        acceptedAnswersNormalized: q.acceptedAnswers.map((a) => a.normalized),
        ...(q.multiSelect ? { multiSelect: true } : {}),
        ...gradedItemOf(q),
        // By the names their item gives them: the answers, the reveal and the archive say the same.
        options: q.options.map((o) => ({
          id: choiceId(o.id),
          text: o.text,
          color: o.color as OptionColor,
          shape: o.shape as OptionShape,
          media: optionImageOf(o.media, o.alt),
          isCorrect: o.isCorrect,
          correctOrderIndex: o.correctOrderIndex,
        })),
      });
    }),
    slides: buildSnapshotSlides(quiz, targetLufs),
  };
}

/**
 * A question's stored item, frozen to grade its answers on. One the engine would refuse
 * (a quiz made ready before a rule it breaks) is left out: the game writes one it takes.
 */
function gradedItemOf(q: QuestionView): { item?: string } {
  return q.item && qtiRuntime.validate(q.item).ok ? { item: q.item } : {};
}

/**
 * Slides (#7) resolved onto question indexes: anchored before the question they
 * reference, or after the last one when unanchored. Sorted by (anchor, orderIndex).
 */
function buildSnapshotSlides(quiz: QuizWithContent, targetLufs: number): SnapshotSlide[] {
  const indexById = new Map(quiz.questions.map((q, i) => [q.id, i]));
  return orderSlides(quiz.slides, indexById, quiz.questions.length).map(({ slide, anchor }) =>
    snapshotSlide(slide, anchor, targetLufs, quiz.mediaTailS, slideQuizFields(quiz)),
  );
}

/** Slides anchored on question indexes (the end when unanchored), sorted by (anchor, order). */
function orderSlides(
  slides: QuizWithContent['slides'],
  indexById: Map<string, number>,
  end: number,
) {
  return slides
    .map((slide) => ({
      slide,
      anchor:
        slide.beforeQuestionId === null ? end : (indexById.get(slide.beforeQuestionId) ?? end),
    }))
    .sort((a, b) => a.anchor - b.anchor || a.slide.orderIndex - b.slide.orderIndex);
}

function snapshotSlide(
  slide: QuizWithContent['slides'][number],
  anchor: number,
  targetLufs: number = LOUDNESS_TARGET_LUFS,
  mediaTailS = 0,
  /** The quiz whose fields the slide's text may name (`{title}`, `{questions}`…). */
  quiz: SlideQuizFields = { title: '' },
): SnapshotSlide {
  const gain = (m: MediaAsset) => playbackGainDb(m.loudnessLufs, m.peakDbfs, targetLufs);
  // Media (#125): a video of the right kind, and a sound only beside a muted one.
  const v = slide.videoMedia?.kind === 'video' ? slide.videoMedia : null;
  const a =
    slide.audioMedia?.kind === 'audio' && !(v && slide.videoSound) ? slide.audioMedia : null;
  const video = v
    ? {
        url: v.url,
        loop: slide.videoLoop,
        sound: slide.videoSound,
        gainDb: gain(v),
        ...(v.durationMs ? { durationMs: v.durationMs } : {}),
      }
    : null;
  const audio = a
    ? {
        url: a.url,
        durationMs: a.durationMs ?? 0,
        peaks: a.peaks,
        gainDb: gain(a),
        size: slide.waveformSize,
      }
    : null;
  // Its picture (never beside a video), where its visual sits, and how it is framed.
  const img = !v && slide.imageMedia?.kind === 'image' ? slide.imageMedia : null;
  const style = mediaStyleSchema.safeParse(slide.mediaStyle ?? {});
  // Framed, never revealed: a slide has no answers to open.
  const framing = { ...(style.success ? style.data : {}) };
  delete framing.revealS;
  return {
    id: slide.id,
    beforeQuestionIndex: anchor,
    ...(img ? { image: { url: img.url, alt: img.alt ?? null } } : {}),
    ...((img || v) && slide.mediaPosition !== 'behind' ? { position: slide.mediaPosition } : {}),
    ...((img || v) && Object.keys(framing).length > 0 ? { style: framing } : {}),
    blocks: resolveBlocks(slide.blocks as SlideBlock[], quiz),
    background: backdropOf(slide.media, slide.gradient, slide.backgroundStyle),
    video,
    audio,
    mediaHoldMs: slideMediaHoldMs({ video, audio }, mediaTailS),
    textTone: slide.textTone as SlideTextTone,
    textOutline: slide.textOutline,
    displayDelayS: slide.displayDelayS,
  };
}

/** A step's background: its picture or its gradient, laid as its style says (docs/themes.md). */
function backdropOf(
  media: { url: string } | null,
  gradient: unknown,
  style: unknown,
): SlideBackground | null {
  const color = (style as BackgroundStyle | null)?.color;
  const base = media
    ? { url: media.url }
    : gradient
      ? { gradient: gradient as SlideGradient }
      : color
        ? { color }
        : null;
  if (!base) return null;
  return style ? { ...base, style: style as BackgroundStyle } : base;
}

/** What a slide's or a prompt's variables read of the quiz (see `quizVariables`). */
type SlideQuizFields = Parameters<typeof quizVariables>[0];

/** The quiz's fields for its variables, from the rows the snapshot reads. */
function slideQuizFields(quiz: QuizWithContent): SlideQuizFields {
  return {
    title: quiz.title,
    description: quiz.description,
    questionCount: quiz.questions.length,
    author: quiz.owner?.displayName ?? null,
    tags: quiz.tags,
    license: quiz.license,
  };
}

/**
 * Image blocks get their served URL so the clients never build one from an id;
 * a text naming the quiz (`{title}`, `{description}`) gets the quiz's current ones.
 */
function resolveBlocks(blocks: SlideBlock[], quiz: SlideQuizFields): SlideBlock[] {
  const leaf = (b: SlideLeafBlock): SlideLeafBlock =>
    b.type === 'image' ? { ...b, url: mediaUrl(b.mediaId) } : b;
  const resolved = blocks.map((b) =>
    b.type === 'columns' ? { ...b, columns: b.columns.map((c) => c.map(leaf)) } : leaf(b),
  );
  return fillSlideBlocks(resolved, quizVariables(quiz));
}

/**
 * Public `slide:show` payload (#7): everything in a slide is meant to be shown.
 * With media (#125): who hears its sound, and when every device starts them.
 */
export function buildSlideShow(
  slide: SnapshotSlide,
  slideIndex: number,
  /** Which devices play the sound: the room's setting. */
  target?: AudioTarget,
  /** When the slide's media start (server ms epoch), 0 or absent when it plays none. */
  mediaStartAt?: number,
): SlideShowPayload {
  return {
    slideIndex,
    questionIndex: slide.beforeQuestionIndex,
    blocks: slide.blocks,
    background: slide.background,
    ...(slide.video ? { video: slide.video } : {}),
    ...(slide.image ? { image: slide.image } : {}),
    ...(slide.position && slide.position !== 'behind' ? { position: slide.position } : {}),
    ...(slide.style ? { style: slide.style } : {}),
    ...(slide.audio ? { audio: slide.audio } : {}),
    ...(target && slideHasSound(slide) ? { audioTarget: target } : {}),
    ...(mediaStartAt ? { mediaStartAt } : {}),
    textTone: slide.textTone,
    textOutline: slide.textOutline,
    displayDelayS: slide.displayDelayS,
  };
}

/**
 * Construit le payload public `question:start` (contrat §9) par **allowlist stricte**
 * (anti-triche §7) : on ne recopie QUE `{id,text,color,shape,media}` des options —
 * jamais `isCorrect`/`correctOrderIndex`, ni la cible numérique/réponses texte.
 * Le secret ne fuit pas par oubli de suppression : il n'est jamais ajouté.
 */
export function buildQuestionStart(
  question: SnapshotQuestion,
  questionIndex: number,
  startedAt: number,
  endsAt: number,
  /** Which devices play the sound: the room's setting. */
  target: AudioTarget,
  /** `startedAt − mediaStartAt`, null when the question plays nothing (see `GameMeta`). */
  mediaLeadMs: number | null,
): QuestionStartPayload {
  const hasOptions = question.options.length > 0;
  const options: PublicOption[] | undefined = hasOptions
    ? question.options.map((o) => ({
        id: o.id,
        text: o.text,
        color: o.color,
        shape: o.shape,
        media: o.media,
      }))
    : undefined;
  return {
    questionIndex,
    type: question.type,
    interaction: liveOf(question).interaction,
    prompt: question.prompt,
    media: question.media,
    ...(questionHasSound(question) ? { audioTarget: target } : {}),
    options,
    ...(question.multiSelect ? { multiSelect: true } : {}),
    timeLimitS: question.timeLimitS,
    basePoints: question.basePoints,
    scoring: question.scoring ?? 'standard',
    startedAt,
    endsAt,
    ...(mediaLeadMs !== null && startedAt > 0 ? { mediaStartAt: startedAt - mediaLeadMs } : {}),
    ...(question.timerAfterMedia ? { listenFirst: true } : {}),
    // When the hint comes and what it costs; its text waits for its reveal.
    ...(question.hint
      ? { hint: { afterS: question.hint.afterS, penaltyPct: question.hint.penaltyPct } }
      : {}),
    // So for the 50:50: the answers it strikes wait for it.
    ...(question.fifty
      ? { fifty: { afterS: question.fifty.afterS, penaltyPct: question.fifty.penaltyPct } }
      : {}),
    background: question.background,
    textTone: question.textTone,
    textOutline: question.textOutline,
  };
}

/**
 * Live refresh of the **form** of a running session: the substance of the
 * questions (list and order, type, prompt, media, options, right answers,
 * scoring, timing) stays frozen from the launch so statistics remain
 * consistent; what only affects the display follows the editor — backgrounds,
 * text contrast, answer explanation, reveal delay, who hears the sound — and the slides in full
 * (they carry no history). Questions are matched by id; a question deleted
 * meanwhile keeps its frozen version.
 */
export function refreshSnapshotForm(
  frozen: QuizSnapshot,
  current: QuizWithContent,
  /** The room's loudness target: the media of the steps to come follow it (MEDIA §11). */
  targetLufs: number = LOUDNESS_TARGET_LUFS,
  hintMedia: Map<string, MediaAsset> = new Map(),
): QuizSnapshot {
  const fresh = buildSnapshot(current, hintMedia, targetLufs);
  const gains = mediaGains(fresh);
  const freshById = new Map(fresh.questions.map((q) => [q.id, q]));
  const questions = frozen.questions.map((q): SnapshotQuestion => {
    const now = freshById.get(q.id);
    if (!now) return q;
    return {
      ...q,
      background: now.background,
      textTone: now.textTone,
      textOutline: now.textOutline,
      answerExplanation: now.answerExplanation,
      revealDelayS: now.revealDelayS,
      // Its media stay frozen; only their correction follows the room's target.
      media: withGains(q.media, gains),
      ...(q.hint ? { hint: withGains(q.hint, gains) } : {}),
    };
  });
  // Slides anchor on question ids in the editor; resolve them onto the frozen order.
  const indexById = new Map(frozen.questions.map((q, i) => [q.id, i]));
  const slides = orderSlides(current.slides, indexById, frozen.questions.length).map(
    ({ slide, anchor }) =>
      snapshotSlide(slide, anchor, targetLufs, current.mediaTailS, slideQuizFields(current)),
  );
  return {
    ...frozen,
    title: fresh.title,
    description: fresh.description,
    feedbackEnabled: fresh.feedbackEnabled,
    questions,
    slides,
  };
}

/**
 * A slide's name in the host's outline: its first heading, else the start of its
 * first text (Markdown marks removed), columns included; empty when it has neither.
 */
export function slideTitle(blocks: SlideBlock[]): string {
  const leaves = blocks.flatMap((b) => (b.type === 'columns' ? b.columns.flat() : [b]));
  const heading = leaves.find((b) => b.type === 'heading' && b.text.trim());
  if (heading && heading.type === 'heading') return heading.text.trim();
  const text = leaves.find((b) => b.type === 'text' && b.md.trim());
  if (text && text.type === 'text') {
    const plain = text.md
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/[*_`#>~]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    return plain.length > 80 ? `${plain.slice(0, 79)}…` : plain;
  }
  return '';
}

/**
 * A stored 50:50 as the game plays it: the options it strikes, by id. None when it strikes
 * nothing it may (a right answer, or every wrong one): then it is not played.
 */
function fiftyOf(
  stored: unknown,
  options: readonly { id: string; isCorrect: boolean; struck: boolean }[],
): { fifty?: SnapshotFifty } {
  const parsed = questionFiftySchema.safeParse(stored);
  const struck = parsed.success ? fiftyStruck(options) : null;
  if (!parsed.success || !struck) return {};
  return { fifty: { ...parsed.data, struck: struck.map((i) => choiceId(options[i].id)) } };
}

/** The ids of the media a stored hint holds: loaded with the quiz for its snapshot. */
export function hintMediaIds(stored: unknown): string[] {
  const parsed = questionHintSchema.safeParse(stored);
  if (!parsed.success) return [];
  const { imageMediaId, videoMediaId, audioMediaId } = parsed.data;
  return [imageMediaId, videoMediaId, audioMediaId].filter((id): id is string => !!id);
}

/**
 * A stored hint as the game plays it (SPECIFICATIONS-HINTS): its picture's address, its
 * video and sound as the screens play them, and how long its sound holds the question
 * (its length, then the quiz's pause). None when unreadable.
 */
function hintOf(
  stored: unknown,
  media: Map<string, MediaAsset>,
  targetLufs: number,
  tailS: number,
): { hint?: SnapshotHint } {
  const parsed = questionHintSchema.safeParse(stored);
  if (!parsed.success) return {};
  const h = parsed.data;
  const gain = (m: MediaAsset) => playbackGainDb(m.loudnessLufs, m.peakDbfs, targetLufs);
  const video = h.videoMediaId ? media.get(h.videoMediaId) : undefined;
  const audio = h.audioMediaId ? media.get(h.audioMediaId) : undefined;
  const v = video?.kind === 'video' ? video : null;
  const a = audio?.kind === 'audio' ? audio : null;
  const soundMs = (v ?? a)?.durationMs ?? null;
  return {
    hint: {
      ...h,
      ...(h.imageMediaId ? { imageUrl: mediaUrl(h.imageMediaId) } : {}),
      ...(v
        ? {
            video: {
              url: v.url,
              gainDb: gain(v),
              ...(v.durationMs ? { durationMs: v.durationMs } : {}),
            },
          }
        : {}),
      ...(a
        ? {
            audio: {
              url: a.url,
              durationMs: a.durationMs ?? 0,
              peaks: a.peaks,
              gainDb: gain(a),
              size: 'hidden' as const,
            },
          }
        : {}),
      ...(soundMs ? { holdMs: soundMs + tailS * 1000 } : {}),
    },
  };
}

/** Every media correction a snapshot holds, by URL (anything carrying `url` and `gainDb`). */
function mediaGains(snapshot: QuizSnapshot): Map<string, number> {
  const gains = new Map<string, number>();
  const walk = (o: unknown): void => {
    if (Array.isArray(o)) {
      for (const x of o) walk(x);
    } else if (o && typeof o === 'object') {
      const r = o as Record<string, unknown>;
      if (typeof r.url === 'string' && typeof r.gainDb === 'number') gains.set(r.url, r.gainDb);
      for (const v of Object.values(r)) walk(v);
    }
  };
  walk(snapshot.questions);
  return gains;
}

/** `value` with each media's correction taken from `gains` (by URL); the rest as it is. */
function withGains<T>(value: T, gains: Map<string, number>): T {
  if (Array.isArray(value)) return value.map((x: unknown) => withGains(x, gains)) as T;
  if (!value || typeof value !== 'object') return value;
  const r = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(r)) out[k] = withGains(v, gains);
  if (typeof r.url === 'string' && typeof r.gainDb === 'number' && gains.has(r.url)) {
    out.gainDb = gains.get(r.url);
  }
  return out as T;
}
