import { deserializeRoom, roomHash } from './game-hash';

describe('a room as Redis keeps it', () => {
  const env = process.env;
  afterEach(() => {
    process.env = env;
  });
  const raw = { roomId: 'r', hostUserId: 'h', gameId: 'g', openedAt: '1' };

  it('keeps whether its screens move between steps', () => {
    expect(deserializeRoom({ ...raw, ...roomHash({ motion: false }) }).motion).toBe(false);
    expect(deserializeRoom({ ...raw, ...roomHash({ motion: true }) }).motion).toBe(true);
  });

  it('keeps whether the home page lists it; a room from before LOBBY_LISTING is not listed', () => {
    expect(deserializeRoom({ ...raw, ...roomHash({ listed: true }) }).listed).toBe(true);
    expect(deserializeRoom({ ...raw, ...roomHash({ listed: false }) }).listed).toBe(false);
    process.env = { ...env, LOBBY_LISTING: 'listed' };
    expect(deserializeRoom(raw).listed).toBe(false);
  });

  it('a room opened before the setting existed follows the instance (LIVE_MOTION)', () => {
    process.env = { ...env, LIVE_MOTION: 'off' };
    expect(deserializeRoom(raw).motion).toBe(false);
    process.env = { ...env };
    delete process.env.LIVE_MOTION;
    expect(deserializeRoom(raw).motion).toBe(true);
  });
});

describe("a room's music from before the music by period (SPECIFICATIONS-MEDIA §9.3)", () => {
  const raw = { roomId: 'r', hostUserId: 'h', gameId: 'g', openedAt: '1' };
  const old = (fields: Record<string, unknown>) =>
    deserializeRoom({ ...raw, sounds: JSON.stringify({ tick: true, ...fields }) }).sounds;

  it('keeps its track on the Answers, at its level, and nothing elsewhere', () => {
    const s = old({ musicId: 'm1', musicUrl: '/t.mp3', musicLevel: 0.3 });
    expect(s.tick).toBe(true);
    expect(s.musicPreset).toBe('answers');
    expect(s.music.answers).toEqual({
      source: { kind: 'sound', id: 'm1', url: '/t.mp3' },
      volume: 0.3,
      restart: false,
      fadeOut: true,
    });
    expect(s.music.lobby.source).toEqual({ kind: 'none' });
    expect('musicUrl' in s).toBe(false);
  });

  it('keeps the level of the music channel once its music is by period', () => {
    const s = old({ music: {}, musicLevel: 0.4 });
    expect(s.musicLevel).toBe(0.4);
    // A room from before: its track's level went to the Answers, the channel stays full.
    expect(old({ musicId: 'm1', musicUrl: '/t.mp3', musicLevel: 0.3 }).musicLevel).toBe(1);
  });

  it('plays no music when it had no track', () => {
    const s = old({ musicUrl: null, musicLevel: 0.5 });
    expect(Object.values(s.music).every((p) => p.source.kind === 'none')).toBe(true);
  });

  it('becomes the preset its #305 mode was', () => {
    const s = old({ musicId: 'm1', musicUrl: '/t.mp3', musicLevel: 0.6, musicMode: 'duck' });
    expect(s.musicPreset).toBe('allGameQuieter');
    expect(s.music.reveal.source).toEqual({ kind: 'like', period: 'answers' });
    expect(s.music.reveal.volume).toBeLessThan(0.6);
    expect(old({ musicId: 'm1', musicUrl: '/t.mp3', musicMode: 'continuous' }).musicPreset).toBe(
      'allGame',
    );
  });
});
