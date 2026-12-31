import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { mockApi, renderApp } from '../test/harness';

const theme = (id: string, name: string, owner: { id: string; name: string }) => ({
  id,
  name,
  parent: 'classic',
  overrides: {},
  accessibility: { status: 'compliant', checks: [] },
  owner,
  canEdit: false,
  quizCount: 0,
  isDefault: false,
  media: {},
  license: null,
  updatedAt: '2026-10-01T00:00:00.000Z',
});

describe('ThemesPage', () => {
  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('filters the library as My quizzes does: the search, then whose', async () => {
    localStorage.setItem('live.localUser', 'Marc');
    mockApi([
      {
        method: 'GET',
        path: '/themes',
        body: {
          themes: [
            theme('t1', 'Forêt', { id: 'a', name: 'Alice' }),
            theme('t2', 'Océan', { id: 'b', name: 'Bob' }),
          ],
          defaultTheme: { builtin: 'classic' },
        },
      },
    ]);
    renderApp('/themes');
    // The page loads on demand: a busy run takes longer than findBy's default second.
    expect(await screen.findByText('Forêt', {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByText('Océan')).toBeInTheDocument(); // everyone's by default
    const search = (value: string) =>
      fireEvent.change(screen.getByLabelText('Search by name'), { target: { value } });
    search('foret'); // accents aside
    expect(screen.getByText('Forêt')).toBeInTheDocument();
    expect(screen.queryByText('Océan')).toBeNull();
    search('');
    fireEvent.change(screen.getByRole('combobox', { name: 'Origin' }), {
      target: { value: 'b' },
    });
    expect(screen.queryByText('Forêt')).toBeNull();
    expect(screen.getByText('Océan')).toBeInTheDocument();
  });

  it('one list: the hosts’ first, then the shipped ones; an own one has its pencil', async () => {
    localStorage.setItem('live.localUser', 'Marc');
    const mine = { ...theme('t1', 'Forêt', { id: 'a', name: 'Alice' }), canEdit: true };
    mockApi([
      {
        method: 'GET',
        path: '/themes',
        body: { themes: [mine], defaultTheme: { builtin: 'classic' } },
      },
    ]);
    const first = renderApp('/themes');
    expect(await screen.findByText('13 themes', {}, { timeout: 5000 })).toBeInTheDocument();
    const cards = screen.getAllByRole('listitem');
    expect(within(cards[0]).getByText('Forêt')).toBeInTheDocument();
    expect(within(cards[0]).getByRole('link', { name: 'Edit' })).toBeInTheDocument();
    expect(within(cards[1]).getByText('Classic')).toBeInTheDocument();
    expect(within(cards[1]).queryByRole('link', { name: 'Edit' })).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Customize' })).toHaveLength(13);
    // The shipped ones alone, kept for the tab, until everything is asked for.
    fireEvent.change(screen.getByLabelText('Origin'), { target: { value: 'shipped' } });
    expect(screen.getByText('12 themes')).toBeInTheDocument();
    first.unmount();
    renderApp('/themes');
    expect(await screen.findByText('12 themes')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show all' }));
    expect(screen.getByText('Forêt')).toBeInTheDocument();
  });

  it('one made the default from its page is so there, and can no longer be deleted', async () => {
    localStorage.setItem('live.localUser', 'Marc');
    const mine = { ...theme('t1', 'Forêt', { id: 'a', name: 'Alice' }), canEdit: true };
    const themes = { themes: [mine], defaultTheme: { builtin: 'classic' } as object };
    const me = { id: 'm', displayName: 'M', roles: ['admin', 'host'] };
    const api = () =>
      mockApi([
        { method: 'GET', path: '/me', body: me },
        { method: 'GET', path: '/themes/t1', body: mine },
        { method: 'GET', path: '/themes', body: themes },
        { method: 'PUT', path: '/themes/default', body: {} },
      ]);
    api();
    renderApp('/themes/t1');
    const more = async () =>
      fireEvent.click(
        await screen.findByRole('button', { name: 'More for Forêt' }, { timeout: 5000 }),
      );
    await more();
    themes.defaultTheme = { id: 't1' };
    api();
    fireEvent.click(await screen.findByRole('button', { name: 'Make it the default' }));
    await waitFor(async () => {
      if (!screen.queryByRole('button', { name: 'Delete' })) await more();
      expect(screen.getByRole('button', { name: 'Delete' })).toBeDisabled();
    });
    expect(screen.queryByRole('button', { name: 'Make it the default' })).toBeNull();
  });

  it('a name emptied comes back as it was saved', async () => {
    localStorage.setItem('live.localUser', 'Marc');
    const mine = { ...theme('t1', 'Forêt', { id: 'a', name: 'Alice' }), canEdit: true };
    mockApi([
      { method: 'GET', path: '/me', body: { id: 'a', displayName: 'A', roles: ['host'] } },
      { method: 'GET', path: '/themes/t1', body: mine },
      { method: 'GET', path: '/themes', body: { themes: [mine], defaultTheme: null } },
    ]);
    renderApp('/themes/t1');
    const name = await screen.findByDisplayValue('Forêt', {}, { timeout: 5000 });
    fireEvent.change(name, { target: { value: '' } });
    fireEvent.blur(name);
    expect(name).toHaveValue('Forêt');
  });
});
