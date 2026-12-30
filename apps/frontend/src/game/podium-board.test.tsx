import type { LeaderboardRow, RoomStandingsPayload } from '@quiz-dock/contracts';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import '../i18n';
import { shown } from '../test/shown';
import { PodiumBoard } from './room-components';

const rows = (count: number, from = 1000): LeaderboardRow[] =>
  Array.from({ length: count }, (_, i) => ({
    nickname: `Player ${i + 1}`,
    score: from - i * 10,
    rank: i + 1,
  }));
const room = (quizzesPlayed: number, count = 5) =>
  ({ quizzesPlayed, top: rows(count, 5000) }) as RoomStandingsPayload;
const listed = () => within(screen.getByRole('list')).getAllByRole('listitem');

describe('the podium, and the standings beside it', () => {
  it('after one quiz, its standings, once it has more than the podium’s three', () => {
    const { rerender } = render(<PodiumBoard podium={rows(3)} leaderboard={rows(5)} />);
    expect(
      screen.getByRole('heading', { name: shown('live:screen.overallRanking') }),
    ).toBeVisible();
    expect(listed()).toHaveLength(5);
    expect(listed()[0]).toHaveTextContent('1000');
    rerender(<PodiumBoard podium={rows(3)} leaderboard={rows(3)} />);
    expect(screen.queryByRole('list')).toBeNull();
    expect(screen.getByText('Player 1')).toBeInTheDocument();
  });

  it('after several, the room’s: other scores than the podium’s, three players included', () => {
    const { rerender } = render(
      <PodiumBoard podium={rows(3)} leaderboard={rows(5)} standings={room(2, 3)} />,
    );
    expect(screen.getByRole('heading', { name: /after 2 quizzes/ })).toBeVisible();
    expect(listed().map((li) => li.textContent)).toEqual([
      expect.stringContaining('5000'),
      expect.stringContaining('4990'),
      expect.stringContaining('4980'),
    ]);
    rerender(<PodiumBoard podium={rows(3)} leaderboard={rows(5)} standings={room(1)} />);
    expect(listed()[0]).toHaveTextContent('1000');
  });
});
