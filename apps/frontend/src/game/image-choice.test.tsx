import { OptionColor, OptionShape, TILE_RATIO, type LiveChoice } from '@quiz-dock/contracts';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ImageChoiceGrid, screenFitWidth } from './image-choice';
import { Distribution } from './live-components';
import { revealed } from '../test/live';

const COLORS = [OptionColor.Red, OptionColor.Blue, OptionColor.Yellow, OptionColor.Green];
const SHAPES = [OptionShape.Triangle, OptionShape.Diamond, OptionShape.Circle, OptionShape.Square];
const pictures = (count: number): LiveChoice[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `o${i}`,
    text: '',
    color: COLORS[i],
    shape: SHAPES[i],
    picture: { src: `/api/v1/media/p${i}`, alt: `Picture ${i}` },
  }));

const grid = (container: HTMLElement) => container.querySelector('ul')!;

describe('ImageChoiceGrid', () => {
  it('lays the pictures out in their order, two columns, each framed in its colour', () => {
    render(<ImageChoiceGrid options={pictures(4)} />);
    const images = screen.getAllByRole('img');
    expect(images.map((img) => img.getAttribute('alt'))).toEqual([
      'Picture 0',
      'Picture 1',
      'Picture 2',
      'Picture 3',
    ]);
    expect(images[0].closest('ul')).toHaveClass('grid-cols-2');
    // The frame carries the answer's colour, position by position (as the text answers).
    const frames = screen.getAllByRole('listitem').map((li) => li.firstElementChild);
    expect(frames.map((f) => [...f!.classList].find((c) => c.startsWith('bg-')))).toEqual([
      'bg-answer-red',
      'bg-answer-blue',
      'bg-answer-yellow',
      'bg-answer-green',
    ]);
  });

  it('fits the screen: sized on both sides of its container, one or two rows', () => {
    const { container } = render(<ImageChoiceGrid fit="screen" options={pictures(4)} />);
    expect((container.firstElementChild as HTMLElement).style.containerType).toBe('size');
    expect(grid(container).style.width).not.toBe('');

    /** The grid's width and height (px) in a container of this size, 10 px to the em. */
    const fitted = (count: number, wide: number, high: number) => {
      const px = screenFitWidth(count)
        .replace(/([\d.]+)(cqw|cqh|em)/g, (_, n, unit) =>
          String(Number(n) * { cqw: wide / 100, cqh: high / 100, em: 10 }[unit as 'em']),
        )
        .replace(/calc/g, '')
        .replace('min(', 'Math.min(');
      const width = new Function(`return ${px}`)() as number;
      const gap = 10 * parseFloat(grid(container).style.gap);
      const rows = count / 2;
      return { width, height: (rows * (width - gap)) / 2 / TILE_RATIO + (rows - 1) * gap };
    };
    for (const count of [2, 4]) {
      // Room in height: as wide as the container. Room in width: as high as it.
      expect(fitted(count, 500, 5000).width).toBeCloseTo(500);
      expect(fitted(count, 500, 5000).height).toBeLessThan(5000);
      expect(fitted(count, 5000, 500).height).toBeCloseTo(500);
      expect(fitted(count, 5000, 500).width).toBeLessThan(5000);
    }
  });

  it('at the reveal: the wrong ones dimmed, the right one ticked, each with its count', () => {
    render(<ImageChoiceGrid options={pictures(4)} correctIds={['o1']} counts={{ o0: 3, o1: 5 }} />);
    const items = screen.getAllByRole('listitem');
    expect(items[1]).toHaveTextContent('✓');
    expect(items[0]).not.toHaveTextContent('✓');
    expect(items[0].querySelector('.bg-black\\/65')).not.toBeNull();
    expect(items[1].querySelector('.bg-black\\/65')).toBeNull();
    expect(items.map((li) => li.textContent?.replace('✓', ''))).toEqual(['3', '5', '0', '0']);
  });

  it('picks by tile, named by the alt for whoever cannot see it', () => {
    const onPick = vi.fn();
    render(<ImageChoiceGrid options={pictures(2)} onPick={onPick} selectedIds={['o0']} />);
    fireEvent.click(screen.getByRole('button', { name: 'Picture 1' }));
    expect(onPick).toHaveBeenCalledWith('o1');
    expect(screen.getByRole('button', { name: 'Picture 0' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });
});

describe('a picture answer elsewhere', () => {
  it('shows its picture and its alt in the distribution', () => {
    render(<Distribution options={pictures(2)} reveal={revealed(['o0'], { o0: 1, o1: 2 })} />);
    expect(screen.getByText('Picture 1')).toBeInTheDocument();
    expect(screen.getAllByRole('presentation').map((img) => img.getAttribute('src'))).toEqual([
      '/api/v1/media/p0',
      '/api/v1/media/p1',
    ]);
  });
});

describe('ImageChoiceGrid — a 50:50 out', () => {
  it('a struck picture is said so and not picked', () => {
    const onPick = vi.fn();
    render(<ImageChoiceGrid options={pictures(3)} onPick={onPick} struckIds={['o0']} />);
    const struck = screen.getByRole('button', { name: 'Picture 0 (struck)' });
    fireEvent.click(struck);
    expect(onPick).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Picture 2' }));
    expect(onPick).toHaveBeenCalledWith('o2');
  });
});
