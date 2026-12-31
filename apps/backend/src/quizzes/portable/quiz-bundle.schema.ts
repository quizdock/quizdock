import {
  AUDIO_TARGETS,
  OPTION_ALT_MAX,
  MEDIA_POSITIONS,
  EDGE_FOCI,
  MEDIA_FOCI,
  mediaStyleSchema,
  HINT_TEXT_MAX,
  WAVEFORM_SIZES,
  audioPeaksSchema,
  loudnessSchema,
  peakDbfsSchema,
  QUIZ_MAX_TAGS,
  SLUG_MAX_LENGTH,
  TAG_MAX_LENGTH,
  TAG_RE,
  THEME_NAME_MAX,
  backgroundStyleSchema,
  capabilitiesOf,
  THEME_FONTS,
  themeOverridesSchema,
  typographySchema,
} from '@quiz-dock/contracts';
import { z } from 'zod';
import { gradientSchema } from '../../common/background.schema';
import { QUESTION_TYPES } from '../../questions/dto/question-content.schema';
import { QUIZ_DESCRIPTION_MAX } from '../dto/create-quiz.dto';

/**
 * Portable quiz bundle (#19): `quiz.json` next to a `media/` folder, shipped as
 * a zip and shared as-is in the Quiz Store. Author-level format — no ids, no
 * owner, no statistics — with media referenced by relative path and the items
 * listed in sequence order (slides and questions interleaved).
 *
 * Structural validation only: once the media are uploaded, each item goes
 * through the API content schemas (`questionContentSchema`, `slideContentSchema`)
 * which carry the per-type rules.
 */
export const BUNDLE_FORMAT = 'quizdock/quiz';
/**
 * Schema version of the manifest. A bundle written before this field existed
 * reads as version 0 (same layout, every Store field absent); the importer
 * accepts anything up to the current version and fills the defaults.
 * Version 4: a question's waveform may be `hidden`.
 * Version 5: slides carry media (#125) — Video and Sound blocks, a video background.
 * Version 6: image choice — answers that are pictures, each with its `alt`.
 * Version 7: a question's picture or video may sit above or beside its text (`mediaPosition`).
 * Version 8: the quiz's theme (`theme`), and a step's background laid by its style (`background`).
 * Version 9: a question's picture or video may sit behind its text, or alone in its place
 * (`mediaPosition` `behind`, `alone`), and be framed and revealed (`mediaStyle`); a question's
 * hint (`hint`).
 * Version 10: a question's 50:50 (`fifty`), striking the answers marked `struck`.
 * Version 11: the quiz as its steps (`steps` in place of `items`, `step-bundle.schema.ts`).
 * Version 12: matching — options in pairs — and the fields an interaction alone has (`fields`), on
 * an option (a pair's other side) or a question; in either form.
 */
export const BUNDLE_VERSION = 12;
/** The version of a quiz written as its steps, before those of version 12. */
export const STEPS_BUNDLE_VERSION = 11;
/** The last version written as questions and slides (`items`) alone. */
export const ITEMS_BUNDLE_VERSION = 10;

/** Whether a slide item uses what version 5 brought: a video, a sound (#125). */
function slideUsesMedia(it: SlideBundleItem): boolean {
  return Boolean(it.video || it.audio);
}

/** Whether a type has fields of its own (`fields`), which version 12 brought. */
export const holdsOwnFields = (type: string) => capabilitiesOf(type).own.length > 0;

/**
 * The lowest version a bundle needs: an export stamps it rather than the latest,
 * so an instance whose importer stops at an older version still takes a quiz
 * that uses nothing newer.
 */
export function bundleVersionOf(items: QuizBundle['items'], theme?: QuizBundle['theme']): number {
  if (items.some((it) => it.kind === 'question' && holdsOwnFields(it.type))) return 12;
  if (items.some((it) => it.kind === 'question' && !!it.fifty)) return 10;
  if (
    items.some(
      (it) =>
        it.kind === 'question' &&
        (it.mediaPosition === 'behind' ||
          it.mediaPosition === 'alone' ||
          !!it.mediaStyle ||
          !!it.hint),
    ) ||
    items.some((it) => it.kind === 'slide' && (!!it.image || !!it.mediaPosition || !!it.mediaStyle))
  )
    return 9;
  if (theme || items.some((it) => it.background)) return 8;
  if (
    items.some((it) => it.kind === 'question' && it.mediaPosition && it.mediaPosition !== 'bottom')
  )
    return 7;
  if (items.some((it) => it.kind === 'question' && it.type === 'image_choice')) return 6;
  if (items.some((it) => it.kind === 'slide' && slideUsesMedia(it))) return 5;
  const hides = items.some((it) => it.kind === 'question' && it.waveformSize === 'hidden');
  return hides ? 4 : 3;
}

