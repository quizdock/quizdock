import { GameState } from '@quiz-dock/contracts';
import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GameView } from '../game/use-game-session';
import { renderApp } from '../test/harness';
import { interactionOf, revealed } from '../test/live';

const { fakeSocket, hookState } = vi.hoisted(() => ({
  fakeSocket: { emit: vi.fn(), once: vi.fn(), off: vi.fn(), on: vi.fn() },
  hookState: { value: null as unknown },
}));

vi.mock('../game/use-game-session', () => ({
  useGameSession: () => ({ view: hookState.value, socket: fakeSocket, markJoined: vi.fn() }),
}));

const view = (partial: Partial<GameView>): GameView => ({
  status: 'ready',
  error: null,
  state: GameState.Lobby,
  questionIndex: -1,
  totalQuestions: 0,
  question: null,
  slide: null,
  answerCount: null,
  reveal: null,
  result: null,
  leaderboard: null,
  podium: null,
  feedbackEnabled: true,
  players: [],
  answerAccepted: null,
  answerRefusal: null,
  answerAckAt: null,
  answerPending: false,
  lobbyCount: null,
  fullCapture: false,
  personalTracking: true,
  pickOwnName: true,
  participantAccess: 'account',
  joinLocked: false,
  defaultPresence: 'room',
  keepResults: true,
  kicked: null,
  connectionLost: false,
  mode: 'manual',
  paused: false,
  still: false,
  pausedRemainingMs: null,
  autoNextAt: null,
  autoNextMs: null,
  autoNextPeriod: null,
  roomAudio: null,
  musicSettings: null,
  quizTitle: null,
  quizId: null,
  quizDescription: null,
  outline: [],
  outlineSlides: [],
  preload: null,
  mediaControl: null,
  quizHasSound: null,
  theme: null,
  gameAudioTarget: null,
  quizHasMedia: null,
  readiness: null,
  mediaPosition: null,
  mediaWait: null,
  nav: null,
  joinBaseUrl: null,
  youReady: false,
  sounds: null,
  motion: null,
  listed: null,
  hint: null,
  fifty: null,
  hintsEnabled: true,
  roomName: null,
  hostName: null,
  standings: null,
  selection: null,
  scores: null,
  lobbyStartAt: null,
  language: null,
  roomLanguage: '',
  rateable: null,
  ...partial,
});

/** A question drawn on a gradient, as the projection received it. */
const withBackground = {
  questionIndex: 0,
  type: 'single_choice',
  prompt: 'Sur fond ?',
  interaction: interactionOf('single_choice'),
  startedAt: 0,
  endsAt: 0,
  timeLimitS: 20,
  background: { gradient: { angle: 90, colors: ['#ff0000', '#0000ff'] } },
  textTone: 'light',
  textOutline: true,
} as never;

const gradientOnScreen = () =>
  [...document.querySelectorAll<HTMLElement>('[style]')].some((el) =>
    el.style.backgroundImage.includes('linear-gradient'),
  );

describe('ScreenPage (projection)', () => {
  afterEach(() => vi.clearAllMocks());

  describe('on a slide', () => {
    const slide = {
      slideIndex: 0,
      questionIndex: 0,
      blocks: [{ type: 'heading', id: 'h', text: 'Welcome', level: 1, align: 'center' }],
      background: null,
      textTone: 'light',
      textOutline: false,
      displayDelayS: 20,
    } as never;
    const show = (partial: Parameters<typeof view>[0]) => {
      hookState.value = view({ state: GameState.SlideShow, slide, ...partial });
      return renderApp('/session/482913/projection');
    };

    it('counts down to the next step when the game leaves it by itself', async () => {
      show({ mode: 'auto', autoNextAt: Date.now() + 9_500, autoNextMs: 20_000 });
      expect(await screen.findByRole('timer')).toHaveTextContent('10');
      expect(screen.getAllByText('482913')).toHaveLength(1);
    });

    it('stands at its whole time while the game is paused', async () => {
      show({ mode: 'auto', paused: true, autoNextMs: 20_000 });
      expect(await screen.findByRole('timer')).toHaveTextContent('⏸ 20');
    });

    it('has no clock when the host is the one to go on', async () => {
      show({ mode: 'manual' });
      expect(await screen.findByText('482913')).toBeInTheDocument();
      expect(screen.queryByRole('timer')).toBeNull();
    });
  });

  it('draws a question on its background while it is played (audit F15)', async () => {
    hookState.value = view({
      state: GameState.Answering,
      questionIndex: 0,
      question: withBackground,
    });
    renderApp('/session/482913/projection');
    await screen.findByText('Sur fond ?');
    expect(gradientOnScreen()).toBe(true);
  });

  it('says over the screen that its connection is lost (audit F9)', async () => {
    hookState.value = view({
      state: GameState.Answering,
      questionIndex: 0,
      question: withBackground,
      connectionLost: true,
    });
    renderApp('/session/482913/projection');
    expect(await screen.findByRole('status')).toHaveTextContent('Connection lost');
  });

  it('never draws the podium on the last question’s background (audit F15)', async () => {
    hookState.value = view({
      state: GameState.Podium,
      questionIndex: 0,
      question: withBackground,
      podium: {
        podium: [{ nickname: 'Ann', score: 900, rank: 1 }],
        feedbackEnabled: true,
      } as never,
    });
    renderApp('/session/482913/projection');
    await screen.findByText('Ann');
    expect(gradientOnScreen()).toBe(false);
  });
});

