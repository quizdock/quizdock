import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CommunityCatalogueDtoSelectionsItem } from '../api/generated/model';
import { configureCommunityStore } from '../config';
import { mockApi, renderApp } from '../test/harness';
import { selectionsOf } from './store-selections';

const keyOf = (letter: string) => letter.repeat(64);
const quiz = (key: string, slug: string, title: string, over: object = {}) => ({
  key: keyOf(key),
  id: `github.com/alice/${slug}`,
  title,
  description: null,
  language: 'en',
  tags: [],
  license: 'CC0-1.0',
  questionCount: 10,
  author: 'alice',
  registry: 'https://store.example/registry.json',
  source: 'https://github.com/alice/collection/releases/download/quizzes/index.json',
  homepage: null,
  reportUrl: null,
  updatedAt: '2026-12-01T12:00:00Z',
  size: 1024 * 1024,
  version: 'v1',
  revision: null,
  picture: false,
  likes: null,
  ...over,
});
const ports = quiz('a', 'ports', 'Ports', { domain: 'geography' });
const rivers = quiz('b', 'rivers', 'Rivers', { language: 'fr', domain: 'nature' });
const cheeses = quiz('c', 'cheeses', 'Cheeses', { domain: 'food' });
const line = (id: string) => ({ id, mode: 'manual' as const, autoStart: true });
const tour = {
  key: keyOf('d'),
  id: 'github.com/alice/selections/tour',
  name: 'Tour',
  description: 'By boat.',
  language: 'en',
  author: 'alice',
  source: ports.source,
  page: 'https://github.com/alice/collection/tree/HEAD/selections/tour.quizdock-selection',
  reportUrl: null,
  updatedAt: '2026-12-02T12:00:00Z',
  version: 's1',
  revision: 2,
  picture: false,
  quizzes: [line(ports.id), line(rivers.id), line('github.com/bob/gone')],
};
const copyOf = (of: { id: string }, version = 'v1') => ({
  source: of.id,
  quizId: `q-${of.id}`,
  own: false,
  version,
  revision: null,
});
/** The host's selection, installed from `tour` with these copies. */
const installedTour = (copies: ReturnType<typeof copyOf>[], over: object = {}) => ({
  source: tour.id,
  selectionId: 'mine',
  version: 's1',
  revision: 2,
  own: false,
  changed: false,
  quizzes: copies.map(({ quizId, source, version, revision }) => ({
    quizId,
    source,
    version,
    revision,
    title: `My ${source.split('/').at(-1)}`,
  })),
  ...over,
});

