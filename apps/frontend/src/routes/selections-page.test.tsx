import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockApi, renderApp } from '../test/harness';

const createSession = vi.fn(async () => ({ pin: '482913' }));
vi.mock('../game/game-client', () => ({
  createSession: (...a: unknown[]) => createSession(...(a as [])),
  ensureGameSocket: vi.fn(() => new Promise(() => undefined)),
}));

/** The pages load on demand: a busy run takes longer than findBy's default second. */
const LAZY = { timeout: 5000 };

const selection = (over: Record<string, unknown> = {}) => ({
  id: 's1',
  ownerId: 'me',
  name: 'Vendredi soir',
  description: null,
  shared: false,
  editable: true,
  quizCount: 3,
  playableCount: 3,
  language: 'en',
  preview: [],
  createdAt: '2026-10-01T00:00:00.000Z',
  updatedAt: '2026-10-01T00:00:00.000Z',
  ...over,
});

/** A host: what may be played alone is theirs to play. */
const ME = {
  method: 'GET',
  path: '/me',
  body: { id: 'me', displayName: 'Marc', roles: ['host'] },
};

const item = (quizId: string, title: string, over: Record<string, unknown> = {}) => ({
  quizId,
  title,
  coverMediaId: null,
  language: 'fr',
  status: 'ready',
  questionCount: 4,
  mode: 'manual',
  autoStart: true,
  unplayable: null,
  ...over,
});

describe('SelectionsPage', () => {
  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.clearAllMocks();
  });

  it('lists the host’s selections and the shared ones, and presents one', async () => {
    localStorage.setItem('live.localUser', 'Marc');
    mockApi([
      ME,
      {
        method: 'GET',
        path: '/selections',
        body: [
          selection(),
          selection({
            id: 's2',
            name: 'D’Alice',
            editable: false,
            shared: true,
            ownerName: 'Alice',
            quizCount: 2,
            playableCount: 1,
          }),
        ],
      },
    ]);
    // As My quizzes: one's own first; everyone's here.
    sessionStorage.setItem('quizdock.selections.filter.owner', JSON.stringify(''));
    const { router } = renderApp('/selections');
    expect(await screen.findByText('Vendredi soir', {}, LAZY)).toBeInTheDocument();
    const theirs = screen.getByText('D’Alice').closest('li')!;
    expect(within(theirs).getByText(/by Alice/)).toBeInTheDocument();
    expect(within(theirs).getByText(/1 playable/)).toBeInTheDocument();
    // Played alone too, whoever's it is.
    const alone = await screen.findAllByRole('link', { name: 'Play alone' });
    expect(alone.map((link) => link.getAttribute('href'))).toEqual([
      '/play/selection/s1',
      '/play/selection/s2',
    ]);
    // Theirs: copied, or presented — the main action last.
    const copy = within(theirs).getByRole('button', { name: /Create a selection\s+from/ });
    const present = within(theirs).getByRole('button', { name: 'Present' });
    expect(copy.compareDocumentPosition(present) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(present);
    await waitFor(() => expect(createSession).toHaveBeenCalledWith({ selectionId: 's2' }, {}));
    await waitFor(() => expect(router.state.location.pathname).toBe('/session/482913/console'));
  });

  it('says when each changed, and narrows by language or by what it is about', async () => {
    localStorage.setItem('live.localUser', 'Marc');
    const body = [
      selection({ description: 'For the science club' }),
      selection({ id: 's2', name: 'Demain', language: 'fr' }),
    ];
    mockApi([{ method: 'GET', path: '/selections', body }]);
    renderApp('/selections');
    expect(await screen.findByText('2 selections', {}, LAZY)).toBeInTheDocument();
    expect(screen.getAllByText(/modified/)).toHaveLength(2);
    fireEvent.change(screen.getByLabelText('Language'), { target: { value: 'fr' } });
    expect(screen.getByText('1 selection')).toBeInTheDocument();
    expect(screen.queryByText('Vendredi soir')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show all' }));
    fireEvent.change(screen.getByLabelText('Search the selections'), {
      target: { value: 'science' },
    });
    expect(screen.getByText('Vendredi soir')).toBeInTheDocument();
    expect(screen.queryByText('Demain')).toBeNull();
  });

  it('says when there is none yet, and creates one', async () => {
    localStorage.setItem('live.localUser', 'Marc');
    const fetchMock = mockApi([
      { method: 'GET', path: '/selections', body: [] },
      {
        method: 'POST',
        path: '/selections',
        status: 201,
        body: { ...selection({ id: 'new' }), items: [] },
      },
      { method: 'GET', path: '/selections/new', body: { ...selection({ id: 'new' }), items: [] } },
    ]);
    const { router } = renderApp('/selections');
    expect(await screen.findByText('No selection yet', {}, LAZY)).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: /New selection/ })[0]);
    await waitFor(() => expect(router.state.location.pathname).toBe('/selections/new'));
    const post = fetchMock.mock.calls.find(([, o]) => o?.method === 'POST');
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({ name: 'New selection' });
  });
});

