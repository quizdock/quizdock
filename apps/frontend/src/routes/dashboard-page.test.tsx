import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockApi, renderApp } from '../test/harness';
import { shownLike } from '../test/shown';

const quiz = (over: Record<string, unknown> = {}) => ({
  id: 'q1',
  ownerId: 'o',
  title: 'Histoire',
  description: null,
  coverMediaId: null,
  status: 'draft',
  language: 'fr',
  questionCount: 0,
  license: null,
  tags: [],
  editable: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  archivedAt: null,
  ...over,
});

/** The owner filter on everyone's quizzes, as a tab that chose it would find it. */
const everyone = () => sessionStorage.setItem('quizdock.quizzes.filter.owner', JSON.stringify(''));

describe('DashboardPage', () => {
  beforeEach(() => localStorage.setItem('live.localUser', 'Marc'));
  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.unstubAllGlobals();
  });

  it('an own quiz says « Modifier » on its card, to its editor; someone else’s does not', async () => {
    mockApi([
      {
        method: 'GET',
        path: '/quizzes',
        body: [
          quiz({ id: 'mine', title: 'Le mien' }),
          quiz({
            id: 'theirs',
            title: 'Le leur',
            editable: false,
            shared: true,
            ownerName: 'Alice',
          }),
        ],
      },
    ]);
    everyone();
    renderApp('/quizzes');
    await screen.findByText('Le leur');
    const edits = screen.getAllByRole('link', { name: 'Edit' });
    expect(edits).toHaveLength(1);
    expect(edits[0]).toHaveAttribute('href', '/quizzes/mine');
  });

  it('a quiz played: its results one click away on its card; not played, no button', async () => {
    mockApi([
      {
        method: 'GET',
        path: '/quizzes',
        body: [
          quiz({ id: 'q1', title: 'Histoire', status: 'ready', sessionCount: 2 }),
          quiz({ id: 'q2', title: 'Géo', status: 'ready', sessionCount: 0 }),
        ],
      },
    ]);
    renderApp('/quizzes');
    await screen.findByText('Histoire');
    const results = screen.getAllByRole('link', { name: 'Results' });
    expect(results).toHaveLength(1);
    expect(results[0]).toHaveAttribute('href', '/quizzes/q1/history');
  });

  it('a quiz another host shares: a lock, read-only, and its copy', async () => {
    const fetchMock = mockApi([
      {
        method: 'POST',
        path: '/quizzes/shared/duplicate',
        status: 201,
        body: quiz({ id: 'copy' }),
      },
      {
        method: 'GET',
        path: '/quizzes/copy',
        body: { ...quiz({ id: 'copy' }), questions: [], slides: [] },
      },
      {
        method: 'GET',
        path: '/quizzes',
        body: [
          quiz({
            id: 'shared',
            title: 'Shared',
            status: 'ready',
            questionCount: 3,
            editable: false,
            shared: true,
            ownerName: 'Alice',
          }),
        ],
      },
    ]);
    everyone();
    renderApp('/quizzes');
    expect(await screen.findByText('Shared')).toBeInTheDocument();
    expect(screen.getByLabelText('Read-only: shared by another host')).toBeInTheDocument();
    // Nothing of an owner's: no editing.
    expect(screen.queryByRole('link', { name: 'Edit' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Create a quiz from this' }));
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([url, opts]) =>
            String(url).includes('/quizzes/shared/duplicate') && opts?.method === 'POST',
        ),
      ).toBe(true),
    );
  });

  it("another host's shared, ready quiz: copied, or presented keeping nothing as the main action, last", async () => {
    mockApi([
      {
        method: 'GET',
        path: '/quizzes',
        body: [
          quiz({
            id: 'shared',
            title: 'Shared',
            status: 'ready',
            questionCount: 3,
            editable: false,
            shared: true,
            ownerName: 'Alice',
          }),
        ],
      },
    ]);
    everyone();
    renderApp('/quizzes');
    const present = await screen.findByRole('button', { name: 'Present' });
    // Said before the launch (SPECIFICATIONS-SHARED-PLAY §3): among the facts, and on the button.
    expect(screen.getByText('· results not kept')).toBeInTheDocument();
    expect(present).toHaveAttribute('title', 'Present without keeping results');
    const copy = screen.getByRole('button', { name: 'Create a quiz from this' });
    // Both in view, the main one last, where a card always has it.
    expect(copy.compareDocumentPosition(present) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('one action per card, the rest in its ⋮; the card opens the quiz (UI system §3)', async () => {
    const fetchMock = mockApi([
      {
        method: 'GET',
        path: '/quizzes',
        body: [
          quiz({ id: 'd1', title: 'Draft' }),
          quiz({ id: 'r1', title: 'Ready', status: 'ready' }),
        ],
      },
      { method: 'PATCH', path: '/quizzes/r1/status', body: quiz({ id: 'r1', status: 'archived' }) },
      { method: 'DELETE', path: '/quizzes/d1', body: {} },
    ]);
    renderApp('/quizzes');

    // The title's link is the card's.
    expect(await screen.findByRole('link', { name: 'Draft' })).toHaveAttribute(
      'href',
      '/quizzes/d1',
    );
    expect(screen.getByRole('button', { name: /Present/ })).toBeInTheDocument();
    // A draft is gone on with; marking it as ready is its editor's, which lists what is missing.
    expect(screen.queryByRole('button', { name: /Mark as ready/ })).toBeNull();
    expect(
      screen.getAllByRole('link', { name: 'Edit' }).map((a) => a.getAttribute('href')),
    ).toEqual(expect.arrayContaining(['/quizzes/d1', '/quizzes/r1']));

    // Archive, from the ready one's ⋮: it asks first.
    fireEvent.click(screen.getByRole('button', { name: 'Actions for “Ready”' }));
    fireEvent.click(screen.getByRole('button', { name: 'Archive' }));
    const ask = await screen.findByRole('dialog', { name: 'Archive this quiz?' });
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/quizzes/r1/status'))).toBe(
      false,
    );
    fireEvent.click(within(ask).getByRole('button', { name: 'Archive' }));
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([url, o]) =>
            String(url).endsWith('/quizzes/r1/status') && (o as RequestInit)?.method === 'PATCH',
        ),
      ).toBe(true),
    );

    // Delete asks first.
    fireEvent.click(screen.getByRole('button', { name: 'Actions for “Draft”' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete quiz' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([, o]) => (o as RequestInit)?.method === 'DELETE')).toBe(
        true,
      ),
    );
  });

  it('an archived quiz is restored from its card, and no longer from its ⋮', async () => {
    const fetchMock = mockApi([
      {
        method: 'GET',
        path: '/quizzes',
        body: [quiz({ id: 'a1', title: 'Old', status: 'archived' })],
      },
      { method: 'PATCH', path: '/quizzes/a1/status', body: quiz({ id: 'a1' }) },
    ]);
    sessionStorage.setItem('quizdock.quizzes.filter.statuses', JSON.stringify(['archived']));
    renderApp('/quizzes');
    const restore = await screen.findByRole('button', { name: 'Restore' });
    fireEvent.click(screen.getByRole('button', { name: 'Actions for “Old”' }));
    expect(screen.getAllByRole('button', { name: 'Restore' })).toHaveLength(1);
    fireEvent.click(restore);
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([url, o]) => String(url).endsWith('/a1/status') && String(o?.body).includes('draft'),
        ),
      ).toBe(true),
    );
  });

  it('filters by owner: me first and by default, then the others, then everyone', async () => {
    mockApi([
      {
        method: 'GET',
        path: '/quizzes',
        body: [
          quiz({ id: 'mine', title: 'Le mien' }),
          quiz({ id: 'b', title: 'De Billy', editable: false, shared: true, ownerName: 'Billy' }),
          quiz({ id: 'a', title: 'D’Alice', editable: false, shared: true, ownerName: 'Alice' }),
        ],
      },
    ]);
    renderApp('/quizzes');
    await screen.findByText('Le mien');
    const select = screen.getByLabelText('Owner') as HTMLSelectElement;
    expect([...select.options].map((o) => o.text)).toEqual(['Me', 'Alice', 'Billy', 'Everyone']);
    // Mine by default: the others' quizzes wait behind the filter.
    expect(select.value).toBe(select.options[0].value);
    expect(screen.queryByText('De Billy')).toBeNull();
    fireEvent.change(select, { target: { value: 'Billy' } });
    expect(screen.getByText('De Billy')).toBeInTheDocument();
    expect(screen.queryByText('Le mien')).toBeNull();
    fireEvent.change(select, { target: { value: '' } });
    expect(screen.getByText('Le mien')).toBeInTheDocument();
    expect(screen.getByText('D’Alice')).toBeInTheDocument();
  });

  it('keeps the filters for the tab: back on the list, it is as it was left', async () => {
    const body = [
      quiz({ id: 'mine', title: 'Le mien' }),
      quiz({ id: 'b', title: 'De Billy', editable: false, shared: true, ownerName: 'Billy' }),
    ];
    mockApi([{ method: 'GET', path: '/quizzes', body }]);
    const first = renderApp('/quizzes');
    await screen.findByText('Le mien');
    fireEvent.change(screen.getByLabelText('Owner'), { target: { value: 'Billy' } });
    first.unmount();
    renderApp('/quizzes');
    expect(await screen.findByText('De Billy')).toBeInTheDocument();
    expect(screen.queryByText('Le mien')).toBeNull();
  });

  it('many owners: the owner filter becomes a list to type into', async () => {
    const names = ['Ana', 'Ben', 'Cléo', 'Dan', 'Eva', 'Fred', 'Gus', 'Hana', 'Ivo'];
    mockApi([
      {
        method: 'GET',
        path: '/quizzes',
        body: [
          quiz({ id: 'mine', title: 'Le mien' }),
          ...names.map((n) =>
            quiz({ id: n, title: `Quiz ${n}`, editable: false, shared: true, ownerName: n }),
          ),
        ],
      },
    ]);
    renderApp('/quizzes');
    await screen.findByText('Le mien');
    const box = screen.getByRole('combobox', { name: 'Owner' });
    fireEvent.change(box, { target: { value: 'cleo' } });
    fireEvent.click(screen.getByRole('option', { name: 'Cléo' }));
    await waitFor(() => expect(screen.queryByText('Le mien')).toBeNull());
    expect(screen.getByText('Quiz Cléo')).toBeInTheDocument();
  });

  it('narrows by language and tag, and shows what tells quizzes apart', async () => {
    mockApi([
      {
        method: 'GET',
        path: '/quizzes',
        body: [
          quiz({ id: 'a', title: 'Capitales', tags: ['geo'], questionCount: 3 }),
          quiz({ id: 'b', title: 'Capitals', language: 'en', tags: ['geo'], license: 'CC-BY-4.0' }),
          quiz({ id: 'c', title: 'Fromages', tags: ['food'] }),
        ],
      },
    ]);
    renderApp('/quizzes');
    expect(await screen.findByText('Capitales')).toBeInTheDocument();
    expect(screen.getByText(/3 questions/)).toBeInTheDocument();
    expect(screen.getByText(/CC-BY-4.0/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Language'), { target: { value: 'fr' } });
    expect(screen.queryByText('Capitals')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'geo' }));
    expect(screen.getByText('Capitales')).toBeInTheDocument();
    expect(screen.queryByText('Fromages')).toBeNull();
  });

  it('switches to a grid, and remembers it in this browser', async () => {
    mockApi([{ method: 'GET', path: '/quizzes', body: [quiz({ title: 'Histoire' })] }]);
    renderApp('/quizzes');
    await screen.findByText('Histoire');
    fireEvent.click(screen.getByRole('button', { name: 'Grid' }));
    expect(screen.getByRole('button', { name: 'Grid' })).toHaveAttribute('aria-pressed', 'true');
    expect(localStorage.getItem('quizdock.quizzes.view')).toBe('grid');
  });

  it('sans quiz, propose les deux façons de commencer', async () => {
    mockApi([{ method: 'GET', path: '/quizzes', body: [] }]);
    renderApp('/quizzes');

    expect(await screen.findByText(/No quizzes yet/)).toBeInTheDocument();
    // Partir de rien, ou partir d'un modèle : les exemples ne sont plus versés d'office.
    expect(screen.getAllByRole('button', { name: /New quiz/ }).length).toBeGreaterThan(0);
    expect(
      screen.getByRole('button', { name: shownLike('dashboard:browseTemplates') }),
    ).toBeInTheDocument();
  });

  it('crée un quiz au clic sur « Nouveau quiz », avec une slide d’intro et une question à compléter', async () => {
    const fetchMock = mockApi([
      { method: 'GET', path: '/quizzes', body: [] },
      { method: 'POST', path: /\/slides$/, status: 201, body: { id: 'intro' } },
      { method: 'POST', path: /\/questions$/, status: 201, body: { id: 'first' } },
      { method: 'PATCH', path: /\/items\/reorder$/, body: [] },
      { method: 'POST', path: '/quizzes', status: 201, body: quiz({ id: 'fresh' }) },
    ]);
    renderApp('/quizzes');
    // The empty bank's own button (the header's opens the New quiz menu).
    const create = await waitFor(() => {
      const button = screen
        .getAllByRole('button', { name: /New quiz/ })
        .find((b) => !b.hasAttribute('aria-haspopup'));
      if (!button) throw new Error('the empty bank is not drawn yet');
      return button;
    });
    fireEvent.click(create);
    fireEvent.click(create); // a double click makes one quiz
    // In the language of the host's screens, whatever the instance's.
    await waitFor(() => {
      const [, made] = fetchMock.mock.calls.find(
        ([url, opts]) => String(url).endsWith('/quizzes') && opts?.method === 'POST',
      )!;
      expect(JSON.parse(String(made?.body))).toEqual({ title: 'New quiz', language: 'en' });
    });
    const bodyOf = (suffix: string) => {
      const call = fetchMock.mock.calls.find(
        ([url, opts]) =>
          String(url).endsWith(`/quizzes/fresh/${suffix}`) && opts?.method === 'POST',
      );
      return call ? JSON.parse(String(call[1]?.body)) : null;
    };
    await waitFor(() => expect(bodyOf('slides')).not.toBeNull());
    // The intro names the quiz through its variables, on a gradient drawn at random.
    const slide = bodyOf('slides');
    expect(slide.blocks.map((b: { text?: string; md?: string }) => b.text ?? b.md)).toEqual([
      '{title}',
      '{description}',
    ]);
    expect(slide.gradient.colors).toHaveLength(2);
    // The intro first, then the question.
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.find(([url]) => String(url).endsWith('/quizzes/fresh/items/reorder')),
      ).toBeTruthy(),
    );
    const reorder = fetchMock.mock.calls.find(([url]) =>
      String(url).endsWith('/quizzes/fresh/items/reorder'),
    );
    expect(
      fetchMock.mock.calls.filter(
        ([url, opts]) => String(url).endsWith('/quizzes') && opts?.method === 'POST',
      ),
    ).toHaveLength(1);
    expect(JSON.parse(String(reorder?.[1]?.body)).items).toEqual([
      { kind: 'slide', id: 'intro' },
      { kind: 'question', id: 'first' },
    ]);
    expect(bodyOf('questions')).toMatchObject({
      type: 'single_choice',
      prompt: 'Your question?',
      options: [
        { text: 'Answer 1', isCorrect: true },
        { text: 'Answer 2', isCorrect: false },
      ],
    });
  });

  it('imports a bundle (multipart POST) and opens the new draft in the editor', async () => {
    const fetchMock = mockApi([
      {
        method: 'GET',
        path: '/quizzes/imported',
        body: { ...quiz({ id: 'imported', title: 'Importé' }), questions: [], slides: [] },
      },
      { method: 'GET', path: '/quizzes', body: [] },
      {
        method: 'POST',
        path: '/quizzes/import',
        status: 201,
        body: quiz({ id: 'imported', title: 'Importé' }),
      },
    ]);
    renderApp('/quizzes');
    const input = (await screen.findByLabelText('Import')) as HTMLInputElement;
    const file = new File(['{}'], 'geo.quizdock.zip', { type: 'application/zip' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      const call = fetchMock.mock.calls.find(
        ([url, opts]) => String(url).includes('/quizzes/import') && opts?.method === 'POST',
      );
      expect(call).toBeDefined();
      expect(call?.[1]?.body).toBeInstanceOf(FormData);
      expect((call?.[1]?.body as FormData).get('file')).toBeInstanceOf(File);
    });
    expect(await screen.findByDisplayValue('Importé')).toBeInTheDocument();
  });

  it('opens a Kahoot sheet’s draft with what became of its rows, until closed', async () => {
    mockApi([
      {
        method: 'GET',
        path: '/quizzes/kahoot',
        body: { ...quiz({ id: 'kahoot', title: 'Capitales' }), questions: [], slides: [] },
      },
      { method: 'GET', path: '/quizzes', body: [] },
      {
        method: 'POST',
        path: '/quizzes/import',
        status: 201,
        body: quiz({
          id: 'kahoot',
          title: 'Capitales',
          importReport: {
            source: 'kahoot',
            converted: 2,
            incomplete: [10],
            skipped: [{ row: 12, reason: 'formula' }],
          },
        }),
      },
    ]);
    renderApp('/quizzes');
    const input = await screen.findByLabelText('Import');
    expect(input).toHaveAttribute('accept', expect.stringContaining('.xlsx'));
    fireEvent.change(input, { target: { files: [new File(['x'], 'quiz.xlsx')] } });
    expect(await screen.findByDisplayValue('Capitales')).toBeInTheDocument();
    expect(screen.getByText('2 questions imported from Kahoot.')).toBeInTheDocument();
    expect(screen.getByText(/1 question to finish before the quiz is ready/)).toBeInTheDocument();
    expect(screen.getByText(/Row 12 left out/)).toHaveTextContent('formulas');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByText(/imported from Kahoot/)).toBeNull());
  });

  it('shows the tokenised import error', async () => {
    mockApi([
      { method: 'GET', path: '/quizzes', body: [] },
      {
        method: 'POST',
        path: '/quizzes/import',
        status: 400,
        body: { code: 'import.media_missing', params: { path: 'media/a.png' } },
      },
    ]);
    renderApp('/quizzes');
    const input = (await screen.findByLabelText('Import')) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(['x'], 'q.json')] } });
    expect(await screen.findByRole('alert')).toHaveTextContent('media/a.png');
  });

  it('filtre, trie et pagine une banque qui dépasse un écran', async () => {
    // 25 quizzes: more than a page (20). Each order starts with another one.
    const many = Array.from({ length: 25 }, (_, i) =>
      quiz({
        id: `q${i}`,
        title: `Quiz ${String(i).padStart(2, '0')}`,
        status: i === 3 ? 'ready' : 'draft',
        questionCount: (i * 7) % 25,
        updatedAt: `2026-01-${String((i % 28) + 1).padStart(2, '0')}T00:00:00.000Z`,
      }),
    );
    mockApi([{ method: 'GET', path: '/quizzes', body: many }]);
    renderApp('/quizzes');

    expect(await screen.findByText('25 quizzes')).toBeInTheDocument();
    expect(screen.getByText('Page 1 of 2')).toBeInTheDocument();

    const first = () => screen.getAllByText(/^Quiz \d\d$/)[0].textContent;
    const sortBy = (value: string) =>
      fireEvent.change(screen.getByLabelText('Sort by'), { target: { value } });
    expect(first()).toBe('Quiz 24'); // the last changed
    sortBy('title');
    expect(first()).toBe('Quiz 00');
    sortBy('questions');
    expect(first()).toBe('Quiz 07');

    // A search starts again from the first page, its own results on several too.
    fireEvent.click(screen.getByRole('button', { name: /Next/ }));
    expect(screen.getByText('Page 2 of 2')).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('Search a quiz'), { target: { value: 'QUIZ' } });
    expect(await screen.findByText('Page 1 of 2')).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('Search a quiz'), { target: { value: '' } });

    // Filtre par statut : un seul quiz est « prêt ».
    // The statuses are ticked in a list (draft and ready by default, archived out): ready alone.
    fireEvent.click(screen.getByRole('button', { name: 'Status' }));
    expect(screen.getByRole('checkbox', { name: 'Archived' })).not.toBeChecked();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Draft' }));
    await waitFor(() => expect(screen.getByText('1 quiz')).toBeInTheDocument());
    expect(screen.queryByText('Page 1 of 2')).toBeNull();

    // Recherche : insensible à la casse et aux accents.
    fireEvent.click(screen.getByRole('checkbox', { name: 'Draft' }));
    fireEvent.change(screen.getByPlaceholderText('Search a quiz'), {
      target: { value: 'quiz 1' },
    });
    await waitFor(() => expect(screen.getByText('10 quizzes')).toBeInTheDocument());

    // Aucun résultat : on le dit, au lieu d'une liste vide sans explication.
    fireEvent.change(screen.getByPlaceholderText('Search a quiz'), {
      target: { value: 'introuvable' },
    });
    expect(await screen.findByText(/No quiz matches/)).toBeInTheDocument();
  });

  it('drafts stay on top, whatever the order', async () => {
    const at = (day: number) => `2026-01-0${day}T00:00:00.000Z`;
    const body = [
      quiz({ id: 'a', title: 'Alps', status: 'ready', updatedAt: at(4) }),
      quiz({ id: 'c', title: 'Cities', updatedAt: at(1) }),
      quiz({ id: 'b', title: 'Boats', status: 'ready', updatedAt: at(3) }),
      quiz({ id: 'd', title: 'Dogs', updatedAt: at(2) }),
    ];
    mockApi([{ method: 'GET', path: '/quizzes', body }]);
    renderApp('/quizzes');
    await screen.findByText('Alps');
    const titles = () =>
      screen.getAllByText(/^(Alps|Boats|Cities|Dogs)$/).map((title) => title.textContent);
    expect(titles()).toEqual(['Dogs', 'Cities', 'Alps', 'Boats']);
    fireEvent.change(screen.getByLabelText('Sort by'), { target: { value: 'title' } });
    expect(titles()).toEqual(['Cities', 'Dogs', 'Alps', 'Boats']);
  });

  it('« Show all » takes every filter off, those of the start included, and leaves', async () => {
    const body = [
      quiz({ id: 'a', title: 'Alps', tags: ['geo'] }),
      quiz({ id: 'b', title: 'Boats', status: 'archived' }),
      quiz({ id: 'c', title: 'Cities', editable: false, shared: true, ownerName: 'Billy' }),
    ];
    mockApi([{ method: 'GET', path: '/quizzes', body }]);
    renderApp('/quizzes');
    expect(await screen.findByText('1 quiz')).toBeInTheDocument();
    // As it starts, nothing the host asked for.
    expect(screen.queryByRole('button', { name: 'Show all' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'geo' }));
    expect(screen.getByRole('button', { name: 'Filters · 1' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show all' }));
    expect(screen.getByText('3 quizzes')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Show all' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Filters' })).toBeInTheDocument();
  });

  it('tourne les pages sans perdre le filtre', async () => {
    const many = Array.from({ length: 25 }, (_, i) =>
      quiz({ id: `q${i}`, title: `Quiz ${String(i).padStart(2, '0')}` }),
    );
    const other = quiz({ id: 'other', title: 'Histoire' });
    mockApi([{ method: 'GET', path: '/quizzes', body: [...many, other] }]);
    renderApp('/quizzes');

    expect(await screen.findByText('26 quizzes')).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('Search a quiz'), { target: { value: 'quiz' } });
    expect(await screen.findByText('25 quizzes')).toBeInTheDocument();
    expect(screen.queryByText('Quiz 24')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Next/ }));
    expect(await screen.findByText('Quiz 24')).toBeInTheDocument();
    expect(screen.getByText('Page 2 of 2')).toBeInTheDocument();
    expect(screen.getByText('25 quizzes')).toBeInTheDocument();
    expect(screen.queryByText('Histoire')).toBeNull();
    expect(screen.getByPlaceholderText('Search a quiz')).toHaveValue('quiz');
  });

  it('says so when a quiz cannot be created, or copied (audit E3)', async () => {
    mockApi([
      { method: 'POST', path: '/quizzes/shared/duplicate', status: 500, body: {} },
      { method: 'POST', path: '/quizzes', status: 500, body: {} },
      {
        method: 'GET',
        path: '/quizzes',
        body: [
          quiz({
            id: 'shared',
            title: 'Shared',
            status: 'ready',
            questionCount: 3,
            editable: false,
            shared: true,
          }),
        ],
      },
    ]);
    everyone();
    renderApp('/quizzes');
    // From the header's menu: a blank quiz.
    fireEvent.click((await screen.findAllByRole('button', { name: /New quiz/ }))[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Blank quiz' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Create a quiz from this' }));
    await waitFor(() => expect(screen.getAllByRole('alert')).toHaveLength(2));
  });
});