describe('The selections of the store', () => {
  beforeEach(() => {
    localStorage.setItem('live.localUser', 'Marc');
    localStorage.setItem('quizdock.templates.language', '*');
    configureCommunityStore(true);
  });
  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    configureCommunityStore(false);
    vi.unstubAllGlobals();
  });

  /** The store, with what the host has of it; `installedNow` is read again after an install. */
  const open = (
    path: string,
    {
      copies = [] as object[],
      mine = [] as object[],
      take = 201,
      missing = ['github.com/bob/gone'],
      standing = [] as object[],
      update = 201,
      here = [] as object[],
      selections = [tour] as object[],
      entries = [ports, rivers, cheeses] as object[],
    } = {},
  ) => {
    const api = mockApi([
      { path: '/me', body: { id: 'host', roles: ['host'], displayName: 'Marc' } },
      { path: '/store', body: [] },
      { path: '/store/installed', body: copies },
      { path: '/store/selections', body: here },
      { method: 'DELETE', path: /\/store\/selections\/[^/]+$/ },
      { path: '/store/installed-selections', body: mine },
      {
        path: '/community-store',
        body: {
          enabled: true,
          entries,
          selections,
          unavailable: [],
        },
      },
      { method: 'POST', path: '/community-store/take', status: take, body: { id: 'copy' } },
      {
        method: 'POST',
        path: /\/store\/selections\/[^/]+\/install$/,
        status: 201,
        body: { selectionId: 'mine', missing },
      },
      { path: `/store/selections/${tour.key}/copies`, body: standing },
      {
        method: 'POST',
        path: `/store/selections/${tour.key}/update`,
        status: 201,
        body: { selectionId: 'mine', missing: [] },
      },
      ...copies.map((copy) => ({
        method: 'POST',
        path: `/store/installed/${(copy as { quizId: string }).quizId}/update`,
        status: update,
        body: {},
      })),
    ]);
    renderApp(path);
    return () =>
      api.mock.calls
        .filter(([, opts]) => opts?.method === 'POST')
        .map(([url, opts]) => [
          url.split('/').at(-1),
          opts!.body
            ? JSON.parse(String(opts!.body)).key
            : decodeURIComponent(url).split('/').at(-2),
        ]);
  };
  const cards = () =>
    screen.getAllByRole('listitem').map((li) => within(li).getAllByRole('link')[0].textContent);

  it('stand among the quizzes, told apart, and may be asked for alone', async () => {
    open('/templates');
    const card = (await screen.findByRole('link', { name: 'Tour' })).closest('li')!;
    expect(within(card).getByText('Selection')).toBeInTheDocument();
    expect(within(card).getByText('github.com/alice')).toBeInTheDocument();
    expect(card).toHaveTextContent('3 quizzes · 20 questions');
    expect(screen.getByRole('status')).toHaveTextContent('3 quizzes · 1 selection');
    const show = (value: string) =>
      fireEvent.change(screen.getByLabelText('Show'), { target: { value } });
    show('selections');
    expect(cards()).toEqual(['Tour']);
    expect(screen.getByRole('status')).toHaveTextContent(/^1 selection/);
    show('quizzes');
    expect(cards()).toHaveLength(3);
    expect(cards()).not.toContain('Tour');
  });

  it('are found by what their quizzes are', async () => {
    open('/templates');
    await screen.findByRole('link', { name: 'Tour' });
    const category = screen.getByRole('combobox', { name: /Category/ });
    fireEvent.change(category, { target: { value: 'nature' } });
    expect(cards()).toEqual(['Tour', 'Rivers']);
    fireEvent.change(category, { target: { value: 'food' } });
    expect(cards()).toEqual(['Cheeses']);
    fireEvent.change(category, { target: { value: '' } });
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'ports' } });
    expect(cards()).toEqual(['Tour', 'Ports']);
  });

  it('are found in their own language, and in those of their quizzes', async () => {
    const holding = { ...tour, language: 'mul' };
    const unsaid = { ...cheeses, language: 'und' };
    open('/templates', { selections: [holding], entries: [ports, rivers, unsaid] });
    await screen.findByRole('link', { name: 'Tour' });
    const language = screen.getByRole('combobox', { name: /Language/ });
    expect(within(language).getByRole('option', { name: /Multilingual/ })).toBeInTheDocument();
    expect(within(language).queryByRole('option', { name: /Not specified/ })).toBeNull();
    // Cheeses does not say its own: it is in none of them left out.
    fireEvent.change(language, { target: { value: 'mul' } });
    expect(cards()).toEqual(['Tour', 'Cheeses']);
    fireEvent.change(language, { target: { value: 'fr' } });
    expect(cards()).toEqual(['Tour', 'Rivers', 'Cheeses']);
  });

  it('install the quizzes the host lacks, then themselves', async () => {
    const posted = open('/templates', { copies: [copyOf(ports)] });
    const card = (await screen.findByRole('link', { name: 'Tour' })).closest('li')!;
    await screen.findByText('In your quizzes');
    fireEvent.click(within(card).getByRole('button', { name: 'Install' }));
    await waitFor(() =>
      expect(posted()).toEqual([
        ['take', rivers.key],
        ['install', undefined],
      ]),
    );
  });

  it('go without a quiz that fails, and say so', async () => {
    const posted = open(`/templates/selections/${tour.key}`, {
      take: 400,
      copies: [copyOf(ports)],
      missing: [rivers.id, 'github.com/bob/gone'],
    });
    expect(await screen.findByRole('heading', { name: 'Tour' })).toBeInTheDocument();
    await waitFor(() =>
      expect(
        screen
          .getAllByRole('listitem')
          .map((li) => li.textContent?.match(/In your quizzes|To install|Not found.*/)?.[0]),
      ).toEqual(['In your quizzes', 'To install', 'Not found, left out']),
    );
    expect(
      screen.getByText(/1 quiz to install, 1(\.0)? MB\. 1 is in your quizzes/),
    ).toBeInTheDocument();
    expect(screen.getByText('github.com/bob/gone')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Install' }));
    expect(await screen.findByText(/2 quizzes could not be installed/)).toBeInTheDocument();
    expect(posted().at(-1)).toEqual(['install', undefined]);
  });

  it('say where they are read; they have no file to download', async () => {
    open(`/templates/selections/${tour.key}`);
    expect(
      await screen.findByRole('link', { name: /^Source: github\.com\/alice/ }),
    ).toHaveAttribute('href', tour.page);
    expect(screen.queryByRole('link', { name: 'Download' })).toBeNull();
  });

  it('are opened once installed, or installed again beside', async () => {
    const posted = open(`/templates/selections/${tour.key}`, {
      copies: [copyOf(ports), copyOf(rivers)],
      mine: [installedTour([copyOf(ports), copyOf(rivers)])],
    });
    expect(await screen.findByRole('link', { name: 'Open' })).toHaveAttribute(
      'href',
      '/selections/mine',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Another copy' }));
    await waitFor(() => expect(posted()).toEqual([['install', undefined]]));
  });

  const states = () =>
    within(screen.getByRole('list'))
      .getAllByRole('listitem')
      .map((li) => li.lastElementChild!.textContent);
  const page = `/templates/selections/${tour.key}`;

  it('say what an update changes, then bring the quizzes and, last, the selection', async () => {
    const old = copyOf(ports, 'v0');
    const posted = open(page, {
      copies: [old, copyOf(cheeses)],
      mine: [installedTour([old, copyOf(cheeses)], { version: 's0' })],
      standing: [{ source: ports.id, quizId: old.quizId, changed: false, alsoIn: ['Harbours'] }],
    });
    expect(
      await screen.findByText(
        '1 quiz added, 1 new version, 1 quiz removed. ' +
          'Ports is also in your selection “Harbours”: it is updated there too.',
      ),
    ).toBeInTheDocument();
    expect(states()).toEqual([
      'New version',
      'To install',
      'Not found, left out',
      'Removed, stays in your quizzes',
    ]);
    expect(screen.getByRole('link', { name: 'My cheeses' })).toHaveAttribute(
      'href',
      `/quizzes/${encodeURIComponent(copyOf(cheeses).quizId)}`,
    );
    expect(screen.queryByRole('button', { name: 'Another copy' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Update' }));
    await waitFor(() =>
      expect(posted()).toEqual([
        ['update', old.quizId.split('/').at(-1)],
        ['take', rivers.key],
        ['update', tour.key],
      ]),
    );
  });

  it('leave a quiz its host changed, and are not to update for it alone', async () => {
    const old = copyOf(ports, 'v0');
    open(page, {
      copies: [old, copyOf(rivers)],
      mine: [installedTour([old, copyOf(rivers)])],
      standing: [{ source: ports.id, quizId: old.quizId, changed: true, alsoIn: [] }],
    });
    await screen.findByText('Changed by you, kept');
    expect(screen.queryByRole('button', { name: 'Update' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Another copy' })).toBeInTheDocument();
  });

  it('changed by their host, are installed beside and never updated', async () => {
    const posted = open(page, {
      copies: [copyOf(ports), copyOf(rivers)],
      mine: [installedTour([copyOf(ports)], { version: 's0', changed: true })],
    });
    expect(await screen.findByText(/^You changed this selection/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Update' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Install beside' }));
    await waitFor(() => expect(posted()).toEqual([['install', undefined]]));
  });

  it('go on past a quiz that would not update, and say so', async () => {
    const old = copyOf(ports, 'v0');
    const posted = open(page, {
      update: 500,
      copies: [old, copyOf(rivers)],
      mine: [installedTour([old, copyOf(rivers)], { version: 's0' })],
      standing: [{ source: ports.id, quizId: old.quizId, changed: false, alsoIn: [] }],
    });
    expect(await screen.findByText('1 new version.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Update' }));
    expect(await screen.findByText(/^1 quiz could not be updated/)).toBeInTheDocument();
    expect(posted().at(-1)).toEqual(['update', tour.key]);
  });

  it('only renamed or reordered, say that no quiz changes', async () => {
    open(page, {
      copies: [copyOf(ports), copyOf(rivers)],
      mine: [installedTour([copyOf(ports), copyOf(rivers)], { version: 's0' })],
    });
    expect(await screen.findByText(/^Only the selection changed/)).toBeInTheDocument();
  });

  it('are never brought back to an older version', async () => {
    open(page, {
      copies: [copyOf(ports), copyOf(rivers)],
      mine: [installedTour([copyOf(ports), copyOf(rivers)], { version: 's2', revision: 3 })],
    });
    expect(await screen.findByRole('button', { name: 'Another copy' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Update' })).toBeNull();
  });

  it('the host’s are asked for before the store has answered', async () => {
    const asked: string[] = [];
    const never = new Promise<Response>(() => {});
    open('/templates');
    const answer = globalThis.fetch;
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
      asked.push(String(url));
      return /community-store$/.test(String(url)) ? never : answer(url, init);
    });
    await waitFor(() =>
      expect(asked.some((url) => url.endsWith('/store/installed-selections'))).toBe(true),
    );
    expect(screen.queryByRole('link', { name: 'Tour' })).toBeNull();
  });

  it('are updated from their card', async () => {
    const posted = open('/templates', {
      copies: [copyOf(ports), copyOf(rivers)],
      mine: [installedTour([copyOf(ports), copyOf(rivers)], { version: 's0' })],
    });
    const card = (await screen.findByRole('link', { name: 'Tour' })).closest('li')!;
    fireEvent.click(await within(card).findByRole('button', { name: 'Update' }));
    await waitFor(() => expect(posted()).toEqual([['update', tour.key]]));
  });

  describe('of this server’s store', () => {
    const KEY = '01JLOCAL';
    const local = (over: object = {}) => ({
      ...tour,
      key: KEY,
      id: `local:${KEY}`,
      name: 'Our week',
      author: 'Ann',
      source: '',
      own: false,
      quizzes: [line(ports.id)],
      ...over,
    });

    it('stand among the others, said local, and are installed as they are', async () => {
      const posted = open('/templates', { here: [local()], copies: [copyOf(ports)] });
      const card = (await screen.findByRole('link', { name: 'Our week' })).closest('li')!;
      expect(within(card).getByText('Local')).toBeInTheDocument();
      fireEvent.click(within(card).getByRole('button', { name: 'Install' }));
      await waitFor(() => expect(posted()).toEqual([['install', undefined]]));
    });

    it('show without a community store', async () => {
      configureCommunityStore(false);
      open(`/templates/selections/${KEY}`, { here: [local()] });
      expect(await screen.findByRole('heading', { name: 'Our week' })).toBeInTheDocument();
      expect(screen.getByText(/published by Ann/)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'More actions' })).toBeNull();
    });

    it('one’s own is opened, never installed', async () => {
      const mine = installedTour([], { source: `local:${KEY}`, version: null, own: true });
      open(`/templates/selections/${KEY}`, { here: [local({ own: true })], mine: [mine] });
      expect(await screen.findByText('Your selection')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Open' })).toHaveAttribute(
        'href',
        '/selections/mine',
      );
      for (const name of ['Install', 'Update', 'Another copy'])
        expect(screen.queryByRole('button', { name })).toBeNull();
    });

    it('are withdrawn by their author, once confirmed', async () => {
      open(`/templates/selections/${KEY}`, { here: [local({ own: true })] });
      fireEvent.click(await screen.findByRole('button', { name: 'More actions' }));
      fireEvent.click(screen.getByRole('button', { name: 'Withdraw' }));
      const dialog = within(screen.getByRole('dialog'));
      expect(dialog.getByText(/Its quizzes stay there/)).toBeInTheDocument();
      fireEvent.click(dialog.getByRole('button', { name: 'Withdraw' }));
      await waitFor(() =>
        expect(
          vi
            .mocked(fetch)
            .mock.calls.some(
              ([url, o]) => o?.method === 'DELETE' && String(url).endsWith(`/selections/${KEY}`),
            ),
        ).toBe(true),
      );
    });
  });

  it('one gone from the store is said to be', async () => {
    open(`/templates/selections/${keyOf('e')}`);
    expect(
      await screen.findByText('This selection is no longer in the store.'),
    ).toBeInTheDocument();
  });

  it('one offered twice shows once: the project’s own collection, else the first store’s', () => {
    const of = (key: string, owner: string) =>
      ({
        ...tour,
        key,
        source: `https://github.com/${owner}/c/index.json`,
      }) as CommunityCatalogueDtoSelectionsItem;
    const shown = (...all: CommunityCatalogueDtoSelectionsItem[]) =>
      selectionsOf(all, []).map((s) => [s.entry.key, s.origins[0]]);
    expect(shown(of('1', 'alice'), of('2', 'bob'))).toEqual([['1', 'community']]);
    expect(shown(of('1', 'bob'), of('2', 'quizdock'), of('3', 'quizdock'))).toEqual([
      ['2', 'community'],
    ]);
  });
});