describe('SelectionPage', () => {
  afterEach(() => localStorage.clear());

  it('its owner reorders its quizzes; one that cannot be played is greyed with why', async () => {
    localStorage.setItem('live.localUser', 'Marc');
    const detail = {
      ...selection({ playableCount: 1, quizCount: 2 }),
      unsharedCount: 2,
      items: [
        item('q1', 'Géographie'),
        item('q2', 'Histoire', { status: 'draft', unplayable: 'draft' }),
      ],
    };
    const fetchMock = mockApi([
      ME,
      { method: 'GET', path: '/selections/s1', body: detail },
      { method: 'GET', path: '/selections/s1/launches', body: [] },
      { method: 'PUT', path: '/selections/s1', body: detail },
    ]);
    renderApp('/selections/s1');
    expect(await screen.findByText(/draft: cannot be played/, {}, LAZY)).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Play alone' })).toBeInTheDocument();
    // Its settings open from the line, as a quiz's.
    fireEvent.click(screen.getByRole('button', { name: /^Sharing/ }));
    expect(screen.getByText(/2 of its quizzes are not shared/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    // As the quiz editor's steps: the arrows show once the line is selected.
    expect(screen.queryByRole('button', { name: 'Move “Histoire” up' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Histoire/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Move “Histoire” up' }));
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([, o]) => o?.method === 'PUT')).toBe(true),
    );
    const put = fetchMock.mock.calls.find(([, o]) => o?.method === 'PUT');
    expect(
      JSON.parse(String(put?.[1]?.body)).items.map((i: { quizId: string }) => i.quizId),
    ).toEqual(['q2', 'q1']);
    expect(screen.getByText(/No launch kept/)).toBeInTheDocument();
    // A line does not open its quiz: its ⋮ does, or takes it out of the selection.
    expect(screen.queryByRole('link', { name: 'Géographie' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'More for “Géographie”' }));
    expect(screen.getByRole('button', { name: /Open the quiz/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Remove from the selection/ }));
    await waitFor(() =>
      expect(fetchMock.mock.calls.filter(([, o]) => o?.method === 'PUT')).toHaveLength(2),
    );
    const removed = fetchMock.mock.calls.filter(([, o]) => o?.method === 'PUT')[1];
    expect(
      JSON.parse(String(removed[1]?.body)).items.map((i: { quizId: string }) => i.quizId),
    ).toEqual(['q2']);
  });

  it('a setting refused says why in its window, which hides the page', async () => {
    localStorage.setItem('live.localUser', 'Marc');
    mockApi([
      { method: 'GET', path: '/selections/s1', body: { ...selection(), items: [] } },
      { method: 'GET', path: '/selections/s1/launches', body: [] },
      { method: 'PUT', path: '/selections/s1', status: 500, body: { code: 'internal' } },
    ]);
    renderApp('/selections/s1');
    fireEvent.click(await screen.findByRole('button', { name: /^Sharing/ }, LAZY));
    const dialog = within(screen.getByRole('dialog'));
    fireEvent.click(dialog.getByRole('checkbox', { name: /Share with the other hosts/ }));
    expect(await dialog.findByRole('alert')).toBeInTheDocument();
  });

  it('another host reads it, and creates their own from it', async () => {
    localStorage.setItem('live.localUser', 'Marc');
    const theirs = {
      ...selection({ editable: false, shared: true, ownerName: 'Alice' }),
      items: [item('q1', 'Géographie')],
    };
    const fetchMock = mockApi([
      { method: 'GET', path: '/selections/s1', body: theirs },
      {
        method: 'POST',
        path: '/selections/s1/duplicate',
        status: 201,
        body: { ...theirs, id: 'copy', editable: true },
      },
      { method: 'GET', path: '/selections/copy', body: { ...theirs, id: 'copy', editable: true } },
      { method: 'GET', path: '/selections/copy/launches', body: [] },
    ]);
    const { router } = renderApp('/selections/s1');
    expect(await screen.findByText('Read-only', {}, LAZY)).toBeInTheDocument();
    expect(screen.getByText(/by Alice/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Move .* up/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Create a selection\s+from/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/selections/copy'));
    expect(
      fetchMock.mock.calls.some(
        ([url, o]) => String(url).endsWith('/selections/s1/duplicate') && o?.method === 'POST',
      ),
    ).toBe(true);
  });
});
