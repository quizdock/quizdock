import type { RestorePoint, RestorePointsStatus } from '@quiz-dock/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { mockApi } from '../../test/harness';
import { shown, shownLike } from '../../test/shown';
import { GoBack, RestorePointsCard } from './restore-points';

const point = (over: Partial<RestorePoint> = {}): RestorePoint => ({
  name: '20261215-104212-0.20.1',
  release: '0.20.1',
  tag: '0.20.1',
  takenAt: '2026-12-15T09:42:12Z',
  bytes: 24_000_000,
  ownBytes: 3_000_000,
  since: { quizzesChanged: 3, quizzesCreated: 1, sessions: 4, accounts: 2, media: 7 },
  ...over,
});
const OLD = point({
  name: '20261120-091503-0.19.0',
  release: '0.19.0',
  tag: '0.19.0',
  takenAt: '2026-11-20T09:15:03Z',
});

const status = (over: Partial<RestorePointsStatus> = {}): RestorePointsStatus => ({
  state: 'on',
  keep: 2,
  points: [point(), OLD],
  disk: { freeBytes: 40_000_000_000, totalBytes: 100_000_000_000 },
  ...over,
});

function show(node: ReactNode) {
  return render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      {node}
    </QueryClientProvider>,
  );
}

const confirm = (summary: string) => ({
  kind: 'confirm',
  token: 'tok',
  summary,
});
const done = (data: unknown = null) => ({
  kind: 'result',
  result: { outcome: 'done', notes: [], data },
});

