import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { configureCommunityStore } from '../config';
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
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => {
    localStorage.clear();
    configureCommunityStore(false);
    vi.unstubAllGlobals();
  });

  const open = async (quizzes: object[], over: object = {}, path = '/selections/s1') => {
    const api = mockApi([
      { path: '/selections/s1/publication', body: { publishedAt: null, quizzes } },
      { method: 'POST', path: '/selections/s1/publication/export', body: {} },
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
    fireEvent.click(await screen.findByRole('button', { name: 'Publish to the store' }));
    const window = within(await screen.findByRole('dialog'));
    if (quizzes.length > 0) await window.findByRole('list', { name: 'Its quizzes' });
    const form = () =>
      Object.fromEntries(
        (api.mock.calls.find(([url]) => url.endsWith('/export'))?.[1].body as FormData).entries(),
      );
    return { window, form, api };
  };
  const row = (window: ReturnType<typeof within>, title: string) =>
    within(window.getByText(title).closest('li')!);
  const publish = (window: ReturnType<typeof within>) =>
    window.getAllByRole('button', { name: 'Publish' }).at(-1)!;

  it('makes its file once each quiz is in a store, then says where to deposit it', async () => {
    const { window, form } = await open([ports, rivers]);
    expect(row(window, 'Ports').getByText('Your quiz, published')).toBeInTheDocument();
    expect(row(window, 'Rivers').getByText('From the store')).toBeInTheDocument();
    expect(window.getByRole('status')).toHaveTextContent('All set');
    fireEvent.click(publish(window));
    expect(
      await screen.findByRole('heading', { name: 'Add your selection to your collection' }),
    ).toBeInTheDocument();
    expect(form()).toEqual({ language: 'en' });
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

  it('waits for the quizzes no store knows, each with what is left to do', async () => {
    const { window } = await open([rivers, quiz('q3', 'New'), quiz('q4', 'Bob’s', { own: false })]);
    expect(window.getByRole('status')).toHaveTextContent('2 quizzes still to settle');
    expect(publish(window)).toBeDisabled();
    expect(row(window, 'New').getByRole('button', { name: 'Publish' })).toBeEnabled();
    expect(row(window, 'Bob’s').getByText(/theirs to publish, or take it out/)).toBeInTheDocument();
    expect(row(window, 'Bob’s').queryByRole('button')).toBeNull();
  });

  it('asks which version of a quiz changed here', async () => {
    const { window, form } = await open([quiz('q2', 'Rivers', { ...rivers, changed: true })]);
    expect(publish(window)).toBeDisabled();
    const version = window.getByRole('combobox', { name: 'Rivers' });
    // Theirs is another quiz: to be published first.
    fireEvent.change(version, { target: { value: 'own' } });
    expect(row(window, 'Rivers').getByRole('button', { name: 'Publish' })).toBeInTheDocument();
    expect(window.getByRole('status')).toHaveTextContent('1 quiz still to settle');
    fireEvent.change(version, { target: { value: 'store' } });
    fireEvent.click(publish(window));
    await screen.findByRole('heading', { name: 'Add your selection to your collection' });
    expect(form()).toEqual({ language: 'en', fromStore: 'q2' });
    expect(screen.queryByText('Your own quizzes must be there too.')).toBeNull();
  });

  it('one changed and published is one’s own, unless the store’s is asked for', async () => {
    const mine = quiz('q2', 'Rivers', { ...rivers, changed: true, slug: 'my-rivers' });
    const { window, form } = await open([mine]);
    expect(window.getByRole('combobox', { name: 'Rivers' })).toHaveValue('own');
    fireEvent.click(publish(window));
    await screen.findByRole('heading', { name: 'Add your selection to your collection' });
    expect(form()).toEqual({ language: 'en' });
  });

  it('sends its own picture along, which may be taken away; from the list too', async () => {
    const { window, form, api } = await open([ports], { coverMediaId: 'm1' }, '/selections');
    fireEvent.click(window.getByRole('button', { name: 'Remove media' }));
    await waitFor(() =>
      expect(
        api.mock.calls
          .filter(([, o]) => o?.method === 'PUT')
          .map(([, o]) => JSON.parse(String(o!.body))),
      ).toEqual([{ coverMediaId: null }]),
    );
    fireEvent.click(publish(window));
    await screen.findByRole('heading', { name: 'Add your selection to your collection' });
    expect(form().preview).toBeInstanceOf(Blob);
  });

  it('is not offered where the server reads no community store, nor for an empty one', async () => {
    const { window } = await open([]);
    expect(await window.findByText('Put a quiz in it first.')).toBeInTheDocument();
    expect(publish(window)).toBeDisabled();
    fireEvent.click(window.getByRole('button', { name: 'Cancel' }));
    configureCommunityStore(false);
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    expect(screen.queryByRole('button', { name: 'Publish to the store' })).toBeNull();
  });
});
