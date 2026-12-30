import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, within, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { mockApi } from '../test/harness';
import { shown } from '../test/shown';
import { AdminMediaPage } from './admin-media-page';

const me = (roles: string[]) => ({
  method: 'GET',
  path: /\/me$/,
  body: { id: 'u1', displayName: 'Ada', roles, locale: 'fr' },
});

const overview = {
  method: 'GET',
  path: '/admin/media/overview',
  body: {
    files: 3,
    bytes: 12_400_000,
    byKind: [
      { kind: 'image', files: 2, bytes: 2_400_000 },
      { kind: 'video', files: 1, bytes: 10_000_000 },
    ],
    byOwner: [{ ownerId: 'u2', displayName: 'Billy', files: 3, bytes: 12_400_000 }],
    legacy: { files: 1, bytes: 400_000, mimes: ['image/png'] },
    cleanup: {
      orphans: { count: 2, bytes: 800_000, waiting: 1 },
      strayFiles: { count: 0, bytes: 0 },
      guard: 'database_older',
      lastRun: null,
      auto: false,
    },
  },
};

const files = {
  method: 'GET',
  path: /\/admin\/media\/files\?/,
  body: {
    total: 1,
    items: [
      {
        id: 'm1',
        url: '/api/v1/media/m1',
        kind: 'image',
        mime: 'image/webp',
        name: 'night-market.webp',
        sizeBytes: 2_400_000,
        owners: ['Billy', 'Alice'],
        mediaCount: 2,
        quizCount: 2,
        inHistory: true,
        legacy: false,
        width: 1920,
        height: 1080,
        inCatalog: false,
        instanceId: null,
        instanceCredit: null,
        durationMs: null,
        peaks: [],
        createdAt: '2026-09-24T10:00:00.000Z',
      },
    ],
  },
};

function renderPage() {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <AdminMediaPage />
    </QueryClientProvider>,
  );
}

