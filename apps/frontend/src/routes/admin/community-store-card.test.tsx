import { OFFICIAL_STORE_URL } from '@quiz-dock/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { mockApi } from '../../test/harness';
import { shown, shownLike } from '../../test/shown';
import { CommunityStoreCard } from './community-store-card';
import type { SettingRow, SettingsList } from './settings-model';

const OTHER = 'https://store.example.org/registry.json';

const row = (value: string[], over: Partial<SettingRow> = {}): SettingRow => ({
  key: 'QUIZ_STORE_URL',
  category: 'network',
  criticality: 'C2',
  applies: 'live',
  overridable: true,
  secret: false,
  value,
  source: value.length ? 'override' : 'default',
  default: [],
  locked: false,
  issues: [],
  ...over,
});

const list = (value: string[], scope: 'read' | 'write' = 'write'): SettingsList => ({
  rows: [row(value)],
  rules: [],
  access: {
    scope,
    locks: [],
    authMode: 'oidc',
    tokenRequired: false,
    tokenSet: false,
    safeMode: false,
  },
});

const answer = (data: unknown) => ({
  kind: 'result',
  result: { outcome: 'done', notes: [], data },
});
const confirm = { kind: 'confirm', token: 'tok', summary: 'Change QUIZ_STORE_URL.' };

function show(value: string[], scope: 'read' | 'write' = 'write') {
  const api = mockApi([
    { method: 'POST', path: '/admin/operations/settings.list', body: answer(list(value, scope)) },
    { method: 'POST', path: '/admin/operations/settings.set', body: confirm },
  ]);
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <CommunityStoreCard />
    </QueryClientProvider>,
  );
  return api;
}

/** What the card asked the server to set, once confirmed. */
function sent(api: ReturnType<typeof mockApi>) {
  const call = api.mock.calls.find(([url]) => String(url).endsWith('/settings.set'));
  return (JSON.parse((call![1] as RequestInit).body as string) as { params: { value: string } })
    .params.value;
}

describe('CommunityStoreCard', () => {
  it('turns the official store on in one switch, confirmed', async () => {
    const api = show([]);
    const toggle = await screen.findByRole('switch', { name: shown('admin:store.title') });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByText(shown('admin:store.noteOff'))).toBeInTheDocument();
    fireEvent.click(toggle);
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText(shown('admin:store.confirmOn', { count: 1 })),
    ).toBeInTheDocument();
    expect(sent(api)).toBe(OFFICIAL_STORE_URL);
  });

  it('turns it off with an empty value, over what .env sets', async () => {
    const api = show([OFFICIAL_STORE_URL]);
    fireEvent.click(await screen.findByRole('switch', { name: shown('admin:store.title') }));
    await screen.findByRole('dialog');
    expect(sent(api)).toBe('');
  });

  it('adds another store by its address, keeping the official one', async () => {
    const api = show([OFFICIAL_STORE_URL]);
    const field = await screen.findByLabelText(shown('admin:store.otherLabel'));
    const add = screen.getByRole('button', { name: shown('admin:store.add') });
    fireEvent.change(field, { target: { value: 'not an address' } });
    expect(add).toBeDisabled();
    fireEvent.change(field, { target: { value: OTHER } });
    fireEvent.click(add);
    await screen.findByRole('dialog');
    expect(sent(api)).toBe(`${OFFICIAL_STORE_URL},${OTHER}`);
  });

  it('lists the other stores, each removable, and the official one unticked when absent', async () => {
    const api = show([OTHER]);
    expect(await screen.findByText(OTHER)).toBeInTheDocument();
    expect(
      screen.getByRole('checkbox', { name: shownLike('admin:store.official') }),
    ).not.toBeChecked();
    fireEvent.click(
      screen.getByRole('button', { name: shown('admin:store.remove', { url: OTHER }) }),
    );
    await screen.findByRole('dialog');
    expect(sent(api)).toBe('');
  });

  it('changes nothing in read scope, and says what to set', async () => {
    show([OFFICIAL_STORE_URL], 'read');
    expect(await screen.findByRole('switch', { name: shown('admin:store.title') })).toBeDisabled();
    expect(
      screen.getByRole('checkbox', { name: shownLike('admin:store.official') }),
    ).toBeDisabled();
    expect(screen.getByText(/ADMIN_WEB_SCOPE=write/)).toBeInTheDocument();
  });
});
