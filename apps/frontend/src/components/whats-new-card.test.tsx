import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { mockApi } from '../test/harness';
import { WhatsNewCard } from './whats-new-card';

const NEWS = {
  version: '0.21.0',
  publishedAt: '2026-12-15T10:36:29Z',
  url: 'https://github.com/quizdock/quizdock/releases/tag/v0.21.0',
  announcement: 'Czech joins the languages.',
  highlights: [
    { lead: 'Czech.', text: 'The interface is available in Czech.' },
    { lead: '', text: 'A line without a lead.' },
  ],
};

function show(news: unknown, prefs: Record<string, unknown> = {}) {
  const fetchFn = mockApi([
    { path: '/me/whats-new', body: { news } },
    { path: '/me/preferences', body: prefs },
    { method: 'PATCH', path: '/me/preferences', body: { ...prefs, whatsNewSeen: '0.21.0' } },
  ]);
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <WhatsNewCard />
      <p>page</p>
    </QueryClientProvider>,
  );
  return fetchFn;
}

describe('WhatsNewCard', () => {
  it("shows the release's announcement and highlights, each lead apart", async () => {
    show(NEWS);
    expect(await screen.findByText('Czech joins the languages.')).toBeInTheDocument();
    expect(screen.getByText('Czech.')).toBeInTheDocument();
    expect(screen.getByText(/The interface is available in Czech/)).toBeInTheDocument();
    expect(screen.getByText('A line without a lead.')).toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveAttribute('href', NEWS.url);
  });

  it('closes for good: the version goes to the account', async () => {
    const fetchFn = show(NEWS);
    await screen.findByText('Czech joins the languages.');
    fireEvent.click(screen.getByRole('button'));
    expect(screen.queryByText('Czech joins the languages.')).not.toBeInTheDocument();
    await waitFor(() =>
      expect(fetchFn).toHaveBeenCalledWith(
        expect.stringContaining('/me/preferences'),
        expect.objectContaining({ method: 'PATCH', body: '{"whatsNewSeen":"0.21.0"}' }),
      ),
    );
  });

  it('stays closed once the account has seen that version', async () => {
    show(NEWS, { whatsNewSeen: '0.21.0' });
    await screen.findByText('page');
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText('Czech joins the languages.')).not.toBeInTheDocument();
  });

  it('shows nothing when the server has no news for this account', async () => {
    show(null);
    await screen.findByText('page');
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
