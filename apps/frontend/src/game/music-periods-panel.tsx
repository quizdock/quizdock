import {
  MUSIC_PERIODS,
  type MusicPeriod,
  type MusicPeriodPatch,
  type MusicPeriods,
  type RoomSoundsPayload,
  type RoomSoundsSettings,
} from '@quiz-dock/contracts';
import { Volume2, VolumeX } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { CheckboxField } from '@/components/ui/checkbox-field';
import { Disclosure } from '@/components/ui/disclosure';
import { Notice } from '@/components/ui/notice';
import { Select } from '@/components/ui/select';
import { formatPercent } from '@/lib/format';
import { MediaUpload } from '../routes/media-upload';

/** The periods pointing to `period`'s own sound (*like*), which lose it with it (§9.3). */
export function followersOf(periods: MusicPeriods, period: MusicPeriod): MusicPeriod[] {
  return MUSIC_PERIODS.filter((p) => {
    const s = periods[p].source;
    return s.kind === 'like' && s.period === period;
  });
}

/** The periods a *like* may point to: those with a sound of their own. */
const ownSound = (periods: MusicPeriods) =>
  MUSIC_PERIODS.filter((p) => periods[p].source.kind === 'sound');

/**
 * *Customize by period* (SPECIFICATIONS-MEDIA §9.3): a row per period (its music, its
 * volume, its two boxes), then the music's level under a step's own sound. Taking its
 * own sound from a period others follow asks first: they go to none with it.
 */
