import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockApi, renderApp } from '../test/harness';

const session = (over: Record<string, unknown> = {}) => ({
  pin: '482913',
  quizId: 'q1',
  title: 'Histoire',
  state: 'LOBBY',
  playerCount: 2,
  keepResults: true,
  ...over,
});

/**
 * La page des sessions en direct : même traitement que la banque de quiz, parce
 * qu'une instance active en compte bien plus que ce qu'un menu peut tenir.
 */
describe('LivePage', () => {
  beforeEach(() => localStorage.setItem('live.localUser', 'Marc'));
  afterEach(() => {
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it('searches by title, by PIN or by host, filters by state, and pages', async () => {
    const many = [
      ...Array.from({ length: 21 }, (_, i) =>
        session({ pin: String(200000 + i), title: `Partie ${i}`, playerCount: i }),
      ),
      session({ pin: '999999', title: 'Géographie', state: 'ANSWERING', host: 'Carol' }),
    ];
    mockApi([{ method: 'GET', path: '/games/mine', body: many }]);
    renderApp('/live');

    expect(await screen.findByText('22 lobbies')).toBeInTheDocument();
    expect(screen.getByText('Page 1 of 2')).toBeInTheDocument();

    const search = (value: string) =>
      fireEvent.change(screen.getByPlaceholderText(/Search a lobby/), { target: { value } });
    // The PIN too: often all one has in front of them.
    for (const sought of ['999999', 'geographie', 'carol']) {
      search(sought);
      expect(await screen.findByText('1 lobby')).toBeInTheDocument();
      expect(screen.getByText('Géographie')).toBeInTheDocument();
      expect(screen.getByText(/hosted by Carol/)).toBeInTheDocument();
      search('');
      expect(await screen.findByText('22 lobbies')).toBeInTheDocument();
    }

    // Et l'état : salon ou en jeu.
    fireEvent.change(screen.getByLabelText('State'), { target: { value: 'playing' } });
    await waitFor(() => expect(screen.getByText('1 lobby')).toBeInTheDocument());
  });

  it('a few lobbies need no bar; what is typed is forgotten from one visit to the next', async () => {
    const rooms = (n: number) =>
      Array.from({ length: n }, (_, i) => session({ pin: String(200000 + i), title: `Room ${i}` }));
    mockApi([{ method: 'GET', path: '/games/mine', body: rooms(4) }]);
    renderApp('/live');
    expect(await screen.findByText('Room 0')).toBeInTheDocument();
    expect(screen.queryByRole('searchbox')).toBeNull();
    cleanup();
    mockApi([{ method: 'GET', path: '/games/mine', body: rooms(5) }]);
    renderApp('/live');
    fireEvent.change(await screen.findByRole('searchbox'), { target: { value: 'room 3' } });
    expect(screen.queryByText('Room 0')).toBeNull();
    cleanup();
    renderApp('/live');
    expect(await screen.findByText('Room 0')).toBeInTheDocument();
    expect(screen.getByRole('searchbox')).toHaveValue('');
  });

  const closing = async (over: Record<string, unknown>, untick = false) => {
    const fetchMock = mockApi([
      { method: 'GET', path: '/games/mine', body: [session(over)] },
      { method: 'POST', path: '/games/482913/end', status: 204, body: {} },
    ]);
    renderApp('/live');
    fireEvent.click(await screen.findByRole('button', { name: 'Close the lobby…' }));
    const keep = screen.queryByRole('checkbox');
    if (untick) fireEvent.click(keep!);
    fireEvent.click(await screen.findByRole('button', { name: 'Close the lobby' }));
    const ended = () =>
      fetchMock.mock.calls
        .filter(([, init]) => (init as RequestInit | undefined)?.method === 'POST')
        .map(([url]) => String(url))
        .find((url) => url.includes('/games/482913/end'));
    await waitFor(() => expect(ended()).toBeDefined());
    return { offered: keep !== null, url: ended()! };
  };

  it('a game in progress offers to keep what was played, and keeps it by default', async () => {
    expect(await closing({ state: 'ANSWERING' })).toEqual({
      offered: true,
      url: expect.stringContaining('archive=true'),
    });
  });

  it('keeps nothing once unticked', async () => {
    const { url } = await closing({ state: 'ANSWERING' }, true);
    expect(url).toContain('archive=false');
  });

  it('offers nothing where nothing can be kept: a lobby, a game that keeps no results', async () => {
    expect(await closing({ state: 'LOBBY' })).toMatchObject({ offered: false });
    cleanup();
    expect(await closing({ state: 'ANSWERING', keepResults: false })).toEqual({
      offered: false,
      url: expect.stringContaining('archive=false'),
    });
  });

  it('a room that would not close says so', async () => {
    mockApi([
      { method: 'GET', path: '/games/mine', body: [session()] },
      { method: 'POST', path: '/games/482913/end', status: 500, body: { code: 'internal' } },
    ]);
    renderApp('/live');
    fireEvent.click(await screen.findByRole('button', { name: 'Close the lobby…' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Close the lobby' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  it('le dit quand rien ne tourne', async () => {
    mockApi([{ method: 'GET', path: '/games/mine', body: [] }]);
    renderApp('/live');
    expect(await screen.findByText('No lobby is open.')).toBeInTheDocument();
  });
});
