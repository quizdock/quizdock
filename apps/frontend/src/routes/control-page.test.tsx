import { BUILTIN_THEME_VALUES, GameState, silentMusic } from '@quiz-dock/contracts';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GameView } from '../game/use-game-session';
import i18n from '../i18n';
import { mockApi, renderApp } from '../test/harness';
import { shown, shownLike } from '../test/shown';
import { interactionOf } from '../test/live';

const { fakeSocket, hookState } = vi.hoisted(() => ({
  // `once`/`off`: an emit with an ack also listens for the server's `error`.
  fakeSocket: { emit: vi.fn(), once: vi.fn(), off: vi.fn() },
  // `roles`: every session the page opened, by role.
  hookState: { value: null as unknown, roles: new Set<string>() },
}));

vi.mock('../game/use-game-session', () => ({
  useGameSession: (_pin: string, role: string) => {
    hookState.roles.add(role);
    return { view: hookState.value, socket: fakeSocket, markJoined: vi.fn() };
  },
}));

const QUESTION = {
  prompt: 'Capitale ?',
  interaction: interactionOf('single_choice'),
} as never;
const view = (partial: Partial<GameView>): GameView => ({
  status: 'ready',
  error: null,
  state: GameState.Lobby,
  questionIndex: -1,
  totalQuestions: 3, // a quiz picked: a lobby with none has 0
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

const quiz = (id: string, title: string, over: Record<string, unknown> = {}) => ({
  id,
  ownerId: 'me',
  title,
  description: null,
  coverMediaId: null,
  status: 'ready',
  language: 'fr',
  feedbackEnabled: true,
  mediaTailS: 0,
  questionCount: 3,
  license: null,
  tags: [],
  editable: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  archivedAt: null,
  ...over,
});

// Some tests hold the clock, to read the seconds shown.
afterEach(() => vi.useRealTimers());

describe('ControlPage: who is ready in the lobby (#104)', () => {
  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.clearAllMocks();
  });

  it('shows one count of the participants, and each one’s state', async () => {
    localStorage.setItem('live.localUser', 'Animateur');
    hookState.value = view({
      players: [
        { playerId: 'p1', nickname: 'Ada' },
        { playerId: 'p2', nickname: 'Bob' },
        { playerId: 'p3', nickname: 'Cy' },
      ],
      readiness: {
        questionIndex: 0,
        ready: 1,
        total: 3,
        lobby: true,
        screens: { ready: 0, total: 0 },
        players: [
          { playerId: 'p1', ready: true, pressed: true },
          { playerId: 'p2', ready: false, pressed: true },
          { playerId: 'p3', ready: false, pressed: false },
        ],
      },
    });
    renderApp('/session/482913/console');
    expect(await screen.findByTestId('readiness')).toHaveTextContent('Ready: 1 / 3 participants');
    // In Ada's row (the column's head says Prêt too).
    expect(
      within(screen.getByRole('row', { name: /Ada/ })).getByLabelText('Ready'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Ready, loading the media')).toBeInTheDocument(); // Bob
  });
});

describe('ControlPage: the Projection tab (audit F9)', () => {
  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.clearAllMocks();
  });

  it('shows the screen from the console’s own session, without opening a second one', async () => {
    localStorage.setItem('live.localUser', 'Animateur');
    hookState.roles.clear();
    hookState.value = view({
      state: GameState.Answering,
      questionIndex: 0,
      totalQuestions: 3,
      question: {
        questionIndex: 0,
        type: 'single_choice',
        prompt: 'Capitale ?',
        interaction: interactionOf('single_choice'),
        media: null,
        startedAt: Date.now(),
        endsAt: Date.now() + 20_000,
      } as never,
      answerCount: { answered: 0, total: 3 },
    });
    renderApp('/session/482913/console');
    fireEvent.click(await screen.findByRole('tab', { name: /Projection/ }));
    expect(await screen.findByRole('heading', { name: 'Capitale ?' })).toBeInTheDocument();
    expect([...hookState.roles]).toEqual(['host']);
  });
});

describe('ControlPage: the answers in the quiz’s theme', () => {
  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.clearAllMocks();
  });

  it('shows the theme’s marks and colours on the answers, and nothing else of it', async () => {
    localStorage.setItem('live.localUser', 'Animateur');
    const theme = { ...BUILTIN_THEME_VALUES.classic, markers: 'letters' as const };
    hookState.value = view({
      state: GameState.Answering,
      questionIndex: 0,
      totalQuestions: 3,
      question: {
        questionIndex: 0,
        type: 'single_choice',
        prompt: 'Capitale ?',
        interaction: interactionOf('single_choice', [
          { id: 'a', text: 'Paris', color: 'green', shape: 'circle' },
          { id: 'b', text: 'Lyon', color: 'red', shape: 'square' },
        ]),
        media: null,
        startedAt: Date.now(),
        endsAt: Date.now() + 20_000,
      } as never,
      answerCount: { answered: 0, total: 3 },
      theme,
    });
    // On a phone the console draws the answers itself; wider, the projection's preview does.
    const wide = window.matchMedia;
    window.matchMedia = ((query: string) => ({ ...wide(query), matches: false })) as typeof wide;
    renderApp('/session/482913/console');
    const mark = await screen.findByText('B');
    window.matchMedia = wide;
    const scope = mark.closest<HTMLElement>('.contents');
    expect(scope?.style.getPropertyValue('--answer-red')).toBe(theme.slots.red.color);
    expect(scope?.style.getPropertyValue('--primary')).toBe('');
  });
});