/** What a bundle says about one media file (all optional: an image carries at most its alt). */
export const bundleMediaMetaSchema = z.object({
  alt: z.string().max(300).nullable().optional(),
  /** Author, licence, source (#53): the attribution a licence asks for travels with the file. */
  credit: z.string().max(300).nullable().optional(),
  /** The name the author knew the file by, for their library. */
  name: z.string().max(200).nullable().optional(),
  durationMs: z.number().int().positive().optional(),
  peaks: audioPeaksSchema.optional(),
  origin: z.enum(['upload', 'recording']).optional(),
  loudnessLufs: loudnessSchema.optional(),
  peakDbfs: peakDbfsSchema.optional(),
});
export type BundleMediaMeta = z.infer<typeof bundleMediaMetaSchema>;

/** A media path inside the bundle: flat, under `media/`, no traversal. */
export const mediaPathSchema = z.string().regex(/^media\/[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/);

/** Kebab-case identifier: the quiz `slug`, and each tag. */
export const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const slugSchema = z.string().regex(SLUG_RE).max(SLUG_MAX_LENGTH);
export const tagSchema = z.string().regex(TAG_RE).max(TAG_MAX_LENGTH);
export const MAX_TAGS = QUIZ_MAX_TAGS;

/**
 * UTC timestamp whose seconds may be left out (`2026-10-31T10:00Z`). Zod 4.6 made
 * them required after a `Z`, as RFC 3339 does; the published bundle format has
 * always accepted them missing, so its pattern stays the one Zod 4.4 wrote.
 */
const BUNDLE_DATETIME_RE =
  /^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))T(?:(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z))$/;

/**
 * Quiz Store metadata (#20): the fields a future catalogue needs and that would
 * be costly to retrofit. `slug` is the only identity that travels — never an
 * internal id. `namespace` is reserved for a Store submission (`<username>/<slug>`)
 * and stays null on a local export.
 */
const storeBundleFields = {
  slug: slugSchema.optional(),
  namespace: z.string().min(1).max(120).nullable().optional(),
  /** Content revision, bumped by every export (an integer, not semver). */
  revision: z.number().int().min(0).optional(),
  /** ISO 8601, UTC. */
  updatedAt: z.stringFormat('date-time', BUNDLE_DATETIME_RE).optional(),
  /** What it is about: a code of `QUIZ_DOMAINS`. Another value is read, kept, and shown as `other`. */
  domain: z.string().trim().min(1).max(50).nullable().optional(),
  /**
   * Whom it is for (`QUIZ_AUDIENCES`) and how hard it is (`QUIZ_DIFFICULTIES`): added without a
   * new version, a reader ignoring a quiz field it does not know. Another value says nothing.
   */
  audience: z.string().trim().min(1).max(50).nullable().optional(),
  difficulty: z.string().trim().min(1).max(50).nullable().optional(),
  tags: z.array(tagSchema).max(MAX_TAGS).optional(),
  /** SPDX identifier. */
  license: z
    .string()
    .regex(/^[A-Za-z0-9.+-]+$/)
    .max(64)
    .nullable()
    .optional(),
};

/**
 * A step's background as one object (version 8, docs/themes.md): its picture or gradient,
 * its text tone, and how it is laid. Takes the place of `backgroundImage`,
 * `backgroundGradient` and `textTone`, still read; absent, those are a cover.
 */
export const stepBackgroundBundleSchema = backgroundStyleSchema
  .omit({ focus: true })
  .extend({
    image: mediaPathSchema.optional(),
    gradient: gradientSchema.optional(),
    textTone: z.enum(['light', 'dark']).optional(),
  })
  .strict();

/**
 * Where a picture is cropped around, among the nine places: said beside its style, which an
 * older reader takes whole or not at all. It ignores these two, and crops the background at
 * its centre, the picture at the nearest of the five places it knows (`mediaStyle.focus`).
 */
export const focusBundleFields = {
  mediaFocus: z.enum(MEDIA_FOCI).optional(),
  backgroundFocus: z.enum(MEDIA_FOCI).optional(),
};

/** A picture's style as every reader takes it: its crop among the five first places. */
const mediaStyleBundleSchema = mediaStyleSchema.extend({ focus: z.enum(EDGE_FOCI).optional() });

