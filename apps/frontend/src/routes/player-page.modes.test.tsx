import { GameState } from '@quiz-dock/contracts';
import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GameView } from '../game/use-game-session';
import { renderApp } from '../test/harness';
import { resetMixerForTests } from '../game/media/audio-mixer';

const { fakeSocket, hookState } = vi.hoisted(() => ({
  fakeSocket: { emit: vi.fn(), emitWithAck: vi.fn(() => Promise.resolve({ ok: true })) },
  hookState: { value: null as unknown },
}));

vi.mock('../game/media/media-pool', () => ({
  claimMediaElements: () => undefined,
  mediaElementsClaimed: () => true,
}));
vi.mock('../game/media/audio-unlock', () => ({
  unlockAudio: () => Promise.resolve(true),
  useAudioUnlocked: () => true,
  audioContext: () => null,
  isAudioUnlocked: () => true,
}));
vi.mock('../game/media/question-media-stage', () => ({
  FollowedWaveform: () => <div data-testid="followed" />,
  QuestionMediaStage: () => <div data-testid="stage" />,
}));
vi.mock('../game/use-game-session', async (original) => ({
  ...(await original<typeof import('../game/use-game-session')>()),
  useGameSession: () => ({
    view: hookState.value,
    socket: fakeSocket,
    markJoined: vi.fn(),
    markReady: vi.fn(),
    showOnScreen: vi.fn(),
    submitAnswer: vi.fn(),
  }),
}));
vi.mock('../game/game-client', () => ({
  joinSession: vi.fn(),
  peekSession: () => Promise.resolve({ hasSound: false, participantAccess: 'account' }),
  loadPlayerSession: () => ({ pin: '771122', nickname: 'Bob', sessionToken: 't', playerId: 'p1' }),
  loadAvatarSeed: () => null,
  loadNickname: () => '',
  saveNickname: () => undefined,
  clearPlayerSession: () => undefined,
  saveAvatarSeed: () => undefined,
  disconnectGame: () => undefined,
}));

const { INITIAL_VIEW } = await vi.importActual<typeof import('../game/use-game-session')>(
  '../game/use-game-session',
);
const view = (partial: Partial<GameView>): GameView => ({
  ...INITIAL_VIEW,
  status: 'ready',
  ...partial,
});
const OPTIONS = ['Alpha', 'Beta', 'Gamma'].map((text, i) => ({
  id: text,
  text,
  color: ['red', 'blue', 'yellow'][i],
  shape: ['triangle', 'diamond', 'circle'][i],
}));
const question = (type: string, over: Record<string, unknown> = {}) => {
  const now = Date.now();
  return {
    questionIndex: 0,
    type,
    prompt: 'La question ?',
    options: OPTIONS,
    startedAt: now - 1_000,
    endsAt: now + 20_000,
    timeLimitS: 20,
    ...over,
  } as never;
};

describe('the phone, by what the question’s type offers', () => {
  afterEach(() => {
    resetMixerForTests();
    vi.clearAllMocks();
  });

  /** The zone the answer's control sits in, under the prompt. */
  const answerZone = async (type: string, over: Record<string, unknown> = {}) => {
    hookState.value = view({
      state: GameState.Answering,
      questionIndex: 0,
      question: question(type, over),
    });
    const { container, unmount } = renderApp('/join/771122');
    await screen.findByText('La question ?');
    const send = screen.queryByRole('button', { name: 'Valider ma réponse' });
    const control = send ?? container.querySelector('.qd-answers')!;
    let zone = control.parentElement!;
    while (!zone.className.includes('overscroll-y-contain')) zone = zone.parentElement!;
    const pinned = zone.className.includes('sticky');
    unmount();
    return pinned;
  };

  it('tiles to tap are pinned to the bottom of the phone', async () => {
    expect(await answerZone('single_choice')).toBe(true);
    expect(await answerZone('poll')).toBe(true);
    expect(await answerZone('multiple_choice')).toBe(true);
  });

  it('an order to put right and a typed answer stay in the flow: the keyboard would fight a pin', async () => {
    expect(await answerZone('ordering')).toBe(false);
    expect(await answerZone('numeric', { options: undefined })).toBe(false);
    expect(await answerZone('text_input', { options: undefined })).toBe(false);
  });

  it('a poll has no right answer: its reveal thanks, with no verdict', async () => {
    hookState.value = view({
      state: GameState.Reveal,
      questionIndex: 0,
      question: question('poll'),
      reveal: { distribution: { Alpha: 2, Beta: 1 } } as never,
      result: { correct: false, points: 0, totalScore: 0, rank: 1 } as never,
    });
    renderApp('/join/771122');
    expect(await screen.findByText('Merci pour ton avis !')).toBeInTheDocument();
  });

  it('the reveal shows the right answer as its mode says it: the options marked, an order in words', async () => {
    hookState.value = view({
      state: GameState.Reveal,
      questionIndex: 0,
      question: question('single_choice'),
      reveal: { distribution: { Alpha: 2 }, correctOptionIds: ['Alpha'] } as never,
    });
    const choice = renderApp('/join/771122');
    await screen.findByText('Réponses révélées…');
    const marked = [...choice.container.querySelectorAll('.qd-answers [data-correct]')];
    expect(marked.map((el) => el.getAttribute('data-correct'))).toEqual(['true', 'false', 'false']);
    choice.unmount();
    hookState.value = view({
      state: GameState.Reveal,
      questionIndex: 0,
      question: question('ordering'),
      reveal: { distribution: {}, correctValue: ['Gamma', 'Alpha', 'Beta'] } as never,
    });
    const order = renderApp('/join/771122');
    expect(await screen.findByText('Gamma → Alpha → Beta')).toBeInTheDocument();
    order.unmount();
    hookState.value = view({
      state: GameState.Reveal,
      questionIndex: 0,
      question: question('numeric', { options: undefined }),
      reveal: { distribution: {}, correctValue: 42 } as never,
    });
    renderApp('/join/771122');
    expect(await screen.findByText('42')).toBeInTheDocument();
  });

  it('a graded question’s reveal gives no thanks: its verdict, or that the answers are out', async () => {
    hookState.value = view({
      state: GameState.Reveal,
      questionIndex: 0,
      question: question('single_choice'),
      reveal: { distribution: { Alpha: 2 }, correctOptionIds: ['Alpha'] } as never,
    });
    renderApp('/join/771122');
    expect(await screen.findByText('Réponses révélées…')).toBeInTheDocument();
    expect(screen.queryByText('Merci pour ton avis !')).toBeNull();
  });
});
