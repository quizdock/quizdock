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

  it('cherche par titre, par PIN ou par animateur, filtre et pagine', async () => {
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

    // Le PIN se cherche : c'est souvent tout ce qu'on a sous les yeux.
    fireEvent.change(screen.getByPlaceholderText(/Search a lobby/), {
      target: { value: '999999' },
    });
    await waitFor(() => expect(screen.getByText('1 lobby')).toBeInTheDocument());
    expect(screen.getByText('Géographie')).toBeInTheDocument();
    expect(screen.getByText(/hosted by Carol/)).toBeInTheDocument();

    // Et l'état : salon ou en jeu.
    fireEvent.change(screen.getByPlaceholderText(/Search a lobby/), {
      target: { value: '' },
    });
    fireEvent.change(screen.getByLabelText('State'), { target: { value: 'playing' } });
    await waitFor(() => expect(screen.getByText('1 lobby')).toBeInTheDocument());
  });

  it('arrête une session après confirmation', async () => {
    const fetchMock = mockApi([
      { method: 'GET', path: '/games/mine', body: [session()] },
      { method: 'POST', path: '/games/482913/end', status: 204, body: {} },
    ]);
    renderApp('/live');

    fireEvent.click(await screen.findByRole('button', { name: 'Close the lobby…' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Close the lobby' }));

    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([url, opts]) =>
            String(url).includes('/games/482913/end') &&
            (opts as RequestInit | undefined)?.method === 'POST',
        ),
      ).toBe(true),
    );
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
      fetchMock.mock.calls.map(([url]) => String(url)).find((url) => url.includes('/end'));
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
