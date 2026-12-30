import { fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mockApi, renderApp } from '../test/harness';

const session = (id: string, title: string) => ({
  id,
  quizId: `quiz-${id}`,
  quizTitle: title,
  startedAt: '2026-10-01T09:00:00.000Z',
});

describe('History by gathering', () => {
  beforeEach(() => localStorage.setItem('live.localUser', 'Marc'));
  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('one line per room with its quizzes; a quiz alone says so; a room opens its page', async () => {
    mockApi([
      {
        method: 'GET',
        path: '/history/rooms/room-1',
        body: {
          roomId: 'room-1',
          name: null,
          hostName: 'Marc',
          sessions: [
            { ...session('a', 'Fractions'), current: false },
            { ...session('b', 'Géométrie'), current: false },
          ],
          standings: [],
        },
      },
      {
        method: 'GET',
        path: '/history',
        body: {
          rooms: [
            {
              roomId: 'room-1',
              name: null,
              hostName: 'Marc',
              startedAt: '2026-10-01T09:00:00.000Z',
              endedAt: '2026-10-01T09:40:00.000Z',
              playerCount: 24,
              sessions: [session('a', 'Fractions'), session('b', 'Géométrie')],
            },
            {
              roomId: null,
              name: null,
              hostName: 'Marc',
              startedAt: '2026-09-28T09:00:00.000Z',
              endedAt: '2026-09-28T09:10:00.000Z',
              playerCount: 12,
              sessions: [session('c', 'Verbes')],
            },
          ],
        },
      },
    ]);
    renderApp('/history');
    expect(await screen.findByText('Fractions · Géométrie')).toBeInTheDocument();
    expect(screen.getByText("Marc's lobby")).toBeInTheDocument();
    expect(screen.getByText('A quiz alone')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Fractions · Géométrie'));
    expect(await screen.findByRole('link', { name: 'Géométrie' })).toBeInTheDocument();
    // Back to the sessions: the page's own link, beside the top bar's.
    expect(screen.getAllByRole('link', { name: 'Sessions' })).toHaveLength(2);
  });

  it('is searched by quiz or by lobby, narrowed to a month, and cut into pages once sorted', async () => {
    const rooms = Array.from({ length: 25 }, (_, i) => ({
      roomId: i === 0 ? 'room-1' : null,
      name: i === 0 ? 'Friday' : null,
      hostName: 'Marc',
      startedAt: `2026-${i < 3 ? '09' : '10'}-15T09:00:00.000Z`,
      endedAt: `2026-${i < 3 ? '09' : '10'}-15T09:10:00.000Z`,
      playerCount: i,
      sessions: [session(`s${i}`, `Quiz ${String(i).padStart(2, '0')}`)],
    }));
    mockApi([{ method: 'GET', path: '/history', body: { rooms } }]);
    renderApp('/history');
    expect(await screen.findByText('25 sessions')).toBeInTheDocument();
    expect(screen.getAllByRole('row')).toHaveLength(21);
    // Sorted whole, then cut: the least attended of all are on the first page.
    fireEvent.click(screen.getByRole('button', { name: 'Participants' }));
    fireEvent.click(screen.getByRole('button', { name: 'Participants' }));
    const first = screen.getAllByRole('row')[1].textContent;
    expect(first).toMatch(/Quiz (00|24)/);
    const search = (value: string) =>
      fireEvent.change(screen.getByLabelText('Search a quiz or a lobby'), { target: { value } });
    search('friday');
    expect(screen.getByText('1 session')).toBeInTheDocument();
    search('');
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-09' } });
    expect(screen.getByRole('option', { name: 'September 2026' })).toBeInTheDocument();
    expect(screen.getByText('3 sessions')).toBeInTheDocument();
    search('nothing like it');
    expect(screen.getByText('No session matches.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show all' }));
    expect(screen.getByText('25 sessions')).toBeInTheDocument();
  });

  it('a room’s card saves its archived quizzes as a selection', async () => {
    const fetchMock = mockApi([
      {
        method: 'GET',
        path: '/history/rooms/room-1',
        body: {
          roomId: 'room-1',
          name: 'Jeudi',
          hostName: 'Marc',
          sessions: [
            { ...session('a', 'Fractions'), current: false },
            { ...session('b', 'Géométrie'), current: false },
          ],
          standings: null,
        },
      },
      {
        method: 'POST',
        path: '/selections/from-room',
        status: 201,
        body: { id: 'sel', name: 'Jeudi', items: [] },
      },
    ]);
    renderApp('/history/room-1');
    fireEvent.click(await screen.findByRole('button', { name: /Save as a selection/ }));
    expect(await screen.findByRole('link', { name: /Saved as a selection/ })).toHaveAttribute(
      'href',
      '/selections/sel',
    );
    const post = fetchMock.mock.calls.find(([, o]) => o?.method === 'POST');
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({ roomId: 'room-1' });
  });
});