const backgroundBundleFields = {
  backgroundImage: mediaPathSchema.nullable().optional(),
  backgroundGradient: gradientSchema.nullable().optional(),
  textTone: z.enum(['light', 'dark']).optional(),
  textOutline: z.boolean().optional(),
  /** Version 8. */
  background: stepBackgroundBundleSchema.optional(),
  ...focusBundleFields,
};

/**
 * The quiz's theme (version 8, docs/themes.md): a shipped one by its key, or a whole
 * theme — its parent and what it overrides, its files in `media/`. The same object is
 * the `theme` of a theme bundle (`quizdock/theme`). An unknown key reads as the
 * importing instance's default; the accessibility is recomputed, never trusted.
 */
export const themeBlockSchema = z.union([
  z.object({ builtin: z.string().min(1).max(40) }).strict(),
  z
    .object({
      slug: slugSchema.optional(),
      name: z.string().trim().min(1).max(THEME_NAME_MAX),
      revision: z.number().int().min(0).optional(),
      license: z
        .string()
        .regex(/^[A-Za-z0-9.+-]+$/)
        .max(64)
        .nullable()
        .optional(),
      parent: z.string().min(1).max(40),
      // Its typography travels beside the theme (`themeTypography`): a release that does
      // not know it refuses an unknown key in here, and ignores it there.
      overrides: themeOverridesSchema(mediaPathSchema).omit({ typography: true }),
      accessibility: z.unknown().optional(),
    })
    .strict(),
]);
export type ThemeBlock = z.infer<typeof themeBlockSchema>;

/**
 * What a theme sets of its text, beside its block: the settings of its font, and the font
 * itself when an earlier release would not know its name.
 */
export const themeTypographySchema = typographySchema
  .partial()
  .extend({ font: z.enum(THEME_FONTS).optional() });
export type ThemeTypography = z.infer<typeof themeTypographySchema>;

/** An interaction's own fields, by name; the question's type says which it takes. */
export const fieldValuesBundleSchema = z.record(z.string(), z.union([z.string(), z.number()]));

export const optionBundleSchema = z.object({
  text: z.string().optional(),
  media: mediaPathSchema.optional(),
  /** Alternative text of the option's picture, in the quiz's language (version 6). */
  alt: z.string().max(OPTION_ALT_MAX).optional(),
  color: z.string(),
  shape: z.string(),
  isCorrect: z.boolean().optional(),
  correctOrderIndex: z.number().int().optional(),
  /** What its question's interaction alone has of an option (version 12): `match`, the other side of a matching pair. */
  fields: fieldValuesBundleSchema.optional(),
  /** Struck by the question's 50:50 (version 10); absent = no. */
  struck: z.boolean().optional(),
});

export const questionBundleSchema = z.object({
  kind: z.literal('question'),
  type: z.enum(QUESTION_TYPES),
  prompt: z.string(),
  /** The visual slot: an image, or an MP4 video (version 3). */
  media: mediaPathSchema.optional(),
  /** The audio slot: an MP3 or an M4A, never alongside a video (version 3). */
  audio: mediaPathSchema.optional(),
  answerExplanation: z.string().nullable().optional(),
  ...backgroundBundleFields,
  timeLimitS: z.number().int().optional(),
  revealDelayS: z.number().int().nullable().optional(),
  /** Read and ignored: who hears is the room's setting now (SPECIFICATIONS-MEDIA §11). */
  audioTarget: z.enum(AUDIO_TARGETS).optional(),
  /** How thick its waveform is drawn (version 3); absent = M. */
  waveformSize: z.enum(WAVEFORM_SIZES).optional(),
  /** Where its picture or video sits against its text (version 7); absent = below it. */
  mediaPosition: z.enum(MEDIA_POSITIONS).optional(),
  /** How its picture or video is framed and revealed (version 9); absent = as its file is. */
  mediaStyle: mediaStyleBundleSchema.optional(),
  /** Its hint (version 9): a text, a picture or a video, a sound; its start after the answers open, its penalty. */
  hint: z
    .object({
      text: z.string().max(HINT_TEXT_MAX).default(''),
      image: mediaPathSchema.optional(),
      /** A video in the picture's place, with its own sound. */
      video: mediaPathSchema.optional(),
      /** A sound, alone or with a text or a picture. */
      audio: mediaPathSchema.optional(),
      afterS: z.number().int().min(0).max(240),
      penaltyPct: z.number().int().min(0).max(100),
    })
    .optional(),
  /** Its 50:50 (version 10): its start after the answers open, its penalty; it strikes the options marked `struck`. */
  fifty: z
    .object({
      afterS: z.number().int().min(0).max(240),
      penaltyPct: z.number().int().min(0).max(100),
    })
    .optional(),
  /** The timer starts when the media ends (version 3); absent = with the question. */
  timerAfterMedia: z.boolean().optional(),
  pointsMode: z.enum(['standard', 'double', 'none', 'fixed']).optional(),
  scoring: z.enum(['standard', 'closest', 'partial', 'lenient']).optional(),
  numericValue: z.number().optional(),
  numericTolerance: z.number().optional(),
  /** image_choice: several pictures may be right (version 6); absent = one. */
  multiSelect: z.boolean().optional(),
  options: z.array(optionBundleSchema).optional(),
  acceptedAnswers: z.array(z.string()).optional(),
  /** What its interaction alone has of a question (version 12). */
  fields: fieldValuesBundleSchema.optional(),
});

