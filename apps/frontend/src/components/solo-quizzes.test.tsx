import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockApi, renderApp } from '../test/harness';
import { shown, shownLike } from '../test/shown';

const offer = (count: number) =>
  mockApi([
    {
      method: 'GET',
      path: '/games/solo',
      body: {
        listing: true,
        quizzes: Array.from({ length: count }, (_, i) => ({
          id: `q${i}`,
          title: `Quiz ${i + 1}`,
          description: null,
          coverMediaId: null,
          language: 'en',
          questionCount: 3,
          durationS: 60,
          ownerName: 'Ada',
        })),
      },
    },
  ]);
const cards = async () =>
  within(await screen.findByRole('region', { name: 'Jouer seul' })).getAllByRole('link');

describe('SoloQuizzes', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('shows a long list by batches, until all are there', async () => {
    offer(14);
    renderApp('/');
    expect(await cards()).toHaveLength(6);
    fireEvent.click(
      screen.getByRole('button', { name: shown('auth:landing.solo.more', { left: 8 }) }),
    );
    expect(await cards()).toHaveLength(12);
    fireEvent.click(
      screen.getByRole('button', { name: shown('auth:landing.solo.more', { left: 2 }) }),
    );
    expect(await cards()).toHaveLength(14);
    expect(screen.queryByRole('button', { name: shownLike('auth:landing.solo.more') })).toBeNull();
  });

  it('has nothing more to load for a short one', async () => {
    offer(6);
    renderApp('/');
    expect(await cards()).toHaveLength(6);
    expect(screen.queryByRole('button', { name: shownLike('auth:landing.solo.more') })).toBeNull();
  });
});
