import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockApi } from '../../test/harness';
import { shown } from '../../test/shown';
import { AdminQuizzesPage } from './admin-quizzes-page';

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-router')>()),
  Link: ({ children, params }: { children: React.ReactNode; params?: { quizId?: string } }) => (
    <a href={params?.quizId ? `/quizzes/${params.quizId}` : '#'}>{children}</a>
  ),
}));

const result = (data: unknown) => ({
  kind: 'result',
  result: { outcome: 'done', notes: [], data },
});

const search = {
  total: 2,
  items: [
    {
      id: 'q1',
      title: 'Capitales',
      status: 'ready',
      questionCount: 10,
      updatedAt: new Date().toISOString(),
      owner: { id: 'u1', name: 'Claire', subject: 'local:claire', reachable: true },
      livePin: '123456',
    },
    {
      id: 'q2',
      title: 'Fleuves',
      status: 'draft',
      questionCount: 3,
      updatedAt: new Date().toISOString(),
      owner: { id: 'u2', name: 'Marc', subject: 'local:marc', reachable: false },
      livePin: null,
    },
  ],
  owners: [
    { id: 'u1', name: 'Claire', subject: 'local:claire', quizzes: 1 },
    { id: 'u2', name: 'Marc', subject: 'local:marc', quizzes: 1 },
  ],
};

function renderPage(total = search.total) {
  const fetchMock = mockApi([
    {
      method: 'POST',
      path: '/admin/operations/quizzes.search',
      body: result({ ...search, total }),
    },
    { method: 'GET', path: '/admin/operations', body: { operations: [] } },
    { method: 'POST', path: '/admin/operations/quizzes.archive', body: result({ quiz: 'q2' }) },
  ]);
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <AdminQuizzesPage />
    </QueryClientProvider>,
  );
  return fetchMock;
}

const calls = (fetchMock: ReturnType<typeof mockApi>, id: string) =>
  fetchMock.mock.calls
    .filter(([url]) => String(url).endsWith(`/admin/operations/${id}`))
    .map(([, init]) => JSON.parse(String((init as RequestInit).body)).params);

describe('AdminQuizzesPage', () => {
  // The filters last as long as the tab.
  afterEach(() => sessionStorage.clear());

  it("lists every quiz with its owner, flags what is played or out of its owner's reach", async () => {
    renderPage();
    const row = (await screen.findByText('Capitales')).closest('tr')!;
    expect(within(row).getByText('Claire')).toBeInTheDocument();
    expect(within(row).getByText(/123456/)).toBeInTheDocument();
    const other = screen.getByText('Fleuves').closest('tr')!;
    const outOfReach = shown('admin:quizzes.unreachable');
    expect(within(other).getByText(outOfReach)).toBeInTheDocument();
    expect(within(row).queryByText(outOfReach)).toBeNull();
    expect(other.textContent).not.toContain('123456');
  });

  it('opens a quiz from its title, a plain link (#196)', async () => {
    renderPage();
    const link = await screen.findByRole('link', { name: 'Capitales' });
    expect(link.getAttribute('href')).toBe('/quizzes/q1');
  });

  it('searches and filters on the server, back to the first page each time', async () => {
    const fetchMock = renderPage(60);
    await screen.findByText('Capitales');
    const asked = () => calls(fetchMock, 'quizzes.search').at(-1);
    const steps: [() => void, Record<string, unknown>][] = [
      [
        () => fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'cap' } }),
        { q: 'cap' },
      ],
      [
        () => fireEvent.change(screen.getByLabelText('Owner'), { target: { value: 'u1' } }),
        { q: 'cap', owner: 'u1' },
      ],
      [
        () => fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'ready' } }),
        { q: 'cap', owner: 'u1', status: 'ready' },
      ],
      [
        () => fireEvent.click(screen.getByRole('button', { name: 'Nobody can reach them' })),
        { q: 'cap', owner: 'u1', status: 'ready', orphans: true },
      ],
    ];
    for (const [narrow, params] of steps) {
      fireEvent.click(await screen.findByRole('button', { name: 'Next' }));
      await waitFor(() => expect(asked()).toMatchObject({ offset: 20 }));
      narrow();
      await waitFor(() => expect(asked()).toEqual({ ...params, limit: 20, offset: 0 }));
    }
  });

  it("archives someone's quiz from its row", async () => {
    const fetchMock = renderPage();
    const row = (await screen.findByText('Fleuves')).closest('tr')!;
    fireEvent.click(within(row).getAllByRole('button').at(-1)!);
    fireEvent.click(await screen.findByRole('button', { name: /Archive/ }));
    await waitFor(() => expect(calls(fetchMock, 'quizzes.archive')).toEqual([{ quiz: 'q2' }]));
  });
});
