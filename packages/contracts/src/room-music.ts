/**
 * The room's music by period (SPECIFICATIONS-MEDIA §9.3, #93, #305): each period of
 * the game plays no music, a sound of the library, or the music of another period,
 * at its own volume. Shared by the server (which keeps and checks it) and the
 * screens (which play it and set it).
 */

/** The periods of a game, as the music sees them. */
export const MUSIC_PERIODS = ['lobby', 'reading', 'answers', 'reveal', 'slide', 'podium'] as const;
export type MusicPeriod = (typeof MUSIC_PERIODS)[number];

/** What a period plays: nothing, a sound (a media of the library), or another period's sound. */
export type MusicSource =
  | { kind: 'none' }
  /** `id`: the media's, kept by the server and never sent to the screens. */
  | { kind: 'sound'; url: string; id?: string }
  | { kind: 'like'; period: MusicPeriod };

export interface MusicPeriodSettings {
  source: MusicSource;
  /** A fader's position (0..1), relative to the master: the MUSIC bus's level in the period. */
  volume: number;
  /** Its music starts from its beginning each time the period starts. */
  restart: boolean;
  /** Its music fades out before the period ends; off, it plays up to the end. */
  fadeOut: boolean;
}

export type MusicPeriods = Record<MusicPeriod, MusicPeriodSettings>;

/** The basic presets; `custom` once a period's row was changed by hand. */
export const MUSIC_PRESETS = ['answers', 'allGame', 'allGameQuieter'] as const;
export type MusicPreset = (typeof MUSIC_PRESETS)[number] | 'custom';

/** A fade-out that ends on a period's end known ahead (s). */
export const MUSIC_FADE_KNOWN_END_S = 3;
/** A fade-out from a period's end that came unforeseen: the host's click, every answer in (s). */
export const MUSIC_FADE_UNFORESEEN_S = 0.5;
/** The volume a period starts from in `allGameQuieter`, as a share of the Answers' fader. */
export const MUSIC_PRESET_QUIETER = 0.7;
/** A new room's music volume, the fader's position the single MUSIC level had. */
export const MUSIC_DEFAULT_VOLUME = 0.5;

const NONE: MusicSource = { kind: 'none' };

export const isMusicPeriod = (v: unknown): v is MusicPeriod =>
  typeof v === 'string' && (MUSIC_PERIODS as readonly string[]).includes(v);

export const isMusicPreset = (v: unknown): v is MusicPreset =>
  v === 'custom' || (typeof v === 'string' && (MUSIC_PRESETS as readonly string[]).includes(v));

/** Every period silent at the given volume: a new room, until the host picks a sound. */
export function silentMusic(volume = MUSIC_DEFAULT_VOLUME): MusicPeriods {
  const periods = {} as MusicPeriods;
  for (const p of MUSIC_PERIODS) {
    periods[p] = { source: NONE, volume, restart: false, fadeOut: true };
  }
  return periods;
}

/**
 * What a period plays once its pointer is followed: the sound and the period's own
 * volume, restart and fade-out; null for no music.
 */
export function resolveMusic(
  periods: MusicPeriods,
  period: MusicPeriod,
): { url: string; volume: number; restart: boolean; fadeOut: boolean } | null {
  const own = periods[period];
  const source = own.source.kind === 'like' ? periods[own.source.period].source : own.source;
  if (source.kind !== 'sound') return null;
  return { url: source.url, volume: own.volume, restart: own.restart, fadeOut: own.fadeOut };
}

/**
 * Keeps the pointers sound: a period may only point to one with a sound of its own.
 * A period that lost its own sound takes the periods pointing to it to none (§9.3).
 * Returns the periods so changed, for the panel to say so.
 */
export function settleMusicPointers(periods: MusicPeriods): {
  periods: MusicPeriods;
  cleared: MusicPeriod[];
} {
  const next = { ...periods };
  const cleared: MusicPeriod[] = [];
  for (const p of MUSIC_PERIODS) {
    const source = next[p].source;
    if (source.kind !== 'like') continue;
    const target = periods[source.period];
    if (source.period === p || target.source.kind !== 'sound') {
      next[p] = { ...next[p], source: NONE };
      cleared.push(p);
    }
  }
  return { periods: next, cleared };
}

/** The sound a preset plays: the Answers' own, else the first period's own sound. */
export function presetSound(periods: MusicPeriods): { id?: string; url: string } | null {
  const answers = periods.answers.source;
  if (answers.kind === 'sound') return { id: answers.id, url: answers.url };
  for (const p of MUSIC_PERIODS) {
    const s = periods[p].source;
    if (s.kind === 'sound') return { id: s.id, url: s.url };
  }
  return null;
}

/**
 * A preset's periods, from the sound it plays (none: every period silent) and the
 * room's current Answers volume, which the others start from.
 */
export function applyMusicPreset(
  preset: Exclude<MusicPreset, 'custom'>,
  sound: { id?: string; url: string } | null,
  current: MusicPeriods,
): MusicPeriods {
  const volume = current.answers.volume;
  const periods = silentMusic(volume);
  if (!sound) return periods;
  periods.answers = { ...periods.answers, source: { kind: 'sound', ...sound } };
  if (preset === 'answers') return periods;
  const others = preset === 'allGame' ? volume : volume * MUSIC_PRESET_QUIETER;
  for (const p of MUSIC_PERIODS) {
    if (p === 'answers') continue;
    periods[p] = { ...periods[p], source: { kind: 'like', period: 'answers' }, volume: others };
  }
  return periods;
}

/** A host's change to one period's row (*Customize*): every field optional. */
export interface MusicPeriodPatch {
  /** `sound` needs `soundId` (a media id of the library), `like` needs `like`. */
  kind?: MusicSource['kind'];
  soundId?: string;
  like?: MusicPeriod;
  volume?: number;
  restart?: boolean;
  fadeOut?: boolean;
}

/**
 * A host's change to the music: a preset and its sound (the form's first part), or
 * rows of *Customize*, which turn the preset into `custom`.
 */
export interface MusicSettings {
  preset?: Exclude<MusicPreset, 'custom'>;
  /** The preset's sound: a media id of the library, '' for none. */
  soundId?: string;
  periods?: Partial<Record<MusicPeriod, MusicPeriodPatch>>;
  /** One of the host's saved settings, by id: it fills every period. */
  saved?: string;
}

/** The longest name of a saved music setting. */
export const MUSIC_SETTING_NAME_MAX = 60;

/** A host's music setting saved under a name, as their consoles list it. */
export interface MusicSettingSummary {
  id: string;
  name: string;
}

/**
 * The saved setting the room's music came from: picked as it was saved, or changed
 * since (`modified`: the selector says *Custom*, and saving offers to update it).
 */
export interface RoomMusicSetting extends MusicSettingSummary {
  modified: boolean;
}
