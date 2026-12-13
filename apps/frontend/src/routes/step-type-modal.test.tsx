import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fr from '../i18n/locales/fr/editor.json';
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
  fireEvent.click(screen.getAllByRole('button', { name: fr.stepModal.add })[0]);
  return within(screen.getByRole('dialog', { name: fr.stepModal.add }));
}

describe('StepTypeModal', () => {
  beforeEach(() => {
    localStorage.setItem('live.localUser', 'Marc');
    mockApi([{ method: 'GET', path: '/quizzes/q1', body: detail() }]);
  });
  afterEach(() => localStorage.clear());

  it('adds a question of the type picked, with its layout and its first words', async () => {
    renderApp('/quizzes/q1');
    const modal = await openModal();
    // Every question type and the slide, in one place.
    expect(modal.getByRole('button', { name: fr.slides.kind })).toBeInTheDocument();
    fireEvent.click(modal.getByRole('button', { name: fr.questionType.true_false }));
    expect(modal.getByText(fr.questionTypeHelp.true_false)).toBeInTheDocument();
    fireEvent.click(modal.getByRole('button', { name: fr.questionForm.mediaPosition.left }));
    fireEvent.change(modal.getByLabelText(fr.questionForm.promptLabel), {
      target: { value: 'La Loire est le plus long fleuve de France.' },
    });
    fireEvent.click(modal.getByRole('button', { name: fr.stepModal.create }));

    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: fr.stepModal.add })).toBeNull(),
    );
    // The question's whole form, as a change of type would have set it: True ticked.
    expect(screen.getByLabelText(fr.questionForm.promptLabel).textContent).toContain(
      'La Loire est le plus long fleuve de France.',
    );
    expect(screen.getByText(fr.questionType.true_false)).toBeInTheDocument();
    expect(screen.getAllByRole('radio')[0]).toBeChecked();
  });

  it('adds a slide laid out as picked, its zones written', async () => {
    renderApp('/quizzes/q1');
    const modal = await openModal();
    fireEvent.click(modal.getByRole('button', { name: fr.slides.kind }));
    fireEvent.click(modal.getByRole('button', { name: fr.slideLayouts.layout.quote }));
    fireEvent.change(modal.getByLabelText(fr.slideForm.block.text), {
      target: { value: 'Une citation' },
    });
    fireEvent.change(modal.getByLabelText(fr.slideLayouts.source), {
      target: { value: 'Quelqu’un' },
    });
    fireEvent.click(modal.getByRole('button', { name: fr.stepModal.create }));

    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: fr.stepModal.add })).toBeNull(),
    );
    expect(screen.getAllByText(fr.slideLayouts.layout.quote).length).toBeGreaterThan(0);
    expect(document.body.textContent).toContain('Une citation');
    expect(document.body.textContent).toContain('Quelqu’un');
  });

  it('says when a layout has nothing to write', async () => {
    renderApp('/quizzes/q1');
    const modal = await openModal();
    fireEvent.click(modal.getByRole('button', { name: fr.slides.kind }));
    fireEvent.click(modal.getByRole('button', { name: fr.slideLayouts.layout.mediaAlone }));
    expect(modal.getByText(fr.stepModal.noText)).toBeInTheDocument();
  });
});
