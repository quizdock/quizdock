import { ExternalLink, Images, Play, Search, SearchX, Square, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Input } from '@/components/ui/input';
import type { MediaKind } from '@/lib/media-prepare';
import { apiErrorText } from '../api/http';
import {
  useMediaControllerLinks,
  useMediaControllerInstance,
  useMediaControllerList,
  useMediaControllerRemove,
} from '../api/generated/media/media';
import type { MediaLibraryItemDto } from '../api/generated/model';
import { formatDimensions } from '@/lib/dimensions';
import { Waveform } from '../game/media/waveform';
import { Spinner } from '@/components/ui/loading';
import { Modal } from '@/components/ui/modal';
import { EmptyState } from '@/components/ui/empty-state';
import { formatDate } from '@/lib/format';
import { getMixer } from '../game/media/audio-mixer';

const SEARCH_DELAY_MS = 250;

/** How an entry is named: its file name, else (a media from before names were kept) its date. */
const labelOf = (item: MediaLibraryItemDto) => item.name ?? formatDate(item.createdAt);

const duration = (ms: number | null) => {
  if (!ms) return null;
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/**
 * The author's media of one kind, to put one to a new use (#53): one entry per
 * file, what it is used by, and the unused ones can go. Below, the free
 * libraries to look in when nothing here fits. A `Modal`, like the confirmations.
 */
export function MediaLibraryDialog({
  open,
  kind,
  onPick,
  onClose,
}: {
  open: boolean;
  kind: MediaKind;
  onPick: (item: MediaLibraryItemDto) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation('editor');
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [toDelete, setToDelete] = useState<MediaLibraryItemDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The one entry heard (or seen) before picking it, and how far it is played.
  const [previewing, setPreviewing] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const preview = (id: string | null) => {
    setProgress(0);
    setPreviewing(id);
  };

  // Opened, the dialog is the only thing heard: what plays on the page stops (its
  // players pause, the game's mixer holds), and the mixer comes back once it closes.
  useEffect(() => {
    if (!open) return;
    document.querySelectorAll('audio, video').forEach((m) => (m as HTMLMediaElement).pause());
    const ctx = getMixer()?.ctx;
    const held = ctx?.state === 'running';
    if (held) void ctx?.suspend();
    return () => {
      preview(null);
      if (held) void ctx?.resume();
    };
  }, [open]);

  useEffect(() => {
    const timer = setTimeout(() => setQ(search.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [search]);

  // The author's own media, or the instance's (#62), provided by its administrators.
  const [source, setSource] = useState<'mine' | 'instance'>('mine');
  const filter = { kind, ...(q ? { q } : {}) };
  const mine = useMediaControllerList(filter, { query: { enabled: open && source === 'mine' } });
  const shared = useMediaControllerInstance(filter, {
    query: { enabled: open && source === 'instance' },
  });
  const list = source === 'mine' ? mine : shared;
  const links = useMediaControllerLinks({ query: { enabled: open, staleTime: Infinity } });
  const remove = useMediaControllerRemove();
  const items = list.data?.data ?? [];
  const elsewhere = (links.data?.data ?? []).filter((l) => l.kinds.includes(kind));

  const confirmDelete = async () => {
    if (!toDelete) return;
    const item = toDelete;
    setToDelete(null);
    setError(null);
    try {
      await remove.mutateAsync({ id: item.id });
      await mine.refetch();
    } catch (err) {
      setError(apiErrorText(err, t('media.library.deleteError')));
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      aria-labelledby="media-library-title"
      className="w-[94vw] max-w-3xl"
    >
      <div className="flex max-h-[85dvh] flex-col gap-4 p-5">
        <header className="flex items-center justify-between gap-2">
          <h2 id="media-library-title" className="text-lg font-semibold">
            {t(`media.library.title.${kind}`)}
          </h2>
          <Button type="button" variant="ghost" size="sm" onClick={onClose}>
            <X className="size-4" />
            <span className="sr-only">{t('common:close')}</span>
          </Button>
        </header>

        <div role="tablist" className="bg-muted flex w-fit gap-1 rounded-md p-1 text-sm">
          {(['mine', 'instance'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={source === tab}
              onClick={() => setSource(tab)}
              className={
                source === tab
                  ? 'bg-background rounded px-3 py-1 font-medium shadow-sm'
                  : 'text-muted-foreground rounded px-3 py-1'
              }
            >
              {t(`media.library.tab.${tab}`)}
            </button>
          ))}
        </div>

        <label className="relative">
          <Search className="text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('media.library.search')}
            aria-label={t('media.library.search')}
            className="pl-8"
          />
        </label>

        {error ? (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        ) : null}

        <div className="min-h-24 overflow-y-auto">
          {list.isLoading ? (
            <Spinner label={t('common:loading')} showLabel className="text-sm" />
          ) : items.length === 0 ? (
            <EmptyState icon={q ? SearchX : Images}>
              {q
                ? t('media.library.noMatch')
                : source === 'instance'
                  ? t('media.library.instanceEmpty')
                  : t('media.library.empty')}
            </EmptyState>
          ) : (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {items.map((item) => (
                <li key={item.id} className="flex flex-col gap-1">
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => {
                        preview(null);
                        onPick(item);
                      }}
                      className="hover:ring-primary focus-visible:ring-primary bg-muted flex aspect-video w-full items-center justify-center overflow-hidden rounded-md border hover:ring-2 focus-visible:ring-2 focus-visible:outline-none"
                      aria-label={t('media.library.pick', { name: labelOf(item) })}
                    >
                      <Thumbnail
                        item={item}
                        playing={previewing === item.id}
                        progress={previewing === item.id ? progress : 0}
                        onProgress={setProgress}
                        onEnded={() => preview(null)}
                      />
                    </button>
                    {item.kind === 'image' ? null : (
                      <button
                        type="button"
                        onClick={() => preview(previewing === item.id ? null : item.id)}
                        className="focus-visible:ring-primary absolute top-1 left-1 flex size-8 items-center justify-center rounded-full bg-black/70 text-white hover:bg-black/85 focus-visible:ring-2 focus-visible:outline-none"
                        aria-label={t(
                          previewing === item.id
                            ? 'media.library.stopPreview'
                            : `media.library.preview.${item.kind}`,
                          { name: labelOf(item) },
                        )}
                      >
                        {previewing === item.id ? (
                          <Square aria-hidden className="size-3.5 fill-current" />
                        ) : (
                          <Play aria-hidden className="size-4 fill-current" />
                        )}
                      </button>
                    )}
                  </div>
                  <span className="truncate text-sm" title={item.name ?? undefined}>
                    {labelOf(item)}
                  </span>
                  {formatDimensions(item.width, item.height) ? (
                    <span className="text-muted-foreground text-xs tabular-nums">
                      {formatDimensions(item.width, item.height)}
                    </span>
                  ) : null}
                  {source === 'instance' ? (
                    item.credit ? (
                      <span className="text-muted-foreground truncate text-xs" title={item.credit}>
                        {item.credit}
                      </span>
                    ) : null
                  ) : (
                    <span className="text-muted-foreground flex items-center justify-between gap-1 text-xs">
                      {item.usedIn > 0
                        ? t('media.library.usedIn', { count: item.usedIn })
                        : item.inSelection
                          ? t('media.library.inSelection')
                          : item.inHistory
                            ? t('media.library.inHistory')
                            : t('media.library.unused')}
                      {item.usedIn === 0 && !item.inSelection && !item.inHistory ? (
                        <button
                          type="button"
                          onClick={() => setToDelete(item)}
                          className="hover:text-destructive"
                          aria-label={t('media.library.delete', { name: labelOf(item) })}
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      ) : null}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        {elsewhere.length > 0 ? (
          <footer className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 border-t pt-3 text-sm">
            <span>{t('media.library.findElsewhere')}</span>
            {elsewhere.map((link) => (
              <a
                key={link.url}
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-foreground inline-flex items-center gap-1 underline-offset-2 hover:underline"
              >
                {link.name}
                <ExternalLink className="size-3" />
              </a>
            ))}
            <span className="basis-full text-xs">{t('media.library.creditReminder')}</span>
          </footer>
        ) : null}
      </div>

      <ConfirmDialog
        open={toDelete !== null}
        title={t('media.library.deleteTitle')}
        description={t('media.library.deleteDescription')}
        confirmLabel={t('media.library.deleteConfirm')}
        destructive
        onConfirm={() => void confirmDelete()}
        onCancel={() => setToDelete(null)}
      />
    </Modal>
  );
}

/**
 * An entry's face: its image, its video's first frame, its sound's waveform. Previewed,
 * the video plays with its sound and the waveform fills as the sound is heard.
 */
function Thumbnail({
  item,
  playing,
  progress,
  onProgress,
  onEnded,
}: {
  item: MediaLibraryItemDto;
  playing: boolean;
  progress: number;
  onProgress: (share: number) => void;
  onEnded: () => void;
}) {
  const ref = useRef<HTMLMediaElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (playing) {
      el.currentTime = 0;
      Promise.resolve(el.play()).catch(() => onEnded());
    } else {
      el.pause();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- follows `playing` only
  }, [playing]);
  const follow = (e: { currentTarget: HTMLMediaElement }) => {
    const el = e.currentTarget;
    if (el.duration > 0) onProgress(el.currentTime / el.duration);
  };
  if (item.kind === 'image') {
    return (
      <img src={item.url} alt={item.alt ?? ''} loading="lazy" className="size-full object-cover" />
    );
  }
  if (item.kind === 'video') {
    return (
      <span className="relative size-full">
        {/* The first frame, fetched with the metadata only; previewed, it plays heard. */}
        <video
          ref={(el) => {
            ref.current = el;
          }}
          src={playing ? item.url : `${item.url}#t=0.1`}
          preload="metadata"
          muted={!playing}
          playsInline
          onEnded={onEnded}
          className="size-full object-cover"
        />
        <DurationBadge ms={item.durationMs} />
      </span>
    );
  }
  return (
    <span className="relative flex size-full items-center px-2">
      <Waveform peaks={item.peaks} progress={progress} size="M" className="w-full" />
      {playing ? (
        <audio
          ref={(el) => {
            ref.current = el;
          }}
          src={item.url}
          onTimeUpdate={follow}
          onEnded={onEnded}
        />
      ) : null}
      <DurationBadge ms={item.durationMs} />
    </span>
  );
}

function DurationBadge({ ms }: { ms: number | null }) {
  const text = duration(ms);
  if (!text) return null;
  return (
    <span className="absolute right-1 bottom-1 rounded bg-black/70 px-1 text-xs text-white">
      {text}
    </span>
  );
}
