import { SLIDE_LAYOUTS, slideContentSchema, type StepZones } from '@quiz-dock/contracts';
import { describe, expect, it } from 'vitest';
import {
  layoutHoldsMedia,
  placeAfter,
  setZone,
  zoneBlocks,
  zoneOf,
  zonesAside,
  zonesToSave,
} from './slide-zones';

const ARRANGEMENTS = SLIDE_LAYOUTS.filter((l) => l.scope === 'empty').map((l) => l.id);
/** Every zone there is, written. */
const ALL: StepZones = {
  title: 'Titre ',
  subtitle: 'Sous-titre',
  text: 'Texte',
  source: 'Source',
  columns: [
    { title: 'A', text: 'a' },
    { title: 'B', text: 'b' },
    { title: 'C', text: 'c' },
  ],
};

describe('a slide’s zones as its editor writes them (SPECIFICATIONS-STEP-MODEL §5)', () => {
  it.each(ARRANGEMENTS)('%s: one field per zone, what is saved is the layout’s own', (layout) => {
    const leaves = zoneBlocks(layout, ALL).flatMap((b) =>
      b.type === 'columns' ? b.columns.flat() : [b],
    );
    for (const leaf of leaves) {
      if (leaf.type === 'media') continue;
      expect(zoneOf(leaf.id)).not.toBeNull();
    }
    const saved = zonesToSave(layout, ALL);
    // Whatever else was written, the server takes it.
    expect(slideContentSchema.safeParse({ layout, zones: saved }).success).toBe(true);
    // Every field is saved, and nothing but the fields.
    const fields = leaves.filter((l) => l.type !== 'media').length;
    const kept =
      Object.keys(saved).filter((k) => k !== 'columns').length +
      (saved.columns ?? []).reduce((n, c) => n + Object.keys(c).length, 0);
    expect(kept).toBe(fields);
    expect(kept + zonesAside(layout, ALL).length).toBe(10);
  });

  it('a field holds what is typed as it is, a save trims it and leaves the empty out', () => {
    const [heading] = zoneBlocks('title', { title: 'Bienvenue ' });
    expect(heading).toMatchObject({ type: 'heading', level: 1, text: 'Bienvenue ' });
    expect(zonesToSave('title', { title: 'Bienvenue ' })).toEqual({ title: 'Bienvenue' });
    expect(zonesToSave('titleText', { title: ' ', text: '' })).toEqual({});
    // A column written alone keeps its rank.
    const zones = setZone({}, { zone: 'text', column: 1 }, 'Droite');
    expect(zonesToSave('twoColumns', zones)).toEqual({ columns: [{}, { text: 'Droite' }] });
    expect(slideContentSchema.safeParse({ layout: 'twoColumns', zones }).success).toBe(true);
  });

  it('what a layout has no place for is kept aside, by name', () => {
    expect(zonesAside('title', { title: 'A', text: 'B', columns: [{ title: 'C' }] })).toEqual([
      { zone: 'text' },
      { zone: 'title', column: 0 },
    ]);
    expect(zonesAside('titleText', { title: 'A', text: 'B' })).toEqual([]);
    // A third column on a layout of two.
    expect(zonesAside('twoColumns', ALL)).toContainEqual({ zone: 'text', column: 2 });
  });

  it('four layouts hold the media among their content', () => {
    expect(ARRANGEMENTS.filter(layoutHoldsMedia)).toEqual([
      'titleTextMedia',
      'mediaTitle',
      'textMedia',
      'mediaText',
    ]);
  });

  it('the media’s place follows a layout that sets it, else stays (two axes)', () => {
    expect(placeAfter('title', 'titleText', 'left')).toBe('left');
    expect(placeAfter('title', 'textMedia', 'left')).toBe('bottom');
    expect(placeAfter('title', 'mediaAlone', 'left')).toBe('alone');
    expect(placeAfter('title', 'behindTitle', 'left')).toBe('behind');
    // Leaving a layout that set it: back to the default, never alone without saying.
    expect(placeAfter('mediaAlone', 'title', 'alone')).toBe('behind');
    expect(placeAfter('textMedia', 'titleText', 'bottom')).toBe('behind');
    // From a slide written with blocks.
    expect(placeAfter(null, 'title', 'right')).toBe('right');
  });
});
