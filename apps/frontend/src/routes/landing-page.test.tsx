import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getGameControllerListedQueryKey } from '../api/generated/games/games';
import { configureDemo, configureStandalone } from '../config';
import { mockApi, renderApp } from '../test/harness';

// The home page's socket, as the server would drive it: its handlers kept, its emits seen.
const listeners = new Map<string, () => void>();
const fakeSocket = {
  on: vi.fn((event: string, fn: () => void) => listeners.set(event, fn)),
  off: vi.fn(),
  emit: vi.fn(),
};
vi.mock('../game/game-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../game/game-client')>()),
  ensureGameSocket: () => Promise.resolve(fakeSocket),
}));

/**
 * A public demo has to say what it does *not* do, once, where people land —
 * otherwise a guard of that instance reads as a limit of the product.
 */
describe('LandingPage — demo limitations', () => {
  afterEach(() => {
    configureDemo(null);
    configureStandalone(false);
  });

  it('says nothing on an ordinary instance', async () => {
    mockApi([]);
    renderApp('/');
    expect(await screen.findByText(/Join a lobby/i)).toBeInTheDocument();
    expect(screen.queryByText(/What this demo does not do/i)).not.toBeInTheDocument();
  });

  it('lists the guards in demo mode, starting with the shared account', async () => {
    configureDemo({ user: 'demo_user' });
    mockApi([]);
    renderApp('/');
    // One line in the footer, the whole of it on a click.
    fireEvent.click(await screen.findByRole('button', { name: 'What this demo does not do' }));
    expect(screen.getByText(/every visitor is demo_user/i)).toBeInTheDocument();
    // The three samples the backend puts back in the shared bank at each reset.
    expect(screen.getByText(/sample quizzes, one per country/i)).toBeInTheDocument();
    expect(screen.getByText(/No media upload/i)).toBeInTheDocument();
    // The reset waits for an open room, but not past DEMO_RESET_MAX_DEFER_MS.
    expect(screen.getByText(/wiped every hour: quizzes.*3 hours/i)).toBeInTheDocument();
    // Not the all-in-one image: that limitation is not this instance's.
    expect(screen.queryByText(/All-in-one image/i)).not.toBeInTheDocument();
    // And the point of the whole block: self-hosting has none of these.
    expect(screen.getByText(/Self-hosted/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Host your own/i })).toHaveAttribute(
      'href',
      'https://quizdock.github.io',
    );
  });

  it('adds the all-in-one image limitation when the backend says so', async () => {
    configureDemo({ user: 'demo_user' });
    configureStandalone(true);
    mockApi([]);
    renderApp('/');
    fireEvent.click(await screen.findByRole('button', { name: 'What this demo does not do' }));
    expect(screen.getByText(/All-in-one image/i)).toBeInTheDocument();
  });
});

