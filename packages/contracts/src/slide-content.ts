import { z } from 'zod';
import { backgroundStyleSchema, gradientSchema } from './background';
import { MEDIA_POSITIONS, mediaStyleSchema, WAVEFORM_SIZES } from './question-media';
import { SLIDE_TWO_SOUNDS, SLIDE_TWO_VISUALS } from './slide-media';
import {
  isSlideArrangement,
  layoutBlocks,
  type StepZones,
  stepZonesSchema,
  zonesRefusal,
} from './steps/zones';

const blockId = z.string().min(1).max(64);

/** Leaf blocks (#7): what a slide is made of; `columns` lays them side by side. */
const leafBlockSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('heading'),
    id: blockId,
    text: z.string().trim().min(1).max(200),
    level: z.union([z.literal(1), z.literal(2)]).default(1),
    align: z.enum(['left', 'center', 'right']).optional(),
  }),
  z.object({
    type: z.literal('text'),
    id: blockId,
    /** Markdown, block profile (images inside are allowed too). */
    md: z.string().trim().min(1).max(5000),
    align: z.enum(['left', 'center', 'right']).optional(),
    size: z.enum(['small', 'medium', 'large']).optional(),
  }),
  z.object({
    type: z.literal('image'),
    id: blockId,
    mediaId: z.string().length(26),
    size: z.enum(['small', 'medium', 'large', 'full']).default('large'),
    align: z.enum(['left', 'center', 'right']).default('center'),
  }),
  // Where the slide's picture or video (its timeline's) sits among the blocks.
  z.object({ type: z.literal('media'), id: blockId }),
]);

const columnsBlockSchema = z.object({
  type: z.literal('columns'),
  id: blockId,
  columns: z.array(z.array(leafBlockSchema).max(10)).min(2).max(3),
  /** Width split for two columns (ignored for three). */
  ratio: z.enum(['1-1', '1-2', '2-1']).optional(),
});

export const slideBlockSchema = z.union([leafBlockSchema, columnsBlockSchema]);
export type SlideBlockInput = z.infer<typeof slideBlockSchema>;

/**
 * The structure of a slide's content (#7), required on every save: blocks, an
 * optional full-cover background with its text contrast, its media, and the
 * auto-mode display time. That it shows something is its completeness
 * (`slideIssues`): a draft may wait for it, publishing may not.
 */
export const slideContentSchema = z
  .object({
    blocks: z.array(slideBlockSchema).max(30).default([]),
    /**
     * Its layout and what its zones hold (SPECIFICATIONS-STEP-MODEL §5), in place of
     * blocks: it is then drawn by the blocks that layout lays out (`layoutBlocks`).
     */
    layout: z.string().min(1).max(80).nullable().optional(),
    zones: stepZonesSchema.nullable().optional(),
    mediaId: z.string().length(26).nullable().optional(),
    gradient: gradientSchema.nullable().optional(),
    /** How the background is laid (docs/themes.md); null: today's cover. */
    backgroundStyle: backgroundStyleSchema.nullable().optional(),
    // Media (#125, SPECIFICATIONS-STEP-EDITOR), set like a question's: a picture or a video,
    // placed against the blocks (behind them by default, as a slide's video always was) —
    // the video looped (else played once), with its sound (else muted) — and a sound.
    imageMediaId: z.string().length(26).nullable().optional(),
    videoMediaId: z.string().length(26).nullable().optional(),
    mediaPosition: z.enum(MEDIA_POSITIONS).default('behind'),
    mediaStyle: mediaStyleSchema.nullable().optional(),
    videoLoop: z.boolean().default(true),
    videoSound: z.boolean().default(true),
    audioMediaId: z.string().length(26).nullable().optional(),
    /** Hidden by default: the sound plays, the console alone draws it. */
    waveformSize: z.enum(WAVEFORM_SIZES).default('hidden'),
    textTone: z.enum(['light', 'dark']).default('light'),
    textOutline: z.boolean().default(true),
    // Auto-mode display time: null = engine default, 0 = manual override, else seconds.
    displayDelayS: z.number().int().min(0).max(600).nullable().optional(),
  })
  // A layout arranges the slide's content: one a slide may store, in place of blocks.
  .refine((d) => !d.layout || isSlideArrangement(d.layout), {
    message: 'slide.layout_unknown',
    path: ['layout'],
  })
  .refine((d) => !(d.layout && d.blocks.length > 0), {
    message: 'slide.layout_with_blocks',
    path: ['blocks'],
  })
  .refine((d) => !(d.zones && !d.layout), {
    message: 'slide.zones_without_layout',
    path: ['zones'],
  })
  .refine(
    (d) =>
      !(d.layout && d.zones && isSlideArrangement(d.layout) && zonesRefusal(d.layout, d.zones)),
    {
      message: 'slide.zone_unknown',
      path: ['zones'],
    },
  )
  .refine((d) => !(d.mediaId && d.gradient), {
    message: 'slide.background_conflict',
    path: ['gradient'],
  })
  // A picture or a video, not both, as a question's visual.
  .refine((d) => !(d.imageMediaId && d.videoMediaId), {
    message: SLIDE_TWO_VISUALS,
    path: ['imageMediaId'],
  })
  // One sound at a time: a video with its own excludes the sound, as a question's does.
  .refine((d) => !(d.videoMediaId && d.videoSound && d.audioMediaId), {
    message: SLIDE_TWO_SOUNDS,
    path: ['audioMediaId'],
  });

export type SlideContent = z.infer<typeof slideContentSchema>;

/**
 * The blocks a slide is drawn by: those its layout lays out, holding its zones, or the
 * ones it was written with.
 */
export function slideBlocksOf(s: {
  blocks: SlideBlockInput[];
  layout?: string | null;
  zones?: StepZones | null;
}): SlideBlockInput[] {
  const laid = s.layout ? layoutBlocks(s.layout, s.zones ?? {}) : null;
  return (laid as SlideBlockInput[] | null) ?? s.blocks;
}

/** What completeness reads of a slide: its payload, or a stored row. */
export interface SlideCompletenessInput {
  blocks: unknown[];
  /** Its layout and zones, when it takes one: its blocks are then theirs. */
  layout?: string | null;
  zones?: unknown;
  mediaId?: string | null;
  gradient?: unknown;
  imageMediaId?: string | null;
  videoMediaId?: string | null;
}

/** What a slide still needs to be played (UI system §1.5, level 3): to show something. */
export function slideIssues(
  s: SlideCompletenessInput,
): { code: string; path: (string | number)[] }[] {
  // Laid out by a layout: what its zones hold, the media's empty place apart.
  const laid = s.layout ? layoutBlocks(s.layout, (s.zones ?? {}) as never) : null;
  const written = laid
    ? laid.some((b) =>
        b.type === 'columns'
          ? b.columns.some((column) => column.some((leaf) => leaf.type !== 'media'))
          : b.type !== 'media',
      )
    : s.blocks.length > 0;
  const shows = written || !!s.mediaId || !!s.gradient || !!s.imageMediaId || !!s.videoMediaId;
  return shows ? [] : [{ code: 'slide.empty', path: ['blocks'] }];
}

/** A slide's media block, top level or in a column (SPECIFICATIONS-SLIDE-LAYOUTS). */
export function hasMediaBlock(blocks: readonly { type: string; columns?: unknown }[]): boolean {
  return blocks.some(
    (b) =>
      b.type === 'media' ||
      (b.type === 'columns' &&
        Array.isArray(b.columns) &&
        b.columns.some((c) => Array.isArray(c) && c.some((l) => l?.type === 'media'))),
  );
}
