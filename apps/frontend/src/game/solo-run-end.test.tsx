import { fireEvent, screen } from '@testing-library/react';
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runOf, saveRun, type SoloRun } from '@/lib/solo-run';
import { SoloRunEnd } from './solo-run-end';

const quiz = (id: string, title: string) => ({
  id,
  title,
  coverMediaId: null,
  language: 'en',
  questionCount: 11,
  durationS: 300,
});
const run = (scores: number[]): SoloRun => ({
  selectionId: 's1',
  name: 'Tour',
  quizzes: [quiz('a', 'Portugal'), quiz('b', 'Japan')],
  scores,
  pin: '123456',
});

async function show(of: SoloRun, score: number) {
  const onNext = vi.fn();
  const onAgain = vi.fn();
  const root = createRootRoute({
    component: () => (
      <SoloRunEnd
        run={of}
        score={score}
        busy={false}
        error={null}
        home="/"
        onNext={onNext}
        onAgain={onAgain}
      />
    ),
  });
  const router = createRouter({ routeTree: root, history: createMemoryHistory() });
  await router.load();
  render(<RouterProvider router={router as never} />);
  return { onNext, onAgain };
}

describe('The end of a quiz in a selection played alone', () => {
  it('between two quizzes: this one’s score, what comes next, when the player is ready', async () => {
    const { onNext } = await show(run([]), 840);
    expect(await screen.findByText('Quiz over · 1 of 2')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Portugal' })).toBeInTheDocument();
    expect(screen.getByText('840 pts')).toBeInTheDocument();
    expect(screen.getByText('Japan')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next quiz' }));
    expect(onNext).toHaveBeenCalledOnce();
    expect(screen.getByRole('link', { name: 'Stop here' })).toHaveAttribute('href', '/');
  });

  it('after the last one: the total, and each quiz’s score', async () => {
    const { onAgain } = await show(run([840]), 160);
    expect(await screen.findByRole('heading', { name: 'Selection over' })).toBeInTheDocument();
    expect(screen.getByText('1000 pts')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      expect.stringContaining('840'),
      expect.stringContaining('160'),
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Play again' }));
    expect(onAgain).toHaveBeenCalledOnce();
  });
});

describe('the run kept by the device', () => {
  afterEach(() => sessionStorage.clear());

  it('belongs to its game alone, and is over with its last quiz', () => {
    expect(runOf('123456')).toBeNull();
    saveRun(run([840]));
    expect(runOf('123456')?.scores).toEqual([840]);
    expect(runOf('654321')).toBeNull();
    saveRun(run([840, 160]));
    expect(runOf('123456')).toBeNull();
    sessionStorage.setItem('quizdock.solo-run', 'not a run');
    expect(runOf('123456')).toBeNull();
  });
});
