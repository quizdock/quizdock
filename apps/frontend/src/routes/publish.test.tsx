import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appConfig, configureCommunityStore } from '../config';
import { type ApiHandler, mockApi, renderApp } from '../test/harness';

vi.mock('../game/game-client', () => ({
  createSession: vi.fn(),
  ensureGameSocket: vi.fn(() => new Promise(() => undefined)),
}));

const ENGLISH = `Which planet is the largest of them all in the solar system?
Venus is hotter than Mercury although it is further from the Sun.
What is the name of the rover that landed on Mars in February?`;

const quiz = (over: Record<string, unknown> = {}) => ({
  id: 'q1',
  ownerId: 'o',
  title: 'Planets',
  description: null,
  coverMediaId: null,
  status: 'ready',
  language: 'en',
  questionCount: 1,
  license: 'CC-BY-4.0',
  tags: [],
  domain: 'science',
  audience: 'everyone',
  difficulty: 'easy',
  shared: false,
  soloListed: false,
  editable: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  archivedAt: null,
  questions: [
    {
      id: 'qq',
      quizId: 'q1',
      orderIndex: 0,
      type: 'single_choice',
      prompt: ENGLISH,
      mediaId: null,
      timeLimitS: 20,
      pointsMode: 'standard',
      numericValue: null,
      numericTolerance: null,
      options: ['Jupiter', 'Saturn'].map((text, i) => ({
        id: text,
        text,
        color: i ? 'red' : 'green',
        shape: i ? 'triangle' : 'square',
        isCorrect: !i,
        mediaId: null,
        alt: null,
      })),
      acceptedAnswers: [],
    },
  ],
  slides: [],
  ...over,
});

const report = (over: Record<string, unknown> = {}) => ({
  slug: 'planets',
  slugSet: false,
  community: null,
  estimatedBytes: 3 * 1024 * 1024,
  maxBytes: 20 * 1024 * 1024,
  issues: [],
  heaviest: [],
  uncredited: [],
  ...over,
});

/** The editor on a quiz, with where it stands in each store. */
function open(
  {
    of = quiz(),
    place = { entryId: null, changed: false } as unknown,
    community = report() as unknown,
    preferences = {} as unknown,
  } = {},
  first: ApiHandler[] = [],
) {
  const fetchMock = mockApi([
    ...first,
    { path: '/quizzes/q1/publication', body: community },
    { method: 'DELETE', path: '/quizzes/q1/publication' },
    { path: '/quizzes/q1', body: of },
    { method: 'PUT', path: '/quizzes/q1', body: of },
    { path: '/store/of/q1', body: place },
    { method: 'POST', path: '/store', status: 201, body: { id: 'e1' } },
    { method: 'DELETE', path: '/store/e1' },
    { path: '/me/preferences', body: preferences },
    { method: 'PATCH', path: '/me/preferences', body: preferences },
    { path: '/quizzes', body: [of] },
  ]);
  renderApp('/quizzes/q1');
  /** What was sent, reads aside. */
  const sent = () =>
    fetchMock.mock.calls
      .filter(([, opts]) => (opts?.method ?? 'GET') !== 'GET')
      .map(([url, opts]) => [
        opts!.method,
        String(url).replace(/^.*\/api\/v1/, ''),
        ...(opts!.body ? [JSON.parse(String(opts!.body))] : []),
      ]);
  return { sent, fetchMock };
}

const publish = async () => fireEvent.click(await screen.findByRole('button', { name: 'Publish' }));
const flip = async (name: string) => fireEvent.click(await screen.findByRole('switch', { name }));
const press = async (name: string) => fireEvent.click(await screen.findByRole('button', { name }));

