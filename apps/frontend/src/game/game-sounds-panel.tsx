import type { ThemeValues } from '@quiz-dock/contracts';
import {
  AUDIO_TARGETS,
  type AudioTarget,
  FIFTY_SYNTHS,
  type FiftySynth,
  HINT_SYNTHS,
  type HintSynth,
  LOUDNESS_TARGETS,
  type LoudnessTarget,
  type MusicPreset,
  type MusicSettingSummary,
  type RoomSoundsPayload,
  type RoomSoundsSettings,
  presetSound,
} from '@quiz-dock/contracts';
import { Play, SlidersHorizontal, Volume2, VolumeX } from 'lucide-react';
import { Fragment, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import { useMediaControllerInstance, useMediaControllerList } from '../api/generated/media/media';
import { MediaUpload } from '../routes/media-upload';
import { type RoomEffect, previewEffect } from './media/game-sounds';
import { withThemeSounds } from './media/use-room-media';
import { SimpleDialog } from './media/sound-button';
import { formatPercent } from '@/lib/format';
import { MEDIA_PATH } from '@/lib/media-url';
import { MusicPeriodsControls } from './music-periods-panel';
import { type MusicSettingActions, MusicSettingControls } from './music-setting-controls';

/**
 * The room's mixer (#93): the same controls, from the console's control bar,
 * at any moment of a quiz — a level may need to move while players answer.
 */
export function RoomSoundsButton({
  sounds,
  theme,
  onChange,
}: {
  sounds: RoomSoundsPayload | null;
  /** The quiz's theme: its samples sound where the room has none of its own. */
  theme?: ThemeValues | null;
  onChange: (patch: RoomSoundsSettings) => void;
}) {
  const { t } = useTranslation('live');
  const [open, setOpen] = useState(false);
  if (!sounds) return null;
  return (
    <>
      {/* The room's sound state stays in view in the control bar: muted, it says so. */}
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-label={sounds.muted ? t('control.sounds.roomMuted') : t('control.sounds.title')}
        title={sounds.muted ? t('control.sounds.roomMuted') : t('control.sounds.title')}
        className={cn(sounds.muted && 'border-destructive text-destructive')}
        onClick={() => setOpen(true)}
      >
        {sounds.muted ? <VolumeX className="size-4" /> : <SlidersHorizontal className="size-4" />}
        <span className="hidden sm:inline">
          {sounds.muted ? t('control.sounds.roomMuted') : t('control.sounds.title')}
        </span>
      </Button>
      <SimpleDialog open={open} title={t('control.sounds.title')} onClose={() => setOpen(false)}>
        <GameSoundsControls sounds={sounds} theme={theme} onChange={onChange} />
      </SimpleDialog>
    </>
  );
}

/** What each preset of the music says of when it plays (SPECIFICATIONS-MEDIA §9.3). */
const MUSIC_WHEN: Record<MusicPreset, string> = {
  answers: 'control.sounds.musicWhen',
  allGameQuieter: 'control.sounds.musicWhenDuck',
  allGame: 'control.sounds.musicWhenContinuous',
  custom: 'control.sounds.musicWhenCustom',
};

/** The controls themselves: the effects, the track, the two levels. */
type SoundKey = 'tickId' | 'gongId' | 'dingId' | 'countdownId' | 'hintId' | 'fiftyId';

/**
 * One of the room's sounds: the built-in one (or none, for the track), or a
 * sound of the library — then the editor's own picker: upload one, take one of
 * *My sounds*, or of the instance's.
 */
export function SoundSlot({
  label,
  none,
  mediaId,
  chosen,
  onChange,
  disabled = false,
  addLabel,
  synths,
  synth,
  onSynth,
}: {
  /** Read by screen readers; the row around it says it on screen. */
  label: string;
  /** Built-in sounds to choose between, in `none`'s place: the hint's and the 50:50's. */
  synths?: { value: string; label: string }[];
  synth?: string;
  onSynth?: (value: string) => void;
  /** The add button's text: an effect by default. */
  addLabel?: string;
  none: string;
  mediaId: string | null;
  chosen: boolean;
  onChange: (mediaId: string | null) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation('live');
  const [fromLibrary, setFromLibrary] = useState(chosen);
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Select
        className="h-8"
        aria-label={label}
        disabled={disabled}
        value={fromLibrary ? 'library' : synths ? `synth:${synth}` : ''}
        onChange={(e) => {
          const library = e.target.value === 'library';
          setFromLibrary(library);
          if (!library) onChange(null);
          if (!library && e.target.value.startsWith('synth:')) {
            onSynth?.(e.target.value.slice('synth:'.length));
          }
        }}
      >
        {synths ? (
          synths.map((o) => (
            <option key={o.value} value={`synth:${o.value}`}>
              {o.label}
            </option>
          ))
        ) : (
          <option value="">{none}</option>
        )}
        <option value="library">{t('control.sounds.fromLibrary')}</option>
      </Select>
      {fromLibrary && !disabled ? (
        <MediaUpload
          kind="audio"
          value={mediaId}
          withDetails={false}
          label={addLabel ?? t('control.sounds.addSound')}
          onChange={(id) => onChange(id)}
        />
      ) : null}
    </div>
  );
}

export function GameSoundsControls({
  sounds,
  theme = null,
  onChange,
  part = 'all',
  musicSettings,
  musicActions,
}: {
  sounds: RoomSoundsPayload;
  theme?: ThemeValues | null;
  onChange: (patch: RoomSoundsSettings) => void;
  /** One tab's share of it: the projection's sound and its media, the music, or the effects. */
  part?: 'all' | 'audio' | 'music' | 'effects';
  /** The host's saved music settings, listed in the preset's selector. */
  musicSettings?: MusicSettingSummary[] | null;
  /** Saving, renaming and deleting them: the console's, not a remote mixer's. */
  musicActions?: MusicSettingActions;
}) {
  const { t } = useTranslation('live');
  const mine = useMediaControllerList({ kind: 'audio' }).data?.data ?? [];
  const instance = useMediaControllerInstance({ kind: 'audio' }).data?.data ?? [];
  const options = [
    ...mine.map((m) => ({ id: m.id, url: m.url, label: m.name || m.id })),
    ...instance.map((m) => ({
      id: m.id,
      url: m.url,
      label: t('control.sounds.instanceMedia', { name: m.name || m.id }),
    })),
  ];
  // The choice is kept as a URL on the screens' side: find its media back by it. A sound
  // just picked is a new use of its file (a new id) the list has not fetched yet: a
  // library address holds its id.
  const idOf = (url: string | null) =>
    options.find((o) => o.url === url)?.id ??
    (url?.startsWith(MEDIA_PATH) ? url.slice(MEDIA_PATH.length) : '');
  const picker = (
    label: string,
    url: string | null,
    none: string,
    key: SoundKey,
    disabled = false,
    builtIn?: Pick<Parameters<typeof SoundSlot>[0], 'synths' | 'synth' | 'onSynth'>,
  ) => (
    <SoundSlot
      key={key}
      label={label}
      none={none}
      mediaId={idOf(url) || null}
      chosen={url !== null}
      disabled={disabled}
      onChange={(id) => onChange({ [key]: id ?? '' })}
      {...builtIn}
    />
  );
  // The hint's and the 50:50's built-in sounds, chosen by name in place of "built-in".
  const builtIns: Partial<
    Record<RoomEffect, Pick<Parameters<typeof SoundSlot>[0], 'synths' | 'synth' | 'onSynth'>>
  > = {
    hint: {
      synths: HINT_SYNTHS.map((v) => ({ value: v, label: t(`control.sounds.hintSynths.${v}`) })),
      synth: sounds.hintSynth,
      onSynth: (v) => onChange({ hintSynth: v as HintSynth }),
    },
    fifty: {
      synths: FIFTY_SYNTHS.map((v) => ({ value: v, label: t(`control.sounds.fiftySynths.${v}`) })),
      synth: sounds.fiftySynth,
      onSynth: (v) => onChange({ fiftySynth: v as FiftySynth }),
    },
  };

  // A channel's level on its section's title line: its mute, its fader, its value.
  const level = (
    label: string,
    value: number,
    key: 'sfxLevel' | 'mediaLevel' | 'musicLevel',
    muteKey: 'sfxMuted' | 'mediaMuted' | 'musicMuted',
  ) => (
    <span className="flex min-w-0 flex-1 items-center gap-2">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-7 shrink-0"
        aria-pressed={sounds[muteKey]}
        aria-label={t(
          sounds[muteKey] ? 'control.sounds.unmuteChannel' : 'control.sounds.muteChannel',
          {
            bus: label,
          },
        )}
        title={t(sounds[muteKey] ? 'control.sounds.unmuteChannel' : 'control.sounds.muteChannel', {
          bus: label,
        })}
        onClick={() => onChange({ [muteKey]: !sounds[muteKey] })}
      >
        {sounds[muteKey] ? (
          <VolumeX className="text-destructive size-4" />
        ) : (
          <Volume2 className="size-4" />
        )}
      </Button>
      <input
        type="range"
        min={0}
        max={100}
        step={5}
        aria-label={label}
        value={Math.round(value * 100)}
        onChange={(e) => onChange({ [key]: Number(e.target.value) / 100 })}
        className={cn(
          'accent-primary min-w-0 flex-1',
          (sounds[muteKey] || sounds.muted) && 'opacity-40',
        )}
      />
      <span className="w-11 shrink-0 text-right text-xs whitespace-nowrap tabular-nums">
        {formatPercent(value)}
      </span>
    </span>
  );

  // The effects in the order the game plays them, each built the same way: on or
  // off, and its sound — the built-in one, or one of the library.
  const effects: {
    on: RoomEffect;
    id: SoundKey;
    url: string | null;
  }[] = [
    { on: 'ding', id: 'dingId', url: sounds.dingUrl },
    { on: 'tick', id: 'tickId', url: sounds.tickUrl },
    { on: 'hint', id: 'hintId', url: sounds.hintUrl },
    { on: 'fifty', id: 'fiftyId', url: sounds.fiftyUrl },
    { on: 'countdown', id: 'countdownId', url: sounds.countdownUrl },
    { on: 'gong', id: 'gongId', url: sounds.gongUrl },
  ];

  const heading = (id: string, title: string) => (
    <h3 id={id} className="w-16 shrink-0 text-xs font-semibold tracking-wide uppercase">
      {title}
    </h3>
  );

  const audio = part === 'all' || part === 'audio';
  const withMusic = part === 'all' || part === 'music';
  const withEffects = part === 'all' || part === 'effects';
  // The music by period (SPECIFICATIONS-MEDIA §9.3): a preset and its sound.
  const musicSound = presetSound(sounds.music);
  const preset = sounds.musicPreset;
  return (
    <div className="flex flex-col gap-4 text-sm">
      {audio ? (
        <>
          <p className="text-muted-foreground text-xs">{t('control.sounds.audioHint')}</p>

          {/* The room's own choices, for every sound it plays (SPECIFICATIONS-MEDIA §11). */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium">{t('control.sounds.audioTargetLabel')}</span>
              <Select
                aria-label={t('control.sounds.audioTargetLabel')}
                className="h-8 min-w-0"
                value={sounds.audioTarget}
                onChange={(e) => onChange({ audioTarget: e.target.value as AudioTarget })}
              >
                {AUDIO_TARGETS.map((target) => (
                  <option key={target} value={target}>
                    {t(`control.audioTarget.${target}`)}
                  </option>
                ))}
              </Select>
              <span className="text-muted-foreground text-xs">
                {t('control.sounds.audioTargetHint')}
              </span>
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium">{t('control.sounds.loudnessLabel')}</span>
              <Select
                aria-label={t('control.sounds.loudnessLabel')}
                className="h-8 min-w-0"
                value={String(sounds.loudnessTargetLufs)}
                onChange={(e) =>
                  onChange({ loudnessTargetLufs: Number(e.target.value) as LoudnessTarget })
                }
              >
                {LOUDNESS_TARGETS.map((lufs) => (
                  <option key={lufs} value={lufs}>
                    {t(`control.sounds.loudness.${-lufs}`)}
                  </option>
                ))}
              </Select>
              <span className="text-muted-foreground text-xs">
                {t('control.sounds.loudnessHint')}
              </span>
            </label>
          </div>

          {/* All of the projection's sound at once (#150): each channel keeps its setting. */}
          <label className="flex items-center gap-3 rounded-md border px-3 py-2">
            <Switch
              checked={!sounds.muted}
              onCheckedChange={(on) => onChange({ muted: !on })}
              aria-label={t('control.sounds.roomSound')}
            />
            <span className="flex flex-col">
              <span className="font-semibold">{t('control.sounds.roomSound')}</span>
              <span className="text-muted-foreground text-xs">
                {sounds.muted
                  ? t('control.sounds.roomMutedHint')
                  : t('control.sounds.roomSoundHint')}
              </span>
            </span>
          </label>

          <section className="flex flex-col gap-2" aria-labelledby="room-media">
            <div className="flex items-center gap-3">
              {heading('room-media', t('control.sounds.media'))}
              {level(t('control.sounds.mediaLevel'), sounds.mediaLevel, 'mediaLevel', 'mediaMuted')}
            </div>
            {/* On the Audio tab, every channel side by side; each has its own tab too. */}
            {part === 'audio' ? (
              <>
                <div className="flex items-center gap-3">
                  {heading('mix-music', t('control.sounds.music'))}
                  {level(t('control.sounds.music'), sounds.musicLevel, 'musicLevel', 'musicMuted')}
                </div>
                <div className="flex items-center gap-3">
                  {heading('mix-sfx', t('control.sounds.effects'))}
                  {level(t('control.sounds.sfxLevel'), sounds.sfxLevel, 'sfxLevel', 'sfxMuted')}
                </div>
              </>
            ) : null}
            <p className="text-muted-foreground text-xs">{t('control.sounds.mediaWhen')}</p>
          </section>
        </>
      ) : null}
      {withMusic ? (
        <>
          <section
            className={cn('flex flex-col gap-2', audio && 'border-t pt-3')}
            aria-labelledby="room-music"
          >
            <div className="flex items-center gap-3">
              {heading('room-music', t('control.sounds.music'))}
              {level(t('control.sounds.music'), sounds.musicLevel, 'musicLevel', 'musicMuted')}
            </div>
            {/* A preset, or a saved setting, and its sound; the periods one by one under
             *Customize* (§9.3). */}
            <MusicSettingControls
              sounds={sounds}
              settings={musicSettings ?? null}
              onChange={onChange}
              actions={musicActions}
            />
            {preset === 'custom' ? null : (
              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-medium">{t('control.sounds.musicLabel')}</span>
                <SoundSlot
                  label={t('control.sounds.musicLabel')}
                  none={t('control.sounds.noMusic')}
                  mediaId={idOf(musicSound?.url ?? null) || null}
                  chosen={!!musicSound}
                  addLabel={t('control.sounds.addAudio')}
                  onChange={(id) => onChange({ music: { preset, soundId: id ?? '' } })}
                />
              </div>
            )}
            <p className="text-muted-foreground -mt-1 text-xs">{t(MUSIC_WHEN[preset])}</p>
            <MusicPeriodsControls
              sounds={sounds}
              idOf={idOf}
              nameOf={(url) => options.find((o) => o.url === url)?.label ?? null}
              onChange={onChange}
            />
          </section>
        </>
      ) : null}
      {withEffects ? (
        <section
          className={cn('flex flex-col gap-2', (audio || withMusic) && 'border-t pt-3')}
          aria-labelledby="room-sfx"
        >
          <div className="flex items-center gap-3">
            {heading('room-sfx', t('control.sounds.effects'))}
            {level(t('control.sounds.sfxLevel'), sounds.sfxLevel, 'sfxLevel', 'sfxMuted')}
          </div>
          {/* One line an effect, in the order the game plays them, when it plays under it;
            its sound stays in place while it is off (greyed), so nothing jumps. */}
          <div className="grid grid-cols-[auto_7.5rem_auto_minmax(0,1fr)] items-start gap-x-2 gap-y-2">
            {effects.map((e) => (
              <Fragment key={e.on}>
                <Switch
                  className="mt-1.5"
                  checked={sounds[e.on]}
                  onCheckedChange={(v) => onChange({ [e.on]: v })}
                  aria-label={t(`control.sounds.${e.on}Label`)}
                />
                <span
                  className={cn('pt-1.5 font-medium', !sounds[e.on] && 'text-muted-foreground')}
                >
                  {t(`control.sounds.${e.on}`)}
                </span>
                {/* Heard here only: the room does not. */}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8"
                  aria-label={t('control.sounds.preview', { name: t(`control.sounds.${e.on}`) })}
                  title={t('control.sounds.preview', { name: t(`control.sounds.${e.on}`) })}
                  onClick={() => void previewEffect(e.on, withThemeSounds(sounds, theme) ?? sounds)}
                >
                  <Play className="size-4" />
                </Button>
                {picker(
                  t(`control.sounds.${e.on}Label`),
                  e.url,
                  // Without a sound of the room's own: the quiz theme's, else the built-in one.
                  (theme?.sounds as Partial<Record<RoomEffect, string>> | undefined)?.[e.on]
                    ? t('control.sounds.fromTheme')
                    : t('control.sounds.synth'),
                  e.id,
                  !sounds[e.on],
                  builtIns[e.on],
                )}
                {/* When it plays, under its line: what the host needs to choose it. */}
                <p className="text-muted-foreground col-span-3 col-start-2 -mt-1 text-xs">
                  {t(`control.sounds.${e.on}When`)}
                </p>
              </Fragment>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
