import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockApi, renderApp } from '../test/harness';
import { nativeName } from '../i18n/languages';
import { shown } from '../test/shown';

const ENTRY = {
  id: '01ARZ3NDEKTSV4RRFFQ69G5FAV',
  title: 'Ports du monde',
  description: 'Les grands ports',
  language: 'fr',
  tags: ['geo'],
  questionCount: 10,
  license: 'CC-BY-4.0',
  coverUrl: null,
  author: { name: 'Alice', subject: 'local:alice' },
  revision: 2,
  sharedAt: '2026-09-23T08:00:00.000Z',
};

/** #39 — taking a template must read as "a copy lands in my bank", never as sharing access. */
describe('TemplatesPage (galerie)', () => {
  it('montre une carte par modèle, avec sa vignette et ce qu’il contient', async () => {
    localStorage.setItem('live.localUser', 'Marc');
    mockApi([{ method: 'GET', path: '/store', body: [ENTRY] }]);
    renderApp('/templates');

    expect(await screen.findByText('Ports du monde')).toBeInTheDocument();
    expect(screen.getByText('10 questions · #geo')).toBeInTheDocument();
    // Its language is on its picture.
    expect(screen.getByTestId('quiz-language')).toHaveTextContent('Français');
    // La carte mène à l'aperçu : c'est là qu'on décide.
    expect(screen.getByRole('link', { name: /Ports du monde/ })).toHaveAttribute(
      'href',
      `/templates/${ENTRY.id}`,
    );
    localStorage.clear();
  });

  describe('what the quizzes are sorted by', () => {
    const quizzes = [
      { ...ENTRY, domain: 'geography', difficulty: 'easy', audience: 'children' },
      {
        ...ENTRY,
        id: '01ARZ3NDEKTSV4RRFFQ69G5FAW',
        title: 'Cheeses',
        tags: ['pop-culture'],
        domain: 'food',
        difficulty: 'hard',
        audience: 'adults',
      },
      // A category of a later version: under the catch-all.
      {
        ...ENTRY,
        id: '01ARZ3NDEKTSV4RRFFQ69G5FAX',
        title: 'Potions',
        language: 'en',
        tags: [],
        domain: 'alchemy',
        difficulty: null,
        audience: null,
      },
    ];
    const open = async (body: unknown[] = quizzes) => {
      localStorage.setItem('live.localUser', 'Marc');
      localStorage.setItem('quizdock.templates.language', '*');
      mockApi([{ method: 'GET', path: '/store', body }]);
      renderApp('/templates');
      await screen.findByText('Ports du monde');
    };
    const titles = () =>
      ['Ports du monde', 'Cheeses', 'Potions'].filter((title) => screen.queryByText(title));
    const choose = (filter: string, value: string) =>
      fireEvent.change(screen.getByLabelText(filter), { target: { value } });
    afterEach(() => {
      localStorage.clear();
      sessionStorage.clear();
    });

    it('keeps the filters for the tab: back from a quiz, the list is as it was left', async () => {
      await open();
      choose('Difficulty', 'hard');
      cleanup();
      mockApi([{ method: 'GET', path: '/store', body: quizzes }]);
      renderApp('/templates');
      expect(await screen.findByText('Cheeses')).toBeInTheDocument();
      expect(titles()).toEqual(['Cheeses']);
    });

    it('filters by category, difficulty and audience, each beside the language', async () => {
      await open();
      const categories = screen.getByLabelText<HTMLSelectElement>('Category');
      expect([...categories.options].map((o) => o.textContent)).toEqual([
        'All categories',
        'Food · 1',
        'Geography · 1',
        'Other… · 1',
      ]);
      choose('Category', 'other');
      expect(titles()).toEqual(['Potions']);
      choose('Category', '');
      choose('Difficulty', 'hard');
      choose('Audience', 'adults');
      expect(titles()).toEqual(['Cheeses']);
      // A phone's button says how many are in use.
      expect(screen.getByRole('button', { name: 'Filters · 2' })).toBeInTheDocument();
      // Each choice says what the other filters leave of it.
      expect(within(screen.getByLabelText('Audience')).getAllByRole('option')[1]).toHaveTextContent(
        'Children · 0',
      );
      choose('Audience', 'children');
      expect(titles()).toEqual([]);
      fireEvent.click(screen.getByRole('button', { name: 'Show all' }));
      expect(titles()).toHaveLength(3);
      expect(screen.queryByRole('button', { name: 'Show all' })).toBeNull();
    });

    it('offers no filter that no quiz answers to', async () => {
      await open([ENTRY]);
      expect(screen.queryByLabelText('Category')).toBeNull();
      expect(screen.getAllByRole('combobox')).toHaveLength(1); // the order
    });

    it('says them on the card with its tags, which the search finds, the category by its name too', async () => {
      await open();
      expect(screen.getByText('Geography · Easy · Children')).toBeInTheDocument();
      expect(screen.getByText(/#pop-culture/)).toBeInTheDocument();
      const search = (value: string) =>
        fireEvent.change(screen.getByLabelText('Search the store'), { target: { value } });
      search('geography');
      expect(titles()).toEqual(['Ports du monde']);
      search('Pop culture');
      expect(titles()).toEqual(['Cheeses']);
    });

    it('tells the shipped quizzes from those of the hosts here', async () => {
      const [first, ...others] = quizzes;
      const shipped = { name: 'fchaussin', subject: 'system:samples' };
      await open([{ ...first, author: shipped }, ...others]);
      const origin = screen.getByLabelText<HTMLSelectElement>('Origin');
      expect([...origin.options].map((o) => o.textContent)).toEqual([
        'All origins',
        'Built-in · 1',
        'Local · 2',
      ]);
      choose('Origin', 'builtin');
      expect(titles()).toEqual(['Ports du monde']);
      expect(screen.getByText('Built-in', { selector: 'span' })).toBeInTheDocument();
    });

    it('shows as a list when asked', async () => {
      await open();
      // The descriptions are the grid's: a line has no room for them.
      expect(screen.getAllByText('Les grands ports')).toHaveLength(3);
      fireEvent.click(screen.getByRole('button', { name: 'List' }));
      expect(screen.queryByText('Les grands ports')).toBeNull();
      expect(titles()).toHaveLength(3);
      // Kept for the next visit.
      cleanup();
      await open();
      expect(screen.queryByText('Les grands ports')).toBeNull();
    });
  });

  describe('the language filter', () => {
    const quizzes = (...languages: string[]) =>
      languages.map((language, i) => ({
        ...ENTRY,
        id: `01ARZ3NDEKTSV4RRFFQ69G5FA${i}`,
        title: `Quiz ${language}`,
        language,
      }));
    const open = async (...languages: string[]) => {
      localStorage.setItem('live.localUser', 'Marc');
      mockApi([{ method: 'GET', path: '/store', body: quizzes(...languages) }]);
      renderApp('/templates');
      return screen.findByLabelText<HTMLSelectElement>('Language');
    };
    const titles = () => screen.getAllByText(/^Quiz /).map((e) => e.textContent);
    afterEach(() => localStorage.clear());

    it('names any language in its own words, one the interface does not speak too', async () => {
      const select = await open('fr', 'br', 'pt-PT', 'fr', 'ko');
      expect([...select.options].map((o) => o.textContent)).toEqual([
        'All languages',
        ...[`${nativeName('br')} · 1`, 'Français · 2', `${nativeName('pt-PT')} · 1`, '한국어 · 1'],
      ]);
      expect(nativeName('br')).toMatch(/^Brezhoneg/);
      // None in the host's own language: all of them.
      expect(titles()).toHaveLength(5);
      fireEvent.change(select, { target: { value: 'br' } });
      expect(titles()).toEqual(['Quiz br']);
    });

    it('stands on the host’s own language, all the others one click away', async () => {
      const select = await open('fr', 'en', 'en-GB');
      expect(select).toHaveValue('en');
      expect(titles()).toEqual(['Quiz en']);
      expect(screen.getByText('1 quiz in English')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Show all' }));
      expect(titles()).toHaveLength(3);
    });

    it('remembers the language chosen, but not one the store no longer has', async () => {
      localStorage.setItem('quizdock.templates.language', 'fr');
      expect(await open('fr', 'en')).toHaveValue('fr');
      cleanup();
      localStorage.setItem('quizdock.templates.language', 'ja');
      expect(await open('fr', 'en')).toHaveValue('en');
    });
  });

  it('dessine la première slide telle qu’à l’écran, pas seulement son titre', async () => {
    localStorage.setItem('live.localUser', 'Marc');
    const entry = {
      ...ENTRY,
      first: {
        kind: 'slide',
        text: 'Discover France',
        media: null,
        gradient: { angle: 135, colors: ['#1d3fa0', '#f5f5f5', '#d02a2a'] },
        slide: {
          blocks: [
            { type: 'heading', id: 'h', text: 'Discover France', level: 1, align: 'center' },
            { type: 'text', id: 't', md: 'Ten quick questions', align: 'center', size: 'large' },
          ],
          background: { gradient: { angle: 135, colors: ['#1d3fa0', '#f5f5f5', '#d02a2a'] } },
          textTone: 'light',
          textOutline: true,
        },
      },
    };
    mockApi([{ method: 'GET', path: '/store', body: [entry] }]);
    renderApp('/templates');

    expect(await screen.findByText('Discover France')).toBeInTheDocument();
    // The subtitle block is on the card too — the old thumbnail kept the title alone.
    expect(screen.getByText('Ten quick questions')).toBeInTheDocument();
    localStorage.clear();
  });

  it('draws the slide’s own picture where its layout puts it', async () => {
    localStorage.setItem('live.localUser', 'Marc');
    const url = '/api/v1/store/01M4W86WJHC232704YJZVTCKF4/media/great-wall.webp';
    const entry = {
      ...ENTRY,
      first: {
        kind: 'slide',
        text: 'Discover China',
        media: url,
        gradient: null,
        slide: {
          blocks: [{ type: 'heading', id: 'z-title', text: 'Discover China', level: 1 }],
          background: { gradient: { angle: 135, colors: ['#991b1b', '#450a0a'] } },
          textTone: 'light',
          textOutline: true,
          image: { url, alt: null },
          position: 'behind',
        },
      },
    };
    mockApi([{ method: 'GET', path: '/store', body: [entry] }]);
    renderApp('/templates');

    expect(await screen.findByText('Discover China')).toBeInTheDocument();
    expect(document.querySelector(`img[src="${url}"]`)).not.toBeNull();
    localStorage.clear();
  });

  it('fills the slide variables with the template’s own values, as the editor does', async () => {
    localStorage.setItem('live.localUser', 'Marc');
    const entry = {
      ...ENTRY,
      first: {
        kind: 'slide',
        text: 'Welcome to {title}',
        media: null,
        gradient: null,
        slide: {
          blocks: [
            { type: 'heading', id: 'h', text: 'Welcome to {title}', level: 1, align: 'center' },
            {
              type: 'text',
              id: 't',
              md: '{questions} questions, join with {pin}',
              align: 'center',
            },
          ],
          background: null,
          textTone: 'dark',
          textOutline: false,
        },
      },
    };
    mockApi([{ method: 'GET', path: '/store', body: [entry] }]);
    renderApp('/templates');

    expect(await screen.findByText('Welcome to Ports du monde')).toBeInTheDocument();
    // The room's variables have no value off a live screen: they stay as written.
    expect(screen.getByText('10 questions, join with {pin}')).toBeInTheDocument();
    localStorage.clear();
  });

  it('dit qu’aucun modèle n’est proposé, et mène aux quiz d’où l’on en propose un', async () => {
    localStorage.setItem('live.localUser', 'Marc');
    mockApi([{ method: 'GET', path: '/store', body: [] }]);
    renderApp('/templates');

    expect(await screen.findByText(shown('store:emptyTitle'))).toBeInTheDocument();
    expect(screen.getByText(shown('store:empty'))).toBeInTheDocument();
    // The header has its own "My quizzes": the empty state's is the last one.
    const links = screen.getAllByRole('link', { name: 'My quizzes' });
    expect(links.at(-1)).toHaveAttribute('href', '/quizzes');
    localStorage.clear();
  });

  it('installs from the card without leaving the store, then opens; one’s own quiz opens at once', async () => {
    localStorage.setItem('live.localUser', 'Marc');
    const mine = { ...ENTRY, id: '01ARZ3NDEKTSV4RRFFQ69G5FAW', title: 'Harbours' };
    const own = { source: `local:${mine.id}`, quizId: 'mine', own: true };
    let done = false;
    const fetch = mockApi([
      { method: 'GET', path: '/me', body: { id: 'u1', displayName: 'Marc', roles: ['host'] } },
      { method: 'GET', path: '/store', body: [ENTRY, mine] },
      { method: 'POST', path: `/store/${ENTRY.id}/take`, body: { id: 'copy' } },
    ]);
    const answer = fetch.getMockImplementation() as (
      url: string,
      init?: RequestInit,
    ) => Promise<Response>;
    fetch.mockImplementation((url: string, init?: RequestInit) => {
      if (String(url).endsWith('/take')) done = true;
      if (!String(url).endsWith('/store/installed')) return answer(url, init);
      const copy = { source: `local:${ENTRY.id}`, quizId: 'copy', own: false };
      return Promise.resolve(
        new Response(JSON.stringify(done ? [own, copy] : [own]), {
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    });
    const { router } = renderApp('/templates');
    expect(await screen.findByText('Your quiz')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open' })).toHaveAttribute('href', '/quizzes/mine');
    fireEvent.click(screen.getByRole('button', { name: 'Install' }));
    expect(await screen.findByText('In your quizzes')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/templates');
    expect(screen.queryByRole('button', { name: 'Install' })).toBeNull();
    expect(
      screen.getAllByRole('link', { name: 'Open' }).map((link) => link.getAttribute('href')),
    ).toEqual(expect.arrayContaining(['/quizzes/copy', '/quizzes/mine']));
    localStorage.clear();
  });

  it('an installed quiz is put on the home page from the store, its Publish window', async () => {
    localStorage.setItem('live.localUser', 'Marc');
    const quiz = {
      id: 'copy',
      title: 'Ports',
      status: 'ready',
      language: 'fr',
      editable: true,
      shared: false,
      soloListed: false,
      questions: [],
      slides: [],
    };
    const fetch = mockApi([
      { method: 'GET', path: '/me', body: { id: 'u1', displayName: 'Marc', roles: ['host'] } },
      {
        method: 'GET',
        path: '/store/installed',
        body: [{ source: `local:${ENTRY.id}`, quizId: 'copy', own: false, version: '2' }],
      },
      { method: 'GET', path: '/store/of/copy', body: { entryId: null, changed: false } },
      { method: 'GET', path: '/store', body: [ENTRY] },
      { method: 'GET', path: '/quizzes/copy', body: quiz },
      { method: 'PUT', path: '/quizzes/copy', body: { ...quiz, shared: true } },
    ]);
    renderApp('/templates');
    fireEvent.click(await screen.findByRole('button', { name: 'Publish' }));
    const publish = await screen.findByRole('dialog', { name: 'Publish “Ports”' });
    fireEvent.click(within(publish).getByRole('switch', { name: 'Other hosts here' }));
    fireEvent.click(within(publish).getByRole('button', { name: 'Done' }));
    await vi.waitFor(() =>
      expect(
        fetch.mock.calls.some(
          ([, o]) => o?.method === 'PUT' && String(o.body) === JSON.stringify({ shared: true }),
        ),
      ).toBe(true),
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await screen.findByText('Other hosts here')).toBeInTheDocument();
    localStorage.clear();
  });

  describe('a new version of an installed quiz', () => {
    const open = (status: number) => {
      localStorage.setItem('live.localUser', 'Marc');
      const fetch = mockApi([
        { method: 'GET', path: '/me', body: { id: 'u1', displayName: 'Marc', roles: ['host'] } },
        {
          method: 'GET',
          path: '/store/installed',
          body: [{ source: `local:${ENTRY.id}`, quizId: 'copy', own: false, version: '1' }],
        },
        { method: 'GET', path: '/store', body: [ENTRY] },
        {
          method: 'POST',
          path: '/store/installed/copy/update',
          status,
          body: status === 409 ? { code: 'store.copy_changed' } : { id: 'copy' },
        },
        { method: 'POST', path: /\/take\?another=true$/, body: { id: 'copy-2' } },
      ]);
      renderApp('/templates');
      const posts = () =>
        fetch.mock.calls.filter(([, o]) => o?.method === 'POST').map(([url]) => String(url));
      return posts;
    };
    afterEach(() => localStorage.clear());

    it('takes the place of the copy', async () => {
      const posts = open(201);
      expect(await screen.findByText('New version')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Update' }));
      await vi.waitFor(() => expect(posts()).toHaveLength(1));
      expect(posts()[0]).toMatch(/\/store\/installed\/copy\/update$/);
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('a copy its host changed stays as it is: asked first, then another beside it', async () => {
      const posts = open(409);
      fireEvent.click(await screen.findByRole('button', { name: 'Update' }));
      const ask = await screen.findByRole('dialog', { name: 'You changed your copy' });
      expect(posts()).toHaveLength(1);
      fireEvent.click(within(ask).getByRole('button', { name: 'Install beside' }));
      await vi.waitFor(() => expect(posts()).toHaveLength(2));
      expect(posts()[1]).toMatch(/\/take\?another=true$/);
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('given up, installs nothing', async () => {
      const posts = open(409);
      fireEvent.click(await screen.findByRole('button', { name: 'Update' }));
      const ask = await screen.findByRole('dialog', { name: 'You changed your copy' });
      fireEvent.click(within(ask).getByRole('button', { name: 'Cancel' }));
      await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(await screen.findByRole('button', { name: 'Update' })).toBeEnabled();
      expect(posts()).toHaveLength(1);
    });
  });

  it('a catalogue that cannot be read says so, not that it is empty (audit E5)', async () => {
    localStorage.setItem('live.localUser', 'Marc');
    mockApi([{ method: 'GET', path: '/store', status: 500, body: {} }]);
    renderApp('/templates');
    expect(await screen.findByText('An error occurred.')).toBeInTheDocument();
    expect(screen.queryByText(shown('store:emptyTitle'))).toBeNull();
    localStorage.clear();
  });
});

describe('TemplatePage (aperçu)', () => {
  const Q = `${ENTRY.id}-q0`;
  const BG = 'BGBGBGBGBGBGBGBGBGBGBGBGBG';
  // What a copy would create, in the shape of a quiz (the server reads it through the import).
  const PREVIEW = {
    ...ENTRY,
    coverUrl: null,
    questionCount: 1,
    slideCount: 1,
    invalid: null,
    media: { [BG]: `/api/v1/store/${ENTRY.id}/media/bg.webp` },
    questions: [
      {
        id: Q,
        quizId: ENTRY.id,
        orderIndex: 0,
        type: 'single_choice',
        prompt: 'Quel est le plus grand port d’Europe ?',
        media: { visual: null, audio: null },
        answerExplanation: null,
        backgroundMediaId: null,
        backgroundGradient: null,
        textTone: 'light',
        textOutline: true,
        timeLimitS: 20,
        revealDelayS: null,
        audioTarget: null,
        waveformSize: 'M',
        timerAfterMedia: false,
        pointsMode: 'standard',
        scoring: 'standard',
        numericValue: null,
        numericTolerance: null,
        multiSelect: false,
        options: [
          {
            id: 'o1',
            orderIndex: 0,
            text: 'Rotterdam',
            mediaId: null,
            alt: null,
            color: 'red',
            shape: 'triangle',
            isCorrect: true,
            correctOrderIndex: null,
          },
          {
            id: 'o2',
            orderIndex: 1,
            text: 'Anvers',
            mediaId: null,
            alt: null,
            color: 'blue',
            shape: 'diamond',
            isCorrect: false,
            correctOrderIndex: null,
          },
        ],
        acceptedAnswers: [],
      },
    ],
    slides: [
      {
        id: `${ENTRY.id}-s0`,
        quizId: ENTRY.id,
        beforeQuestionId: Q,
        orderIndex: 0,
        blocks: [{ type: 'heading', id: 'h', text: 'Bienvenue', level: 1 }],
        mediaId: BG,
        gradient: null,
        videoMediaId: null,
        videoLoop: true,
        videoSound: true,
        audioMediaId: null,
        waveformSize: 'M',
        audioTarget: null,
        textTone: 'light',
        textOutline: true,
        displayDelayS: null,
      },
    ],
  };

  const HOST = {
    id: 'u1',
    displayName: 'Marc',
    email: null,
    roles: ['host'],
    subject: 'local:marc',
  };

  it('draws the template with the quiz preview, its media served by the catalogue', async () => {
    localStorage.setItem('live.localUser', 'Marc');
    mockApi([
      { method: 'GET', path: '/me', body: HOST },
      { method: 'GET', path: `/store/${ENTRY.id}`, body: PREVIEW },
    ]);
    const { container } = renderApp(`/templates/${ENTRY.id}`);

    // The slide comes first, on its background from the catalogue.
    expect(await screen.findByRole('heading', { name: 'Bienvenue' })).toBeInTheDocument();
    expect(
      container.querySelector(`img[src="/api/v1/store/${ENTRY.id}/media/bg.webp"]`),
    ).not.toBeNull();
    fireEvent.click(screen.getByText('Next'));
    expect(
      screen.getByRole('heading', { name: 'Quel est le plus grand port d’Europe ?' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Rotterdam')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Install' })).toBeInTheDocument();
    // Not Alice's template, not an admin: nothing to withdraw.
    expect(screen.queryByRole('button', { name: 'More actions' })).toBeNull();
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it('already installed: opens the copy, and makes another on request', async () => {
    localStorage.setItem('live.localUser', 'Marc');
    const fetch = mockApi([
      { method: 'GET', path: '/me', body: HOST },
      { method: 'GET', path: `/store/${ENTRY.id}`, body: PREVIEW },
      {
        method: 'GET',
        path: '/store/installed',
        body: [{ source: `local:${ENTRY.id}`, quizId: 'copy', own: false }],
      },
      { method: 'POST', path: /\/take\?another=true$/, body: { id: 'copy-2' } },
    ]);
    renderApp(`/templates/${ENTRY.id}`);
    expect(await screen.findByRole('link', { name: 'Open' })).toHaveAttribute(
      'href',
      '/quizzes/copy',
    );
    expect(screen.getByText('Français')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Another copy' }));
    await vi.waitFor(() =>
      expect(fetch.mock.calls.map(([url]) => String(url))).toContainEqual(
        expect.stringMatching(/\/take\?another=true$/),
      ),
    );
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it('its author withdraws it from the ⋯ menu, once confirmed, and is back in the store', async () => {
    localStorage.setItem('live.localUser', 'Alice');
    const fetch = mockApi([
      {
        method: 'GET',
        path: '/me',
        body: { ...HOST, displayName: 'Alice', subject: 'local:alice' },
      },
      { method: 'GET', path: `/store/${ENTRY.id}`, body: PREVIEW },
      { method: 'GET', path: '/store', body: [] },
      { method: 'DELETE', path: `/store/${ENTRY.id}` },
    ]);
    const deleted = () =>
      fetch.mock.calls
        .filter(([, init]) => (init as RequestInit | undefined)?.method === 'DELETE')
        .map(([url]) => String(url));
    const { router } = renderApp(`/templates/${ENTRY.id}`);
    fireEvent.click(await screen.findByRole('button', { name: 'More actions' }));
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw' }));
    const ask = await screen.findByRole('dialog', { name: 'Withdraw this quiz from the store?' });
    expect(deleted()).toEqual([]);
    fireEvent.click(within(ask).getByRole('button', { name: 'Withdraw' }));
    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/templates'));
    expect(deleted()).toEqual([expect.stringMatching(new RegExp(`/store/${ENTRY.id}$`))]);
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it('says what a copy would refuse, when the template does not read whole', async () => {
    localStorage.setItem('live.localUser', 'Marc');
    mockApi([
      { method: 'GET', path: '/me', body: HOST },
      {
        method: 'GET',
        path: `/store/${ENTRY.id}`,
        body: { ...PREVIEW, questions: [], slides: [], invalid: { item: 3 } },
      },
    ]);
    renderApp(`/templates/${ENTRY.id}`);
    expect(await screen.findByText(/item 3/)).toBeInTheDocument();
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it('explique à un non-animateur pourquoi il ne peut pas prendre de copie', async () => {
    localStorage.setItem('live.localUser', 'Marc');
    mockApi([
      {
        method: 'GET',
        path: '/me',
        body: { id: 'u1', displayName: 'Marc', email: null, roles: [], subject: 'local:marc' },
      },
      { method: 'GET', path: `/store/${ENTRY.id}`, body: PREVIEW },
    ]);
    renderApp(`/templates/${ENTRY.id}`);

    expect(await screen.findByText(/host action/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Install' })).toBeNull();
    localStorage.clear();
    vi.unstubAllGlobals();
  });
});
