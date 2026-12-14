import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockApi } from '../test/harness';
import { QuestionForm } from './question-form';

const DRAFT = 'draft:quiz:q1:question:new';

/** A question being written, as its draft keeps it: answers open at 3 s, close at 23 s. */
const draft = (over: Record<string, unknown> = {}) =>
  localStorage.setItem(
    DRAFT,
    JSON.stringify({
      type: 'single_choice',
      prompt: 'Où est-ce ?',
      media: { visual: null, audio: null },
      answerExplanation: '',
      background: { mediaId: null, gradient: null, textTone: 'light', textOutline: true },
      timeLimitS: 20,
      revealDelayS: null,
      pointsMode: 'standard',
      scoring: 'standard',
      numericValue: 0,
      numericTolerance: 0,
      options: [
        { key: 'a', text: 'Ici', color: 'green', shape: 'square', isCorrect: true },
        { key: 'b', text: 'Là', color: 'red', shape: 'triangle', isCorrect: false },
      ],
      acceptedAnswers: [],
      ...over,
    }),
  );

function renderForm() {
  mockApi([]);
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <QuestionForm quizId="q1" onClose={vi.fn()} />
    </QueryClientProvider>,
  );
}

const moments = () => within(screen.getByRole('group', { name: 'Moment de la question' }));
const shown = (name: string) =>
  expect(moments().getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true');
const playheadAt = () => document.querySelector('[data-playhead]')?.getAttribute('data-playhead');

describe('the preview and the timeline show the same instant', () => {
  afterEach(() => localStorage.clear());

  it('the playhead stands on the moment the preview shows', () => {
    draft();
    renderForm();
    shown('Réponses');
    expect(playheadAt()).toBe('3');
    fireEvent.click(moments().getByRole('button', { name: 'Lecture' }));
    expect(playheadAt()).toBe('0');
    fireEvent.click(moments().getByRole('button', { name: 'Bonne réponse' }));
    expect(playheadAt()).toBe('23');
  });

  it('a click on the timeline shows the moment it falls in', () => {
    draft();
    renderForm();
    const ruler = document.querySelector<HTMLElement>('[data-timeline-ruler]')!;
    ruler.getBoundingClientRect = () => ({ left: 0, width: 100 }) as DOMRect;
    // Near its end: the answer shown.
    fireEvent.click(ruler, { clientX: 99 });
    shown('Bonne réponse');
    // At its start: the reading.
    fireEvent.click(ruler, { clientX: 1 });
    shown('Lecture');
  });

  it('a hint picked on the timeline shows the moment it comes out, outlined', () => {
    draft({
      hint: {
        text: 'Regardez bien',
        imageMediaId: null,
        videoMediaId: null,
        audioMediaId: null,
        afterS: 15,
        penaltyPct: 20,
      },
    });
    renderForm();
    shown('Réponses');
    fireEvent.click(screen.getByRole('button', { name: 'Indice, à partir de 18 s' }));
    shown('Indice');
    expect(playheadAt()).toBe('18');
    expect(document.querySelector('[data-edit="hint"]')).toHaveAttribute('data-edit-selected');
  });

  it('an element picked brings its tab forward, the one already picked too', () => {
    draft({
      hint: {
        text: 'Regardez bien',
        imageMediaId: null,
        videoMediaId: null,
        audioMediaId: null,
        afterS: 15,
        penaltyPct: 20,
      },
    });
    renderForm();
    const tab = (name: string) => screen.getByRole('tab', { name });
    const hint = () => screen.getByRole('button', { name: 'Indice, à partir de 18 s' });
    fireEvent.click(hint());
    expect(tab('Élément')).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(tab('Question'));
    fireEvent.click(hint());
    expect(tab('Élément')).toHaveAttribute('aria-selected', 'true');
  });

  it('the timer, clicked, goes to the question’s flow, among its fields', () => {
    draft();
    renderForm();
    fireEvent.click(document.querySelector('[data-edit="time"]')!);
    const flow = document.getElementById('qf-flow')!;
    // Folded, it opens.
    expect(flow.querySelector('details')).toHaveProperty('open', true);
    expect(flow).toContainElement(document.activeElement as HTMLElement);
    // Not a drawer: nothing to close.
    expect(document.querySelector('[data-step-drawer]')).toBeNull();
  });

  it('the question’s flow written, the timer is outlined', () => {
    draft();
    renderForm();
    const flow = document.getElementById('qf-flow')!;
    fireEvent.focusIn(within(flow).getAllByRole('spinbutton')[0]!);
    expect(document.querySelector('[data-edit="time"]')).toHaveAttribute('data-edit-selected');
  });
});
