import type { SlideBlock } from '@quiz-dock/contracts';
import { describe, expect, it } from 'vitest';
import { applyLayout, blocksEmpty } from './slide-layouts';

const texts = { welcomeTitle: '', welcomeText: '' };
const kinds = (blocks: SlideBlock[]) =>
  blocks.map((b) => (b.type === 'columns' ? b.columns.map((c) => c.map((l) => l.type)) : b.type));

describe('slide layouts (SPECIFICATIONS-SLIDE-LAYOUTS)', () => {
  it('a new slide’s empty heading is an empty slide; a written one is not', () => {
    expect(blocksEmpty([{ type: 'heading', id: 'h', text: '', level: 1 }])).toBe(true);
    expect(blocksEmpty([{ type: 'heading', id: 'h', text: 'Paris', level: 1 }])).toBe(false);
    // The media block says where the media goes: it is content.
    expect(blocksEmpty([{ type: 'media', id: 'm' }])).toBe(false);
  });

  it('placing the media keeps every other block, in order', () => {
    const written: SlideBlock[] = [
      { type: 'heading', id: 'h', text: 'Paris', level: 1 },
      { type: 'text', id: 't', md: 'La ville lumière' },
      { type: 'media', id: 'm' },
    ];
    expect(kinds(applyLayout('mediaAbove', written, texts).blocks)).toEqual([
      'media',
      'heading',
      'text',
    ]);
    // Beside all of it: no media block, the others untouched.
    expect(applyLayout('mediaLeft', written, texts)).toEqual({
      blocks: written.slice(0, 2),
      mediaPosition: 'left',
    });
    expect(applyLayout('mediaBehind', written, texts)).toEqual({
      blocks: written,
      mediaPosition: 'behind',
    });
    // From a column to the end: the column stays, without it.
    const inColumn: SlideBlock[] = [
      {
        type: 'columns',
        id: 'c',
        columns: [[{ type: 'text', id: 't', md: 'À gauche' }], [{ type: 'media', id: 'm' }]],
      },
    ];
    expect(kinds(applyLayout('mediaBelow', inColumn, texts).blocks)).toEqual([
      [['text'], []],
      'media',
    ]);
  });
});
