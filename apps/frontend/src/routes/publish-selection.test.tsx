import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appConfig, configureCommunityStore } from '../config';
import { mockApi, renderApp } from '../test/harness';

vi.mock('../game/game-client', () => ({
  createSession: vi.fn(),
  ensureGameSocket: vi.fn(() => new Promise(() => undefined)),
}));
vi.mock('@/lib/store-picture-file', () => ({
  storePicture: async (url: string) => new Blob([url], { type: 'image/webp' }),
}));

const LAZY = { timeout: 5000 };
const quiz = (quizId: string, title: string, over: object = {}) => ({
  quizId,
  title,
  language: 'en',
  coverMediaId: null,
  own: true,
  store: null,
  changed: false,
  slug: null,
  here: null,
  missing: [],
  ...over,
});
const ports = quiz('q1', 'Ports', { slug: 'ports' });
const rivers = quiz('q2', 'Rivers', { store: 'github.com/bob/rivers' });
const selection = (over: object = {}) => ({
  id: 's1',
  ownerId: 'me',
  name: 'Tour',
  description: null,
  shared: false,
  soloListed: false,
  editable: true,
  quizCount: 2,
  playableCount: 2,
  coverMediaId: null,
  preview: [],
  items: [],
  createdAt: '2026-10-01T00:00:00.000Z',
  updatedAt: '2026-10-01T00:00:00.000Z',
  ...over,
});