describe('publishing a quiz', () => {
  beforeEach(() => {
    localStorage.setItem('live.localUser', 'Marc');
    appConfig.soloListing = true;
    configureCommunityStore(true);
  });
  afterEach(() => {
    localStorage.clear();
    vi.unstubAllGlobals();
    appConfig.soloListing = undefined;
    configureCommunityStore(false);
  });

  it('offers a place a switch, and sends nothing before "Done"', async () => {
    const { sent } = open({ of: quiz({ shared: true }) });
    await publish();
    expect(
      (await screen.findAllByRole('switch')).map((s) => s.getAttribute('aria-checked')),
    ).toEqual(['true', 'false', 'false', 'false']);
    await flip('Solo mode (home page)');
    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'Publish “Planets”' })).getByRole('button', {
        name: 'Cancel',
      }),
    );
    expect(screen.queryByRole('dialog', { name: 'Publish “Planets”' })).toBeNull();
    expect(sent()).toEqual([]);

    // Opened again: as it is, not as it was left.
    await publish();
    await flip('Solo mode (home page)');
    await flip('Other hosts here');
    await press('Done');
    await waitFor(() => expect(sent()).toHaveLength(2));
    expect(sent()).toContainEqual(['PUT', '/quizzes/q1', { soloListed: true }]);
    expect(sent()).toContainEqual(['PUT', '/quizzes/q1', { shared: false }]);
    expect(screen.queryByRole('switch')).toBeNull();
    expect(await screen.findByText('Published')).toBeInTheDocument();
    expect(screen.getByText('Withdrawn')).toBeInTheDocument();
  });

  it('a place that fails says why and is tried again; the others are published', async () => {
    const refused: ApiHandler = {
      method: 'POST',
      path: '/store',
      status: 500,
      body: { statusCode: 500, code: 'store.index_unreadable' },
    };
    const { sent } = open({}, [refused]);
    await publish();
    await flip('Other hosts here');
    await flip('Local store');
    await press('Done');
    expect(await screen.findByText(/The store index cannot be read/)).toBeInTheDocument();
    expect(screen.getByText('Published')).toBeInTheDocument();

    refused.status = 201;
    await press('Try again');
    await waitFor(() => expect(screen.getAllByText('Published')).toHaveLength(2));
    expect(sent().filter(([, url]) => url === '/store')).toHaveLength(2);
    expect(sent().filter(([, url]) => url === '/quizzes/q1')).toHaveLength(1);
  });

  it('asks what a store needs and lacks, once, and keeps it on the quiz', async () => {
    const { sent } = open({ of: quiz({ license: null, difficulty: null }) });
    await publish();
    await flip('Local store');
    await press('Done');
    const dialog = within(
      await screen.findByRole('dialog', { name: 'Before publishing on the store' }),
    );
    expect(dialog.getByRole('status')).toHaveTextContent('Missing: Licence, Difficulty.');
    // Its text reads as English: nothing is said of the language.
    expect(dialog.queryByText('Make sure the language is right.')).toBeNull();
    fireEvent.click(dialog.getByRole('button', { name: 'Done' }));
    expect(dialog.getByLabelText('Licence')).toHaveFocus();
    expect(sent()).toEqual([]);

    // The categories by name, the catch-all last.
    const categories = within(dialog.getByLabelText('Category')).getAllByRole('option');
    expect(categories.at(1)).toHaveTextContent('Arts');
    expect(categories.at(-1)).toHaveTextContent('Other…');
    fireEvent.change(dialog.getByLabelText('Licence'), { target: { value: 'CC0-1.0' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Hard' }));
    fireEvent.click(dialog.getByRole('button', { name: 'Done' }));
    await waitFor(() =>
      expect(sent()).toEqual([
        ['PUT', '/quizzes/q1', { license: 'CC0-1.0', difficulty: 'hard' }],
        ['POST', '/store', { quizId: 'q1' }],
      ]),
    );
  });

  it('"Later" publishes the rest and leaves the store aside', async () => {
    const { sent } = open({ of: quiz({ audience: null }) });
    await publish();
    await flip('Local store');
    await flip('Other hosts here');
    await press('Done');
    await press('Later');
    await waitFor(() => expect(sent()).toEqual([['PUT', '/quizzes/q1', { shared: true }]]));
  });

  it('names the language the text is in, and switches to it in one click', async () => {
    const { sent } = open({ of: quiz({ language: 'fr' }) });
    await publish();
    await flip('Local store');
    await press('Done');
    expect(await screen.findByText('The text seems to be in English.')).toBeInTheDocument();
    await press('Switch to English');
    await waitFor(() => expect(screen.queryByText(/seems to be in/)).toBeNull());
    const dialog = screen.getByRole('dialog', { name: 'Before publishing on the store' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Done' }));
    await waitFor(() =>
      expect(sent()).toEqual([
        ['PUT', '/quizzes/q1', { language: 'en' }],
        ['POST', '/store', { quizId: 'q1' }],
      ]),
    );
  });

  it('the community store: the file, then the deposit, the collection remembered', async () => {
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() });
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    const { sent } = open({}, [
      { method: 'POST', path: '/quizzes/q1/publication/export', body: { zip: true } },
    ]);
    await publish();
    await flip('Community store');
    await press('Done');
    const guide = within(
      await screen.findByRole('dialog', { name: 'Add your quiz to your collection' }),
    );
    expect(click).toHaveBeenCalled();
    expect(sent()).toEqual([['POST', '/quizzes/q1/publication/export', { slug: 'planets' }]]);
    expect(guide.getByText(/planets\.quizdock\.zip/)).toBeInTheDocument();
    expect(guide.getByRole('link', { name: 'Create my collection' })).toBeInTheDocument();

    const address = guide.getByLabelText('Address of your collection');
    fireEvent.change(address, { target: { value: 'alice/quizzes' } });
    fireEvent.blur(address);
    expect(guide.getByText('This is not a web address.')).toBeInTheDocument();
    fireEvent.change(address, { target: { value: 'https://github.com/alice/quizzes.git/ ' } });
    fireEvent.blur(address);
    await waitFor(() =>
      expect(sent()).toContainEqual([
        'PATCH',
        '/me/preferences',
        { storeCollection: 'https://github.com/alice/quizzes' },
      ]),
    );
    click.mockRestore();
  });

  it('a file too large is said beside its switch, which stays off', async () => {
    open({
      community: report({
        estimatedBytes: 24 * 1024 * 1024,
        issues: [{ code: 'too_large', level: 'block' }],
        heaviest: [{ id: 'm', kind: 'video', name: 'launch.mp4', sizeBytes: 22 * 1024 * 1024 }],
      }),
    });
    await publish();
    expect(await screen.findByText(/24 MB, for 20 MB at most/)).toBeInTheDocument();
    expect(screen.getByText(/launch\.mp4/)).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Community store' })).toBeDisabled();
  });

  it('withdraws from the stores, and says how to leave the collection', async () => {
    const { sent } = open({
      place: { entryId: 'e1', changed: false },
      community: report({ community: { at: '2026-01-01T00:00:00.000Z', changed: false } }),
      preferences: { storeCollection: 'https://github.com/alice/quizzes' },
    });
    await publish();
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Local store' })).toBeChecked());
    await waitFor(() =>
      expect(screen.getByRole('switch', { name: 'Community store' })).toBeChecked(),
    );
    await flip('Local store');
    await flip('Community store');
    await press('Done');
    const guide = within(
      await screen.findByRole('dialog', { name: 'Remove the quiz from your collection' }),
    );
    expect(guide.getByText(/delete the folder “planets”/)).toBeInTheDocument();
    expect(await guide.findByRole('link', { name: 'Open my collection' })).toHaveAttribute(
      'href',
      'https://github.com/alice/quizzes/tree/HEAD/quizzes',
    );
    expect(sent()).toContainEqual(['DELETE', '/store/e1']);
    expect(sent()).toContainEqual(['DELETE', '/quizzes/q1/publication']);
  });

  it('a quiz changed since it was published says so, and is sent again on demand', async () => {
    const { sent } = open({ place: { entryId: 'e1', changed: true } });
    expect(await screen.findByText(/has changed since it was published/)).toBeInTheDocument();
    expect(sent()).toEqual([]);
    await press('Update');
    await waitFor(() => expect(sent()).toEqual([['POST', '/store', { quizId: 'q1' }]]));
  });

  it('no community store, no home page: their switches are not there', async () => {
    appConfig.soloListing = false;
    configureCommunityStore(false);
    open();
    await publish();
    expect((await screen.findAllByRole('switch')).length).toBe(2);
  });

  it('a draft has no Publish button; one shared before can still be withdrawn from its settings', async () => {
    const { sent } = open({ of: quiz({ status: 'draft', shared: true }) });
    fireEvent.click(await screen.findByRole('button', { name: /^Sharing/ }));
    await press('Publish');
    expect(screen.getByRole('switch', { name: 'Local store' })).toBeDisabled();
    await flip('Other hosts here');
    await press('Done');
    await waitFor(() => expect(sent()).toEqual([['PUT', '/quizzes/q1', { shared: false }]]));
  });

  it('the settings hold the same choices as the window', async () => {
    const { sent } = open({ of: quiz({ domain: 'chemistry' }) });
    fireEvent.click(await screen.findByRole('button', { name: /^Sharing/ }));
    // A category this version does not know: the catch-all, and left as it is.
    expect(await screen.findByLabelText('Category')).toHaveValue('other');
    await press('Children');
    await waitFor(() => expect(sent()).toEqual([['PUT', '/quizzes/q1', { audience: 'children' }]]));
  });
});
