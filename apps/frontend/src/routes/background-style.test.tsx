import type { BackgroundStyle } from '@quiz-dock/contracts';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { Surface } from '../game/surface';
import { PictureLayout } from './background-style';

function Laid({ start }: { start: BackgroundStyle }) {
  const [style, setStyle] = useState(start);
  return (
    <>
      <PictureLayout style={style} onChange={setStyle} textTone="light" />
      <Surface background={{ url: '/m/a.png', style }} textTone="light">
        <output>{JSON.stringify(style)}</output>
      </Surface>
    </>
  );
}
const picture = () => document.querySelector<HTMLImageElement>('img[src="/m/a.png"]')!;
const saved = () => JSON.parse(screen.getByRole('status').textContent!) as BackgroundStyle;

describe('a background picture filling the screen', () => {
  it('is cropped around one of nine places, its centre being no setting', () => {
    render(<Laid start={{ blur: 2 }} />);
    const places = within(screen.getByRole('group', { name: 'Crop point' }));
    expect(places.getAllByRole('button')).toHaveLength(9);
    expect(places.getByRole('button', { name: 'Centre' })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(places.getByRole('button', { name: 'Bottom · Right' }));
    expect(picture().style.objectPosition).toBe('bottom right');
    expect(saved()).toEqual({ blur: 2, focus: 'bottom right' });

    fireEvent.click(places.getByRole('button', { name: 'Centre' }));
    expect(saved()).toEqual({ blur: 2 });
  });

  it('has no crop point when it is shown whole', () => {
    render(<Laid start={{ mode: 'contain', focus: 'top' }} />);
    expect(screen.queryByRole('group', { name: 'Crop point' })).toBeNull();
    expect(picture().style.objectPosition).toBe('');
  });
});