describe('Publishing a selection', () => {
  beforeEach(() => {
    localStorage.setItem('live.localUser', 'Marc');
    configureCommunityStore(true);
    appConfig.soloListing = true;
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => {
    localStorage.clear();
    configureCommunityStore(false);
    appConfig.soloListing = undefined;
    vi.unstubAllGlobals();
  });

  const open = async (
    quizzes: object[],
    {
      over = {} as object,
      path = '/selections/s1',
      at = {} as object,
      here = { status: 201, body: { entryId: 'e1', quizzesPublished: 1 } as unknown },
    } = {},
  ) => {
    const api = mockApi([
      {
        path: '/selections/s1/publication',
        body: { local: null, community: null, quizzes, ...at },
      },
      { method: 'DELETE', path: '/selections/s1/publication' },
      { method: 'POST', path: '/selections/s1/publication/export', body: {} },
      { method: 'POST', path: '/selections/s1/publication/here', ...here },
      { method: 'DELETE', path: '/store/selections/e1' },
      { path: '/selections/s1/launches', body: [] },
      { path: '/selections/s1', body: selection(over) },
      { method: 'PUT', path: '/selections/s1', body: selection() },
      { path: '/selections', body: [selection(over)] },
      { path: '/me/preferences', body: { storeCollection: 'https://github.com/marc/quizzes' } },
    ]);
    renderApp(path);
    fireEvent.click(
      await screen.findByRole(
        'button',
        { name: path === '/selections' ? 'Actions for “Tour”' : 'More' },
        LAZY,
      ),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Publish' }));
    const window = within(await screen.findByRole('dialog'));
    await window.findAllByRole('switch');
    /** What was sent, reads aside: a form as its fields. */
    const sent = () =>
      api.mock.calls
        .filter(([, o]) => (o?.method ?? 'GET') !== 'GET')
        .map(([url, o]) => [
          `${o!.method} ${String(url).replace('/api/v1/', '')}`,
          ...(o!.body instanceof FormData
            ? [Object.fromEntries(o!.body.entries())]
            : o!.body
              ? [JSON.parse(String(o!.body))]
              : []),
        ]);
    return { window, sent };
  };
  type Window = ReturnType<typeof within>;
  const row = (window: Window, title: string) => within(window.getByText(title).closest('li')!);
  const flip = (window: Window, place: string) =>
    fireEvent.click(window.getByRole('switch', { name: place }));
  const done = (window: Window) => window.getByRole('button', { name: 'Done' });
  const HERE = 'selections/s1/publication/here';
  const FILE = 'selections/s1/publication/export';

  it('is a switch a place; its quizzes matter to a store only', async () => {
    const { window, sent } = await open([quiz('q3', 'New')]);
    expect(window.queryByRole('list', { name: 'Its quizzes' })).toBeNull();
    flip(window, 'Other hosts here');
    flip(window, 'Solo mode (home page)');
    expect(window.queryByRole('list', { name: 'Its quizzes' })).toBeNull();
    fireEvent.click(done(window));
    const [said] = await screen.findAllByText('Published');
    expect(said.closest('ul')).toHaveTextContent(
      'Other hosts herePublishedSolo mode (home page)Published',
    );
    expect(sent()).toEqual([
      ['PUT selections/s1', { shared: true }],
      ['PUT selections/s1', { soloListed: true }],
    ]);
  });

  it('nothing changed, it closes without a word', async () => {
    const { window, sent } = await open([ports]);
    fireEvent.click(done(window));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sent()).toEqual([]);
  });

  it('in the local store, brings its owner’s quizzes with it', async () => {
    const { window, sent } = await open([
      quiz('q3', 'New'),
      quiz('q5', 'There', { here: 'e5' }),
      rivers,
    ]);
    flip(window, 'Local store');
    expect(row(window, 'New').getByText('Will be published here with it')).toBeInTheDocument();
    expect(row(window, 'There').getByText('Ready')).toBeInTheDocument();
    expect(row(window, 'Rivers').getByText('Ready')).toBeInTheDocument();
    expect(window.getByRole('status')).toHaveTextContent('All set');
    fireEvent.click(done(window));
    expect(await screen.findByText('Published, with 1 of your quizzes')).toBeInTheDocument();
    expect(sent()).toEqual([[`POST ${HERE}`, { language: 'en' }]]);
    // Nothing to deposit: it is there already.
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('waits for what each quiz lacks, and says it', async () => {
    const { window } = await open([
      quiz('q3', 'Unsorted', { missing: ['domain', 'difficulty'] }),
      quiz('q4', 'Bob’s', { own: false }),
      quiz('q5', 'Draft', { missing: ['not_ready'] }),
      quiz('q6', 'Bob’s, there', { own: false, here: 'e6' }),
    ]);
    flip(window, 'Local store');
    expect(window.getByRole('status')).toHaveTextContent('3 quizzes still to settle');
    expect(done(window)).toBeDisabled();
    const unsorted = row(window, 'Unsorted');
    expect(unsorted.getByText('Missing: Category, Difficulty.')).toBeInTheDocument();
    expect(unsorted.getByRole('button', { name: 'Complete' })).toBeEnabled();
    expect(row(window, 'Bob’s').getByText(/^Theirs to publish/)).toBeInTheDocument();
    expect(row(window, 'Draft').getByRole('link', { name: 'Open the quiz' })).toHaveAttribute(
      'href',
      '/quizzes/q5',
    );
    expect(row(window, 'Bob’s, there').getByText('Ready')).toBeInTheDocument();
    // Off again, nothing is asked any more.
    flip(window, 'Local store');
    expect(done(window)).toBeEnabled();
  });

  it('in the community store, makes its file, then says where to deposit it', async () => {
    const { window, sent } = await open([ports, rivers, quiz('q3', 'New', { here: 'e3' })]);
    flip(window, 'Community store');
    // Published here is not published there: that quiz has a file of its own.
    const mine = row(window, 'New');
    expect(mine.getByRole('button', { name: 'Publish' })).toBeEnabled();
    expect(done(window)).toBeDisabled();
    expect(row(window, 'Ports').getByText('Your quiz, published')).toBeInTheDocument();
    expect(row(window, 'Rivers').getByText('From the store')).toBeInTheDocument();
    expect(sent()).toEqual([]);
  });

  it('says which quizzes go beside the file, and opens the right folder', async () => {
    const { window, sent } = await open([ports, rivers]);
    flip(window, 'Community store');
    fireEvent.click(done(window));
    expect(
      await screen.findByRole('heading', { name: 'Add your selection to your collection' }),
    ).toBeInTheDocument();
    expect(sent()).toEqual([[`POST ${FILE}`, { language: 'en' }]]);
    // One's own quizzes go beside it; the others stay with their authors.
    const beside = screen.getByText('Your own quizzes must be there too.').closest('li')!;
    expect(within(beside).getByText('Ports')).toBeInTheDocument();
    expect(within(beside).queryByText('Rivers')).toBeNull();
    await waitFor(() =>
      expect(screen.getByRole('link', { name: 'Open my collection' })).toHaveAttribute(
        'href',
        'https://github.com/marc/quizzes/tree/HEAD/selections',
      ),
    );
  });

  it('asks which version of a quiz changed here; one published is one’s own', async () => {
    const edited = (quizId: string, title: string, over: object = {}) =>
      quiz(quizId, title, { store: `github.com/bob/${quizId}`, changed: true, ...over });
    const { window, sent } = await open([
      edited('q2', 'Rivers'),
      edited('q6', 'Lakes', { slug: 'my-lakes', here: 'e6' }),
    ]);
    flip(window, 'Local store');
    flip(window, 'Community store');
    expect(window.getByRole('combobox', { name: 'Lakes' })).toHaveValue('own');
    const version = window.getByRole('combobox', { name: 'Rivers' });
    expect(version).toHaveValue('');
    // Theirs is another quiz: published here with the selection, by a file of its own there.
    fireEvent.change(version, { target: { value: 'own' } });
    expect(row(window, 'Rivers').getByText('Will be published here with it')).toBeInTheDocument();
    expect(row(window, 'Rivers').getByRole('button', { name: 'Publish' })).toBeInTheDocument();
    fireEvent.change(version, { target: { value: 'store' } });
    fireEvent.click(done(window));
    await screen.findByRole('heading', { name: 'Add your selection to your collection' });
    expect(sent()).toEqual([
      [`POST ${HERE}`, { language: 'en', fromStore: 'q2' }],
      [`POST ${FILE}`, { language: 'en', fromStore: 'q2' }],
    ]);
  });

  it('changed since, is published again by “Done”; switched off, it leaves', async () => {
    const at = {
      local: { entryId: 'e1', changed: true },
      community: { at: '2026-12-01T00:00:00Z', slug: 'tour', changed: false },
    };
    const { window, sent } = await open([ports], {
      at,
      here: { status: 201, body: { entryId: 'e1', quizzesPublished: 0 } },
    });
    expect(window.getByText(/has changed since it was published there/)).toBeInTheDocument();
    flip(window, 'Community store');
    fireEvent.click(done(window));
    expect(
      await screen.findByRole('heading', { name: 'Remove the selection from your collection' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/folder “tour.quizdock-selection”/)).toBeInTheDocument();
    expect(screen.getByText('Updated')).toBeInTheDocument();
    expect(sent()).toEqual([
      [`POST ${HERE}`, { language: 'en' }],
      ['DELETE selections/s1/publication'],
    ]);
  });

  it('leaves the local store when switched off, its quizzes staying', async () => {
    const { window, sent } = await open([ports], {
      at: { local: { entryId: 'e1', changed: false } },
    });
    flip(window, 'Local store');
    expect(window.getByText(/Its quizzes stay there/)).toBeInTheDocument();
    fireEvent.click(done(window));
    await screen.findByText('Withdrawn');
    expect(sent()).toEqual([['DELETE store/selections/e1']]);
  });

  it('one place that fails says so and may be tried again; the others are done', async () => {
    const { window, sent } = await open([ports], {
      here: { status: 400, body: { code: 'store.not_ready' } },
    });
    flip(window, 'Other hosts here');
    flip(window, 'Local store');
    fireEvent.click(done(window));
    expect(await window.findByRole('alert')).toHaveTextContent(/^Local store.*ready/);
    expect(window.getByRole('switch', { name: 'Local store' })).toBeChecked();
    expect(sent()).toHaveLength(2);
  });

  it('sends its own picture along, which may be taken away; from the list too', async () => {
    const { window, sent } = await open([ports], {
      over: { coverMediaId: 'm1' },
      path: '/selections',
    });
    flip(window, 'Community store');
    fireEvent.click(window.getByRole('button', { name: 'Remove media' }));
    await waitFor(() => expect(sent()).toEqual([['PUT selections/s1', { coverMediaId: null }]]));
    fireEvent.click(done(window));
    await screen.findByRole('heading', { name: 'Add your selection to your collection' });
    expect((sent().at(-1)![1] as { preview: unknown }).preview).toBeInstanceOf(Blob);
  });

  it('offers the community store only where the server reads one, and needs a quiz', async () => {
    configureCommunityStore(false);
    const { window } = await open([]);
    expect(window.queryByRole('switch', { name: 'Community store' })).toBeNull();
    flip(window, 'Local store');
    expect(window.getByRole('status')).toHaveTextContent('Put a quiz in it first.');
    expect(done(window)).toBeDisabled();
  });
});
