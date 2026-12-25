import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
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
    expect(await screen.findByText(/Rejoindre un salon/i)).toBeInTheDocument();
    expect(screen.queryByText(/Ce que cette démo ne fait pas/i)).not.toBeInTheDocument();
  });

  it('lists the guards in demo mode, starting with the shared account', async () => {
    configureDemo({ user: 'demo_user' });
    mockApi([]);
    renderApp('/');
    // One line in the footer, the whole of it on a click.
    fireEvent.click(await screen.findByRole('button', { name: 'Ce que cette démo ne fait pas' }));
    expect(screen.getByText(/chaque visiteur est demo_user/i)).toBeInTheDocument();
    // The three samples the backend puts back in the shared bank at each reset.
    expect(screen.getByText(/quiz d’exemple, un par pays/i)).toBeInTheDocument();
    expect(screen.getByText(/Aucun envoi de média/i)).toBeInTheDocument();
    // The reset waits for an open room, but not past DEMO_RESET_MAX_DEFER_MS.
    expect(screen.getByText(/effacé chaque heure : quiz.*3 heures au plus/i)).toBeInTheDocument();
    // Not the all-in-one image: that limitation is not this instance's.
    expect(screen.queryByText(/Image tout-en-un/i)).not.toBeInTheDocument();
    // And the point of the whole block: self-hosting has none of these.
    expect(screen.getByText(/Hébergé chez vous/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Héberger la vôtre/i })).toHaveAttribute(
      'href',
      'https://quizdock.github.io',
    );
  });

  it('adds the all-in-one image limitation when the backend says so', async () => {
    configureDemo({ user: 'demo_user' });
    configureStandalone(true);
    mockApi([]);
    renderApp('/');
    fireEvent.click(await screen.findByRole('button', { name: 'Ce que cette démo ne fait pas' }));
    expect(screen.getByText(/Image tout-en-un/i)).toBeInTheDocument();
  });
});

describe('LandingPage — the PIN', () => {
  it('names its field for screen readers, and checks the PIN at its 6th digit (audit F14)', async () => {
    mockApi([]);
    renderApp('/');
    const field = await screen.findByRole('textbox', { name: 'PIN, 6 chiffres' });
    fireEvent.change(field, { target: { value: '77a1' } });
    // Digits only; nothing to join until the PIN is whole.
    expect(field).toHaveValue('771');
    expect(screen.queryByRole('button', { name: 'Continuer' })).toBeNull();
    expect(screen.getByText('Vérifié dès le 6ᵉ chiffre.')).toBeInTheDocument();
  });

  it('offers the hosts their way in from the header, never under the lists', async () => {
    mockApi([]);
    renderApp('/');
    const header = await screen.findByRole('banner');
    expect(within(header).getByRole('link', { name: /Se connecter/ })).toHaveAttribute(
      'href',
      '/login',
    );
    expect(screen.getAllByRole('link', { name: /Se connecter/ })).toHaveLength(1);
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
    expect(await screen.findByRole('heading', { name: 'Salons en direct' })).toBeInTheDocument();
    const first = screen.getByRole('link', { name: /Salon de Ada/ });
    expect(first).toHaveAttribute('href', '/join/482913');
    expect(first).toHaveTextContent('En attente');
    expect(screen.getAllByLabelText('Participants : 3')).toHaveLength(2);
    expect(screen.getByRole('link', { name: /Friday/ })).toHaveTextContent('En cours');
  });

  it('reads the list again as soon as the server says it changed', async () => {
    mockApi([{ path: '/games/listed', body: { listing: true, lobbies: [lobby] } }]);
    renderApp('/');
    expect(await screen.findByRole('link', { name: /Salon de Ada/ })).toBeInTheDocument();
    await waitFor(() => expect(fakeSocket.emit).toHaveBeenCalledWith('listing:watch'));
    // The host took it off the list.
    mockApi([{ path: '/games/listed', body: { listing: true, lobbies: [] } }]);
    act(() => listeners.get('lobbies:changed')?.());
    await waitFor(() => expect(screen.queryByRole('link', { name: /Salon de Ada/ })).toBeNull());
  });

  it('shows nothing while no lobby is listed', async () => {
    mockApi([{ path: '/games/listed', body: { listing: false, lobbies: [] } }]);
    renderApp('/');
    expect(await screen.findByText(/Rejoindre un salon/i)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Salons en direct' })).toBeNull();
  });
});

describe('LandingPage — feedback', () => {
  it('invites bug reports, feature ideas, translation fixes on Weblate and questions, and a star', async () => {
    mockApi([]);
    renderApp('/');
    fireEvent.click(await screen.findByRole('button', { name: 'Retours' }));
    const bug = screen.getByRole('link', { name: 'Signaler un bug' });
    expect(bug.getAttribute('href')).toMatch(
      /^https:\/\/github\.com\/quizdock\/quizdock\/issues\/new\?template=bug\.yml&version=/,
    );
    expect(bug).toHaveAttribute('target', '_blank');
    expect(screen.getByRole('link', { name: 'Proposer une fonctionnalité' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Corriger une traduction' })).toHaveAttribute(
      'href',
      'https://hosted.weblate.org/engage/quizdock/',
    );
    expect(screen.getByRole('link', { name: 'Poser une question' })).toHaveAttribute(
      'href',
      'https://github.com/quizdock/quizdock/discussions/new?category=q-a',
    );
    expect(screen.getByRole('link', { name: 'Donnez-lui une étoile sur GitHub' })).toHaveAttribute(
      'href',
      'https://github.com/quizdock/quizdock',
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