/**
 * The hooks an instance's override.css targets (https://quizdock.github.io/docs/admin/branding/):
 * they must survive changes to the markup. See also branding-hooks.test.ts.
 */
describe('ScreenPage: the branding hooks (lot 5)', () => {
  afterEach(() => vi.clearAllMocks());

  it('a question: the screen, its state, the clock, the prompt, the answers by colour', async () => {
    const now = Date.now();
    hookState.value = view({
      state: GameState.Answering,
      questionIndex: 0,
      question: {
        ...(withBackground as object),
        interaction: interactionOf('single_choice', [
          { id: 'a', text: 'Yes', color: 'red', shape: 'triangle' },
          { id: 'b', text: 'No', color: 'blue', shape: 'diamond' },
        ]),
        startedAt: now - 2_000,
        endsAt: now + 18_000,
      } as never,
    });
    const { container } = renderApp('/session/482913/projection');
    await screen.findByText('Sur fond ?');
    const $ = (sel: string) => container.querySelector(sel);
    expect($('.qd-screen[data-state="ANSWERING"]')).not.toBeNull();
    expect($('.qd-timer[data-tone="ok"]')).not.toBeNull();
    expect($('.qd-prompt')).toHaveTextContent('Sur fond ?');
    expect($('.qd-answers .qd-answer[data-color="red"]')).toHaveTextContent('Yes');
  });

  it('a question’s picture sits where its author placed it, and the count goes up to the top band', async () => {
    const now = Date.now();
    hookState.value = view({
      state: GameState.Answering,
      questionIndex: 0,
      answerCount: { answered: 3, total: 8 },
      question: {
        questionIndex: 0,
        type: 'single_choice',
        prompt: 'Which city is this?',
        media: {
          visual: { kind: 'image', url: '/m/paris.webp', alt: 'Paris' },
          audio: null,
          position: 'left',
        },
        interaction: interactionOf('single_choice', [
          { id: 'a', text: 'Lyon', color: 'red', shape: 'triangle' },
          { id: 'b', text: 'Paris', color: 'blue', shape: 'diamond' },
        ]),
        startedAt: now - 2_000,
        endsAt: now + 18_000,
      } as never,
    });
    const { container } = renderApp('/session/482913/projection');
    const picture = await screen.findByRole('img', { name: 'Paris' });
    // Left of the text: the picture comes first in the row, the prompt after it.
    expect(
      picture.compareDocumentPosition(
        screen.getByRole('heading', { name: 'Which city is this?' }),
      ) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // The count joins the clock in the top band; no band below.
    expect(container.querySelector('.qd-band .qd-answered')).toHaveTextContent('3 / 8');
    expect(container.querySelectorAll('.qd-band')).toHaveLength(1);
  });

  it.each([
    ['behind', 'laid over the picture, cropped to fill', false],
    ['alone', 'in the text’s place: the prompt is only for screen readers', true],
  ] as const)('a picture %s: %s', async (position, _, promptHidden) => {
    const now = Date.now();
    hookState.value = view({
      state: GameState.Answering,
      questionIndex: 0,
      question: {
        questionIndex: 0,
        type: 'single_choice',
        prompt: 'Which city is this?',
        media: {
          visual: { kind: 'image', url: '/m/paris.webp', alt: 'Paris' },
          audio: null,
          position,
        },
        interaction: interactionOf('single_choice', [
          { id: 'a', text: 'Lyon', color: 'red', shape: 'triangle' },
          { id: 'b', text: 'Paris', color: 'blue', shape: 'diamond' },
        ]),
        startedAt: now - 2_000,
        endsAt: now + 18_000,
      } as never,
    });
    const { container } = renderApp('/session/482913/projection');
    const picture = await screen.findByRole('img', { name: 'Paris' });
    const prompt = screen.getByRole('heading', { name: 'Which city is this?' });
    expect(prompt.classList.contains('sr-only')).toBe(promptHidden);
    expect(picture.classList.contains('object-cover')).toBe(position === 'behind');
    // The answers come after the media, below it.
    const answers = container.querySelector('.qd-answers')!;
    expect(
      picture.compareDocumentPosition(answers) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('the reveal keeps the question’s picture, sharp, its sound left out', async () => {
    hookState.value = view({
      state: GameState.Reveal,
      questionIndex: 0,
      question: {
        questionIndex: 0,
        type: 'single_choice',
        prompt: 'Which city is this?',
        media: {
          visual: { kind: 'image', url: '/m/paris.webp', alt: 'Paris' },
          audio: { url: '/m/bells.mp3', durationMs: 4000, peaks: [], gainDb: 0, size: 'm' },
          position: 'left',
          style: { revealS: 20 },
        },
        interaction: interactionOf('single_choice', [
          { id: 'a', text: 'Lyon', color: 'red', shape: 'triangle' },
          { id: 'b', text: 'Paris', color: 'blue', shape: 'diamond' },
        ]),
        startedAt: 0,
        endsAt: 0,
      } as never,
      reveal: revealed(['b'], { a: 1, b: 3 }),
    });
    const { container } = renderApp('/session/482913/projection');
    const picture = await screen.findByRole('img', { name: 'Paris' });
    // Where its author placed it (left of the text), and not blurred.
    expect(
      picture.compareDocumentPosition(
        screen.getByRole('heading', { name: 'Which city is this?' }),
      ) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(picture.style.filter).toBe('');
    expect(picture.style.animation).toBe('');
    expect(container.querySelector('audio')).toBeNull();
    expect(container.querySelector('.qd-answers')).not.toBeNull();
  });

  it.each([
    ['a video', { kind: 'video', source: 'upload', url: '/m/clip.mp4', gainDb: 0 }],
    ['no visual', null],
  ] as const)('the reveal of a question with %s shows no media', async (_, visual) => {
    hookState.value = view({
      state: GameState.Reveal,
      questionIndex: 0,
      question: {
        questionIndex: 0,
        type: 'single_choice',
        prompt: 'Which song?',
        media: {
          visual,
          audio: { url: '/m/song.mp3', durationMs: 4000, peaks: [], gainDb: 0, size: 'm' },
        },
        interaction: interactionOf('single_choice', [
          { id: 'a', text: 'This one', color: 'red', shape: 'triangle' },
        ]),
        startedAt: 0,
        endsAt: 0,
      } as never,
      reveal: revealed(['a'], { a: 1 }),
    });
    const { container } = renderApp('/session/482913/projection');
    await screen.findByRole('heading', { name: 'Which song?' });
    expect(container.querySelector('video, audio, img')).toBeNull();
  });

  it('has no sound button of its own: the console controls its sound (#150)', async () => {
    hookState.value = view({ state: GameState.Lobby });
    renderApp('/session/482913/projection');
    expect(await screen.findByText('482913')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mute' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Turn audio on' })).toBeNull();
  });

  it('the lobby: how to join, and who is in', async () => {
    hookState.value = view({
      state: GameState.Lobby,
      players: [{ playerId: 'p1', nickname: 'Ada' }],
    });
    const { container } = renderApp('/session/482913/projection');
    await screen.findByText('Ada');
    const $ = (sel: string) => container.querySelector(sel);
    expect($('.qd-screen[data-state="LOBBY"] .qd-lobby .qd-join-pin')).toHaveTextContent('482913');
    expect($('.qd-join-qr svg')).not.toBeNull();
    expect($('.qd-roster')).toHaveTextContent('Ada');
  });

  it('the lobby rings green who said they are ready, their media loaded or not', async () => {
    hookState.value = view({
      state: GameState.Lobby,
      players: [
        { playerId: 'p1', nickname: 'Ada' },
        { playerId: 'p2', nickname: 'Bob' },
      ],
      readiness: {
        questionIndex: 0,
        ready: 0,
        total: 2,
        lobby: true,
        screens: { ready: 1, total: 1 },
        players: [
          { playerId: 'p1', ready: false, pressed: true },
          { playerId: 'p2', ready: false, pressed: false },
        ],
      },
    });
    const { container } = renderApp('/session/482913/projection');
    await screen.findByText('Ada');
    const rings = [...container.querySelectorAll('.qd-roster li')].map((li) =>
      li.innerHTML.includes('ring-success'),
    );
    expect(rings).toEqual([true, false]);
  });

  it('the standings after a question: the top three apart, then down to the tenth', async () => {
    const top = Array.from({ length: 12 }, (_, i) => ({
      nickname: `P${i + 1}`,
      score: 1200 - i * 100,
      rank: i + 1,
    }));
    hookState.value = view({
      state: GameState.Leaderboard,
      questionIndex: 0,
      totalQuestions: 3,
      leaderboard: { top },
    });
    const { container } = renderApp('/session/482913/projection');
    await screen.findByText('P1');
    const $$ = (sel: string) => [...container.querySelectorAll<HTMLElement>(sel)];
    expect($$('.qd-standings-leader').map((el) => el.dataset.rank)).toEqual(['1', '2', '3']);
    expect($$('.qd-standings-leader')[0]).toHaveTextContent('P1');
    // Laid out without a height (no layout here), every row up to the tenth.
    expect($$('.qd-leaderboard-row').map((el) => el.dataset.rank)).toEqual([
      '4',
      '5',
      '6',
      '7',
      '8',
      '9',
      '10',
    ]);
    expect(screen.queryByText('P11')).toBeNull();
  });

  it.each([
    ['tall', 300, 1, ['4', '5', '6', '7', '8']],
    ['wide', 1000, 2, ['4', '5', '6', '7', '8', '9', '10']],
  ])(
    'the standings on a %s screen keep the rows it has the height for, none cut',
    async (_, width, columns, ranks) => {
      // A board 400px high, its top three 200px, each row 40px: five rows under them, in
      // one column; a wide board lays the seven in two.
      vi.stubGlobal(
        'ResizeObserver',
        class {
          observe() {}
          disconnect() {}
        },
      );
      const height = (el: HTMLElement) =>
        el.classList.contains('qd-standings-top')
          ? 200
          : el.classList.contains('qd-leaderboard-row')
            ? 40
            : el.classList.contains('qd-leaderboard')
              ? Math.ceil(el.children.length / Number(el.dataset.columns)) * 40
              : 0;
      const offset = vi
        .spyOn(HTMLElement.prototype, 'offsetHeight', 'get')
        .mockImplementation(function (this: HTMLElement) {
          return height(this);
        });
      const client = vi
        .spyOn(HTMLElement.prototype, 'clientHeight', 'get')
        .mockImplementation(function (this: HTMLElement) {
          return this.classList.contains('qd-standings') ? 400 : 0;
        });
      const wide = vi
        .spyOn(HTMLElement.prototype, 'clientWidth', 'get')
        .mockImplementation(function (this: HTMLElement) {
          return this.classList.contains('qd-standings') ? width : 0;
        });
      hookState.value = view({
        state: GameState.Leaderboard,
        questionIndex: 0,
        totalQuestions: 3,
        leaderboard: {
          top: Array.from({ length: 10 }, (_, i) => ({
            nickname: `P${i + 1}`,
            score: 1000 - i * 50,
            rank: i + 1,
          })),
        },
      });
      const { container } = renderApp('/session/482913/projection');
      await screen.findByText('P1');
      expect(
        [...container.querySelectorAll<HTMLElement>('.qd-leaderboard-row')].map(
          (el) => el.dataset.rank,
        ),
      ).toEqual(ranks);
      expect(
        container.querySelector<HTMLElement>('.qd-standings .qd-leaderboard')?.dataset.columns,
      ).toBe(String(columns));
      offset.mockRestore();
      client.mockRestore();
      wide.mockRestore();
      vi.unstubAllGlobals();
    },
  );

  it('the standings of two players: their cards alone', async () => {
    hookState.value = view({
      state: GameState.Leaderboard,
      questionIndex: 0,
      totalQuestions: 3,
      leaderboard: {
        top: [
          { nickname: 'Ann', score: 900, rank: 1 },
          { nickname: 'Bob', score: 700, rank: 2 },
        ],
      },
    });
    const { container } = renderApp('/session/482913/projection');
    await screen.findByText('Ann');
    expect(container.querySelectorAll('.qd-standings-leader')).toHaveLength(2);
    expect(container.querySelector('.qd-standings .qd-leaderboard')).toBeNull();
  });

  it('the podium, step by step', async () => {
    hookState.value = view({
      state: GameState.Podium,
      podium: {
        podium: [
          { nickname: 'Ann', score: 900, rank: 1 },
          { nickname: 'Bob', score: 700, rank: 2 },
        ],
        feedbackEnabled: true,
      } as never,
    });
    const { container } = renderApp('/session/482913/projection');
    await screen.findByText('Ann');
    expect(container.querySelector('.qd-podium .qd-podium-step[data-rank="1"]')).toHaveTextContent(
      'Ann',
    );
  });
});
