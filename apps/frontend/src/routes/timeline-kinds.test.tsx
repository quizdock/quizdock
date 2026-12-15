import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { QuizTimeline } from './quiz-timeline';
import type { QuizTimelineStep } from './quiz-timeline-model';
import { StepTimeline } from './step-timeline';
import { AddElementModal } from './step-timeline-editing';
import { questionTimeline, slideTimeline } from './step-timeline-model';

/** A question carrying one of each kind. */
const full = () =>
  questionTimeline({
    timeLimitS: 20,
    listenFirst: false,
    visual: 'image',
    revealS: 8,
    answerShownS: 5,
    explanation: true,
    hint: { afterS: 5, visual: true, soundMs: null },
    fifty: { afterS: 10 },
    audio: { peaks: new Array(200).fill(0.5) },
    mediaMs: 30_000,
    tailS: 1,
    readMs: 3000,
  });
const shape = (name: string | RegExp) => screen.getByRole('img', { name });
const editing = (over: Record<string, unknown> = {}) => ({
  selected: null,
  onSelect: vi.fn(),
  onAdd: vi.fn(),
  onClear: null,
  ...over,
});

describe('a step’s timeline draws each element as its kind says', () => {
  it('what shows or happens is drawn light, a media that plays in full', () => {
    render(<StepTimeline model={full()} />);
    const light = [
      'Image, toute la durée',
      /^Révélation progressive/,
      /^Indice, à partir de/,
      /^50:50, à partir de/,
      /^Explication/,
    ];
    for (const name of light) {
      expect(shape(name), String(name)).toHaveClass('text-foreground');
      expect(shape(name).style.boxShadow, String(name)).toContain('inset');
    }
    expect(shape('Son, 30 s')).toHaveClass('text-background');
    expect(shape('Son, 30 s').style.boxShadow).toBe('');
  });

  it('a video plays: drawn in full, with or without its sound said', () => {
    const video = (sound: boolean) =>
      slideTimeline({
        displayDelayS: 10,
        defaultS: 5,
        video: { lengthMs: 12_000, loop: false, sound },
        audio: null,
        tailS: 1,
      });
    const loud = render(<StepTimeline model={video(true)} />);
    expect(shape('Vidéo, 12 s, avec son')).toHaveClass('text-background');
    loud.unmount();
    render(<StepTimeline model={video(false)} />);
    expect(shape('Vidéo, 12 s, sans son')).toBeInTheDocument();
  });

  it('the reveal comes in along its length, in the picture’s colour; no other kind does', () => {
    render(<StepTimeline model={full()} />);
    const reveal = shape(/^Révélation progressive/).style.background;
    expect(reveal).toContain('linear-gradient(90deg');
    expect(reveal).toContain('--timeline-visual');
    expect(reveal).not.toContain('--timeline-audio');
    expect(shape('Image, toute la durée').style.background).not.toContain('90deg');
    expect(shape('Son, 30 s').style.background).toBe('var(--timeline-audio)');
  });

  it('a sound’s shape says its length, the others their kind’s short name', () => {
    render(<StepTimeline model={full()} />);
    expect(shape('Son, 30 s').textContent).toBe('30 s');
    expect(shape('Image, toute la durée').textContent).toBe('Image');
    expect(shape(/^Indice, à partir de/).textContent).toBe('Indice');
    expect(shape(/^50:50, à partir de/).textContent).toBe('50:50');
    expect(shape(/^Révélation progressive/).textContent).toBe('Révélation');
  });

  it('the list’s row of a kind set in another’s drawer is the selected one with it', () => {
    const view = { value: 'list' as const, onChange: vi.fn() };
    const edit = editing({ selected: 'image', view });
    render(<StepTimeline model={full()} edit={edit} />);
    const row = (name: string) => screen.getByText(name).closest('tr')!;
    expect(row('Image')).toHaveClass('bg-primary/10');
    // The reveal is its picture's: its row reads selected with the picture's drawer open.
    expect(row('Révélation progressive')).toHaveClass('bg-primary/10');
    expect(row('Indice')).not.toHaveClass('bg-primary/10');
    fireEvent.click(row('Indice'));
    expect(edit.onSelect).toHaveBeenCalledWith('hint');
  });
});

describe('the + of a step’s timeline lists each kind with its icon and colour', () => {
  it('each kind in its own colour', () => {
    const kinds = ['image', 'video', 'reveal', 'hint', 'fifty', 'explanation', 'audio'] as const;
    render(
      <AddElementModal
        open
        choices={kinds.map((kind) => ({ kind, refused: null }))}
        onPick={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    const colours = within(screen.getByRole('dialog'))
      .getAllByRole('button')
      .filter((b) => b.querySelector('span[aria-hidden]'))
      .map((b) => b.querySelector<HTMLElement>('span[aria-hidden]')!.style.color);
    expect(colours).toEqual([
      'var(--timeline-visual)',
      'var(--timeline-visual)',
      'var(--timeline-time)',
      'var(--warning)',
      'var(--warning)',
      'var(--timeline-explanation)',
      'var(--timeline-audio)',
    ]);
  });
});

describe('the quiz’s timeline marks each element as its kind says', () => {
  const step = (elements: QuizTimelineStep['elements']): QuizTimelineStep => ({
    id: 's1',
    kind: 'question',
    type: 'single_choice',
    totalS: 30,
    phases: [{ kind: 'answers', s: 30 }],
    marks: [],
    elements,
  });
  const marksOf = (container: HTMLElement) =>
    [...container.querySelectorAll<HTMLElement>('span.absolute.inset-y-px')].map((el) => ({
      moment: el.className.includes('justify-start'),
      background: el.style.background,
    }));

  it('a moment is marked where it starts, lighter; a media over its length, in its colour', () => {
    const { container } = render(
      <QuizTimeline
        steps={[
          step([
            { kind: 'image', row: 'visual', from: 0, to: 30 },
            { kind: 'video', row: 'visual', from: 0, to: 30 },
            { kind: 'hint', row: 'visual', from: 10, to: 30 },
            { kind: 'fifty', row: 'visual', from: 15, to: 30 },
            { kind: 'explanation', row: 'visual', from: 25, to: 30 },
            { kind: 'audio', row: 'audio', from: 0, to: 30 },
          ]),
        ]}
        labels={[{ number: 1, name: 'Question' }]}
        selected={null}
        onOpen={vi.fn()}
        scale="time"
        onScale={vi.fn()}
      />,
    );
    const mix = (color: string, percent: number) =>
      `color-mix(in oklab, ${color} ${percent}%, var(--card))`;
    expect(marksOf(container)).toEqual([
      { moment: false, background: mix('var(--timeline-visual)', 70) },
      { moment: false, background: mix('var(--timeline-visual)', 70) },
      { moment: true, background: mix('var(--warning)', 45) },
      { moment: true, background: mix('var(--warning)', 45) },
      { moment: true, background: mix('var(--timeline-explanation)', 45) },
      { moment: false, background: mix('var(--timeline-audio)', 70) },
    ]);
  });
});
