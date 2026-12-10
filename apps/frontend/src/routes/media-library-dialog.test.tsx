import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import '../i18n';
import { mockApi } from '../test/harness';
import { MediaLibraryDialog } from './media-library-dialog';

const item = (id: string, name: string) => ({
  id,
  url: `/api/v1/media/${id}`,
  kind: 'audio',
  name,
  alt: null,
  credit: null,
  durationMs: 30000,
  peaks: [0.2, 0.5, 0.8],
  width: null,
  height: null,
  sizeBytes: 1,
  createdAt: '2026-01-01T00:00:00.000Z',
  usedIn: 1,
  inHistory: false,
});

function setup(onPick = vi.fn()) {
  mockApi([
    { method: 'GET', path: /\/media\/links/, body: [] },
    { method: 'GET', path: /\/media\?/, body: [item('a', 'Jingle'), item('b', 'Loop')] },
  ]);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MediaLibraryDialog open kind="audio" onPick={onPick} onClose={() => {}} />
    </QueryClientProvider>,
  );
  return onPick;
}

describe('the media library: hearing before picking', () => {
  it('plays one entry at a time', async () => {
    setup();
    fireEvent.click(await screen.findByRole('button', { name: 'Écouter Jingle' }));
    expect(screen.getByRole('button', { name: 'Arrêter' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Écouter Loop' }));
    // The first stopped as the second started: one stop button, Jingle can be heard again.
    expect(screen.getAllByRole('button', { name: 'Arrêter' })).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Écouter Jingle' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Arrêter' }));
    expect(screen.queryByRole('button', { name: 'Arrêter' })).toBeNull();
  });

  it('stops what plays on the page when it opens', () => {
    const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    const page = document.createElement('audio');
    document.body.appendChild(page);
    setup();
    expect(pause).toHaveBeenCalled();
    page.remove();
    pause.mockRestore();
  });

  it('picks the entry, its preview stopped', async () => {
    const onPick = setup();
    fireEvent.click(await screen.findByRole('button', { name: 'Écouter Jingle' }));
    fireEvent.click(screen.getByRole('button', { name: 'Utiliser Jingle' }));
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }));
    expect(screen.queryByRole('button', { name: 'Arrêter' })).toBeNull();
  });
});
