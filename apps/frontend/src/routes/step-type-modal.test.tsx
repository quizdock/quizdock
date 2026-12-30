import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../i18n/locales/en/editor.json';
import { mockApi, renderApp } from '../test/harness';

vi.mock('../game/game-client', () => ({
  createSession: vi.fn().mockResolvedValue({ pin: '482913' }),
  ensureGameSocket: vi.fn(() => new Promise(() => undefined)),
}));

/** A quiz with one complete question, to add steps after it. */
const detail = () => ({
  id: 'q1',
  ownerId: 'o',
  title: 'Mon quiz',
  description: null,
  coverMediaId: null,
  status: 'draft',
  language: 'fr',
  questionCount: 1,
  license: null,
  tags: [],
  editable: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  archivedAt: null,
  questions: [
    {
      id: 'qq',
      quizId: 'q1',
      orderIndex: 0,
      type: 'single_choice',
      prompt: 'Capitale de la France ?',
      mediaId: null,
      timeLimitS: 20,
      pointsMode: 'standard',
      numericValue: null,
      numericTolerance: null,
      options: [
        { id: 'o1', text: 'Paris', color: 'green', shape: 'triangle', isCorrect: true },
        { id: 'o2', text: 'Lyon', color: 'red', shape: 'diamond', isCorrect: false },
      ],
      acceptedAnswers: [],
    },
  ],
  slides: [],
});

/** The list's one add button, then its modal. */
async function openModal() {
  await screen.findAllByRole('button', { name: /Capitale de la France/ });
  fireEvent.click(screen.getAllByRole('button', { name: en.stepModal.add })[0]);
  return within(screen.getByRole('dialog', { name: en.stepModal.add }));
}

describe('StepTypeModal', () => {
  beforeEach(() => {
    localStorage.setItem('live.localUser', 'Marc');
    mockApi([{ method: 'GET', path: '/quizzes/q1', body: detail() }]);
  });
  afterEach(() => localStorage.clear());

  it('adds a question of the type picked, with its layout and its first words', async () => {
    const fetch = mockApi([
      { method: 'GET', path: '/quizzes/q1', body: detail() },
      { method: 'POST', path: '/quizzes/q1/questions', status: 201, body: {} },
    ]);
    const posted = () => {
      const call = fetch.mock.calls.find(([, init]) => init?.method === 'POST');
      return call && JSON.parse(String(call[1].body));
    };
    renderApp('/quizzes/q1');
    const modal = await openModal();
    // Every question type and the slide, in one place.
    expect(modal.getByRole('button', { name: en.slides.kind })).toBeInTheDocument();
    fireEvent.click(modal.getByRole('button', { name: en.questionType.true_false }));
    expect(modal.getByText(en.questionTypeHelp.true_false)).toBeInTheDocument();
    fireEvent.click(modal.getByRole('button', { name: en.questionForm.mediaPosition.left }));
    fireEvent.change(modal.getByLabelText(en.questionForm.promptLabel), {
      target: { value: 'La Loire est le plus long fleuve de France.' },
    });
    fireEvent.click(modal.getByRole('button', { name: en.stepModal.create }));

    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: en.stepModal.add })).toBeNull(),
    );
    // The question's whole form, as a change of type would have set it: True ticked.
    expect(screen.getByLabelText(en.questionForm.promptLabel).textContent).toContain(
      'La Loire est le plus long fleuve de France.',
    );
    expect(screen.getByText(en.questionType.true_false)).toBeInTheDocument();
    expect(screen.getAllByRole('radio')[0]).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() =>
      expect(posted()).toMatchObject({ type: 'true_false', mediaPosition: 'left' }),
    );
  });

  it('adds a slide laid out as picked, its zones written', async () => {
    renderApp('/quizzes/q1');
    const modal = await openModal();
    fireEvent.click(modal.getByRole('button', { name: en.slides.kind }));
    fireEvent.click(modal.getByRole('button', { name: en.slideLayouts.layout.quote }));
    fireEvent.change(modal.getByLabelText(en.slideForm.block.text), {
      target: { value: 'Une citation' },
    });
    fireEvent.change(modal.getByLabelText(en.slideLayouts.source), {
      target: { value: 'Quelqu’un' },
    });
    fireEvent.click(modal.getByRole('button', { name: en.stepModal.create }));

    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: en.stepModal.add })).toBeNull(),
    );
    expect(screen.getAllByText(en.slideLayouts.layout.quote).length).toBeGreaterThan(0);
    expect(document.body.textContent).toContain('Une citation');
    expect(document.body.textContent).toContain('Quelqu’un');
  });

  it('says when a layout has nothing to write', async () => {
    renderApp('/quizzes/q1');
    const modal = await openModal();
    fireEvent.click(modal.getByRole('button', { name: en.slides.kind }));
    fireEvent.click(modal.getByRole('button', { name: en.slideLayouts.layout.mediaAlone }));
    expect(modal.getByText(en.stepModal.noText)).toBeInTheDocument();
  });
});
