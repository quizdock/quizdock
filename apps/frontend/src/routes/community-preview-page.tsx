import { LikeButton } from '@/components/like-button';
import { StoreTermsLine, tagWords } from '@/components/store-terms-line';
import { useEffect, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, Globe } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { LoadFailed, PageLoading } from '@/components/ui/loading';
import { Notice } from '@/components/ui/notice';
import { PageTitle } from '@/components/ui/page-title';
import { MediaUrlContext } from '@/lib/media-url';
import {
  useCommunityControllerPreview,
  useCommunityControllerTake,
} from '../api/generated/community-store/community-store';
import { apiErrorText, getAuthHeaders } from '../api/http';
import { useRole } from '../auth/use-role';
import { nativeName } from '../i18n/languages';
import { communityPreviewRoute } from '../router';
import type { CommunityPreviewDto } from '../api/generated/model';
import { QuizStepsPreview } from './quiz-steps-preview';
import { DownloadBar, originOf } from './community-origin';
import { StoreInstall, useAfterInstall, useUpdateInstalled } from './store-install';
import { formatBytes } from '@/lib/format';

export function CommunityPreviewPage() {
  const { t } = useTranslation('store');
  const { key } = communityPreviewRoute.useParams();
  const { isHost } = useRole();
  const preview = useCommunityControllerPreview(key, { query: { enabled: isHost, retry: false } });
  if (!isHost) return <Notice tone="warning">{t('takeNeedsHost')}</Notice>;
  if (preview.isPending) return <PageLoading />;
  if (!preview.data)
    return <LoadFailed error={preview.error} notFound={t('errors:store.entry_not_found')} />;
  return <CommunityPreview key={key} entry={preview.data.data} />;
}

function CommunityPreview({ entry }: { entry: CommunityPreviewDto }) {
  const { t, i18n } = useTranslation('store');
  const afterInstall = useAfterInstall();
  const update = useUpdateInstalled();
  const [updating, setUpdating] = useState(false);
  const [updateError, setUpdateError] = useState<unknown>(null);
  const take = useCommunityControllerTake();
  // Binary reads need the local user's header too: an img/video src cannot add it.
  // Blob URLs let the existing quiz preview render images, Markdown and sound in
  // both local and OIDC modes without making the media endpoint public.
  const [media, setMedia] = useState<Record<string, string> | null>(null);
  const [mediaError, setMediaError] = useState<unknown>(null);
  useEffect(() => {
    const abort = new AbortController();
    const urls: string[] = [];
    const resolved: Record<string, string> = {};
    const queue = Object.entries(entry.media);
    setMedia(null);
    setMediaError(null);
    void Promise.all(
      Array.from({ length: Math.min(4, queue.length) }, async () => {
        let next: [string, string] | undefined;
        while ((next = queue.shift())) {
          const [id, path] = next;
          const response = await fetch(path, {
            headers: getAuthHeaders(),
            credentials: 'same-origin',
            signal: abort.signal,
          });
          if (!response.ok) throw new Error('Media could not be loaded');
          const blob = await response.blob();
          if (abort.signal.aborted) return;
          const url = URL.createObjectURL(blob);
          urls.push(url);
          resolved[id] = url;
        }
      }),
    )
      .then(() => {
        if (!abort.signal.aborted) setMedia(resolved);
      })
      .catch((error: unknown) => {
        if (!abort.signal.aborted) {
          setMediaError(error);
          abort.abort();
        }
      });
    return () => {
      abort.abort();
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [entry.media]);
  const install = async (another: boolean) => {
    try {
      await take.mutateAsync({ data: { key: entry.key, another } });
      await afterInstall();
    } catch {
      /* The error remains next to the action. */
    }
  };
  const onUpdate = async (quizId: string) => {
    setUpdating(true);
    setUpdateError(null);
    try {
      await update.run(quizId, () => install(true));
      await afterInstall();
    } catch (e) {
      setUpdateError(e);
    } finally {
      setUpdating(false);
    }
  };
  const from = originOf(entry);
  const size = formatBytes(entry.size, i18n.language);
  const header = (
    <header className="flex flex-col gap-3">
      <Link to="/templates" className="text-muted-foreground flex w-fit items-center gap-1 text-sm">
        <ArrowLeft className="size-4" />
        {t('backToCatalogue')}
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageTitle>{entry.title}</PageTitle>
        <StoreInstall
          source={`community:${entry.key}`}
          version={entry.version}
          size={size}
          busy={take.isPending || updating}
          disabled={!!entry.invalid}
          waiting={<DownloadBar label={t('downloading', { size, origin: from.label })} />}
          onInstall={(another) => void install(another)}
          onUpdate={({ quizId }) => void onUpdate(quizId)}
        />
      </div>
      <p className="text-muted-foreground flex flex-wrap items-center gap-x-2 text-sm">
        <span className="bg-card text-foreground inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold">
          <Globe aria-hidden className="size-3" />
          {from.label}
        </span>
        <StoreTermsLine quiz={entry} className="text-foreground" />
        <span>{nativeName(entry.language)}</span>
        <span>
          {from.repository ?? entry.author} · {t('licence', { name: entry.license })}
        </span>
        {entry.tags.length > 0 ? <span>{tagWords(entry.tags)}</span> : null}
      </p>
      <div className="flex flex-wrap items-center gap-4 text-sm">
        {entry.likes ? <LikeButton entryKey={entry.key} likes={entry.likes} /> : null}
        <a
          href={entry.source}
          target="_blank"
          rel="noopener noreferrer"
          className="break-all underline"
        >
          {t('community.source', { source: entry.id })}
        </a>
        {entry.reportUrl ? (
          <a href={entry.reportUrl} target="_blank" rel="noopener noreferrer" className="underline">
            {t('community.report')}
          </a>
        ) : null}
      </div>
      {update.dialog}
      {updateError ? (
        <p role="alert" className="text-destructive text-sm">
          {apiErrorText(updateError, t('updateFailed'))}
        </p>
      ) : null}
      {take.error ? (
        <p role="alert" className="text-destructive text-sm">
          {apiErrorText(take.error, t('takeFailed'))}
        </p>
      ) : null}
    </header>
  );
  if (mediaError)
    return (
      <>
        {header}
        <LoadFailed error={mediaError} />
      </>
    );
  if (!media)
    return (
      <>
        {header}
        <PageLoading />
      </>
    );
  return (
    <MediaUrlContext.Provider value={(id) => media[id] ?? ''}>
      <QuizStepsPreview
        quiz={{
          title: entry.title,
          description: entry.description,
          questionCount: entry.questionCount,
          ownerName: entry.author,
          tags: entry.tags,
          license: entry.license,
          questions: entry.questions,
          slides: entry.slides,
        }}
        header={header}
      />
    </MediaUrlContext.Provider>
  );
}