/** Slide blocks are validated by `slideContentSchema` after media resolution; here only the media paths matter. */
export const slideBundleSchema = z.object({
  kind: z.literal('slide'),
  blocks: z.array(z.unknown()).optional(),
  ...backgroundBundleFields,
  /** Its picture (version 9), placed by `mediaPosition`; never with a `video`. */
  image: mediaPathSchema.optional(),
  /** An MP4 (version 5), behind its content unless `mediaPosition` says otherwise. */
  video: mediaPathSchema.optional(),
  /** Where its picture or video sits against its blocks (version 9); absent = behind. */
  mediaPosition: z.enum(MEDIA_POSITIONS).optional(),
  /** How its picture or video is framed (version 9). */
  mediaStyle: mediaStyleBundleSchema.optional(),
  /** The video loops (version 5); absent = yes. */
  videoLoop: z.boolean().optional(),
  /** The video plays its own sound (version 5); absent = yes. Then no `audio`. */
  videoSound: z.boolean().optional(),
  /** The slide's sound (version 5). */
  audio: mediaPathSchema.optional(),
  /** How thick its waveform is drawn (version 5); absent = hidden. */
  waveformSize: z.enum(WAVEFORM_SIZES).optional(),
  /** Read and ignored: who hears is the room's setting now (SPECIFICATIONS-MEDIA §11). */
  audioTarget: z.enum(AUDIO_TARGETS).optional(),
  displayDelayS: z.number().int().nullable().optional(),
});

export const quizBundleSchema = z.object({
  format: z.literal(BUNDLE_FORMAT),
  version: z
    .union([z.number().int().min(0).max(ITEMS_BUNDLE_VERSION), z.literal(BUNDLE_VERSION)])
    .optional(),
  quiz: z.object({
    // Not blank: written as a pattern so the published JSON Schema says it too.
    title: z.string().trim().regex(/\S/).max(200),
    description: z.string().max(QUIZ_DESCRIPTION_MAX).nullable().optional(),
    /** BCP 47 tag — a dedicated field, never a tag. */
    language: z.string().min(2).max(10).optional(),
    feedbackEnabled: z.boolean().optional(),
    /** Pause after a question's media before its time can run out (s, version 3). */
    mediaTailS: z.number().int().min(0).max(30).optional(),
    /** Read and ignored: the playback level is the room's setting now (MEDIA §11). */
    loudnessTargetLufs: z.union([z.literal(-14), z.literal(-16), z.literal(-23)]).optional(),
    /** Read and ignored: who hears is the room's setting now (MEDIA §11). */
    audioTarget: z.enum(AUDIO_TARGETS).optional(),
    cover: mediaPathSchema.nullable().optional(),
    ...storeBundleFields,
  }),
  /**
   * What each media file carries beyond its bytes, keyed by the same path the
   * items reference: its alternative text (#43, version 2); for a sound or a
   * video, what the editor measured on it (version 3) — a sound cannot be
   * imported without its duration and waveform, the players draw them. Absent
   * in a version 1 bundle, and an image may have no entry at all.
   */
  media: z.record(mediaPathSchema, bundleMediaMetaSchema).optional(),
  /** Version 8; absent: the importing instance's default theme. */
  theme: themeBlockSchema.optional(),
  themeTypography: themeTypographySchema.optional(),
  items: z.array(z.discriminatedUnion('kind', [questionBundleSchema, slideBundleSchema])).max(500),
});

export type QuizBundle = z.infer<typeof quizBundleSchema>;
export type QuestionBundleItem = z.infer<typeof questionBundleSchema>;
export type SlideBundleItem = z.infer<typeof slideBundleSchema>;

export type StepBackgroundBundle = z.infer<typeof stepBackgroundBundleSchema>;
