import { describe, expect, it } from 'vitest';
import {
  isSlideArrangement,
  layoutBlocks,
  layoutMediaPosition,
  layoutSlots,
  SLIDE_LAYOUTS,
  slideBlockSchema,
  slideBlocksOf,
  slideContentSchema,
  slideIssues,
  stepZonesSchema,
  zonesRefusal,
  type SlideBlock,
} from '../src';

const ARRANGEMENTS = SLIDE_LAYOUTS.filter((l) => l.scope === 'empty').map((l) => l.id);
const PLACEMENTS = SLIDE_LAYOUTS.filter((l) => l.scope === 'any').map((l) => l.id);

/** Every zone a layout has, filled. */
const filled = (layout: string) => {
  const slots = layoutSlots(layout)!;
  return {
    ...Object.fromEntries(slots.zones.map((zone) => [zone, `The ${zone}`])),
    ...(slots.columns.length
      ? {
          columns: slots.columns.map((column, i) =>
            Object.fromEntries(column.map((zone) => [zone, `Column ${i + 1} ${zone}`])),
          ),
        }
      : {}),
  };
};
const kinds = (blocks: SlideBlock[] | null) =>
  (blocks ?? []).map((b) =>
    b.type === 'columns' ? b.columns.map((c) => c.map((l) => l.type)) : b.type,
  );

