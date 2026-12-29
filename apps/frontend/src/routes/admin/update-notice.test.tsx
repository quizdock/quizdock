import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { appConfig } from '../../config';
import { mockApi } from '../../test/harness';
import { UpdateNotice } from './update-notice';

const status = (over: Record<string, unknown> = {}) => ({
  kind: 'result',
  result: {
    outcome: 'done',
    notes: [],
    data: {
      current: '0.12.0',
      check: 'on',
      updateAvailable: true,
      checkedAt: '2026-10-03T08:00:00Z',
      output: [],
      latest: {
        version: '0.13.0',
        publishedAt: '2026-10-02T18:09:17Z',
        url: 'https://github.com/quizdock/quizdock/releases/tag/v0.13.0',
        changes: ['feat(store): add optional community catalogue'],
        upgrading: ['**Migrations**: two new tables.'],
      },
      ...over,
    },
  },
});

function show(body: unknown) {
  mockApi([{ method: 'POST', path: '/admin/operations/version.check', body }]);
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <UpdateNotice />
      <p>page</p>
    </QueryClientProvider>,
  );
}

describe('UpdateNotice', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    appConfig.feedbackUrl = undefined;
  });

  it('says which version is out, what to read first and the command that installs it', async () => {
    show(status());
    expect(await screen.findByText('QuizDock 0.13.0 is available.')).toBeInTheDocument();
    expect(screen.getByText('./quizdock upgrade 0.13.0')).toBeInTheDocument();
    expect(screen.getByText('Migrations')).toBeInTheDocument();
    expect(screen.getByText('feat(store): add optional community catalogue')).toBeInTheDocument();
  });

  it('says whom the command is for, and links to the guide for the others', async () => {
    show(status());
    expect(await screen.findByText(/^With the quizdock script/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Installed another way?' })).toHaveAttribute(
      'href',
      'https://quizdock.github.io/docs/operator/upgrade/#installed-another-way',
    );
  });

  it('sends no one to QuizDock’s guide when the operator hides its links', async () => {
    appConfig.feedbackUrl = 'none';
    show(status());
    await screen.findByText('./quizdock upgrade 0.13.0');
    expect(screen.queryByRole('link', { name: 'Installed another way?' })).not.toBeInTheDocument();
  });

  it("shows the release's announcement as plain text, and nothing when it has none", async () => {
    show(status());
    await screen.findByText('QuizDock 0.13.0 is available.');
    expect(screen.queryByText(/redesigned/)).not.toBeInTheDocument();
  });

  it('shows the announcement the release carries', async () => {
    const base = status().result.data;
    show(status({ latest: { ...base.latest, announcement: 'The **editor** is redesigned.' } }));
    expect(await screen.findByText('The **editor** is redesigned.')).toBeInTheDocument();
  });

  it('hides a version until a newer one is out', async () => {
    show(status());
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Hide until the next version',
      }),
    );
    expect(screen.queryByText('QuizDock 0.13.0 is available.')).not.toBeInTheDocument();
    expect(localStorage.getItem('qd-admin-update-hidden')).toBe('0.13.0');
  });

  it('says nothing when the instance is up to date', async () => {
    show(status({ updateAvailable: false, current: '0.13.0' }));
    await screen.findByText('page');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