describe('AdminMediaPage', () => {
  // The filters last as long as the tab.
  afterEach(() => sessionStorage.clear());

  it("shows the volume, the clean-up and what holds it back, and the instance's files", async () => {
    mockApi([me(['admin']), overview, files]);
    renderPage();
    expect(await screen.findByText(/3 files/)).toBeInTheDocument();
    // The matcher folds the narrow no-break space French puts before a unit.
    expect(screen.getByText(/Billy 12 MB/)).toBeInTheDocument();
    expect(screen.getByText(/1 file in an older format \(PNG\)/)).toBeInTheDocument();
    expect(screen.getByText(/older than the media volume/)).toBeInTheDocument();
    expect(await screen.findByText('night-market.webp')).toBeInTheDocument();
    expect(screen.getByText(/Billy, Alice/)).toBeInTheDocument();
    expect(screen.getByText('in 2 quizzes')).toBeInTheDocument();
  });

  it('lists what a clean-up deletes by kind, every row ticked; what is unticked stays', async () => {
    const fetchMock = mockApi([
      me(['admin']),
      overview,
      files,
      {
        method: 'GET',
        path: '/admin/media/cleanup',
        body: {
          media: [
            {
              id: 'm2',
              url: '/api/v1/media/m2',
              kind: 'image',
              mime: 'image/webp',
              name: 'cream-tea.webp',
              sizeBytes: 151_000,
              owner: 'host',
              createdAt: '2026-12-07T10:00:00.000Z',
              file: 'b2',
              shared: false,
              durationMs: null,
              peaks: [],
            },
            {
              id: 'm3',
              url: '/api/v1/media/m3',
              kind: 'audio',
              mime: 'audio/mp4',
              name: 'piano.m4a',
              sizeBytes: 1_100_000,
              owner: 'host',
              createdAt: '2026-12-09T10:00:00.000Z',
              file: 'b3',
              shared: false,
              durationMs: 30_000,
              peaks: [],
            },
          ],
          files: { count: 1, bytes: 100_000 },
          guard: null,
        },
      },
      {
        method: 'POST',
        path: '/admin/media/cleanup',
        body: {
          ran: true,
          result: { adopted: 0, media: 1, blobs: 0, files: 1, names: ['piano.m4a'] },
        },
      },
    ]);
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Review and clean up…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Media nothing uses' });
    expect(await within(dialog).findByText('cream-tea.webp')).toBeInTheDocument();
    expect(within(dialog).getByText('Images')).toBeInTheDocument();
    expect(within(dialog).getByText('Audio')).toBeInTheDocument();
    expect(within(dialog).getByText('Files on disk with no media')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'Delete cream-tea.webp' }));
    fireEvent.click(within(dialog).getByRole('button', { name: /^Delete 2 items · frees/ }));
    await waitFor(() => {
      const post = fetchMock.mock.calls.find(
        ([url, opts]) =>
          String(url).includes('/admin/media/cleanup') &&
          (opts as RequestInit | undefined)?.method === 'POST',
      );
      expect(JSON.parse(String((post?.[1] as RequestInit).body))).toEqual({
        media: ['m3'],
        files: true,
      });
    });
    expect(await screen.findByText('Deleted: 1 media, 1 files on disk.')).toBeInTheDocument();
  });

  it('automatic clean-up is off; turning it on goes through the warning', async () => {
    const fetchMock = mockApi([
      me(['admin']),
      overview,
      files,
      { method: 'PUT', path: '/admin/media/auto-cleanup', status: 204 },
    ]);
    renderPage();
    const toggle = await screen.findByRole('switch', { name: 'Automatic clean-up' });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(toggle);
    const dialog = await screen.findByRole('dialog', { name: 'Clean up without asking?' });
    expect(within(dialog).getByText(/Deleted for good/)).toBeInTheDocument();
    const put = () =>
      fetchMock.mock.calls.find(([url]) => String(url).includes('/admin/media/auto-cleanup'));
    expect(put()).toBeUndefined();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Turn on' }));
    await waitFor(() =>
      expect(JSON.parse(String((put()?.[1] as RequestInit).body))).toEqual({ on: true }),
    );
  });

  it('lists what deleting a file breaks before deleting it', async () => {
    const fetchMock = mockApi([
      me(['admin']),
      overview,
      files,
      {
        method: 'GET',
        path: '/admin/media/files/m1/usages',
        body: {
          quizzes: [{ id: 'q1', title: 'Discover Taiwan', owner: 'Billy' }],
          archivedSessions: 3,
          playing: false,
        },
      },
      { method: 'DELETE', path: '/admin/media/files/m1', status: 204 },
    ]);
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: /^night-market\.webp/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete night-market.webp' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete this file?' });
    expect(await within(dialog).findByText('“Discover Taiwan” (Billy)')).toBeInTheDocument();
    expect(within(dialog).getByText('3 archived sessions')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([url, opts]) =>
            String(url).includes('/admin/media/files/m1') &&
            (opts as RequestInit | undefined)?.method === 'DELETE',
        ),
      ).toBe(true),
    );
  });

  it('a file a room is playing cannot be deleted: the button is greyed, the reason said', async () => {
    mockApi([
      me(['admin']),
      overview,
      files,
      {
        method: 'GET',
        path: '/admin/media/files/m1/usages',
        body: { quizzes: [], archivedSessions: 0, playing: true },
      },
    ]);
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: /^night-market\.webp/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete night-market.webp' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete this file?' });
    // The reason first: the button is greyed too while it is not known yet.
    expect(
      await within(dialog).findByText(shown('dashboard:mediaAdmin.delete.playing')),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Delete' })).toBeDisabled();
  });

  it('shows sizes, puts a file among the global media, and edits a global media credit (#62)', async () => {
    const globalFile = {
      ...files.body.items[0],
      id: 'i1',
      name: 'logo.webp',
      owners: [],
      inCatalog: true,
      instanceId: 'i1',
      instanceCredit: 'In-house',
    };
    const fetchMock = mockApi([
      me(['admin']),
      overview,
      {
        method: 'GET',
        path: /\/admin\/media\/files\?.*ownerId=global/,
        body: { total: 1, items: [globalFile] },
      },
      files,
      {
        method: 'POST',
        path: '/admin/media/files/m1/instance',
        status: 201,
        body: { mediaId: 'i2', url: '', kind: 'image' },
      },
      {
        method: 'PUT',
        path: '/admin/media/instance/i1',
        body: { id: 'i1', alt: null, credit: 'CC0', durationMs: null },
      },
    ]);
    renderPage();
    expect(await screen.findByText(/1920 × 1080/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^night-market\.webp/ }));
    fireEvent.click(
      await screen.findByRole('button', { name: 'Add night-market.webp to the global media' }),
    );
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([url, opts]) =>
            String(url).includes('/admin/media/files/m1/instance') &&
            (opts as RequestInit | undefined)?.method === 'POST',
        ),
      ).toBe(true),
    );

    // The Global view: owned by "Global", its credit editable, no alt text.
    fireEvent.click(screen.getByRole('button', { name: 'Global', pressed: false }));
    expect(await screen.findByText('logo.webp')).toBeInTheDocument();
    expect(screen.getByText(/· Global$/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Alternative text')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^logo\.webp/ }));
    const credit = screen.getByLabelText('Credit');
    expect(credit).toHaveValue('In-house');
    fireEvent.change(credit, { target: { value: 'CC0' } });
    fireEvent.blur(credit);
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([url, opts]) =>
            String(url).includes('/admin/media/instance/i1') &&
            (opts as RequestInit | undefined)?.method === 'PUT' &&
            String((opts as RequestInit | undefined)?.body).includes('CC0'),
        ),
      ).toBe(true),
    );
    expect(screen.getByRole('button', { name: 'Withdraw' })).toBeInTheDocument();
  });

  it('deletes the files ticked at once, leaving out one a room plays', async () => {
    const m2 = { ...files.body.items[0], id: 'm2', name: 'anthem.mp3', kind: 'audio' };
    const fetchMock = mockApi([
      me(['admin']),
      overview,
      { ...files, body: { total: 2, items: [files.body.items[0], m2] } },
      {
        method: 'GET',
        path: '/admin/media/files/m1/usages',
        body: {
          quizzes: [{ id: 'q1', title: 'Discover Taiwan', owner: 'Billy' }],
          archivedSessions: 0,
          playing: false,
        },
      },
      {
        method: 'GET',
        path: '/admin/media/files/m2/usages',
        body: { quizzes: [], archivedSessions: 0, playing: true },
      },
      { method: 'DELETE', path: '/admin/media/files/m1', status: 204 },
    ]);
    renderPage();
    await screen.findByText('anthem.mp3');
    fireEvent.click(screen.getByLabelText('Select all'));
    expect(screen.getByText('2 selected')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete 1 file?' });
    expect(await within(dialog).findByText(/anthem\.mp3/)).toBeInTheDocument();
    expect(within(dialog).getByText('“Discover Taiwan” (Billy)')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([url, opts]) =>
            String(url).endsWith('/admin/media/files/m1') &&
            (opts as RequestInit | undefined)?.method === 'DELETE',
        ),
      ).toBe(true),
    );
    expect(
      fetchMock.mock.calls.some(
        ([url, opts]) =>
          String(url).endsWith('/admin/media/files/m2') &&
          (opts as RequestInit | undefined)?.method === 'DELETE',
      ),
    ).toBe(false);
  });

  it('the global media take files dropped on their zone, and say which ones they refuse', async () => {
    mockApi([
      me(['admin']),
      overview,
      {
        method: 'GET',
        path: /\/admin\/media\/files\?.*ownerId=global/,
        body: { total: 0, items: [] },
      },
      files,
    ]);
    renderPage();
    await screen.findByText(/1920 × 1080/);
    fireEvent.click(screen.getByRole('button', { name: 'Global', pressed: false }));
    const zone = (await screen.findByText(/Drop images/)).parentElement!;
    expect(screen.getByLabelText('Choose files')).toHaveAttribute('multiple');
    const notes = new File(['x'], 'notes.txt', { type: 'text/plain' });
    fireEvent.drop(zone, { dataTransfer: { files: [notes] } });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'notes.txt — Not an image, a video or an audio file.',
    );
  });

  it('switches between a list and a grid', async () => {
    mockApi([me(['admin']), overview, files]);
    renderPage();
    expect(await screen.findByText('night-market.webp')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Grid' }));
    expect(screen.getByRole('button', { name: 'Grid' })).toHaveAttribute('aria-pressed', 'true');
    expect(document.querySelector('ul.grid')).not.toBeNull();
  });

  it('shows the file chosen beside the list: in full, what it is, where it is used', async () => {
    const song = {
      ...files.body.items[0],
      id: 'm2',
      url: '/api/v1/media/m2',
      kind: 'audio',
      mime: 'audio/mp4',
      name: 'jingle.m4a',
      width: null,
      height: null,
      durationMs: 83_000,
      peaks: new Array(200).fill(0.5),
    };
    mockApi([
      me(['admin']),
      overview,
      { ...files, body: { total: 2, items: [files.body.items[0], song] } },
      {
        method: 'GET',
        path: '/admin/media/files/m1/usages',
        body: {
          quizzes: [{ id: 'q1', title: 'Discover Taiwan', owner: 'Billy' }],
          archivedSessions: 0,
          playing: false,
        },
      },
      {
        method: 'GET',
        path: '/admin/media/files/m2/usages',
        body: { quizzes: [], archivedSessions: 0, playing: false },
      },
    ]);
    renderPage();
    const row = await screen.findByRole('button', { name: /^night-market\.webp/ });
    fireEvent.click(row);
    expect(row).toHaveAttribute('aria-pressed', 'true');
    // Beside the list on a wide screen (a bottom sheet on a phone).
    const panel = await screen.findByRole('complementary', { name: 'night-market.webp' });
    expect(panel).toHaveTextContent('1920 × 1080');
    expect(panel).toHaveTextContent('Billy, Alice');
    expect(panel.querySelector('img')).toHaveAttribute('src', '/api/v1/media/m1');
    // Where it is used, before any deletion is asked for.
    expect(await within(panel).findByText('“Discover Taiwan” (Billy)')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^jingle\.m4a/ }));
    const shown = await screen.findByRole('complementary', { name: 'jingle.m4a' });
    expect(shown).toHaveTextContent('1:23');
    // The sound plays over its waveform.
    expect(shown.querySelector('audio')).toHaveAttribute('src', '/api/v1/media/m2');
    expect(await within(shown).findByText('Nothing uses it.')).toBeInTheDocument();
  });

  it('says so when the media cannot be read, instead of loading forever (audit E5)', async () => {
    mockApi([
      me(['admin']),
      { ...overview, status: 500, body: {} },
      { ...files, status: 500, body: {} },
    ]);
    renderPage();
    await waitFor(() => expect(screen.getAllByText('An error occurred.')).toHaveLength(2));
  });
});