describe('a slide’s layout and its zones (SPECIFICATIONS-STEP-MODEL §5)', () => {
  it('a slide stores the layouts that arrange its content, not those that place the media', () => {
    expect(ARRANGEMENTS).toHaveLength(15);
    for (const layout of ARRANGEMENTS) expect(isSlideArrangement(layout)).toBe(true);
    for (const layout of PLACEMENTS) {
      expect(isSlideArrangement(layout)).toBe(false);
      expect(layoutSlots(layout)).toBeNull();
      expect(layoutBlocks(layout)).toBeNull();
    }
    expect(isSlideArrangement('question')).toBe(false);
    expect(isSlideArrangement('acme.hero')).toBe(false);
  });

  it('each layout says the zones it has', () => {
    expect(Object.fromEntries(ARRANGEMENTS.map((l) => [l, layoutSlots(l)]))).toEqual({
      title: { zones: ['title'], columns: [] },
      titleSubtitle: { zones: ['title', 'subtitle'], columns: [] },
      titleText: { zones: ['title', 'text'], columns: [] },
      titleTextMedia: { zones: ['title', 'text'], columns: [] },
      mediaTitle: { zones: ['title'], columns: [] },
      textMedia: { zones: [], columns: [['title', 'text'], []] },
      mediaText: { zones: [], columns: [[], ['title', 'text']] },
      behindTitle: { zones: ['title'], columns: [] },
      mediaAlone: { zones: [], columns: [] },
      twoColumns: {
        zones: [],
        columns: [
          ['title', 'text'],
          ['title', 'text'],
        ],
      },
      titleTwoColumns: { zones: ['title'], columns: [['text'], ['text']] },
      threeColumns: {
        zones: [],
        columns: [
          ['title', 'text'],
          ['title', 'text'],
          ['title', 'text'],
        ],
      },
      section: { zones: ['subtitle', 'title'], columns: [] },
      quote: { zones: ['text', 'source'], columns: [] },
      welcome: { zones: ['title', 'text'], columns: [] },
    });
  });

  it('lays its zones out as the blocks every screen draws', () => {
    expect(layoutBlocks('titleText', { title: 'Paris', text: 'The **city** of light' })).toEqual([
      { type: 'heading', id: 'z-title', text: 'Paris', level: 1 },
      { type: 'text', id: 'z-text', md: 'The **city** of light' },
    ]);
    // A section's small heading sits over its title.
    expect(layoutBlocks('section', { title: 'Round 2', subtitle: 'Next' })).toEqual([
      { type: 'heading', id: 'z-subtitle', text: 'Next', level: 2 },
      { type: 'heading', id: 'z-title', text: 'Round 2', level: 1 },
    ]);
    // A quote: large, its source small and to the right.
    expect(layoutBlocks('quote', { text: 'Veni', source: 'Caesar' })).toEqual([
      { type: 'text', id: 'z-text', md: 'Veni', size: 'large' },
      { type: 'text', id: 'z-source', md: 'Caesar', size: 'small', align: 'right' },
    ]);
    // Beside the media: a column of text, left-aligned, and the media's own.
    expect(
      layoutBlocks('mediaText', { columns: [{}, { title: 'Paris', text: 'Capital' }] }),
    ).toEqual([
      {
        type: 'columns',
        id: 'z-columns',
        columns: [
          [{ type: 'media', id: 'z-media' }],
          [
            { type: 'heading', id: 'z-c1-title', text: 'Paris', level: 2, align: 'left' },
            { type: 'text', id: 'z-c1-text', md: 'Capital', align: 'left' },
          ],
        ],
      },
    ]);
    expect(kinds(layoutBlocks('titleTwoColumns', filled('titleTwoColumns')))).toEqual([
      'heading',
      [['text'], ['text']],
    ]);
    expect(kinds(layoutBlocks('threeColumns', filled('threeColumns')))).toEqual([
      [
        ['heading', 'text'],
        ['heading', 'text'],
        ['heading', 'text'],
      ],
    ]);
    expect(kinds(layoutBlocks('titleTextMedia', filled('titleTextMedia')))).toEqual([
      'heading',
      'text',
      'media',
    ]);
    expect(kinds(layoutBlocks('mediaTitle', filled('mediaTitle')))).toEqual(['media', 'heading']);
    expect(layoutBlocks('mediaAlone')).toEqual([]);
  });

  it('every layout’s blocks, its zones filled, are blocks a slide may hold', () => {
    for (const layout of ARRANGEMENTS) {
      const zones = filled(layout);
      expect(stepZonesSchema.safeParse(zones).success).toBe(true);
      expect(zonesRefusal(layout, zones)).toBeNull();
      const blocks = layoutBlocks(layout, zones)!;
      for (const block of blocks) expect(slideBlockSchema.safeParse(block).success).toBe(true);
      // Each zone's words are there, once.
      const drawn = JSON.stringify(blocks);
      for (const words of JSON.stringify(zones).match(/(The|Column) [^"]+/g) ?? []) {
        expect(drawn.split(`"${words}"`)).toHaveLength(2);
      }
      const ids = drawn.match(/"id":"[^"]+"/g) ?? [];
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('an empty zone leaves no block, and columns holding nothing are not drawn', () => {
    expect(layoutBlocks('titleText', { title: 'Paris' })).toEqual([
      { type: 'heading', id: 'z-title', text: 'Paris', level: 1 },
    ]);
    expect(layoutBlocks('titleText', { title: '  ', text: '' })).toEqual([]);
    expect(layoutBlocks('twoColumns', {})).toEqual([]);
    expect(kinds(layoutBlocks('twoColumns', { columns: [{}, { text: 'Right' }] }))).toEqual([
      [[], ['text']],
    ]);
    // The media's place is kept: it is where the slide's media goes.
    expect(kinds(layoutBlocks('titleTextMedia', {}))).toEqual(['media']);
    expect(kinds(layoutBlocks('textMedia', {}))).toEqual([[[], ['media']]]);
  });

  it('gives every place to be written in when asked (the editor’s)', () => {
    expect(layoutBlocks('titleSubtitle', {}, { placeholders: true })).toEqual([
      { type: 'heading', id: 'z-title', text: '', level: 1 },
      { type: 'heading', id: 'z-subtitle', text: '', level: 2 },
    ]);
    expect(kinds(layoutBlocks('twoColumns', {}, { placeholders: true }))).toEqual([
      [
        ['heading', 'text'],
        ['heading', 'text'],
      ],
    ]);
  });

  it('says where a layout puts the media when applied', () => {
    const positions = Object.fromEntries(
      SLIDE_LAYOUTS.map((l) => [l.id, layoutMediaPosition(l.id)]),
    );
    expect(positions).toMatchObject({
      title: 'behind',
      titleTextMedia: 'bottom',
      mediaTitle: 'bottom',
      textMedia: 'bottom',
      mediaText: 'bottom',
      behindTitle: 'behind',
      mediaAlone: 'alone',
      twoColumns: 'behind',
      welcome: 'behind',
      mediaAbove: 'bottom',
      mediaBelow: 'bottom',
      mediaLeft: 'left',
      mediaRight: 'right',
      mediaBehind: 'behind',
      mediaOnly: 'alone',
    });
  });

  it('refuses a zone its layout has no place for', () => {
    expect(zonesRefusal('title', { title: 'Paris' })).toBeNull();
    expect(zonesRefusal('title', { text: 'More' })).toBe('slide.zone_unknown');
    expect(zonesRefusal('title', { columns: [{ text: 'x' }] })).toBe('slide.zone_unknown');
    expect(zonesRefusal('twoColumns', { columns: [{}, {}, { text: 'x' }] })).toBe(
      'slide.zone_unknown',
    );
    expect(zonesRefusal('titleTwoColumns', { columns: [{ title: 'x' }] })).toBe(
      'slide.zone_unknown',
    );
    expect(zonesRefusal('mediaAbove', {})).toBe('slide.layout_unknown');
    expect(stepZonesSchema.safeParse({ footer: 'x' }).success).toBe(false);
    expect(stepZonesSchema.safeParse({ title: 'x'.repeat(201) }).success).toBe(false);
    // Three columns at most, each a heading and a text, nothing else.
    const column = { title: 'A', text: 'B' };
    expect(stepZonesSchema.safeParse({ columns: [column, column, column] }).success).toBe(true);
    expect(stepZonesSchema.safeParse({ columns: [column, column, column, column] }).success).toBe(
      false,
    );
    expect(stepZonesSchema.safeParse({ columns: [{ ...column, footer: 'x' }] }).success).toBe(
      false,
    );
  });
});

describe('a slide’s content with a layout', () => {
  const codes = (input: unknown) => {
    const parsed = slideContentSchema.safeParse(input);
    return parsed.success
      ? []
      : parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
  };

  it('takes a layout and its zones in place of blocks', () => {
    const parsed = slideContentSchema.parse({ layout: 'titleText', zones: { title: 'Paris' } });
    expect(parsed).toMatchObject({ layout: 'titleText', zones: { title: 'Paris' }, blocks: [] });
    expect(codes({ layout: 'mediaAlone' })).toEqual([]);
  });

  it('a slide written with blocks says neither', () => {
    const parsed = slideContentSchema.parse({ blocks: [] });
    expect(parsed.layout).toBeUndefined();
    expect(parsed.zones).toBeUndefined();
    expect(codes({ blocks: [], layout: null, zones: null })).toEqual([]);
  });

  it('refuses what does not hold together', () => {
    const heading = { type: 'heading', id: 'h', text: 'Paris', level: 1 };
    expect(codes({ layout: 'acme.hero' })).toEqual(['layout: slide.layout_unknown']);
    expect(codes({ layout: 'mediaLeft' })).toEqual(['layout: slide.layout_unknown']);
    expect(codes({ layout: 'title', blocks: [heading] })).toEqual([
      'blocks: slide.layout_with_blocks',
    ]);
    expect(codes({ zones: { title: 'Paris' } })).toEqual(['zones: slide.zones_without_layout']);
    expect(codes({ layout: 'title', zones: { text: 'More' } })).toEqual([
      'zones: slide.zone_unknown',
    ]);
  });

  it('is drawn by the blocks its layout lays out, or by its own', () => {
    const heading = { type: 'heading' as const, id: 'h', text: 'Lyon', level: 1 as const };
    expect(slideBlocksOf({ blocks: [], layout: 'title', zones: { title: 'Paris' } })).toEqual([
      { type: 'heading', id: 'z-title', text: 'Paris', level: 1 },
    ]);
    expect(slideBlocksOf({ blocks: [], layout: 'title' })).toEqual([]);
    expect(slideBlocksOf({ blocks: [heading] })).toEqual([heading]);
    expect(slideBlocksOf({ blocks: [heading], layout: null, zones: null })).toEqual([heading]);
  });

  it('is complete when its zones show something', () => {
    const empty = [{ code: 'slide.empty', path: ['blocks'] }];
    expect(slideIssues({ blocks: [], layout: 'title', zones: {} })).toEqual(empty);
    expect(slideIssues({ blocks: [], layout: 'title', zones: { title: 'Paris' } })).toEqual([]);
    expect(slideIssues({ blocks: [], layout: 'mediaAlone', imageMediaId: 'x' })).toEqual([]);
    // The media's place, without a media, shows nothing.
    expect(slideIssues({ blocks: [], layout: 'mediaAlone' })).toEqual(empty);
    expect(slideIssues({ blocks: [], layout: 'titleTextMedia', zones: {} })).toEqual(empty);
    expect(slideIssues({ blocks: [], layout: 'textMedia', zones: { columns: [{}] } })).toEqual(
      empty,
    );
    expect(slideIssues({ blocks: [], layout: 'titleTextMedia', videoMediaId: 'x' })).toEqual([]);
    expect(
      slideIssues({ blocks: [], layout: 'textMedia', zones: { columns: [{ text: 'Paris' }] } }),
    ).toEqual([]);
    // A slide written with blocks: as before.
    expect(slideIssues({ blocks: [] })).toEqual(empty);
    expect(slideIssues({ blocks: [{}] })).toEqual([]);
  });
});
