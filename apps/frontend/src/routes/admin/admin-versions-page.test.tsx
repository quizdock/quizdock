import type { ReleaseNotes, VersionStatus } from '@quiz-dock/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { appConfig } from '../../config';
import { mockApi } from '../../test/harness';
import { shown } from '../../test/shown';
import { VersionsPage } from './admin-versions-page';

const release = (version: string, state: ReleaseNotes['state']): ReleaseNotes => ({
  version,
  publishedAt: '2026-10-02T18:09:17Z',
  url: `https://github.com/quizdock/quizdock/releases/tag/v${version}`,
  announcement: `In short, ${version}.`,
  notes: `## Highlights\n\n- **New in ${version}.** See [the guide](https://example.org/guide).`,
  state,
});
const LATEST = {
  version: '0.13.0',
  publishedAt: '2026-10-02T18:09:17Z',
  url: 'https://github.com/quizdock/quizdock/releases/tag/v0.13.0',
  announcement: 'The **editor** is redesigned.',
};
const answer = (data: unknown) => ({
  kind: 'result',
  result: { outcome: 'done', notes: [], data },
});

function show(
  status: Partial<VersionStatus> = {},
  history: unknown = {
    check: 'on',
    releases: [release('0.13.0', 'newer'), release('0.12.0', 'installed')],
  },
) {
  const operation = (id: string, data: unknown) => ({
    method: 'POST',
    path: `/admin/operations/${id}`,
    body: answer(data),
  });
  mockApi([
    operation('version.check', {
      current: '0.12.0',
      check: 'on',
      latest: LATEST,
      updateAvailable: true,
      securityUpdate: false,
      since: [
        { version: '0.12.1', security: [], fixes: [], upgrading: ['Set **a variable**.'] },
        {
          version: '0.13.0',
          security: [],
          fixes: [],
          upgrading: ['**Migrations**: two new tables.'],
        },
      ],
      checkedAt: '2026-10-03T08:00:00Z',
      output: [],
      ...status,
    }),
    operation('version.history', history),
    operation('restore-points.list', { state: 'on', keep: 2, points: [], disk: null }),
    operation('settings.list', { access: { scope: 'read' }, groups: [] }),
  ]);
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <VersionsPage />
    </QueryClientProvider>,
  );
}

describe('VersionsPage', () => {
  afterEach(() => {
    appConfig.feedbackUrl = undefined;
  });

  it('gives the update that waits: the command, and what to read before', async () => {
    show();
    expect(await screen.findByText('./quizdock upgrade 0.13.0')).toBeInTheDocument();
    // An upgrade over two releases reads the notes of both.
    expect(screen.getByText('a variable')).toBeInTheDocument();
    expect(screen.getByText('Migrations')).toBeInTheDocument();
    expect(screen.getByText('The **editor** is redesigned.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: shown('admin:update.otherWays') })).toHaveAttribute(
      'href',
      'https://quizdock.github.io/docs/operator/upgrade/#installed-another-way',
    );
  });

  it('sends no one to QuizDock’s guide when the operator hides its links', async () => {
    appConfig.feedbackUrl = 'none';
    show();
    await screen.findByText('./quizdock upgrade 0.13.0');
    expect(
      screen.queryByRole('link', { name: shown('admin:update.otherWays') }),
    ).not.toBeInTheDocument();
  });

  it('says the version installed is the latest, with nothing to install', async () => {
    show({ updateAvailable: false, current: '0.13.0' });
    expect(await screen.findByText(shown('admin:health.version.upToDate'))).toBeInTheDocument();
    expect(screen.queryByText('./quizdock upgrade 0.13.0')).not.toBeInTheDocument();
  });

  it('lists the notes of every release, the installed one marked and open', async () => {
    show();
    const lead = await screen.findByText('New in 0.12.0.');
    const installed = lead.closest('details')!;
    expect(installed.open).toBe(true);
    expect(within(installed).getByText(shown('admin:versions.installed'))).toBeInTheDocument();
    expect(within(installed).getByRole('heading', { name: 'Highlights' })).toBeInTheDocument();
    expect(within(installed).getByRole('link', { name: 'the guide' })).toHaveAttribute(
      'target',
      '_blank',
    );
    // What the server has yet to take is open too.
    expect(screen.getByText('New in 0.13.0.').closest('details')!.open).toBe(true);
  });

  it('shows the recent ones first, the installed one among them, then the others', async () => {
    const releases = Array.from({ length: 10 }, (_, i) =>
      release(`0.${20 - i}.0`, i < 6 ? 'newer' : i === 6 ? 'installed' : 'older'),
    );
    show({}, { check: 'on', releases });
    expect(await screen.findByText('New in 0.14.0.')).toBeInTheDocument();
    expect(screen.queryByText('New in 0.13.0.')).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: shown('admin:versions.older', { count: 3 }) }),
    );
    expect(screen.getByText('New in 0.11.0.')).toBeInTheDocument();
  });

  it('leads to GitHub when the notes are not read here', async () => {
    show(
      { check: 'off', latest: null, updateAvailable: false, checkedAt: null },
      { check: 'off', releases: [] },
    );
    expect(await screen.findByText(shown('admin:health.version.off'))).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: shown('admin:update.github') })).toHaveAttribute(
      'href',
      'https://github.com/quizdock/quizdock/releases',
    );
  });
});
