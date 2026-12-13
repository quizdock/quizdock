import { z } from 'zod';
import type { SlideBlock, SlideLeafBlock, SlideTextAlign, SlideTextSize } from '../index';
import type { MediaPosition } from '../question-media';
import { layouts, type SketchPart } from './layouts';

/**
 * A step's zones (SPECIFICATIONS-STEP-MODEL §5): what its layout's named places hold.
 * A slide that takes a layout stores it with its zones' content and nothing else about
 * placement; its drawing is the blocks that layout lays out (`layoutBlocks`), so every
 * screen draws it as it draws a slide written with blocks.
 */

/** The limits of the blocks the zones are drawn by: a heading, a text. */
const headingZone = z.string().trim().max(200);
const textZone = z.string().trim().max(5000);

export const stepZonesSchema = z
  .object({
    /** The main heading. */
    title: headingZone.optional(),
    /** The second heading: under the title, or over it (a section's). */
    subtitle: headingZone.optional(),
    /** The text, Markdown. */
    text: textZone.optional(),
    /** A second text, under the first: a quote's source. */
    source: textZone.optional(),
    /** Each column's heading and text, left to right. */
    columns: z
      .array(z.object({ title: headingZone.optional(), text: textZone.optional() }).strict())
      .max(3)
      .optional(),
  })
  .strict();
export type StepZones = z.infer<typeof stepZonesSchema>;

/** A zone of the slide itself, and one of a column. */
export type ZoneName = 'title' | 'subtitle' | 'text' | 'source';
export type ColumnZoneName = 'title' | 'text';

/** What a layout has to fill: its own zones in their order, and those of each column. */
export interface LayoutSlots {
  zones: ZoneName[];
  columns: ColumnZoneName[][];
}

/** How a layout draws some of its zones, when not as a block's defaults. */
interface ZoneStyle {
  align?: SlideTextAlign;
  size?: SlideTextSize;
}
const STYLES: Record<string, Partial<Record<ZoneName | 'column', ZoneStyle>>> = {
  textMedia: { column: { align: 'left' } },
  mediaText: { column: { align: 'left' } },
  quote: { text: { size: 'large' }, source: { size: 'small', align: 'right' } },
};

/** The sketch of a layout a slide may store: one that arranges content. */
function arrangement(layout: string): SketchPart[] | null {
  const found = layouts.get(layout);
  return found && found.step === 'slide' && found.scope === 'empty' ? found.sketch : null;
}

/**
 * Whether a slide may store that layout: the ones that arrange its content. Those that
 * only place the media are the other axis, the step's media position.
 */
export function isSlideArrangement(layout: string): boolean {
  return arrangement(layout) !== null;
}

/** A part of a sketch, as the zone it stands for. */
type ColumnPart = { zone: ColumnZoneName; level?: 2 } | { media: true };
type Part = { zone: ZoneName; level?: 1 | 2 } | { media: true } | { columns: ColumnPart[][] };

/** A sketch walked in order: each part with the zone it stands for. */
function walk(sketch: SketchPart[]): Part[] {
  let texts = 0;
  return sketch.flatMap((part): Part[] => {
    if (part === 'h1') return [{ zone: 'title', level: 1 }];
    if (part === 'h2') return [{ zone: 'subtitle', level: 2 }];
    if (part === 'text') return [{ zone: texts++ === 0 ? 'text' : 'source' }];
    if (part === 'media') return [{ media: true }];
    if (typeof part === 'string') return [];
    return [
      {
        columns: part.columns.map((column) =>
          column.flatMap((p): ColumnPart[] => {
            if (p === 'h2') return [{ zone: 'title', level: 2 }];
            if (p === 'text') return [{ zone: 'text' }];
            if (p === 'media') return [{ media: true }];
            return [];
          }),
        ),
      },
    ];
  });
}