describe('GoBack', () => {
  it('says the one-container image keeps none', () => {
    show(<GoBack status={status({ state: 'standalone', points: [] })} />);
    expect(screen.getByText(shown('admin:restore.standalone'))).toBeInTheDocument();
  });

  it('says how to keep some when none are kept', () => {
    show(<GoBack status={status({ state: 'off', keep: 0, points: [] })} />);
    expect(screen.getByText(/QUIZDOCK_RESTORE_POINTS=2/)).toBeInTheDocument();
  });

  it('waits for the next upgrade when on and none yet', () => {
    show(<GoBack status={status({ points: [] })} />);
    expect(screen.getByText(shown('admin:restore.noneYet'))).toBeInTheDocument();
  });

  it('gives, for the release picked, what is lost and the command', () => {
    show(<GoBack status={status()} />);
    expect(
      screen.getByText(shown('admin:restore.reach', { releases: '0.20.1, 0.19.0', count: 2 })),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(shown('admin:restore.release')), {
      target: { value: '1' },
    });
    fireEvent.click(screen.getByRole('button', { name: shownLike('admin:restore.how') }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('./quizdock rollback 0.19.0')).toBeInTheDocument();
    expect(
      within(dialog).getByText(shown('admin:restore.since.quizzes', { count: 3, created: 1 })),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(shown('admin:restore.since.sessions', { count: 4 })),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(shown('admin:restore.since.accounts', { count: 2 })),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(shown('admin:restore.since.media', { count: 7 })),
    ).toBeInTheDocument();
  });

  it('goes back by the image tag, which may differ from the release', () => {
    show(<GoBack status={status({ points: [point({ tag: '0.20' })] })} />);
    fireEvent.click(screen.getByRole('button', { name: shownLike('admin:restore.how') }));
    expect(screen.getByText('./quizdock rollback 0.20')).toBeInTheDocument();
  });
});

describe('RestorePointsCard', () => {
  it('shows nothing in the one-container image, nor when off with none', () => {
    const { container, rerender } = show(
      <RestorePointsCard status={status({ state: 'standalone', points: [] })} writable />,
    );
    expect(container).toBeEmptyDOMElement();
    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <RestorePointsCard status={status({ state: 'off', keep: 0, points: [] })} writable />
      </QueryClientProvider>,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('still lists the points on disk once off', () => {
    show(<RestorePointsCard status={status({ state: 'off', keep: 0 })} writable />);
    expect(screen.getAllByRole('row')).toHaveLength(3);
  });

  it('lists each point with its size, what it frees, and the disk', () => {
    show(<RestorePointsCard status={status()} writable />);
    const rows = screen.getAllByRole('row').slice(1);
    expect(within(rows[0]).getByText('0.20.1')).toBeInTheDocument();
    expect(within(rows[0]).getByText(/^24\sMB$/)).toBeInTheDocument();
    expect(within(rows[0]).getByText(/^3\sMB$/)).toBeInTheDocument();
    expect(
      screen.getByRole('img', {
        name: shownLike('admin:restore.diskLabel', {
          used: '6 MB',
          free: '40 GB',
          total: '100 GB',
        }),
      }),
    ).toBeInTheDocument();
  });

  it('changes nothing in read scope, and says why', () => {
    show(<RestorePointsCard status={status()} writable={false} />);
    for (const name of ['download', 'delete', 'upload']) {
      for (const b of screen.getAllByRole('button', { name: shownLike(`admin:restore.${name}`) }))
        expect(b).toBeDisabled();
    }
    expect(screen.getByText(/ADMIN_WEB_SCOPE=read/)).toBeInTheDocument();
  });

  it('confirms a delete with what it frees, the only way back said so', async () => {
    const api = mockApi([
      { method: 'POST', path: '/admin/operations/restore-points.delete', body: confirm('x') },
    ]);
    show(<RestorePointsCard status={status()} writable />);
    fireEvent.click(screen.getAllByRole('button', { name: shownLike('admin:restore.delete') })[1]);
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText(shownLike('admin:restore.deleteOnly', { release: '0.19.0' })),
    ).toBeInTheDocument();
    const [, init] = api.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toMatchObject({ params: { name: OLD.name } });
  });

  it('says another point still goes back to the release when one does', async () => {
    mockApi([
      { method: 'POST', path: '/admin/operations/restore-points.delete', body: confirm('x') },
    ]);
    const twin = point({ name: '20261216-080000-0.20.1', takenAt: '2026-12-16T08:00:00Z' });
    show(<RestorePointsCard status={status({ points: [twin, point()] })} writable />);
    fireEvent.click(screen.getAllByRole('button', { name: shownLike('admin:restore.delete') })[1]);
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText(shownLike('admin:restore.deleteOne', { release: '0.20.1' })),
    ).toBeInTheDocument();
  });

  it('downloads through the ticket the operation gives, as a plain link', async () => {
    mockApi([
      {
        method: 'POST',
        path: '/admin/operations/restore-points.download',
        body: done({ ticket: 'T'.repeat(32), expiresInS: 60 }),
      },
    ]);
    const clicked: string[] = [];
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
      clicked.push(this.getAttribute('href') ?? '');
    };
    try {
      show(<RestorePointsCard status={status()} writable />);
      fireEvent.click(
        screen.getAllByRole('button', { name: shownLike('admin:restore.download') })[0],
      );
      const dialog = screen.getByRole('dialog');
      expect(within(dialog).getByText(shown('admin:restore.sensitiveWhat'))).toBeInTheDocument();
      fireEvent.click(
        within(dialog).getByRole('button', { name: shownLike('admin:restore.download') }),
      );
      await waitFor(() =>
        expect(clicked).toEqual([`/api/v1/admin/restore-points/download/${'T'.repeat(32)}`]),
      );
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    } finally {
      HTMLAnchorElement.prototype.click = click;
    }
  });

  it('says why an upload is refused, in the dialog', async () => {
    mockApi([
      {
        method: 'POST',
        path: '/admin/operations/restore-points.upload/file',
        status: 422,
        body: {
          kind: 'refused',
          code: 'invalid_params',
          message: 'restore_points.not_ours',
          domain: { code: 'restore_points.not_ours', status: 422 },
        },
      },
    ]);
    show(<RestorePointsCard status={status()} writable />);
    fireEvent.click(screen.getByRole('button', { name: shownLike('admin:restore.upload') }));
    const dialog = screen.getByRole('dialog');
    expect(
      within(dialog).getByText(shownLike('admin:restore.uploadRoom', { free: '40 GB' })),
    ).toBeInTheDocument();
    const input = dialog.querySelector('input[type=file]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(['x'], 'p.zip')] } });
    expect(await within(dialog).findByRole('alert')).toBeInTheDocument();
  });
});
