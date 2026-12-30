import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { runOf } from '@/lib/solo-run';
import { startSolo } from './game-client';
import { useSoloStart } from './use-solo-start';

const navigate = vi.fn();
let host = false;
vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<typeof import('@tanstack/react-router')>()),
  useNavigate: () => navigate,
}));
vi.mock('../auth/use-role', () => ({ useRole: () => ({ isHost: host }) }));
vi.mock('./game-client', () => ({ startSolo: vi.fn() }));
const started = vi.mocked(startSolo);

describe('useSoloStart', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    host = false;
  });

  it('goes from one quiz of a selection to the next, as many as there are', async () => {
    const quizzes = ['a', 'b', 'c'].map((id) => ({
      id,
      title: id,
      coverMediaId: null,
      language: 'en',
      questionCount: 1,
    }));
    // The same page, all along: its button must come back each time.
    const { result } = renderHook(() => useSoloStart());
    for (const [i, { id }] of quizzes.entries()) {
      started.mockResolvedValueOnce({ pin: `11111${i}` });
      const run = { selectionId: 's', name: 'Tour', quizzes, scores: Array(i).fill(100) };
      await act(() => result.current.start(id, { nickname: ' Zoé ', run }));
      expect(started).toHaveBeenLastCalledWith(id, { host: false, nickname: 'Zoé' }, 's');
      expect(navigate).toHaveBeenLastCalledWith({
        to: '/join/$pin',
        params: { pin: `11111${i}` },
      });
      expect(runOf(`11111${i}`)?.scores).toHaveLength(i);
      expect(result.current.starting).toBe(false);
    }
  });

  it('a host plays as themselves; a start refused says so, and may be tried again', async () => {
    host = true;
    started.mockRejectedValueOnce(new Error('Too many games'));
    const { result } = renderHook(() => useSoloStart());
    await act(() => result.current.start('a', { nickname: 'ignored' }));
    expect(started).toHaveBeenCalledWith('a', { host: true }, undefined);
    await waitFor(() => expect(result.current.error).toBe('Too many games'));
    expect(result.current.starting).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
  });
});
