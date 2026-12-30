import {
  layoutBlocks,
  layoutMediaPosition,
  layoutSlots,
  MEDIA_POSITIONS,
  SLIDE_LAYOUTS,
  type SlideShowPayload,
  type StepZones,
} from '@quiz-dock/contracts';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import '../i18n';
import { SlideView } from './live-components';
import { SlideStage } from './slide-stage';

afterEach(cleanup);

/** The layouts a slide stores: those that arrange its content. */
const ARRANGEMENTS = SLIDE_LAYOUTS.filter((l) => l.scope === 'empty').map((l) => l.id);
const image = { url: '/m/cappadocia.webp', alt: 'Ballons au-dessus de Göreme' };

/** Every zone of a layout, holding words of its own, `length` times over. */
function zonesOf(layout: string, length: number): StepZones {
  const slots = layoutSlots(layout)!;
  const words = (name: string) => Array.from({ length }, (_, i) => `${name}${i}`).join(' ');
  return {
    ...Object.fromEntries(slots.zones.map((zone) => [zone, words(zone)])),
    ...(slots.columns.length
      ? {
          columns: slots.columns.map((column, c) =>
            Object.fromEntries(column.map((zone) => [zone, words(`col${c}${zone}`)])),
          ),
        }
      : {}),
  };
}
/** What each zone holds, flat. */
const written = (zones: StepZones): string[] => [
  ...[zones.title, zones.subtitle, zones.text, zones.source].filter((v): v is string => !!v),
  ...(zones.columns ?? []).flatMap((c) => [c.title, c.text].filter((v): v is string => !!v)),
];
const FILLS: [string, number][] = [
  ['empty', 0],
  ['filled', 1],
  // A title's 200 characters and more: nothing a layout may lose or draw twice.
  ['overfull', 30],
];

const slide = (over: Partial<SlideShowPayload>): SlideShowPayload => ({
  slideIndex: 0,
  questionIndex: 0,
  blocks: [],
  background: null,
  textTone: 'light',
  textOutline: false,
  displayDelayS: null,
  ...over,
});
/** How many times `words` are drawn as a whole element's text. */
const drawn = (container: HTMLElement, words: string) =>
  [...container.querySelectorAll('h1, h2, h3, p')].filter((el) => el.textContent === words).length;

describe('every layout, at every place of the media (SPECIFICATIONS-STEP-MODEL §5)', () => {
  const GRID = ARRANGEMENTS.flatMap((layout) =>
    MEDIA_POSITIONS.flatMap((position) =>
      FILLS.map(([fill, length]) => [layout, position, fill, length] as const),
    ),
  );

  it('has layouts and places to go through', () => {
    expect(ARRANGEMENTS.length).toBeGreaterThan(0);
    expect(MEDIA_POSITIONS.length).toBeGreaterThan(0);
  });

  it.each(GRID)('%s, media %s, zones %s', (layout, position, _fill, length) => {
    const zones = length ? zonesOf(layout, length) : {};
    const blocks = layoutBlocks(layout, zones)!;
    // With a picture: drawn once, wherever the layout and the position put it.
    const withMedia = render(<SlideView slide={slide({ blocks, image, position })} />);
    expect(withMedia.container.querySelectorAll('img')).toHaveLength(1);
    for (const words of written(zones)) expect(drawn(withMedia.container, words)).toBe(1);
    withMedia.unmount();
    // Without one: its place stays empty, the zones as written.
    const bare = render(<SlideView slide={slide({ blocks, position })} />);
    expect(bare.container.querySelectorAll('img, video')).toHaveLength(0);
    for (const words of written(zones)) expect(drawn(bare.container, words)).toBe(1);
  });

  it.each(ARRANGEMENTS)('%s on the projection’s stage, its media where it puts it', (layout) => {
    const zones = zonesOf(layout, 1);
    const { container } = render(
      <SlideStage
        slide={slide({
          blocks: layoutBlocks(layout, zones)!,
          image,
          position: layoutMediaPosition(layout),
        })}
      />,
    );
    expect(container.querySelectorAll('img')).toHaveLength(1);
    for (const words of written(zones)) expect(drawn(container, words)).toBe(1);
  });
});
