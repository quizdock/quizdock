import {
  ROOM_AUDIO_STEPS,
  type RoomAudioPayload,
  type RoomSoundsPayload,
  type RoomSoundsSettings,
} from '@quiz-dock/contracts';
import { Ellipsis, Volume2, VolumeX } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Popover } from '@/components/ui/popover';
import { Tooltip } from '@/components/ui/tooltip';
import { formatPercent } from '@/lib/format';
import { cn } from '@/lib/utils';

type Shown = 'none' | 'locked' | 'muted' | 'silent' | 'playing';

/** What the button says: the room muted first, else what its projection plays. */
export function shownState(sounds: RoomSoundsPayload, audio: RoomAudioPayload | null): Shown {
  if (sounds.muted) return 'muted';
  return audio?.state ?? 'none';
}

/** A lit bar's colour: green, then amber near the top, red close to clipping. */
function barColor(i: number): string {
  if (i === ROOM_AUDIO_STEPS - 1) return 'bg-destructive';
  if (i === ROOM_AUDIO_STEPS - 2) return 'bg-warning';
  return 'bg-success';
}

/** The meter's bars, lit up to `level` (0..ROOM_AUDIO_STEPS). */
function Bars({ level, className }: { level: number; className?: string }) {
  return (
    <span aria-hidden className={cn('flex items-end gap-0.5', className)}>
      {Array.from({ length: ROOM_AUDIO_STEPS }, (_, i) => (
        <span
          key={i}
          className={cn(
            'w-[0.125em] rounded-[0.0625em] transition-[height,background-color] duration-200',
            i < level ? barColor(i) : 'bg-muted',
          )}
          style={{ height: `${4 + i * 2}px` }}
        />
      ))}
    </span>
  );
}

/**
 * The room's sound beside the gear: the icon tells what the projection plays (a meter),
 * or why nothing is heard; it opens the room's master, its mute, and the way to every
 * audio setting. The projection plays the room's sound: the console stays silent.
 */
export function RoomVolumeButton({
  sounds,
  audio,
  onChange,
  onMore,
}: {
  sounds: RoomSoundsPayload;
  audio: RoomAudioPayload | null;
  onChange: (patch: RoomSoundsSettings) => void;
  /** Opens the room's settings on their Audio tab. */
  onMore: () => void;
}) {
  const { t } = useTranslation('live');
  const shown = shownState(sounds, audio);
  const level = shown === 'playing' ? (audio?.level ?? 0) : 0;
  const label = t(`control.volume.state.${shown}`);
  return (
    <Popover
      align="end"
      className="w-44 p-3"
      trigger={({ open, toggle }) => (
        <Tooltip label={label}>
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label={`${t('control.volume.title')} · ${label}`}
            aria-expanded={open}
            onClick={toggle}
            className={cn(
              'gap-1 px-2',
              shown === 'muted' && 'border-destructive text-destructive',
              shown === 'locked' && 'border-warning text-warning-text',
              shown === 'none' && 'text-muted-foreground',
            )}
          >
            {shown === 'muted' || shown === 'none' ? (
              <VolumeX className="size-4" />
            ) : (
              <Volume2 className="size-4" />
            )}
            {shown === 'locked' ? (
              <span aria-hidden className="text-xs font-bold">
                !
              </span>
            ) : shown === 'silent' || shown === 'playing' ? (
              <Bars level={level} className="h-3.5" />
            ) : null}
          </Button>
        </Tooltip>
      )}
    >
      {(close) => (
        <div className="flex flex-col items-center gap-2.5">
          <span className="text-xs font-semibold tracking-wide uppercase">
            {t('control.volume.master')}
          </span>
          <span className="text-muted-foreground text-center text-xs leading-tight">
            {t('control.volume.fromProjection')}
          </span>
          <div className="flex h-36 items-stretch gap-3">
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              aria-label={t('control.volume.master')}
              value={Math.round(sounds.masterLevel * 100)}
              onChange={(e) => onChange({ masterLevel: Number(e.target.value) / 100 })}
              className="accent-primary h-full w-6"
              style={{ writingMode: 'vertical-lr', direction: 'rtl' }}
            />
            <span aria-hidden className="flex flex-col-reverse gap-0.5">
              {Array.from({ length: ROOM_AUDIO_STEPS }, (_, i) => (
                <span
                  key={i}
                  className={cn(
                    'w-1.5 flex-1 rounded-sm transition-colors duration-200',
                    i < level ? barColor(i) : 'bg-muted',
                  )}
                />
              ))}
            </span>
          </div>
          <span className="text-muted-foreground text-xs tabular-nums">
            {formatPercent(sounds.masterLevel)}
          </span>
          {shown === 'none' || shown === 'locked' ? (
            <p role="status" className="text-warning-text text-center text-xs leading-tight">
              {label}
            </p>
          ) : null}
          <div className="flex gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className={cn('px-2.5', sounds.muted && 'border-destructive text-destructive')}
              aria-pressed={sounds.muted}
              aria-label={t(sounds.muted ? 'control.volume.unmute' : 'control.volume.mute')}
              onClick={() => onChange({ muted: !sounds.muted })}
            >
              {sounds.muted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="px-2.5"
              aria-label={t('control.volume.more')}
              onClick={() => {
                close();
                onMore();
              }}
            >
              <Ellipsis className="size-4" />
            </Button>
          </div>
        </div>
      )}
    </Popover>
  );
}
