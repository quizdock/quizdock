import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mockApi } from '../../test/harness';
import { shown } from '../../test/shown';
import { useReadOperation } from './admin-api';
import { SecurityNotice } from './update-notice';

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-router')>()),
  Link: ({ children, to }: { children: React.ReactNode; to: string }) => (
    <a href={to}>{children}</a>
  ),
}));

const status = (over: Record<string, unknown> = {}) => ({
  kind: 'result',
  result: {
    outcome: 'done',
    notes: [],
    data: {
      current: '0.12.0',
      check: 'on',
      updateAvailable: true,
      securityUpdate: false,
      checkedAt: '2026-10-03T08:00:00Z',
      output: [],
      latest: {
        version: '0.13.0',
        publishedAt: '2026-10-02T18:09:17Z',
        url: 'https://github.com/quizdock/quizdock/releases/tag/v0.13.0',
        upgrading: ['**Migrations**: two new tables.'],
      },
      ...over,
    },
  },
});

/** Shows once the notice has its answer, whatever it makes of it. */
function Checked() {
  const answer = useReadOperation('version.check').data?.data;
  return answer ? <p>checked on {answer.current}</p> : null;
}

function show(body: unknown) {
  mockApi([{ method: 'POST', path: '/admin/operations/version.check', body }]);
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <SecurityNotice />
      <Checked />
    </QueryClientProvider>,
  );
}

describe('SecurityNotice', () => {
  beforeEach(() => localStorage.clear());

  it('warns of a security fix, and leads to the page that tells how', async () => {
    show(status({ securityUpdate: true }));
    expect(
      await screen.findByText(shown('admin:update.security', { version: '0.13.0' })),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See the update' })).toHaveAttribute(
      'href',
      '/admin/versions',
    );
  });

  it('leaves any other update to the Versions page', async () => {
    show(status());
    await screen.findByText('checked on 0.12.0');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('hides a version until a newer one is out', async () => {
    show(status({ securityUpdate: true }));
    fireEvent.click(await screen.findByRole('button', { name: 'Hide until the next version' }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(localStorage.getItem('qd-admin-update-hidden')).toBe('0.13.0');
  });
});