export function MusicPeriodsControls({
  sounds,
  idOf,
  nameOf,
  onChange,
}: {
  sounds: RoomSoundsPayload;
  /** The library's media id of a sound the room plays, found back by its URL. */
  idOf: (url: string | null) => string;
  /** Its name in the library, once the list holds it. */
  nameOf: (url: string) => string | null;
  onChange: (patch: RoomSoundsSettings) => void;
}) {
  const { t } = useTranslation('live');
  const periods = sounds.music;
  const name = (p: MusicPeriod) => t(`control.sounds.musicPeriods.${p}`);
  // A change that would take the followers of a period to none, waiting for the host's word.
  const [pending, setPending] = useState<{ period: MusicPeriod; patch: MusicPeriodPatch } | null>(
    null,
  );
  // A row whose host picked *a sound of the library*, before the sound itself is chosen.
  const [picking, setPicking] = useState<MusicPeriod | null>(null);

  const send = (period: MusicPeriod, patch: MusicPeriodPatch) =>
    onChange({ music: { periods: { [period]: patch } } });
  /** A change of source: asks first when it takes the period's own sound from its followers. */
  const changeSource = (period: MusicPeriod, patch: MusicPeriodPatch) => {
    const losesSound = periods[period].source.kind === 'sound' && patch.kind !== 'sound';
    if (losesSound && followersOf(periods, period).length > 0) {
      setPending({ period, patch });
      return;
    }
    send(period, patch);
  };

  return (
    <Disclosure title={t('control.sounds.musicCustomize')} rememberAs="room-music-periods" flush>
      <div className="flex flex-col rounded-md border">
        {MUSIC_PERIODS.map((p) => {
          const row = periods[p];
          const source = row.source;
          const value =
            picking === p || source.kind === 'sound'
              ? 'library'
              : source.kind === 'like'
                ? `like:${source.period}`
                : '';
          const targets = ownSound(periods).filter((o) => o !== p);
          const plays = source.kind !== 'none' || picking === p;
          const followers = pending?.period === p ? followersOf(periods, p) : [];
          return (
            <div key={p} className="flex flex-col gap-1.5 border-b px-3 py-2.5 last:border-b-0">
              <div className="flex items-center gap-2">
                <span className="w-32 shrink-0 text-[13px] font-semibold">{name(p)}</span>
                <Select
                  className="h-8 min-w-0 flex-1 text-[13px]"
                  aria-label={t('control.sounds.musicOf', { period: name(p) })}
                  value={value}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v === 'library') {
                      setPicking(p);
                      return;
                    }
                    setPicking(null);
                    changeSource(
                      p,
                      v.startsWith('like:')
                        ? { kind: 'like', like: v.slice(5) as MusicPeriod }
                        : { kind: 'none' },
                    );
                  }}
                >
                  <option value="">{t('control.sounds.noMusic')}</option>
                  <option value="library">{t('control.sounds.fromLibrary')}</option>
                  {targets.length > 0 ? (
                    <optgroup label={t('control.sounds.musicLikeGroup')}>
                      {targets.map((o) => {
                        const s = periods[o].source;
                        const file = s.kind === 'sound' ? nameOf(s.url) : null;
                        return (
                          <option key={o} value={`like:${o}`}>
                            {file
                              ? t('control.sounds.musicLike', { period: name(o), file })
                              : t('control.sounds.musicLikePlain', { period: name(o) })}
                          </option>
                        );
                      })}
                    </optgroup>
                  ) : null}
                </Select>
              </div>
              {value === 'library' ? (
                <MediaUpload
                  kind="audio"
                  value={source.kind === 'sound' ? idOf(source.url) || null : null}
                  withDetails={false}
                  label={t('control.sounds.musicAddSound')}
                  onChange={(id) => {
                    setPicking(id ? null : p);
                    if (id) send(p, { kind: 'sound', soundId: id });
                    else changeSource(p, { kind: 'none' });
                  }}
                />
              ) : null}
              {followers.length > 0 && pending ? (
                <Notice role="alert">
                  <p>
                    {t('control.sounds.musicClearWarning', {
                      periods: followers.map(name).join(', '),
                      period: name(p),
                    })}
                  </p>
                  <div className="mt-2 flex justify-end gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setPending(null)}
                    >
                      {t('control.sounds.musicClearCancel')}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        send(pending.period, pending.patch);
                        setPending(null);
                      }}
                    >
                      {t('control.sounds.musicClearConfirm')}
                    </Button>
                  </div>
                </Notice>
              ) : null}
              {plays ? (
                <>
                  <div className="flex items-center gap-2">
                    <Volume2 aria-hidden className="text-muted-foreground size-3.5 shrink-0" />
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      aria-label={t('control.sounds.musicVolumeOf', { period: name(p) })}
                      value={Math.round(row.volume * 100)}
                      onChange={(e) => send(p, { volume: Number(e.target.value) / 100 })}
                      className="accent-primary min-w-0 flex-1"
                    />
                    <span className="text-muted-foreground w-10 text-right text-xs tabular-nums">
                      {formatPercent(row.volume)}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1">
                    <CheckboxField
                      className="text-xs"
                      checked={row.restart}
                      onChange={(restart) => send(p, { restart })}
                      label={t('control.sounds.musicRestart')}
                    />
                    <CheckboxField
                      className="text-xs"
                      checked={row.fadeOut}
                      onChange={(fadeOut) => send(p, { fadeOut })}
                      label={t('control.sounds.musicFadeOut')}
                    />
                  </div>
                </>
              ) : null}
            </div>
          );
        })}
        <div className="bg-muted/60 flex flex-col gap-1.5 px-3 py-2.5">
          <span className="text-[13px] font-semibold">{t('control.sounds.musicUnderStep')}</span>
          <div className="flex items-center gap-2">
            {sounds.musicUnderStep > 0 ? (
              <Volume2 aria-hidden className="text-muted-foreground size-3.5 shrink-0" />
            ) : (
              <VolumeX aria-hidden className="text-muted-foreground size-3.5 shrink-0" />
            )}
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              aria-label={t('control.sounds.musicUnderStep')}
              value={Math.round(sounds.musicUnderStep * 100)}
              onChange={(e) => onChange({ musicUnderStep: Number(e.target.value) / 100 })}
              className="accent-primary min-w-0 flex-1"
            />
            <span className="text-muted-foreground w-14 text-right text-xs tabular-nums">
              {sounds.musicUnderStep > 0
                ? formatPercent(sounds.musicUnderStep)
                : t('control.sounds.musicUnderStepOff')}
            </span>
          </div>
          <span className="text-muted-foreground text-xs">
            {t('control.sounds.musicUnderStepHint')}
          </span>
        </div>
      </div>
    </Disclosure>
  );
}
