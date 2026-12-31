import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mockApi } from '../../test/harness';
import i18n from '../../i18n';
import { useReadOperation } from './admin-api';
import { SecurityNotice, updateMessage } from './update-notice';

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
      since: [
        { version: '0.12.1', security: ['A leak.'], fixes: ['A crash.'], upgrading: [] },
        { version: '0.13.0', security: [], fixes: ['A typo.'], upgrading: [] },
      ],
      checkedAt: '2026-10-03T08:00:00Z',
      output: [],
      latest: {
        version: '0.13.0',
        publishedAt: '2026-10-02T18:09:17Z',
        url: 'https://github.com/quizdock/quizdock/releases/tag/v0.13.0',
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
    expect(await screen.findByText(/^QuizDock 0.13.0 is available/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See the update' })).toHaveAttribute(
      'href',
      '/admin/versions',
    );
  });

  it('says in a line how far behind the server is, and how many fixes that adds up to', async () => {
    show(status({ securityUpdate: true }));
    expect(
      await screen.findByText(
        'QuizDock 0.13.0 is available, with a security fix · 2 versions behind · 3 fixes',
      ),
    ).toBeInTheDocument();
  });

  it('counts no fix when the notes list none', () => {
    const since = [{ version: '0.13.0', security: [], fixes: [], upgrading: [] }];
    const { latest } = status().result.data;
    expect(updateMessage({ latest, since }, i18n.getFixedT('en', 'admin'))).toBe(
      'QuizDock 0.13.0 is available, with a security fix · 1 version behind',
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