describe('ControlPage: the room’s name (#89)', () => {
  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.clearAllMocks();
  });

  it('shows the default name, then renames the room from its lobby', async () => {
    localStorage.setItem('live.localUser', 'Animateur');
    hookState.value = view({ hostName: 'Billy', quizTitle: 'Capitals' });
    renderApp('/session/482913/console');
    expect(await screen.findByRole('heading', { name: "Billy's lobby" })).toBeInTheDocument();
    expect(screen.getByText('Capitals')).toBeInTheDocument(); // the quiz, under the room

    fireEvent.click(screen.getByRole('button', { name: 'Rename the lobby' }));
    const input = screen.getByRole('textbox', { name: 'Lobby name' });
    fireEvent.change(input, { target: { value: 'Soirée quiz' } });
    fireEvent.submit(input.closest('form')!);
    expect(fakeSocket.emit).toHaveBeenCalledWith('host:room-name', {
      pin: '482913',
      name: 'Soirée quiz',
    });
  });
});

describe('ControlPage: the lobby’s settings, kept for the next ones', () => {
  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it('sets under the invitation where participants play, in the lobby only', async () => {
    localStorage.setItem('live.localUser', 'Animateur');
    hookState.value = view({});
    const { unmount } = renderApp('/session/482913/console');
    const group = await screen.findByRole('group', { name: 'Participants' });
    expect(within(group).getByRole('button', { name: 'On site' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    fireEvent.click(within(group).getByRole('button', { name: 'Remote' }));
    expect(fakeSocket.emit).toHaveBeenCalledWith('host:options', {
      pin: '482913',
      defaultPresence: 'remote',
    });
    unmount();
    hookState.value = view({ state: GameState.Podium, podium: { podium: [] } });
    renderApp('/session/482913/console');
    await screen.findByRole('button', { name: /Back to the lobby/ });
    expect(screen.queryByRole('group', { name: 'Participants' })).toBeNull();
  });

  /** The PATCH bodies sent to the preferences. */
  const saved = (api: ReturnType<typeof mockApi>) =>
    api.mock.calls
      .filter(([, init]) => (init as RequestInit)?.method === 'PATCH')
      .map(([, init]) => JSON.parse(String((init as RequestInit).body)));
  const openDefaults = async () => {
    const button = await screen.findByRole('button', {
      name: shown('live:control.lobbyDefaults.open'),
    });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    return within(
      await screen.findByRole('dialog', { name: shown('live:control.lobbyDefaults.title') }),
    );
  };

  it('says each setting with its value, and saves only those ticked', async () => {
    localStorage.setItem('live.localUser', 'Animateur');
    hookState.value = view({ defaultPresence: 'remote', roomLanguage: 'tr', motion: false });
    const api = mockApi([
      { method: 'GET', path: '/me/preferences', body: {} },
      { method: 'PATCH', path: '/me/preferences', body: {} },
    ]);
    renderApp('/session/482913/console');
    const dialog = await openDefaults();
    expect(saved(api)).toEqual([]); // opening saves nothing
    // Nothing kept yet: all proposed; the names are not, without accounts.
    const boxes = dialog.getAllByRole('checkbox');
    expect(boxes).toHaveLength(3);
    boxes.forEach((box) => expect(box).toBeChecked());
    expect(dialog.getByRole('checkbox', { name: /Participants\s*Remote/ })).toBeChecked();
    fireEvent.click(boxes[2]); // the animations
    fireEvent.click(dialog.getByRole('button', { name: shown('live:control.lobbyDefaults.save') }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(saved(api)).toEqual([{ lobby: { defaultPresence: 'remote', audienceLanguage: 'tr' } }]);
  });

  it('opens on what is kept; what this lobby does not offer stays as it was', async () => {
    localStorage.setItem('live.localUser', 'Animateur');
    hookState.value = view({});
    const api = mockApi([
      {
        method: 'GET',
        path: '/me/preferences',
        body: { lobby: { defaultPresence: 'remote', pickOwnName: true } },
      },
      { method: 'PATCH', path: '/me/preferences', body: {} },
    ]);
    renderApp('/session/482913/console');
    const dialog = await openDefaults();
    const [presence, language, motion] = dialog.getAllByRole('checkbox');
    expect(presence).toBeChecked();
    expect(language).not.toBeChecked();
    expect(motion).not.toBeChecked();
    fireEvent.click(presence);
    fireEvent.click(dialog.getByRole('button', { name: shown('live:control.lobbyDefaults.save') }));
    await waitFor(() => expect(saved(api)).toEqual([{ lobby: { pickOwnName: true } }]));
  });

  it('says when they could not be saved, and stays open', async () => {
    localStorage.setItem('live.localUser', 'Animateur');
    hookState.value = view({});
    mockApi([
      { method: 'GET', path: '/me/preferences', body: {} },
      { method: 'PATCH', path: '/me/preferences', status: 500, body: { code: 'internal' } },
    ]);
    renderApp('/session/482913/console');
    const dialog = await openDefaults();
    fireEvent.click(dialog.getByRole('button', { name: shown('live:control.lobbyDefaults.save') }));
    expect(await dialog.findByRole('alert')).toHaveTextContent(
      shownLike('live:control.lobbyDefaults.failed'),
    );
  });
});

describe('ControlPage: the room’s next quiz (#89)', () => {
  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it('at the podium, the room goes back to its lobby, results kept', async () => {
    localStorage.setItem('live.localUser', 'Animateur');
    hookState.value = view({
      state: GameState.Podium,
      quizId: 'q1',
      podium: { podium: [{ nickname: 'Ada', score: 900, rank: 1 }] },
    });
    renderApp('/session/482913/console');
    fireEvent.click(await screen.findByRole('button', { name: /Back to the lobby/ }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Back to the lobby' }));
    expect(fakeSocket.emit).toHaveBeenCalledWith(
      'host:back-to-lobby',
      { pin: '482913', archive: true },
      expect.any(Function),
    );
  });

  it('a quiz in progress is stopped from its menu, its scores kept or not', async () => {
    localStorage.setItem('live.localUser', 'Animateur');
    hookState.value = view({ state: GameState.Answering, quizId: 'q1' });
    renderApp('/session/482913/console');
    // One Stop, its two ways of equal weight in its menu.
    fireEvent.click(await screen.findByRole('button', { name: 'Stop' }));
    expect(screen.getByText('Close the lobby…')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Stop the quiz…'));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('checkbox'));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Stop the quiz' }));
    expect(fakeSocket.emit).toHaveBeenCalledWith(
      'host:back-to-lobby',
      { pin: '482913', archive: false },
      expect.any(Function),
    );
  });

  it('a room opened from a selection shows it: played ticked, the next one picked', async () => {
    localStorage.setItem('live.localUser', 'Animateur');
    hookState.value = view({
      state: GameState.Lobby,
      quizId: 'q2',
      selection: {
        id: 's1',
        name: 'Vendredi soir',
        items: [
          { quizId: 'q1', title: 'Géographie', played: true },
          { quizId: 'q2', title: 'Histoire', played: false },
          { quizId: 'q3', title: 'Music', played: false },
        ],
        nextQuizId: 'q2',
      },
    });
    renderApp('/session/482913/console');
    expect(await screen.findByText(/Selection: Vendredi soir/)).toHaveTextContent('2 of 3');
    expect(screen.getByText('Histoire').closest('li')).toHaveTextContent('next');
    // A selection already: nothing to save.
    expect(screen.queryByRole('button', { name: /Save as a selection/ })).toBeNull();
  });

  it('a room that played quizzes, from no selection, can be saved as one', async () => {
    localStorage.setItem('live.localUser', 'Animateur');
    const fetchMock = mockApi([
      {
        method: 'POST',
        path: '/selections/from-room',
        status: 201,
        body: { id: 'saved', name: 'Lobby', items: [] },
      },
    ]);
    hookState.value = view({
      state: GameState.Lobby,
      quizId: '',
      totalQuestions: 0,
      standings: { quizzesPlayed: 2, playedQuizIds: ['q1', 'q2'], top: [] },
    });
    renderApp('/session/482913/console');
    fireEvent.click(await screen.findByRole('button', { name: /Save as a selection/ }));
    expect(await screen.findByRole('link', { name: /Saved as a selection/ })).toHaveAttribute(
      'href',
      '/selections/saved',
    );
    const post = fetchMock.mock.calls.find(([, o]) => o?.method === 'POST');
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({ pin: '482913' });
  });

  it('a game that keeps nothing offers no archiving, and says why in the lobby', async () => {
    localStorage.setItem('live.localUser', 'Animateur');
    hookState.value = view({
      state: GameState.Podium,
      quizId: 'q1',
      keepResults: false,
      podium: { podium: [{ nickname: 'Ada', score: 900, rank: 1 }] },
    });
    const { unmount } = renderApp('/session/482913/console');
    fireEvent.click(await screen.findByRole('button', { name: /Back to the lobby/ }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByRole('checkbox')).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Back to the lobby' }));
    expect(fakeSocket.emit).toHaveBeenCalledWith(
      'host:back-to-lobby',
      { pin: '482913', archive: false },
      expect.any(Function),
    );
    unmount();

    hookState.value = view({ state: GameState.Lobby, quizId: 'q1', keepResults: false });
    renderApp('/session/482913/console');
    expect((await screen.findAllByText(/Another host’s quiz, presented as it is/)).length).toBe(2);
    expect(screen.getByRole('switch', { name: /Record all answers/ })).toBeDisabled();
  });

  it('in a lobby with no quiz, picks the host’s next playable quiz', async () => {
    localStorage.setItem('live.localUser', 'Animateur');
    mockApi([
      {
        method: 'GET',
        path: '/me',
        body: {
          id: 'me',
          displayName: 'Animateur',
          email: null,
          roles: ['host'],
          subject: 'local:animateur',
        },
      },
      {
        method: 'GET',
        path: '/quizzes',
        body: [
          quiz('q2', 'Round two', { tags: ['geo'], description: 'Rivers and mountains' }),
          quiz('q6', 'Round three', { tags: ['history'] }),
          quiz('q3', 'A draft', { status: 'draft' }),
          quiz('q4', 'Someone else’s', { ownerId: 'other' }),
          quiz('q5', 'Empty', { questionCount: 0 }),
          quiz('q7', 'Shared by Bea', {
            ownerId: 'other',
            shared: true,
            editable: false,
            ownerName: 'Bea',
          }),
        ],
      },
    ]);
    hookState.value = view({
      state: GameState.Lobby,
      quizId: '',
      totalQuestions: 0,
      standings: {
        quizzesPlayed: 2,
        playedQuizIds: ['q1', 'q6'],
        top: [{ nickname: 'Ada', score: 1800, rank: 1 }],
      },
    });
    renderApp('/session/482913/console');

    // Nothing to start: the room's standings, and the quiz to choose.
    expect(await screen.findByText(/Lobby standings/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Start/ })).toBeNull();
    // Offered twice when there is room: the bar's primary action, and the quiz column's own.
    fireEvent.click(screen.getAllByRole('button', { name: /Choose the quiz/ })[0]);
    const picker = await screen.findByRole('combobox', { name: 'Quiz' });
    fireEvent.focus(picker);
    await waitFor(() =>
      expect(screen.getByRole('option', { name: /Round two/ })).toBeInTheDocument(),
    );
    // Only the host's own quizzes that can be played.
    expect(screen.queryByRole('option', { name: /A draft/ })).toBeNull();
    expect(screen.queryByRole('option', { name: /Someone else’s/ })).toBeNull();
    expect(screen.queryByRole('option', { name: /Empty/ })).toBeNull();
    // Another host's shared quiz too, said to keep nothing.
    expect(screen.getByRole('option', { name: /Shared by Bea/ })).toHaveTextContent(
      'by Bea, nothing kept',
    );
    // A tag narrows the list; the search looks into the description too.
    fireEvent.click(screen.getByRole('button', { name: 'history' }));
    expect(screen.queryByRole('option', { name: /Round two/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'history' }));
    // Every quiz the room played is marked, and can be left out.
    expect(screen.getByRole('option', { name: /Round three/ })).toHaveTextContent('played');
    expect(screen.getByRole('option', { name: /Round two/ })).not.toHaveTextContent('played');
    const played = screen.getByRole('combobox', { name: 'Played in this lobby' });
    fireEvent.change(played, { target: { value: 'fresh' } });
    expect(screen.queryByRole('option', { name: /Round three/ })).toBeNull();
    fireEvent.change(played, { target: { value: '' } });
    fireEvent.change(picker, { target: { value: 'mountains' } });
    expect(within(screen.getByRole('listbox')).getAllByRole('option')).toHaveLength(1);
    expect(screen.getByRole('status')).toHaveTextContent('1 quiz'); // counted after the search
    fireEvent.click(screen.getByRole('option', { name: /Round two/ }));
    fireEvent.click(screen.getByRole('button', { name: /Open this quiz/ }));
    expect(fakeSocket.emit).toHaveBeenCalledWith(
      'host:next-quiz',
      { pin: '482913', quizId: 'q2' },
      expect.any(Function),
    );
  });
});

describe('ControlPage (console hôte)', () => {
  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.clearAllMocks();
  });

  it('LOBBY : PIN + QR + roster ; « Démarrer » émet host:start', async () => {
    localStorage.setItem('live.localUser', 'Animateur'); // passe requireAuth
    hookState.value = view({ players: [{ playerId: 'p1', nickname: 'Alice' }] });
    const { container } = renderApp('/session/482913/console');

    expect(await screen.findByLabelText('PIN code')).toHaveTextContent('482913');
    expect(container.querySelector('svg[aria-label="QR code to join"]')).toBeTruthy();
    expect(screen.getByTestId('player-count')).toHaveTextContent('1');
    // The players' column says too whether newcomers get in.
    expect(screen.getAllByText('Open to newcomers').length).toBeGreaterThan(0);
    expect(screen.getByText('Alice')).toBeInTheDocument();

    act(() => screen.getByRole('button', { name: /Start/ }).click());
    expect(fakeSocket.emit).toHaveBeenCalledWith('host:start', { pin: '482913' });
  });

  it('the participants are live standings: ranked by the quiz, a header sorts (#198)', async () => {
    localStorage.setItem('live.localUser', 'Animateur');
    hookState.value = view({
      players: [
        { playerId: 'p1', nickname: 'Alice' },
        { playerId: 'p2', nickname: 'Bob' },
      ],
      scores: [
        { playerId: 'p1', quizScore: 300, quizRank: 2, roomScore: 1300, roomRank: 1 },
        { playerId: 'p2', quizScore: 500, quizRank: 1, roomScore: 500, roomRank: 2 },
      ],
    });
    renderApp('/session/482913/console'); // the lobby shows the participants' tab
    const names = () =>
      screen
        .getAllByRole('row')
        .slice(1)
        .map((row) => within(row).getAllByRole('cell')[1].textContent);
    expect(await screen.findByRole('table')).toBeInTheDocument();
    expect(names()).toEqual(['Bob', 'Alice']); // the quiz's ranking
    act(() => screen.getByRole('button', { name: 'Total' }).click());
    expect(names()).toEqual(['Alice', 'Bob']); // the room's, highest first
    act(() => screen.getByRole('button', { name: 'Total' }).click());
    expect(names()).toEqual(['Bob', 'Alice']); // again: reversed
  });

  it("the language of the audience's screens, for the whole room, during a quiz too (#209)", async () => {
    localStorage.setItem('live.localUser', 'Animateur');
    sessionStorage.clear();
    hookState.value = view({
      state: GameState.Answering,
      questionIndex: 0,
      totalQuestions: 3,
      question: QUESTION,
      answerCount: { answered: 0, total: 1 },
    });
    renderApp('/session/482913/console');
    const gear = await screen.findByRole('button', { name: 'Lobby settings' });
    act(() => gear.click());
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('combobox', { name: 'Interface language' }), {
      target: { value: 'tr' },
    });
    expect(fakeSocket.emit).toHaveBeenCalledWith('host:options', {
      pin: '482913',
      audienceLanguage: 'tr',
    });
  });

  it("LOBBY: the next quiz's countdown, and the host's stop (#198)", async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    localStorage.setItem('live.localUser', 'Animateur');
    hookState.value = view({
      players: [{ playerId: 'p1', nickname: 'Alice' }],
      lobbyStartAt: Date.now() + 20_000,
    });
    renderApp('/session/482913/console');
    expect(await screen.findByRole('timer')).toHaveTextContent('Starts in 20 s');
    act(() => screen.getByRole('button', { name: /Stop the countdown/ }).click());
    expect(fakeSocket.emit).toHaveBeenCalledWith('host:lobby-countdown-stop', { pin: '482913' });
  });

  it('LOBBY: who still loads the media, the remote participants; who hears is not asked here', async () => {
    localStorage.setItem('live.localUser', 'Animateur');
    hookState.value = view({
      players: [{ playerId: 'p1', nickname: 'Alice', presence: 'remote' }],
      quizHasSound: true,
      quizHasMedia: true,
      gameAudioTarget: 'projection_remote',
      readiness: {
        questionIndex: 0,
        ready: 1,
        total: 2,
        players: [{ playerId: 'p1', ready: false }],
        screens: { ready: 1, total: 1 },
      },
    });
    renderApp('/session/482913/console');
    await screen.findByLabelText('PIN code');
    // The column's head, then the participant's row: the cell's sign and the avatar's badge.
    expect(screen.getAllByLabelText('Participating remotely').length).toBeGreaterThan(1);
    // Who is still loading the first question's sound: Alice, the projection is ready.
    expect(screen.getByTestId('readiness')).toHaveTextContent('1 / 2');
    expect(screen.getByTestId('readiness')).toHaveTextContent('projection ready');
    expect(screen.getByLabelText('Loading the media')).toBeInTheDocument();
    // The host is told the media reach the phones ahead.
    expect(screen.getByText(/a few seconds/)).toBeInTheDocument();
    // Who hears is the room's, in its Audio tab (SPECIFICATIONS-MEDIA §11): not asked here.
    expect(screen.queryByText('Who hears the audio')).not.toBeInTheDocument();
  });

  it('MEDIA_LOADING: names who is still loading, and starts anyway on request', async () => {
    localStorage.setItem('live.localUser', 'Animateur');
    hookState.value = view({
      state: GameState.MediaLoading,
      questionIndex: 1,
      players: [
        { playerId: 'p1', nickname: 'Alice', presence: 'remote' },
        { playerId: 'p2', nickname: 'Bob', presence: 'remote' },
      ],
      readiness: {
        questionIndex: 1,
        ready: 2,
        total: 3,
        players: [
          { playerId: 'p1', ready: false },
          { playerId: 'p2', ready: true },
        ],
        screens: { ready: 1, total: 1 },
      },
      mediaWait: { questionIndex: 1, until: Date.now() + 8000 },
    });
    renderApp('/session/482913/console');
    expect(await screen.findByText('Still loading: Alice')).toBeInTheDocument();
    act(() => screen.getByRole('button', { name: /Start anyway/ }).click());
    expect(fakeSocket.emit).toHaveBeenCalledWith('host:next', { pin: '482913' });
  });

  it('the time bar measures the answers’ window, lengthened by the host too (audit F5)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    localStorage.setItem('live.localUser', 'Animateur');
    const now = Date.now();
    hookState.value = view({
      state: GameState.Answering,
      questionIndex: 0,
      totalQuestions: 3,
      // A 20 s question the host gave 10 s more: 15 s left of 30.
      question: {
        questionIndex: 0,
        interaction: interactionOf('single_choice'),
        prompt: 'Capitale ?',
        timeLimitS: 20,
        startedAt: now - 15_000,
        endsAt: now + 15_000,
      } as never,
      answerCount: { answered: 0, total: 3 },
    });
    renderApp('/session/482913/console');
    const bar = await screen.findByRole('progressbar', { name: 'Time remaining' });
    expect(Number(bar.getAttribute('aria-valuenow'))).toBe(50);
  });

  it('paused, the chrono stands still with the same sign as the screens (audit F5)', async () => {
    localStorage.setItem('live.localUser', 'Animateur');
    const now = Date.now();
    hookState.value = view({
      state: GameState.Answering,
      questionIndex: 0,
      totalQuestions: 3,
      paused: true,
      pausedRemainingMs: 7_000,
      question: {
        questionIndex: 0,
        interaction: interactionOf('single_choice'),
        prompt: 'Capitale ?',
        timeLimitS: 20,
        startedAt: now - 13_000,
        endsAt: now + 7_000,
      } as never,
      answerCount: { answered: 0, total: 3 },
    });
    const { container } = renderApp('/session/482913/console');
    await screen.findByText('Capitale ?');
    expect(container.querySelector('span[aria-label="Time remaining"]')).toHaveTextContent('⏸ 7');
  });

  it('carries the branding hooks: the console, its state, its chrono (lot 5)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    localStorage.setItem('live.localUser', 'Animateur');
    const now = Date.now();
    hookState.value = view({
      state: GameState.Answering,
      questionIndex: 0,
      totalQuestions: 3,
      question: {
        questionIndex: 0,
        interaction: interactionOf('single_choice'),
        prompt: 'Capitale ?',
        timeLimitS: 20,
        startedAt: now - 5_000,
        endsAt: now + 15_000,
      } as never,
      answerCount: { answered: 0, total: 3 },
    });
    const { container } = renderApp('/session/482913/console');
    await screen.findByText('Capitale ?');
    expect(
      container.querySelector('.qd-console[data-state="ANSWERING"] .qd-chrono'),
    ).toHaveTextContent('15');
  });

  it('ANSWERING : compteur + « Révéler » émet host:reveal', async () => {
    localStorage.setItem('live.localUser', 'Animateur');
    hookState.value = view({
      state: GameState.Answering,
      questionIndex: 0,
      totalQuestions: 3,
      question: QUESTION,
      answerCount: { answered: 2, total: 3 },
    });
    renderApp('/session/482913/console');

    expect(await screen.findByText('Capitale ?')).toBeInTheDocument();
    // In the host's context and in the projection's preview.
    expect(screen.getAllByText(/2 \/ 3/).length).toBeGreaterThan(0);

    act(() => screen.getByRole('button', { name: /Reveal/ }).click());
    expect(fakeSocket.emit).toHaveBeenCalledWith('host:reveal', { pin: '482913' });
  });

  it('the space bar pauses the game and resumes it — not while typing, nor in the lobby', async () => {
    localStorage.setItem('live.localUser', 'Animateur');
    hookState.value = view({
      state: GameState.Answering,
      questionIndex: 0,
      totalQuestions: 3,
      question: QUESTION,
    });
    const { unmount } = renderApp('/session/482913/console');
    await screen.findByText('Capitale ?');
    fireEvent.keyDown(document.body, { code: 'Space', key: ' ' });
    expect(fakeSocket.emit).toHaveBeenCalledWith('host:pause', { pin: '482913', paused: true });
    fakeSocket.emit.mockClear();
    const field = document.createElement('input');
    document.body.appendChild(field);
    fireEvent.keyDown(field, { code: 'Space', key: ' ' });
    expect(fakeSocket.emit).not.toHaveBeenCalledWith('host:pause', expect.anything());
    field.remove();
    unmount();
    hookState.value = view({});
    renderApp('/session/482913/console');
    await screen.findAllByText(/482\s?913/);
    fireEvent.keyDown(document.body, { code: 'Space', key: ' ' });
    expect(fakeSocket.emit).not.toHaveBeenCalledWith('host:pause', expect.anything());
  });

  it('le bouton « Partager » diffuse le lien de la partie (Web Share)', async () => {
    localStorage.setItem('live.localUser', 'Animateur');
    hookState.value = view({});
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, share });

    renderApp('/session/482913/console');
    const btn = await screen.findByRole('button', { name: /Share/ });
    await act(async () => {
      btn.click();
    });

    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    expect(share.mock.calls[0][0].url).toContain('/join/482913');
    // The link alone, its PIN in it: no text a target would glue to it, no QR picture.
    expect(share.mock.calls[0][0]).toEqual({ url: expect.stringMatching(/\/join\/482913$/) });
    vi.unstubAllGlobals();
  });

  it('previews the projection in the room’s language, the console staying in its own', async () => {
    localStorage.setItem('live.localUser', 'Animateur');
    hookState.value = view({ state: GameState.Lobby, language: 'fr' });
    renderApp('/session/482913/console');
    fireEvent.click(await screen.findByRole('tab', { name: /Projection/ }));
    // The room's French, whatever Weblate makes it say; the host's English.
    const joinAt = () => i18n.getFixedT('fr', 'live')('screen.joinAt');
    await waitFor(() => expect(joinAt()).not.toBe('Join at'));
    expect(await screen.findByText(joinAt())).toBeInTheDocument();
    expect(screen.getAllByText('Open to newcomers').length).toBeGreaterThan(0);
    expect(screen.queryByText('Join at')).toBeNull();
  });

  it('the projection on another computer is shared as its link alone', async () => {
    localStorage.setItem('live.localUser', 'Animateur');
    hookState.value = view({});
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, share });
    renderApp('/session/482913/console');
    fireEvent.click(await screen.findByRole('button', { name: /Project from another device/ }));
    const popover = screen
      .getByText(/Project from another device/, { selector: 'span' })
      .closest('form')!;
    await act(async () => {
      within(popover).getByRole('button', { name: /Share/ }).click();
    });
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    expect(share.mock.calls[0][0]).toEqual({
      url: expect.stringMatching(/\/session\/482913\/projection$/),
    });
    vi.unstubAllGlobals();
  });

  it('« Partager » over plain http (no share sheet, no clipboard) shows the link to copy', async () => {
    localStorage.setItem('live.localUser', 'Animateur');
    hookState.value = view({});
    vi.stubGlobal('navigator', { ...navigator, share: undefined, clipboard: undefined });
    renderApp('/session/482913/console');
    const btn = await screen.findByRole('button', { name: /Share/ });
    await act(async () => {
      btn.click();
    });
    expect(
      await screen.findByText(/Copy this address and send it: .*\/join\/482913/),
    ).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it('LOBBY: closes the game to newcomers from the console (#57)', async () => {
    localStorage.setItem('live.localUser', 'Animateur');
    hookState.value = view({});
    renderApp('/session/482913/console');

    // One control for it in every phase (UI system §2.1): the second row's toggle button.
    const lock = await screen.findByRole('button', {
      name: 'Close the lobby to new participants',
    });
    act(() => fireEvent.click(lock));
    expect(fakeSocket.emit).toHaveBeenCalledWith('host:lock', { pin: '482913', locked: true });
  });

  it('ANSWERING: the host keeps the screens still, or lets them move, for the whole room (UI system §1.8)', async () => {
    localStorage.setItem('live.localUser', 'Animateur');
    hookState.value = view({
      state: GameState.Answering,
      questionIndex: 0,
      totalQuestions: 3,
      question: QUESTION,
      answerCount: { answered: 0, total: 1 },
      motion: true,
    });
    renderApp('/session/482913/console');

    // Set once a session: behind the gear, beside the projection's window.
    const gear = await screen.findByRole('button', { name: 'Lobby settings' });
    act(() => gear.click());
    const motion = await screen.findByRole('switch', { name: 'Animated transitions' });
    expect(motion).toHaveAttribute('aria-checked', 'true');
    act(() => motion.click());
    expect(fakeSocket.emit).toHaveBeenCalledWith('host:motion', { pin: '482913', on: false });
  });

  it('the outline’s live step breathes while it runs; paused, it stands framed, its pause icon blinking', async () => {
    localStorage.setItem('live.localUser', 'Animateur');
    const outline = [
      { index: 0, type: 'single', prompt: 'Capitale ?', timeLimitS: 20, correct: [] },
      { index: 1, type: 'single', prompt: 'Fleuve ?', timeLimitS: 20, correct: [] },
    ] as never;
    const running = view({
      state: GameState.Answering,
      questionIndex: 0,
      totalQuestions: 2,
      question: QUESTION,
      answerCount: { answered: 0, total: 1 },
      outline,
    });
    hookState.value = running;
    const first = renderApp('/session/482913/console');

    const live = await screen.findByLabelText('in progress');
    expect(live.closest('li')?.firstElementChild).toHaveClass('live-step-breathe');
    first.unmount();

    hookState.value = { ...running, paused: true };
    renderApp('/session/482913/console');
    const still = await screen.findByLabelText('Pause');
    expect(still.closest('li')).toHaveAttribute('aria-current', 'step');
    expect(still.closest('li')?.firstElementChild).toHaveClass('ring-inset');
    expect(still).toHaveClass('paused-blink');
    expect(screen.queryByLabelText('in progress')).toBeNull();
  });

  it('the room settings are in tabs: audio, music, effects, screens; a muted room says so on its tab', async () => {
    localStorage.setItem('live.localUser', 'Animateur');
    sessionStorage.clear();
    mockApi([{ method: 'GET', path: /\/media/, body: [] }]);
    hookState.value = view({
      state: GameState.Answering,
      questionIndex: 0,
      totalQuestions: 3,
      question: QUESTION,
      answerCount: { answered: 0, total: 1 },
      motion: true,
      sounds: {
        tick: true,
        gong: true,
        countdown: true,
        ding: true,
        tickUrl: null,
        gongUrl: null,
        dingUrl: null,
        countdownUrl: null,
        hint: false,
        fifty: false,
        hintSynth: 'notes' as const,
        fiftySynth: 'strokes' as const,
        hintUrl: null,
        fiftyUrl: null,
        music: silentMusic(),
        musicPreset: 'answers',
        musicUnderStep: 0,
        sfxLevel: 0.8,
        musicMuted: false,
        sfxMuted: false,
        mediaLevel: 1,
        mediaMuted: false,
        muted: true,
        masterLevel: 1,
        musicLevel: 1,
        musicSetting: null,
        gains: {},
        audioTarget: 'projection_remote' as const,
        loudnessTargetLufs: -16 as const,
      },
    });
    renderApp('/session/482913/console');

    const gear = await screen.findByRole('button', { name: 'Lobby settings' });
    act(() => gear.click());
    const dialog = await screen.findByRole('dialog');
    const audio = within(dialog).getByRole('tab', { name: /Audio/ });
    expect(audio).toHaveAttribute('aria-selected', 'true');
    expect(within(audio).getByLabelText('Lobby muted')).toBeInTheDocument();
    // Every tab is laid out (the tallest sets the height); the open one is the panel.
    const panel = () => within(within(dialog).getByRole('tabpanel'));
    expect(panel().getByRole('switch', { name: 'Projection audio' })).toBeInTheDocument();
    // Every channel's level side by side on the Audio tab.
    for (const name of ['Media', 'Music', 'Effects']) {
      expect(panel().getByRole('slider', { name })).toBeInTheDocument();
    }
    // The music and the effects have their own tabs, out of the audio one.
    expect(panel().queryByRole('combobox', { name: 'When it plays' })).toBeNull();
    expect(panel().queryByRole('switch', { name: 'An effect at each answer' })).toBeNull();
    act(() => within(dialog).getByRole('tab', { name: 'Music' }).click());
    expect(panel().getByRole('combobox', { name: 'When it plays' })).toBeInTheDocument();
    expect(panel().queryByRole('switch', { name: 'Projection audio' })).toBeNull();
    act(() => within(dialog).getByRole('tab', { name: 'Sound effects' }).click());
    expect(panel().getByRole('switch', { name: 'An effect at each answer' })).toBeInTheDocument();
    act(() => within(dialog).getByRole('tab', { name: 'Screens' }).click());
    expect(panel().getByRole('combobox', { name: 'Interface language' })).toBeInTheDocument();
    expect(panel().getByRole('switch', { name: 'Animated transitions' })).toBeInTheDocument();
  });

  it('ANSWERING: beside the PIN, the host takes the lobby off the home page, or back (LOBBY_LISTING)', async () => {
    localStorage.setItem('live.localUser', 'Animateur');
    hookState.value = view({
      state: GameState.Answering,
      questionIndex: 0,
      totalQuestions: 3,
      question: QUESTION,
      answerCount: { answered: 0, total: 1 },
      listed: { on: true, offered: true },
    });
    renderApp('/session/482913/console');
    const listed = await screen.findByRole('button', { name: 'Home page' });
    expect(listed).toHaveAttribute('aria-pressed', 'true');
    expect(listed).toHaveTextContent('Listed');
    act(() => listed.click());
    expect(fakeSocket.emit).toHaveBeenCalledWith('host:listed', { pin: '482913', on: false });
  });

  it('LOBBY: nothing about the home page when the instance lists no lobby', async () => {
    localStorage.setItem('live.localUser', 'Animateur');
    hookState.value = view({ listed: { on: false, offered: false } });
    renderApp('/session/482913/console');
    await screen.findByTestId('player-count');
    expect(screen.queryByRole('button', { name: 'Home page' })).toBeNull();
  });

  it('LOBBY: open access greys personal tracking out, and says why (#57)', async () => {
    localStorage.setItem('live.localUser', 'Animateur');
    hookState.value = view({ participantAccess: 'open', personalTracking: false });
    renderApp('/session/482913/console');

    expect(await screen.findByRole('switch', { name: 'Personalised tracking' })).toBeDisabled();
    expect(screen.getByText(/Unavailable in open access/)).toBeInTheDocument();
  });

  it('ANSWERING: the lock set in the lobby can be lifted during the game (#57)', async () => {
    localStorage.setItem('live.localUser', 'Animateur');
    hookState.value = view({
      state: GameState.Answering,
      questionIndex: 0,
      totalQuestions: 3,
      question: QUESTION,
      answerCount: { answered: 0, total: 1 },
      joinLocked: true,
    });
    renderApp('/session/482913/console');

    const lock = await screen.findByRole('button', {
      name: 'Close the lobby to new participants',
    });
    expect(lock).toHaveAttribute('aria-pressed', 'true');
    act(() => lock.click());
    expect(fakeSocket.emit).toHaveBeenCalledWith('host:lock', { pin: '482913', locked: false });
  });
});
