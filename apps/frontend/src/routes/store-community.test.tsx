import { fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockApi, renderApp } from '../test/harness';
import { shown, shownLike } from '../test/shown';
import { configureCommunityStore } from '../config';
const entry = {
  key: 'a'.repeat(64),
  id: 'forge.example/alice/ports',
  title: 'Ports',
  description: 'A network quiz',
  language: 'en',
  tags: ['network'],
  license: 'CC0-1.0',
  questionCount: 1,
  author: 'alice',
  registry: 'https://store.example/registry.json',
  source: 'https://author.example/index.json',
  homepage: null,
  page: 'https://github.com/alice/quizdock-store-collection/tree/HEAD/quizzes/ports.quizdock',
  download:
    'https://github.com/alice/quizdock-store-collection/releases/download/quizzes/ports.zip',
  reportUrl: 'https://author.example/issues/new',
  updatedAt: '2026-09-29T12:00:00Z',
  size: 100,
  picture: false,
};
const LOCAL = {
  id: '01ARZ3NDEKTSV4RRFFQ69G5FAV',
  title: 'Ports du monde',
  description: null,
  language: 'fr',
  tags: [],
  questionCount: 10,
  license: 'CC-BY-4.0',
  coverUrl: null,
  author: { name: 'Alice', subject: 'local:alice' },
  revision: 2,
  sharedAt: '2026-09-23T08:00:00.000Z',
};
const host = {
  method: 'GET',
  path: '/me',
  body: { id: 'host', roles: ['host'], displayName: 'Marc' },
};
const question = {
  id: 'qq1',
  quizId: entry.key,
  orderIndex: 0,
  type: 'single_choice',
  prompt: 'Port?',
  media: { visual: null, audio: null },
  timeLimitS: 20,
  pointsMode: 'standard',
  numericValue: null,
  numericTolerance: null,
  options: [
    {
      id: 'o1',
      orderIndex: 0,
      text: 'A',
      mediaId: null,
      color: 'red',
      shape: 'triangle',
      isCorrect: true,
      correctOrderIndex: null,
    },
    {
      id: 'o2',
      orderIndex: 1,
      text: 'B',
      mediaId: null,
      color: 'blue',
      shape: 'circle',
      isCorrect: false,
      correctOrderIndex: null,
    },
  ],
  acceptedAnswers: [],
};
const preview = {
  ...entry,
  coverUrl: null,
  slideCount: 0,
  questions: [question],
  slides: [],
  media: {},
  invalid: null,
};
describe('the store with the community store, and the community preview', () => {
  beforeEach(() => {
    localStorage.setItem('live.localUser', 'Marc');
    configureCommunityStore(true);
  });
  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    configureCommunityStore(false);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  it('shows licence/provenance, filters and opens the common quiz preview', async () => {
    mockApi([
      host,
      {
        method: 'GET',
        path: /\/community-store$/,
        body: { enabled: true, entries: [entry], unavailable: [] },
      },
      { method: 'GET', path: `/community-store/${entry.key}`, body: preview },
    ]);
    renderApp('/templates');
    expect(await screen.findByText('Ports')).toBeInTheDocument();
    fireEvent.change(screen.getByRole('searchbox', { name: shown('store:search') }), {
      target: { value: 'missing' },
    });
    expect(screen.queryByText('Ports')).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole('searchbox', { name: shown('store:search') }), {
      target: { value: '' },
    });
    fireEvent.click(screen.getByRole('link', { name: /Ports/ }));
    expect((await screen.findAllByText('Port?')).length).toBeGreaterThan(0);
    expect(screen.getByText(/Licence CC0-1\.0/)).toBeInTheDocument();
    // A page of the Quizzes space, as the store it is opened from.
    expect(screen.getAllByRole('link', { name: 'Quizzes' })[0]).toHaveAttribute(
      'aria-current',
      'page',
    );
    // Where its files are read, said as it is; its file, by a button of its own.
    expect(
      screen.getByRole('link', {
        name: 'Source: github.com/alice/quizdock-store-collection/tree/HEAD/quizzes/ports.quizdock',
      }),
    ).toHaveAttribute('href', entry.page);
    expect(screen.getByRole('link', { name: 'Download' })).toHaveAttribute('href', entry.download);
    const opened = vi.spyOn(window, 'open').mockReturnValue(null);
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    fireEvent.click(screen.getByRole('button', { name: 'Report a problem' }));
    expect(opened.mock.calls[0][0]).toBe(entry.reportUrl);
    opened.mockRestore();
    expect(screen.getByRole('button', { name: 'Projection' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Phone/ })).toBeInTheDocument();
  });
  it('lists a quiz without a date after the dated ones', async () => {
    const undated = {
      ...entry,
      id: 'forge.example/alice/other-2',
      key: 'b'.repeat(64),
      title: 'Atlas',
      updatedAt: null,
    };
    mockApi([
      host,
      {
        method: 'GET',
        path: /\/community-store$/,
        body: { enabled: true, entries: [undated, entry], unavailable: [] },
      },
    ]);
    renderApp('/templates');
    await screen.findByText('Atlas');
    expect(screen.getAllByText(/^(Ports|Atlas)$/).map((title) => title.textContent)).toEqual([
      'Ports',
      'Atlas',
    ]);
  });
  it("shows a quiz's picture on its card, read through the instance, and the default otherwise", async () => {
    const originalCreate = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
    const originalRevoke = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL');
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: () => 'blob:quiz-picture',
    });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() });
    try {
      const pictured = {
        ...entry,
        id: 'forge.example/alice/other-3',
        key: 'b'.repeat(64),
        title: 'Harbours',
        picture: true,
      };
      const fetch = mockApi([
        host,
        { method: 'GET', path: `/community-store/${pictured.key}/picture`, body: '' },
        {
          method: 'GET',
          path: '/community-store',
          body: { enabled: true, entries: [entry, pictured], unavailable: [] },
        },
      ]);
      renderApp('/templates');
      await screen.findByText('Harbours');
      await vi.waitFor(() =>
        expect(document.querySelector('img[src="blob:quiz-picture"]')).not.toBeNull(),
      );
      expect(document.querySelectorAll('img[src="/icons/quizdock.png"]')).toHaveLength(1);
      expect(
        fetch.mock.calls
          .filter(([url]) => String(url).endsWith('/picture'))
          .map(([url]) => String(url)),
      ).toEqual([expect.stringContaining(pictured.key)]);
    } finally {
      if (originalCreate) Object.defineProperty(URL, 'createObjectURL', originalCreate);
      if (originalRevoke) Object.defineProperty(URL, 'revokeObjectURL', originalRevoke);
    }
  });
  it('installs the quiz and stays in the store', async () => {
    const fetch = mockApi([
      host,
      {
        method: 'GET',
        path: /\/community-store$/,
        body: { enabled: true, entries: [entry], unavailable: [] },
      },
      { method: 'POST', path: '/community-store/take', body: { id: 'copy' } },
    ]);
    const { router } = renderApp('/templates');
    fireEvent.click(await screen.findByRole('button', { name: 'Install' }));
    await vi.waitFor(() =>
      expect(fetch.mock.calls.some(([, opts]) => opts?.method === 'POST')).toBe(true),
    );
    expect(router.state.location.pathname).toBe('/templates');
    expect(
      fetch.mock.calls.some(
        ([, opts]) => opts?.method === 'POST' && String(opts.body).includes(entry.key),
      ),
    ).toBe(true);
  });
  it('does not request community content for a player', async () => {
    const fetch = mockApi([
      { ...host, body: { id: 'player', roles: ['player'] } },
      { method: 'GET', path: '/store', body: [] },
    ]);
    renderApp('/templates');
    expect(await screen.findByText(shown('store:emptyTitle'))).toBeInTheDocument();
    expect(fetch.mock.calls.some(([url]) => String(url).includes('community-store'))).toBe(false);
  });
  it('lists the instance’s quizzes and the community’s together, each saying where it comes from', async () => {
    localStorage.setItem('quizdock.templates.language', '*');
    const fromGithub = {
      ...entry,
      id: 'forge.example/alice/other-1',
      key: 'c'.repeat(64),
      title: 'Discover China',
      source:
        'https://github.com/quizdock/quizdock-store-samples/releases/download/quizzes/index.json',
      size: 900_640,
    };
    mockApi([
      host,
      { method: 'GET', path: '/store', body: [LOCAL] },
      {
        method: 'GET',
        path: /\/community-store$/,
        body: { enabled: true, entries: [entry, fromGithub], unavailable: [] },
      },
    ]);
    renderApp('/templates');
    expect(await screen.findByText('Discover China')).toBeInTheDocument();
    expect(screen.getByText('Ports du monde')).toBeInTheDocument();
    // The project's own collection is official; another's is named by its forge and account.
    expect(screen.getByText('Official', { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByText('author.example')).toBeInTheDocument();
    expect(screen.getAllByText(shown('store:origin.here')).length).toBeGreaterThan(0);
    // One word for all, wherever they come from.
    expect(screen.getAllByRole('button', { name: 'Install' })).toHaveLength(3);
    const origins = screen.getByLabelText<HTMLSelectElement>('Origin');
    expect([...origins.options].map((o) => o.textContent)).toEqual([
      'All origins',
      'Local · 1',
      'Official · 1',
      'Community · 1',
    ]);
    fireEvent.change(origins, { target: { value: 'official' } });
    expect(screen.getByText('Discover China')).toBeInTheDocument();
    expect(screen.queryByText('Ports du monde')).not.toBeInTheDocument();
    fireEvent.change(origins, { target: { value: 'here' } });
    expect(screen.queryByText('Discover China')).not.toBeInTheDocument();
    expect(screen.getByText('Ports du monde')).toBeInTheDocument();
  });
  it('shows the download while it runs, and its failure on its card, to try again', async () => {
    let fail = true;
    let release: () => void = () => undefined;
    const fetch = mockApi([
      host,
      { method: 'GET', path: '/store', body: [] },
      {
        method: 'GET',
        path: /\/community-store$/,
        body: { enabled: true, entries: [entry], unavailable: [] },
      },
    ]);
    const answer = fetch.getMockImplementation() as (
      url: string,
      init?: RequestInit,
    ) => Promise<Response>;
    fetch.mockImplementation((url: string, init?: RequestInit) => {
      if (String(url).endsWith('/community-store/take')) {
        return new Promise((resolve) => {
          release = () =>
            resolve(
              fail
                ? new Response(JSON.stringify({ code: 'store.unavailable' }), { status: 502 })
                : new Response(JSON.stringify({ id: 'copy' }), {
                    status: 201,
                    headers: { 'Content-Type': 'application/json' },
                  }),
            );
        });
      }
      return answer(url, init);
    });
    renderApp('/templates');
    fireEvent.click(await screen.findByRole('button', { name: 'Install' }));
    expect(
      await screen.findByRole('progressbar', {
        name: shownLike('store:downloading', { origin: 'author.example' }),
      }),
    ).toBeInTheDocument();
    release();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: shown('store:tryAgain') }));
    await screen.findByRole('progressbar');
    release();
    await vi.waitFor(() => expect(screen.queryByRole('progressbar')).toBeNull());
    expect(screen.queryByRole('alert')).toBeNull();
  });
  describe('the likes', () => {
    const liked = (likes: unknown) => ({
      method: 'GET',
      path: /\/community-store$/,
      body: { enabled: true, entries: [{ ...entry, likes }], unavailable: [] },
    });
    const open = (likes: unknown, ...more: Parameters<typeof mockApi>[0]) => {
      const fetch = mockApi([
        host,
        { method: 'GET', path: '/store/installed', body: [] },
        { method: 'GET', path: '/store', body: [LOCAL] },
        liked(likes),
        ...more,
      ]);
      renderApp('/templates');
      return () =>
        fetch.mock.calls
          .filter(([, o]) => o?.method && o.method !== 'GET')
          .map(([url, o]) => `${o!.method} ${String(url).split('/api/v1')[1]}`);
    };

    it('one’s own shows at once and is sent, a first one included: never a zero', async () => {
      const sent = open(
        { count: 0, mine: false },
        { method: 'PUT', path: /\/like$/, body: { count: 1, mine: true } },
      );
      // One heart: a quiz of the hosts here has none.
      const heart = await screen.findByRole('button', { name: 'I like this quiz' });
      expect(heart).toHaveTextContent('');
      expect(heart).toHaveAttribute('aria-pressed', 'false');
      fireEvent.click(heart);
      const mine = await screen.findByRole('button', { name: 'Take my like back, 1 like' });
      expect(mine).toHaveAttribute('aria-pressed', 'true');
      expect(mine).toHaveTextContent('1');
      await vi.waitFor(() => expect(sent()).toEqual([`PUT /community-store/${entry.key}/like`]));
    });

    it('one not taken goes back to what it was, and says so', async () => {
      open(
        { count: 12, mine: false },
        { method: 'PUT', path: /\/like$/, status: 502, body: { code: 'community.like_failed' } },
      );
      fireEvent.click(await screen.findByRole('button', { name: 'I like this quiz, 12 likes' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('The like was not sent');
      expect(screen.getByRole('button', { name: 'I like this quiz, 12 likes' })).toBeEnabled();
    });

    it('no heart on a quiz whose store counts none', async () => {
      open(null);
      await screen.findAllByRole('button', { name: 'Install' });
      expect(screen.queryByRole('button', { name: /like/ })).toBeNull();
    });
  });

  it('sends the old community page to the store', async () => {
    mockApi([
      host,
      { method: 'GET', path: '/store', body: [] },
      {
        method: 'GET',
        path: /\/community-store$/,
        body: { enabled: true, entries: [entry], unavailable: [] },
      },
    ]);
    const { router } = renderApp('/community');
    await screen.findByText('Ports');
    expect(router.state.location.pathname).toBe('/templates');
  });
  it('asks nothing of the community store when it is off', async () => {
    configureCommunityStore(false);
    const fetch = mockApi([host, { method: 'GET', path: '/store', body: [] }]);
    renderApp('/templates');
    expect(await screen.findByText(shown('store:emptyTitle'))).toBeInTheDocument();
    expect(fetch.mock.calls.some(([url]) => String(url).includes('community-store'))).toBe(false);
  });
  it('loads preview media with host authentication and revokes its blob URLs', async () => {
    const originalCreate = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
    const originalRevoke = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL');
    const revoke = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: () => 'blob:preview-image',
    });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revoke });
    let cleanup: (() => void) | undefined;
    try {
      const mediaPath = `/community-store/${entry.key}/media/image.png`;
      const fetch = mockApi([
        host,
        { method: 'GET', path: mediaPath, body: '' },
        {
          method: 'GET',
          path: `/community-store/${entry.key}`,
          body: {
            ...preview,
            media: { image: '/api/v1' + mediaPath },
            questions: [
              {
                ...question,
                media: {
                  visual: { kind: 'image', assetId: 'image' },
                  audio: null,
                },
              },
            ],
          },
        },
      ]);
      const { unmount } = renderApp(`/community/${entry.key}`);
      cleanup = unmount;
      await vi.waitFor(() =>
        expect(document.querySelector('img[src="blob:preview-image"]')).not.toBeNull(),
      );
      const call = fetch.mock.calls.find(([url]) => String(url).includes('/media/image.png'));
      expect(call?.[1]?.headers).toMatchObject({ 'X-Local-User': 'Marc' });
      unmount();
      expect(revoke).toHaveBeenCalledWith('blob:preview-image');
    } finally {
      cleanup?.();
      if (originalCreate) Object.defineProperty(URL, 'createObjectURL', originalCreate);
      else delete (URL as unknown as Record<string, unknown>).createObjectURL;
      if (originalRevoke) Object.defineProperty(URL, 'revokeObjectURL', originalRevoke);
      else delete (URL as unknown as Record<string, unknown>).revokeObjectURL;
    }
  });
});
