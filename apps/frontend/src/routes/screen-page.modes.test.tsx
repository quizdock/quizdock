import { GameState } from '@quiz-dock/contracts';
import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GameView } from '../game/use-game-session';
import { renderApp } from '../test/harness';

const { fakeSocket, hookState } = vi.hoisted(() => ({
  fakeSocket: { emit: vi.fn(), once: vi.fn(), off: vi.fn(), on: vi.fn() },
  hookState: { value: null as unknown },
}));

vi.mock('../game/use-game-session', async (original) => ({
  ...(await original<typeof import('../game/use-game-session')>()),
  useGameSession: () => ({ view: hookState.value, socket: fakeSocket, markJoined: vi.fn() }),
}));

const { INITIAL_VIEW } = await vi.importActual<typeof import('../game/use-game-session')>(
  '../game/use-game-session',
);
const view = (partial: Partial<GameView>): GameView => ({
  ...INITIAL_VIEW,
  status: 'ready',
  totalQuestions: 3,
  ...partial,
});
const OPTIONS = ['Alpha', 'Beta', 'Gamma'].map((text, i) => ({
  id: text,
  text,
  color: ['red', 'blue', 'yellow'][i],
  shape: ['triangle', 'diamond', 'circle'][i],
}));
const PICTURES = OPTIONS.slice(0, 2).map((o, i) => ({
  ...o,
  text: null,
  media: { url: `/api/v1/media/p${i}`, kind: 'image', alt: `Picture ${i}` },
}));
const question = (type: string, over: Record<string, unknown> = {}) => {
  const now = Date.now();
  return {
    questionIndex: 0,
    type,
    prompt: 'La question ?',
    options: OPTIONS,
    startedAt: now - 2_000,
    endsAt: now + 18_000,
    timeLimitS: 20,
    basePoints: 1000,
    ...over,
  } as never;
};
const alts = () =>
  screen
    .queryAllByRole('img')
    .map((img) => img.getAttribute('alt'))
    .filter((alt) => alt?.startsWith('Picture'));

describe('the projection, by what the question’s type offers', () => {
  afterEach(() => vi.clearAllMocks());

  it('pictures to pick are shown as the answers while the question is played', async () => {
    hookState.value = view({
      state: GameState.Answering,
      questionIndex: 0,
      question: question('image_choice', { options: PICTURES }),
    });
    const { container } = renderApp('/session/482913/projection');
    await screen.findByText('La question ?');
    expect(alts()).toEqual(['Picture 0', 'Picture 1']);
    // The pictures are the answers: one in each, fitted to the screen.
    expect(container.querySelectorAll('.qd-answers img')).toHaveLength(2);
  });

  it('a text choice is shown as tiles, with no picture', async () => {
    hookState.value = view({
      state: GameState.Answering,
      questionIndex: 0,
      question: question('single_choice'),
    });
    const { container } = renderApp('/session/482913/projection');
    await screen.findByText('La question ?');
    expect(container.querySelectorAll('.qd-answers .qd-answer')).toHaveLength(3);
    expect(alts()).toEqual([]);
  });

  it('at the reveal the pictures stay where they were, the right one marked', async () => {
    hookState.value = view({
      state: GameState.Reveal,
      questionIndex: 0,
      question: question('image_choice', { options: PICTURES }),
      reveal: { distribution: { Alpha: 2, Beta: 1 }, correctOptionIds: ['Alpha'] } as never,
    });
    const { container } = renderApp('/session/482913/projection');
    await screen.findByText('La question ?');
    expect(alts()).toEqual(['Picture 0', 'Picture 1']);
    expect(container.querySelector('.qd-distribution')).toBeNull();
  });

  it('at the reveal a choice’s tiles stay where they were, larger, the right one marked', async () => {
    hookState.value = view({
      state: GameState.Reveal,
      questionIndex: 0,
      question: question('single_choice'),
      reveal: { distribution: { Alpha: 2, Beta: 1 }, correctOptionIds: ['Alpha'] } as never,
    });
    const { container } = renderApp('/session/482913/projection');
    await screen.findByText('La question ?');
    const tiles = [...container.querySelectorAll('.qd-answers [data-correct]')];
    expect(tiles.map((el) => el.getAttribute('data-correct'))).toEqual(['true', 'false', 'false']);
    expect(container.querySelector('.qd-answers')!.parentElement).toHaveClass('text-[1.2em]');
  });

  it('at the reveal an order is said by its options’ texts, a typed answer by its value', async () => {
    hookState.value = view({
      state: GameState.Reveal,
      questionIndex: 0,
      question: question('ordering'),
      reveal: { distribution: {}, correctValue: ['Gamma', 'Alpha', 'Beta'] } as never,
    });
    const order = renderApp('/session/482913/projection');
    expect(await screen.findByText('Gamma → Alpha → Beta')).toBeInTheDocument();
    order.unmount();
    hookState.value = view({
      state: GameState.Reveal,
      questionIndex: 0,
      question: question('numeric', { options: undefined }),
      reveal: { distribution: {}, correctValue: 42 } as never,
    });
    renderApp('/session/482913/projection');
    expect(await screen.findByText('42')).toBeInTheDocument();
  });
});
