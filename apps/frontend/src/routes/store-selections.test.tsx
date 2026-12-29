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
  reportUrl: null,
  updatedAt: '2026-12-02T12:00:00Z',
  version: 's1',
  picture: false,
  quizzes: [line(ports.id), line(rivers.id), line('github.com/bob/gone')],
};
const copyOf = (of: { id: string }) => ({
  source: of.id,
  quizId: `q-${of.id}`,
  own: false,
  version: 'v1',
});

describe('The selections of the store', () => {
  beforeEach(() => {
    localStorage.setItem('live.localUser', 'Marc');
    localStorage.setItem('quizdock.templates.language', '*');
    configureCommunityStore(true);
  });
  afterEach(() => {
    localStorage.clear();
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
    } = {},
  ) => {
    const api = mockApi([
      { path: '/me', body: { id: 'host', roles: ['host'], displayName: 'Marc' } },
      { path: '/store', body: [] },
      { path: '/store/installed', body: copies },
      { path: '/store/installed-selections', body: mine },
      {
        path: '/community-store',
        body: {
          enabled: true,
          entries: [ports, rivers, cheeses],
          selections: [tour],
          unavailable: [],
        },
      },
      { method: 'POST', path: '/community-store/take', status: take, body: { id: 'copy' } },
      {
        method: 'POST',
        path: `/community-store/selections/${tour.key}/install`,
        status: 201,
        body: { selectionId: 'mine', missing },
      },
    ]);
    renderApp(path);
    return () =>
      api.mock.calls
        .filter(([, opts]) => opts?.method === 'POST')
        .map(([url, opts]) => [url.split('/').at(-1), JSON.parse(String(opts!.body)).key]);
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
    fireEvent.click(screen.getByRole('button', { name: 'Selections' }));
    expect(cards()).toEqual(['Tour']);
    expect(screen.getByRole('status')).toHaveTextContent(/^1 selection/);
    fireEvent.click(screen.getByRole('button', { name: 'Quizzes' }));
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
    const posted = open(`/community/selections/${tour.key}`, {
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

  it('are opened once installed, or installed again beside', async () => {
    const posted = open(`/community/selections/${tour.key}`, {
      copies: [copyOf(ports), copyOf(rivers)],
      mine: [{ source: tour.id, selectionId: 'mine', version: 's1' }],
    });
    expect(await screen.findByRole('link', { name: 'Open' })).toHaveAttribute(
      'href',
      '/selections/mine',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Another copy' }));
    await waitFor(() => expect(posted()).toEqual([['install', undefined]]));
  });

  it('one gone from the store is said to be', async () => {
    open(`/community/selections/${keyOf('e')}`);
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
      ['2', 'official'],
    ]);
  });
});