/** The zones a layout has, null for one a slide cannot store. */
export function layoutSlots(layout: string): LayoutSlots | null {
  const sketch = arrangement(layout);
  if (!sketch) return null;
  const slots: LayoutSlots = { zones: [], columns: [] };
  for (const part of walk(sketch)) {
    if ('zone' in part) slots.zones.push(part.zone);
    if ('columns' in part) {
      slots.columns = part.columns.map((column) =>
        column.flatMap((p) => ('zone' in p ? [p.zone] : [])),
      );
    }
  }
  return slots;
}

/**
 * Where a layout puts the media when it is applied: where its sketch says, below the
 * content when the media is among it, behind otherwise.
 */
export function layoutMediaPosition(layout: string): MediaPosition {
  const sketch = layouts.get(layout)?.sketch ?? [];
  const marker = sketch.find(
    (p): p is 'behind' | 'alone' | 'left' | 'right' =>
      p === 'behind' || p === 'alone' || p === 'left' || p === 'right',
  );
  if (marker) return marker;
  const among = sketch.some(
    (p) => p === 'media' || (typeof p !== 'string' && p.columns.some((c) => c.includes('media'))),
  );
  return among ? 'bottom' : 'behind';
}

/**
 * Why zones do not fit a layout (an error code), or null: a zone it has no place for,
 * more columns than it has.
 */
export function zonesRefusal(layout: string, zones: StepZones): string | null {
  const slots = layoutSlots(layout);
  if (!slots) return 'slide.layout_unknown';
  const own = (['title', 'subtitle', 'text', 'source'] as const).filter(
    (zone) => zones[zone] !== undefined,
  );
  if (own.some((zone) => !slots.zones.includes(zone))) return 'slide.zone_unknown';
  const columns = zones.columns ?? [];
  if (columns.length > slots.columns.length) return 'slide.zone_unknown';
  const misplaced = columns.some((column, i) =>
    (['title', 'text'] as const).some(
      (zone) => column[zone] !== undefined && !slots.columns[i].includes(zone),
    ),
  );
  return misplaced ? 'slide.zone_unknown' : null;
}

/**
 * The blocks a layout lays out, holding its zones' content: what a slide that stores
 * that layout is drawn by. An empty zone leaves no block, unless `placeholders` asks
 * for every one (the editor's, to be written in). Null for a layout a slide cannot
 * store. The ids are the zones' names: the same slide gives the same blocks.
 */
export function layoutBlocks(
  layout: string,
  zones: StepZones = {},
  options: { placeholders?: boolean } = {},
): SlideBlock[] | null {
  const sketch = arrangement(layout);
  if (!sketch) return null;
  const styles = STYLES[layout] ?? {};
  const leaf = (
    id: string,
    content: string | undefined,
    level: 1 | 2 | undefined,
    style: ZoneStyle = {},
  ): SlideLeafBlock[] => {
    const value = (content ?? '').trim();
    if (!value && !options.placeholders) return [];
    return level
      ? [
          {
            type: 'heading',
            id,
            text: value,
            level,
            ...(style.align ? { align: style.align } : {}),
          },
        ]
      : [
          {
            type: 'text',
            id,
            md: value,
            ...(style.size ? { size: style.size } : {}),
            ...(style.align ? { align: style.align } : {}),
          },
        ];
  };
  return walk(sketch).flatMap((part): SlideBlock[] => {
    if ('media' in part) return [{ type: 'media', id: 'z-media' }];
    if ('zone' in part) {
      return leaf(`z-${part.zone}`, zones[part.zone], part.level, styles[part.zone]);
    }
    const columns = part.columns.map((column, i) =>
      column.flatMap((p): SlideLeafBlock[] =>
        'media' in p
          ? [{ type: 'media', id: 'z-media' }]
          : leaf(`z-c${i}-${p.zone}`, zones.columns?.[i]?.[p.zone], p.level, styles.column),
      ),
    );
    // Columns holding nothing are not drawn.
    return columns.some((column) => column.length > 0)
      ? [{ type: 'columns', id: 'z-columns', columns }]
      : [];
  });
}
