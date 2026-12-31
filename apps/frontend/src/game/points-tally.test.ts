import type { PersonalResult } from '@quiz-dock/contracts';
import { describe, expect, it } from 'vitest';
import { sumAt } from './motion/primitives';
import { MOTION, podiumTimes, rowTimes } from './motion/tokens';
import { tallyOf } from './points-tally';

const result = (over: Partial<PersonalResult>): PersonalResult => ({
  correct: true,
  points: 900,
  totalScore: 900,
  rank: 1,
  ...over,
});

describe('tallyOf', () => {
  it('an answer alone goes straight to its points', () => {
    expect(tallyOf(result({}), MOTION).stops).toEqual([0, 900]);
  });

  it('goes through what was earned, what the helps took, then the streak, to the points told', () => {
    const tally = tallyOf(
      result({
        points: 700,
        hint: { penaltyPct: 25, lost: 250 },
        fifty: { penaltyPct: 25, lost: 250 },
        streak: { length: 3, bonus: 200 },
      }),
      MOTION,
    );
    expect(tally.stops).toEqual([0, 1000, 750, 500, 700]);
    expect(tally.at).toEqual([...tally.at].sort((a, b) => a - b));
  });

  it('every operation, in the order the server makes them', () => {
    // 2000 points, 1600 with the time, three quarters of them right, a hint of 25 %.
    const tally = tallyOf(
      result({
        correct: false,
        points: 900,
        credit: 0.75,
        sum: { base: 2000, timed: 1600 },
        hint: { penaltyPct: 25, lost: 300 },
      }),
      MOTION,
    );
    expect(tally.parts.map((part) => part.kind)).toEqual(['double', 'time', 'credit', 'hint']);
    expect(tally.stops).toEqual([0, 1000, 2000, 1600, 1200, 900]);
  });

  it('a help that took nothing is no part of the sum', () => {
    const tally = tallyOf(result({ points: 0, hint: { penaltyPct: 25, lost: 0 } }), MOTION);
    expect(tally.stops).toEqual([0, 0]);
  });
});

describe('sumAt', () => {
  const stops = [0, 1000, 1200];
  const times = [
    { from: 1, lasts: 1 },
    { from: 3, lasts: 1 },
  ];
  it('waits, counts, rests, then adds the next part', () => {
    expect([0, 1, 2, 2.9, 3, 4, 9].map((now) => sumAt(stops, times, now))).toEqual([
      0, 0, 1000, 1000, 1000, 1200, 1200,
    ]);
    expect(sumAt(stops, times, 1.5)).toBeGreaterThan(0);
    expect(sumAt(stops, times, 1.5)).toBeLessThan(1000);
  });
});

describe('podiumTimes', () => {
  it('keeps the winner waiting longer, and the rest for after', () => {
    const { steps, end } = podiumTimes(MOTION, 3);
    expect(steps[2] - steps[1]).toBeGreaterThan(steps[1] - steps[0]);
    expect(end).toBeGreaterThan(steps[2]);
    expect(podiumTimes(MOTION, 0).end).toBe(0);
  });
});

describe('rowTimes', () => {
  it('one row after the other, each sooner than the one before', () => {
    const times = rowTimes(MOTION, 7);
    const gaps = times.slice(1).map((at, i) => at - times[i]);
    expect(times[0]).toBe(0);
    for (let i = 1; i < gaps.length; i++) expect(gaps[i]).toBeLessThan(gaps[i - 1]);
    expect(gaps.every((gap) => gap > 0)).toBe(true);
  });
});
