import { screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { mockApi, renderApp } from '../test/harness';

const quiz = (over: Record<string, unknown>) => ({
  id: 'q1',
  ownerId: 'o',
  title: 'Ports',
  description: null,
  coverMediaId: null,
  status: 'ready',
  language: 'en',
  questionCount: 2,
  license: null,
  tags: [],
  editable: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  archivedAt: null,
  ...over,
});

describe('Playing a quiz alone, from the list', () => {
  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  const theirs = { editable: false, ownerName: 'Bea' };
  const offered = async (over: Record<string, unknown>, roles = ['host']) => {
    localStorage.setItem('live.localUser', 'Marc');
    sessionStorage.setItem('quizdock.quizzes.filter.owner', JSON.stringify(''));
    const me = { id: 'm', displayName: 'M', roles };
    mockApi([
      { method: 'GET', path: '/quizzes', body: [quiz(over)] },
      { method: 'GET', path: '/me', body: me },
    ]);
    const { unmount } = renderApp('/quizzes');
    await screen.findByText('Ports', {}, { timeout: 5000 });
    if (roles.includes('host'))
      await waitFor(() => expect(screen.getByRole('button', { name: /New quiz/ })).toBeVisible());
    const found = screen.queryByRole('button', { name: 'Play alone' }) !== null;
    unmount();
    return found;
  };

  it('is offered for what the host may present, and for nothing else', async () => {
    expect(await offered({})).toBe(true);
    expect(await offered({ ...theirs, shared: true })).toBe(true);
    expect(await offered({ ...theirs, shared: false })).toBe(false);
    expect(await offered({ status: 'draft' })).toBe(false);
    expect(await offered({ questionCount: 0 })).toBe(false);
  });
});