describe('LandingPage — the PIN', () => {
  it('names its field for screen readers, and checks the PIN at its 6th digit (audit F14)', async () => {
    mockApi([]);
    renderApp('/');
    const field = await screen.findByRole('textbox', { name: 'PIN, 6 digits' });
    fireEvent.change(field, { target: { value: '77a1' } });
    // Digits only; nothing to join until the PIN is whole.
    expect(field).toHaveValue('771');
    expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
    // Nothing said of how it works: the page is quiet until there is something to say.
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('offers the hosts their way in from the header, never under the lists', async () => {
    mockApi([]);
    renderApp('/');
    const header = await screen.findByRole('banner');
    expect(within(header).getByRole('link', { name: /Sign in/ })).toHaveAttribute('href', '/login');
    expect(screen.getAllByRole('link', { name: /Sign in/ })).toHaveLength(1);
  });
});

describe('LandingPage — the open lobbies (LOBBY_LISTING)', () => {
  const lobby = {
    pin: '482913',
    roomName: null,
    hostName: 'Ada',
    quizTitle: 'Harbours',
    playing: false,
    playerCount: 3,
    participantAccess: 'account',
  };

  it('lists them under the PIN, each leading where its PIN would', async () => {
    mockApi([
      {
        path: '/games/listed',
        body: {
          listing: true,
          lobbies: [lobby, { ...lobby, pin: '771204', roomName: 'Friday', playing: true }],
        },
      },
    ]);
    renderApp('/');
    expect(await screen.findByRole('heading', { name: 'Live lobbies' })).toBeInTheDocument();
    const first = screen.getByRole('link', { name: /Ada's lobby/ });
    expect(first).toHaveAttribute('href', '/join/482913');
    expect(first).toHaveTextContent('Waiting');
    expect(screen.getAllByLabelText('Participants: 3')).toHaveLength(2);
    expect(screen.getByRole('link', { name: /Friday/ })).toHaveTextContent('Under way');
  });

  it('a long list has a search; a short one does not', async () => {
    const lobbies = (n: number) =>
      Array.from({ length: n }, (_, i) => ({
        ...lobby,
        pin: String(482900 + i),
        hostName: `Host ${i}`,
      }));
    mockApi([{ path: '/games/listed', body: { listing: true, lobbies: lobbies(6) } }]);
    const { unmount } = renderApp('/');
    expect(await screen.findByRole('link', { name: /Host 5/ })).toBeInTheDocument();
    expect(screen.queryByRole('searchbox')).toBeNull();
    unmount();
    mockApi([{ path: '/games/listed', body: { listing: true, lobbies: lobbies(7) } }]);
    renderApp('/');
    fireEvent.change(await screen.findByRole('searchbox'), { target: { value: 'host 6' } });
    expect(screen.getByRole('link', { name: /Host 6/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Host 5/ })).toBeNull();
  });

  it('reads the list again as soon as the server says it changed', async () => {
    mockApi([{ path: '/games/listed', body: { listing: true, lobbies: [lobby] } }]);
    renderApp('/');
    expect(await screen.findByRole('link', { name: /Ada's lobby/ })).toBeInTheDocument();
    await waitFor(() => expect(fakeSocket.emit).toHaveBeenCalledWith('listing:watch'));
    // The host took it off the list.
    mockApi([{ path: '/games/listed', body: { listing: true, lobbies: [] } }]);
    act(() => listeners.get('lobbies:changed')?.());
    await waitFor(() => expect(screen.queryByRole('link', { name: /Ada's lobby/ })).toBeNull());
  });

  it('shows nothing while no lobby is listed', async () => {
    mockApi([{ path: '/games/listed', body: { listing: true, lobbies: [] } }]);
    const { queryClient } = renderApp('/');
    // The answer read, not awaited still.
    await waitFor(() =>
      expect(queryClient.getQueryData(getGameControllerListedQueryKey())).toBeDefined(),
    );
    expect(await screen.findByText(/Join a lobby/i)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Live lobbies' })).toBeNull();
  });
});

describe('LandingPage — feedback', () => {
  it('invites bug reports, feature ideas, translation fixes on Weblate and questions, and a star', async () => {
    mockApi([]);
    renderApp('/');
    const feedback = await screen.findByRole('button', {
      name: 'Something wrong, or missing? Tell us',
    });
    // In sight on the page, not in the window.
    const star = screen.getByRole('link', { name: 'Give it a star on GitHub' });
    expect(star).toHaveAttribute('href', 'https://github.com/quizdock/quizdock');
    fireEvent.click(feedback);
    const bug = screen.getByRole('link', { name: 'Report a bug' });
    expect(bug.getAttribute('href')).toMatch(
      /^https:\/\/github\.com\/quizdock\/quizdock\/issues\/new\?template=bug\.yml&version=/,
    );
    expect(bug).toHaveAttribute('target', '_blank');
    expect(screen.getByRole('link', { name: 'Suggest a feature' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Fix a translation' })).toHaveAttribute(
      'href',
      'https://hosted.weblate.org/engage/quizdock/',
    );
    expect(screen.getByRole('link', { name: 'Ask a question' })).toHaveAttribute(
      'href',
      'https://github.com/quizdock/quizdock/discussions/new?category=q-a',
    );
  });

  it('links to the documentation, in a new tab', async () => {
    mockApi([]);
    renderApp('/');
    const docs = await screen.findByRole('link', { name: 'Documentation' });
    expect(docs).toHaveAttribute('href', 'https://quizdock.github.io/docs/');
    expect(docs).toHaveAttribute('target', '_blank');
  });

  it('links to the documentation on a demo too', async () => {
    configureDemo({ user: 'demo_user' });
    try {
      mockApi([]);
      renderApp('/');
      expect(await screen.findByRole('link', { name: 'Documentation' })).toHaveAttribute(
        'href',
        'https://quizdock.github.io/docs/',
      );
    } finally {
      configureDemo(null);
    }
  });
});
