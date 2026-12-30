import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { mockApi } from '../../test/harness';
import { shown } from '../../test/shown';
import { AccountsPage } from './admin-accounts-page';

const result = (data: unknown) => ({
  kind: 'result',
  result: { outcome: 'done', notes: [], data },
});

const page = (localMode = false) => ({
  total: 2,
  items: [
    {
      id: 'u1',
      name: 'Claire',
      subject: 'local:claire',
      email: 'claire@example.test',
      roles: ['host'],
      granted: ['host'],
      quizzes: 5,
      games: 3,
      createdAt: new Date().toISOString(),
    },
    {
      id: 'u2',
      name: 'Marc',
      subject: 'local:marc',
      email: null,
      roles: [],
      granted: [],
      quizzes: 0,
      games: 0,
      createdAt: new Date().toISOString(),
    },
  ],
  seat: localMode
    ? {
        holder: 'Claire',
        subject: 'local:claire',
        since: new Date().toISOString(),
        expiresAt: null,
      }
    : null,
  localMode,
});

const catalogue = (reachable: boolean) => ({
  operations: [
    {
      id: 'users.set-role',
      domain: 'instance',
      category: 'users',
      effect: 'write',
      summary: '',
      params: {},
      dryRun: false,
      reachable,
      ...(reachable ? {} : { refusal: 'scope_read' }),
    },
  ],
});

function renderPage({ reachable = true, localMode = false } = {}) {
  const fetchMock = mockApi([
    { method: 'POST', path: '/admin/operations/users.search', body: result(page(localMode)) },
    { method: 'GET', path: '/admin/operations', body: catalogue(reachable) },
    { method: 'POST', path: '/admin/operations/users.set-role', body: result({ output: [] }) },
  ]);
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <AccountsPage />
    </QueryClientProvider>,
  );
  return fetchMock;
}

const calls = (fetchMock: ReturnType<typeof mockApi>, id: string) =>
  fetchMock.mock.calls
    .filter(([url]) => String(url).endsWith(`/admin/operations/${id}`))
    .map(([, init]) => JSON.parse(String((init as RequestInit).body)).params);

describe('AccountsPage', () => {
  // The filters last as long as the tab.
  afterEach(() => sessionStorage.clear());

  it('lists the accounts with their roles, quizzes and games; a participant says so', async () => {
    renderPage();
    const claire = (await screen.findByText('Claire')).closest('tr')!;
    expect(within(claire).getByText('Quiz host')).toBeInTheDocument();
    expect(within(claire).getByText('claire@example.test')).toBeInTheDocument();
    expect(within(claire).getByText('5')).toBeInTheDocument();
    expect(within(claire).getByText('3')).toBeInTheDocument();
    const marc = screen.getByText('Marc').closest('tr')!;
    expect(within(marc).getByText('Participant')).toBeInTheDocument();
    expect(screen.getByText('2 accounts')).toBeInTheDocument();
  });

  it('searches on the server', async () => {
    const fetchMock = renderPage();
    await screen.findByText('Claire');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'cla' } });
    await waitFor(() =>
      expect(calls(fetchMock, 'users.search').at(-1)).toMatchObject({ q: 'cla', offset: 0 }),
    );
  });

  it('grants a role from the row: the ticked roles, as one value', async () => {
    const fetchMock = renderPage();
    await screen.findByText('Marc');
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Marc' }));
    fireEvent.click(await screen.findByRole('button', { name: /Grant or revoke/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Quiz host/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Administrator/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(calls(fetchMock, 'users.set-role')).toEqual([
        { user: 'local:marc', roles: 'host,admin' },
      ]),
    );
  });

  it('a refusal is said inside the dialog, which stays open', async () => {
    mockApi([
      { method: 'POST', path: '/admin/operations/users.search', body: result(page()) },
      { method: 'GET', path: '/admin/operations', body: catalogue(true) },
      {
        method: 'POST',
        path: '/admin/operations/users.set-role',
        status: 409,
        body: {
          code: 'admin.conflict',
          params: { message: 'The last administrator cannot lose the role.' },
        },
      },
    ]);
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <AccountsPage />
      </QueryClientProvider>,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Actions for Claire' }));
    fireEvent.click(await screen.findByRole('button', { name: /Grant or revoke/ }));
    const dialog = screen.getByRole('dialog', { name: 'Roles granted to Claire' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/last administrator/);
    expect(screen.getByRole('dialog', { name: 'Roles granted to Claire' })).toBeInTheDocument();
  });

  it('says why roles cannot be changed from the web, and shows the seat in local mode', async () => {
    renderPage({ reachable: false, localMode: true });
    expect(await screen.findByText(/Held by Claire/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Marc' }));
    // The reason first: the line is greyed too while the operations are not known yet.
    expect(await screen.findByText(shown('admin:refusals.scope_read'))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Grant or revoke/ })).toBeDisabled();
  });
});
