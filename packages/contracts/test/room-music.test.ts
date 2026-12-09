import { describe, expect, it } from 'vitest';
import {
  MUSIC_PRESET_QUIETER,
  applyMusicPreset,
  presetSound,
  resolveMusic,
  settleMusicPointers,
  silentMusic,
  type MusicPeriods,
} from '../src/room-music';

const track = { id: 'm1', url: '/track.mp3' };
const theme = { id: 'm2', url: '/theme.mp3' };

describe('the music by period (SPECIFICATIONS-MEDIA §9.3)', () => {
  it('starts silent everywhere, faded out at the end, never restarted', () => {
    const periods = silentMusic(0.4);
    expect(Object.values(periods)).toHaveLength(6);
    for (const p of Object.values(periods)) {
      expect(p).toEqual({ source: { kind: 'none' }, volume: 0.4, restart: false, fadeOut: true });
    }
  });

  it("follows a pointer to the other period's sound, at the pointing period's own volume", () => {
    const periods: MusicPeriods = {
      ...silentMusic(0.5),
      answers: { source: { kind: 'sound', ...track }, volume: 0.8, restart: true, fadeOut: true },
      reveal: {
        source: { kind: 'like', period: 'answers' },
        volume: 0.3,
        restart: false,
        fadeOut: false,
      },
    };
    expect(resolveMusic(periods, 'answers')).toEqual({
      url: track.url,
      volume: 0.8,
      restart: true,
      fadeOut: true,
    });
    expect(resolveMusic(periods, 'reveal')).toEqual({
      url: track.url,
      volume: 0.3,
      restart: false,
      fadeOut: false,
    });
    expect(resolveMusic(periods, 'lobby')).toBeNull();
  });

  describe('the pointers', () => {
    it('take to none the periods pointing to one that lost its own sound', () => {
      const periods: MusicPeriods = {
        ...silentMusic(),
        lobby: { ...silentMusic().lobby, source: { kind: 'like', period: 'answers' } },
        podium: { ...silentMusic().podium, source: { kind: 'like', period: 'answers' } },
      };
      const { periods: settled, cleared } = settleMusicPointers(periods);
      expect(cleared).toEqual(['lobby', 'podium']);
      expect(settled.lobby.source).toEqual({ kind: 'none' });
    });

    it('never chain: a period pointing to one that points elsewhere goes to none', () => {
      const periods: MusicPeriods = {
        ...silentMusic(),
        answers: { ...silentMusic().answers, source: { kind: 'sound', ...track } },
        reveal: { ...silentMusic().reveal, source: { kind: 'like', period: 'answers' } },
        slide: { ...silentMusic().slide, source: { kind: 'like', period: 'reveal' } },
      };
      const { periods: settled, cleared } = settleMusicPointers(periods);
      expect(cleared).toEqual(['slide']);
      expect(settled.reveal.source).toEqual({ kind: 'like', period: 'answers' });
    });
  });

  describe('the presets', () => {
    const current = silentMusic(0.6);

    it('While players answer: the sound on the Answers, nothing elsewhere (#93)', () => {
      const p = applyMusicPreset('answers', track, current);
      expect(p.answers.source).toEqual({ kind: 'sound', ...track });
      expect(p.lobby.source).toEqual({ kind: 'none' });
    });

    it('All game: every other period like the Answers, at the same volume', () => {
      const p = applyMusicPreset('allGame', track, current);
      expect(p.lobby).toMatchObject({ source: { kind: 'like', period: 'answers' }, volume: 0.6 });
    });

    it('All game, quieter between answers: the others start lower, the host adjusts', () => {
      const p = applyMusicPreset('allGameQuieter', track, current);
      expect(p.podium.volume).toBeCloseTo(0.6 * MUSIC_PRESET_QUIETER);
      expect(p.answers.volume).toBe(0.6);
    });

    it('without a sound, every period is silent', () => {
      const p = applyMusicPreset('allGame', null, current);
      expect(Object.values(p).every((r) => r.source.kind === 'none')).toBe(true);
    });

    it("keep the sound already chosen: the Answers' own, else the first period's own", () => {
      expect(presetSound(silentMusic())).toBeNull();
      const lobbyOnly: MusicPeriods = {
        ...silentMusic(),
        lobby: { ...silentMusic().lobby, source: { kind: 'sound', ...theme } },
      };
      expect(presetSound(lobbyOnly)).toEqual(theme);
      const both: MusicPeriods = {
        ...lobbyOnly,
        answers: { ...silentMusic().answers, source: { kind: 'sound', ...track } },
      };
      expect(presetSound(both)).toEqual(track);
    });
  });
});
