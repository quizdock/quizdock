import { applyMusicPreset, silentMusic } from '@quiz-dock/contracts';
import { describe, expect, it } from 'vitest';
import { fadesBeforeEnd, knownEnd, musicPeriodOf } from './music-periods';

describe('the periods of the music (SPECIFICATIONS-MEDIA §9.3)', () => {
  it('follow the game: the reading until the answers open, the reveal with the standings', () => {
    expect(musicPeriodOf('LOBBY', false, false)).toBe('lobby');
    expect(musicPeriodOf('QUESTION_SHOW', false, false)).toBe('reading');
    expect(musicPeriodOf('ANSWERING', false, false)).toBe('reading');
    expect(musicPeriodOf('ANSWERING', true, false)).toBe('answers');
    expect(musicPeriodOf('REVEAL', true, false)).toBe('reveal');
    expect(musicPeriodOf('LEADERBOARD', true, false)).toBe('reveal');
    expect(musicPeriodOf('SLIDE_SHOW', true, false)).toBe('slide');
    expect(musicPeriodOf('PODIUM', true, false)).toBe('podium');
  });

  it('waiting for a media carries the period before it; a pause, a host gone, a closed room are silent', () => {
    expect(musicPeriodOf('MEDIA_LOADING', true, false)).toBe('carry');
    expect(musicPeriodOf('ANSWERING', true, true)).toBe('silent');
    expect(musicPeriodOf('HOST_DISCONNECTED', true, false)).toBe('silent');
    expect(musicPeriodOf('ENDED', true, false)).toBe('silent');
    expect(musicPeriodOf(null, true, false)).toBe('silent');
  });

  it('know their end ahead where the game does, never on a click of the host', () => {
    const times = { startedAt: 10, endsAt: 20, autoNextAt: 30, autoNextPeriod: 'podium' as const };
    expect(knownEnd('reading', times)).toEqual({ at: 10, next: 'answers' });
    expect(knownEnd('answers', times)).toEqual({ at: 20, next: 'reveal' });
    expect(knownEnd('reveal', times)).toEqual({ at: 30, next: 'podium' });
    expect(knownEnd('slide', times)).toEqual({ at: 30, next: 'podium' });
    expect(knownEnd('reveal', { ...times, autoNextAt: null })).toBeNull();
    expect(knownEnd('lobby', times)).toBeNull();
    expect(knownEnd('podium', times)).toBeNull();
  });

  it('fade out ahead only when the next period changes the music, and the box is on', () => {
    const answersOnly = applyMusicPreset('answers', { url: '/a' }, silentMusic());
    expect(fadesBeforeEnd(answersOnly, 'answers', 'reveal')).toBe(true);
    const allGame = applyMusicPreset('allGame', { url: '/a' }, silentMusic());
    expect(fadesBeforeEnd(allGame, 'answers', 'reveal')).toBe(false);
    const restarts = { ...allGame, reveal: { ...allGame.reveal, restart: true } };
    expect(fadesBeforeEnd(restarts, 'answers', 'reveal')).toBe(true);
    const noFade = { ...answersOnly, answers: { ...answersOnly.answers, fadeOut: false } };
    expect(fadesBeforeEnd(noFade, 'answers', 'reveal')).toBe(false);
    expect(fadesBeforeEnd(answersOnly, 'lobby', 'answers')).toBe(false); // nothing playing
  });
});
