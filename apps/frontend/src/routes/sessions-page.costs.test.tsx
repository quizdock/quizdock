import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockApi, renderApp } from '../test/harness';

const question = (orderIndex: number, over: Record<string, unknown> = {}) => ({
  orderIndex,
  prompt: `Question ${orderIndex + 1}`,
  type: 'single_choice',
  played: true,
  answerCount: 4,
  correctCount: 2,
  successRate: 0.5,
  avgResponseMs: 3000,
  hint: null,
  fifty: null,
  ...over,
});
const detail = (questions: unknown[]) => ({
  id: 's1',
  pin: '123456',
  status: 'ended',
  playerCount: 4,
  successRate: 0.5,
  personalTracking: true,
  fullCapture: false,
  startedAt: '2026-09-26T18:00:00.000Z',
  endedAt: '2026-09-26T18:05:00.000Z',
  roomSize: null,
  quizTitle: 'Manche A',
  language: 'fr',
  totalQuestions: questions.length,
  playedQuestions: questions.length,
  questions,
  players: [],
  room: null,
});
const open = (questions: unknown[]) => {
  mockApi([{ method: 'GET', path: '/quizzes/q1/sessions/s1', body: detail(questions) }]);
  renderApp('/quizzes/q1/history/s1');
};
const headers = async () => {
  const table = (await screen.findByText('Question 1')).closest('table')!;
  return within(table)
    .getAllByRole('columnheader')
    .map((th) => th.textContent?.trim());
};

describe('Session report: what the hints and the 50:50s cost', () => {
  beforeEach(() => localStorage.setItem('live.localUser', 'Marc'));
  afterEach(() => {
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it('has no column for them when none came', async () => {
    open([question(0), question(1)]);
    const shown = await headers();
    expect(shown).not.toContain('Indice');
    expect(shown).not.toContain('50:50');
  });

  it('has the hint’s column then the 50:50’s, last, when some came', async () => {
    open([
      question(0, { hint: { atMs: 10_000, after: 3, lost: 150 } }),
      question(1, { fifty: { atMs: 20_000, after: 1, lost: 80, struck: 2 } }),
    ]);
    const shown = await headers();
    expect(shown.slice(-2)).toEqual(['Indice', '50:50']);
    const first = screen.getByText('Question 1').closest('tr')!;
    expect(within(first).getByText(/à 10 s · 3 réponses après · −150 pts/)).toBeInTheDocument();
    const second = screen.getByText('Question 2').closest('tr')!;
    expect(
      within(second).getByText(/à 20 s · 1 réponse après · −80 pts · 2 rayées/),
    ).toBeInTheDocument();
    // A question none came on says so in that column.
    expect(within(second).getAllByText('—').length).toBeGreaterThan(0);
  });

  it('has only the column of the kind that came', async () => {
    open([question(0, { fifty: { atMs: 5000, after: 2, lost: 40, struck: 1 } })]);
    const shown = await headers();
    expect(shown).toContain('50:50');
    expect(shown).not.toContain('Indice');
  });
});
