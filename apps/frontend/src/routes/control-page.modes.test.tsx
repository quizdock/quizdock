import { GameState } from '@quiz-dock/contracts';
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameView } from '../game/use-game-session';
import live from '../i18n/locales/en/live.json';
import { renderApp } from '../test/harness';
import { interactionOf, revealed } from '../test/live';

const { fakeSocket, hookState } = vi.hoisted(() => ({
  fakeSocket: { emit: vi.fn(), once: vi.fn(), off: vi.fn() },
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
  questionIndex: 0,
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
  text: '',
  picture: { src: `/api/v1/media/p${i}`, alt: `Picture ${i}` },
}));
const question = (type: string, choices = OPTIONS as Parameters<typeof interactionOf>[1]) => {
  const now = Date.now();
  return {
    questionIndex: 0,
    type,
    prompt: 'La question ?',
    interaction: interactionOf(type, choices),
    startedAt: now - 2_000,
    endsAt: now + 18_000,
    timeLimitS: 20,
    basePoints: 1000,
  } as never;
};
const REVEAL = revealed(['Alpha'], { Alpha: 2, Beta: 1 });
const alts = () =>
  screen
    .queryAllByRole('img')
    .map((img) => img.getAttribute('alt'))
    .filter((alt) => alt?.startsWith('Picture'));

describe('the console, by what the question’s type offers', () => {
  beforeEach(() => localStorage.setItem('live.localUser', 'Animateur'));
  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.clearAllMocks();
  });

  it('pictures to pick are shown as the answers while the question is played', async () => {
    hookState.value = view({
      state: GameState.Answering,
      question: question('image_choice', PICTURES),
    });
    renderApp('/session/482913/console');
    await screen.findAllByText('La question ?');
    expect(alts()).toEqual(['Picture 0', 'Picture 1']);
  });

  it('at the reveal the pictures stay where they were, the right one marked', async () => {
    hookState.value = view({
      state: GameState.Reveal,
      question: question('image_choice', PICTURES),
      reveal: REVEAL,
    });
    const { container } = renderApp('/session/482913/console');
    await screen.findAllByText('La question ?');
    expect(alts()).toEqual(['Picture 0', 'Picture 1']);
    const tiles = [...container.querySelectorAll('.qd-answers [data-correct]')];
    expect(tiles.map((el) => el.getAttribute('data-correct'))).toEqual(['true', 'false']);
    expect(container.querySelector('.qd-distribution')).toBeNull();
  });

  it('at the reveal a choice’s tiles are counted, an order is said by its texts', async () => {
    hookState.value = view({
      state: GameState.Reveal,
      question: question('single_choice'),
      reveal: REVEAL,
    });
    const choice = renderApp('/session/482913/console');
    await screen.findAllByText('La question ?');
    const tiles = [...choice.container.querySelectorAll('.qd-answers [data-correct]')];
    expect(tiles.map((el) => el.getAttribute('data-correct'))).toEqual(['true', 'false', 'false']);
    choice.unmount();
    hookState.value = view({
      state: GameState.Reveal,
      question: question('ordering'),
      reveal: revealed(['Gamma', 'Alpha', 'Beta']),
    });
    renderApp('/session/482913/console');
    expect(await screen.findByText('Gamma → Alpha → Beta')).toBeInTheDocument();
  });

  it('looking back, the console draws the reveal itself: the answers counted, at its own size', async () => {
    const back = { prev: null, next: null, review: true };
    hookState.value = view({
      state: GameState.Reveal,
      question: question('single_choice'),
      reveal: REVEAL,
      nav: back,
    });
    const choice = renderApp('/session/482913/console');
    await screen.findAllByText('La question ?');
    const answers = choice.container.querySelector('.qd-answers')!;
    const tiles = [...answers.querySelectorAll('[data-correct]')];
    expect(tiles.map((el) => el.getAttribute('data-correct'))).toEqual(['true', 'false', 'false']);
    // Larger on the projection only.
    expect(answers.parentElement).not.toHaveClass('text-[1.2em]');
    choice.unmount();
    hookState.value = view({
      state: GameState.Reveal,
      question: question('ordering'),
      reveal: revealed(['Gamma', 'Alpha', 'Beta']),
      nav: back,
    });
    const order = renderApp('/session/482913/console');
    expect(await screen.findByText('Gamma → Alpha → Beta')).toBeInTheDocument();
    order.unmount();
    hookState.value = view({
      state: GameState.Reveal,
      question: question('image_choice', PICTURES),
      reveal: REVEAL,
      nav: back,
    });
    renderApp('/session/482913/console');
    await screen.findAllByText('La question ?');
    expect(alts()).toEqual(['Picture 0', 'Picture 1']);
  });

  it('the standings come after a graded question’s reveal, never after a poll’s', async () => {
    const standings = { name: live.control.showStandings };
    hookState.value = view({
      state: GameState.Reveal,
      question: question('single_choice'),
      reveal: REVEAL,
    });
    const graded = renderApp('/session/482913/console');
    expect(await screen.findByRole('button', standings)).toBeInTheDocument();
    graded.unmount();
    hookState.value = view({
      state: GameState.Reveal,
      question: question('poll'),
      reveal: revealed([], { Alpha: 2, Beta: 1 }),
    });
    renderApp('/session/482913/console');
    await screen.findAllByText('La question ?');
    expect(screen.queryByRole('button', standings)).toBeNull();
  });

  it('says how many people found it, never how many right ticks', async () => {
    const tally = { answered: 4, right: 3, counts: { Alpha: 4, Beta: 3, Gamma: 1 } };
    hookState.value = view({
      state: GameState.Reveal,
      question: question('multiple_choice'),
      reveal: revealed(['Alpha', 'Beta'], {}, { tally }),
    });
    renderApp('/session/482913/console');
    const said = live.control.statusFound_other.replace('{{count}}', '3').replace('{{total}}', '4');
    expect(await screen.findByText(said)).toBeInTheDocument();
  });

  it('tells the host the right choices while they are played, not an order’s', async () => {
    const played = (type: string, correct: string[]) => {
      hookState.value = view({
        state: GameState.Answering,
        question: question(type),
        outline: [{ index: 0, type: type as never, prompt: '', timeLimitS: 20, correct }],
      });
      return renderApp('/session/482913/console');
    };
    const choice = played('multiple_choice', ['Alpha', 'Gamma']);
    expect(await screen.findByText('Alpha · Gamma')).toBeInTheDocument();
    choice.unmount();
    played('ordering', ['Gamma', 'Alpha', 'Beta']);
    await screen.findAllByText('La question ?');
    expect(screen.queryByText(live.control.answerKey)).toBeNull();
  });
});
