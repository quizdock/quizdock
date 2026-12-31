import type { ReleaseHistory, ReleaseNotes, VersionStatus } from '@quiz-dock/contracts';
import { ExternalLink } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Markdown } from '@/components/markdown';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Disclosure } from '@/components/ui/disclosure';
import { LoadFailed, Spinner } from '@/components/ui/loading';
import { QUIZDOCK_REPOSITORY } from '@/lib/feedback';
import { formatAgo } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useReadOperation } from './admin-api';
import { GoBack, RestorePointsCard } from './restore-points';
import { UpdateDetails } from './update-notice';

/** What the server has yet to take: the update, and the notes of every release on the way. */
const WAITING = 'border-primary/30 bg-primary/5';
/** How many releases are listed before the older ones are asked for. */
const SHOWN = 5;

function useDay() {
  const { i18n } = useTranslation();
  return (iso: string) =>
    iso
      ? new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium' }).format(new Date(iso))
      : '';
}

/**
 * Everything about versions: the update that waits, the version installed, the
 * way back and its restore points, then the notes of every release.
 */
export function VersionsPage() {
  const { t } = useTranslation('admin');
  const version = useReadOperation('version.check');
  const history = useReadOperation('version.history');
  const restore = useReadOperation('restore-points.list').data?.data;
  const writable = useReadOperation('settings.list').data?.data?.access.scope === 'write';
  const status = version.data?.data;
  if (version.isError && !status) return <LoadFailed error={version.error} />;
  if (!status) return <Spinner label={t('common:loading')} showLabel className="text-sm" />;
  const update = status.updateAvailable ? status.latest : null;
  const releases = history.data?.data;

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-5">
        {update ? (
          <VersionCard
            label={t('versions.available')}
            version={update.version}
            publishedAt={update.publishedAt}
            className={cn(WAITING, 'lg:col-span-3')}
          >
            <p className="text-muted-foreground text-sm">
              {t('update.behind', { count: status.since.length })}
            </p>
            <UpdateDetails latest={update} since={status.since} />
          </VersionCard>
        ) : null}
        <div
          className={cn(
            'grid grid-cols-1 gap-4',
            update ? 'lg:col-span-2' : 'lg:col-span-5 lg:grid-cols-2',
          )}
        >
          <VersionCard
            label={t('versions.installed')}
            version={status.current}
            publishedAt={releases?.releases.find((r) => r.state === 'installed')?.publishedAt}
          >
            <Comparison status={status} />
          </VersionCard>
          {restore ? (
            <section className="rounded-lg border p-4">
              <GoBack status={restore} />
            </section>
          ) : null}
        </div>
      </div>
      {restore ? <RestorePointsCard status={restore} writable={writable} /> : null}
      {releases ? (
        <History history={releases} />
      ) : history.isError ? (
        <LoadFailed error={history.error} />
      ) : (
        <Spinner label={t('common:loading')} showLabel className="text-sm" />
      )}
    </div>
  );
}

/** A version by its number, large: the one installed, the one to install. */
function VersionCard({
  label,
  version,
  publishedAt,
  className,
  children,
}: {
  label: string;
  version: string;
  publishedAt?: string;
  className?: string;
  children: ReactNode;
}) {
  const { t } = useTranslation('admin');
  const day = useDay();
  return (
    <section className={cn('flex flex-col gap-2 rounded-lg border p-4', className)}>
      <h2>
        <span className="text-muted-foreground block text-sm">{label}</span>
        <span className="figures text-3xl">{version}</span>
      </h2>
      {publishedAt ? (
        <p className="text-muted-foreground text-sm">
          {t('versions.published', { date: day(publishedAt) })}
        </p>
      ) : null}
      {children}
    </section>
  );
}

/** The version installed against the latest stable release, when no update waits. */
function Comparison({ status }: { status: VersionStatus }) {
  const { t, i18n } = useTranslation('admin');
  const verdict =
    status.check === 'off'
      ? 'off'
      : status.check === 'failed'
        ? 'failed'
        : !status.latest
          ? 'none'
          : status.current === 'dev'
            ? 'dev'
            : status.updateAvailable
              ? null
              : 'upToDate';
  return (
    <>
      {verdict ? <p className="text-sm">{t(`health.version.${verdict}`)}</p> : null}
      {status.checkedAt ? (
        <p className="text-muted-foreground text-xs">
          {t('health.version.checked', { when: formatAgo(status.checkedAt, i18n.language) })}
        </p>
      ) : null}
    </>
  );
}

/** Every release's notes, newest first; GitHub's own page when they are not read here. */
function History({ history }: { history: ReleaseHistory }) {
  const { t } = useTranslation('admin');
  const [all, setAll] = useState(false);
  const { releases } = history;
  // The installed one is always in sight, with what came after it.
  const shown = Math.max(SHOWN, releases.findIndex((r) => r.state === 'installed') + 1);
  const older = releases.length - shown;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-medium">{t('common:whatsNew.notes')}</h2>
      {(all ? releases : releases.slice(0, shown)).map((release) => (
        <Notes key={release.version} release={release} />
      ))}
      {releases.length ? null : <OnGitHub url={`${QUIZDOCK_REPOSITORY}/releases`} />}
      {older > 0 && !all ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="self-center"
          onClick={() => setAll(true)}
        >
          {t('versions.older', { count: older })}
        </Button>
      ) : null}
    </section>
  );
}

function Notes({ release }: { release: ReleaseNotes }) {
  const { t } = useTranslation('admin');
  const day = useDay();
  const { version, state, announcement } = release;
  return (
    <Disclosure
      defaultOpen={state !== 'older'}
      className={state === 'newer' ? WAITING : undefined}
      title={
        <>
          <span className="figures min-w-[3.5em] shrink-0 text-base">{version}</span>
          {state === 'installed' ? (
            <Badge variant="success" className="shrink-0">
              {t('versions.installed')}
            </Badge>
          ) : state === 'newer' ? (
            <Badge className="shrink-0">{t('versions.available')}</Badge>
          ) : null}
          <span className="text-muted-foreground hidden min-w-0 flex-1 truncate font-normal sm:block">
            {announcement}
          </span>
        </>
      }
      value={<span className="shrink-0">{day(release.publishedAt)}</span>}
    >
      {/* The release's own words, as written on GitHub, in their language. */}
      <div lang="en" className="flex max-w-prose flex-col gap-2 text-sm break-words">
        {announcement ? <p>{announcement}</p> : null}
        <Markdown profile="notes">{release.notes}</Markdown>
      </div>
      {release.url ? <OnGitHub url={release.url} /> : null}
    </Disclosure>
  );
}

function OnGitHub({ url }: { url: string }) {
  const { t } = useTranslation('admin');
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'self-start')}
    >
      {t('update.github')}
      <ExternalLink aria-hidden className="size-4" />
    </a>
  );
}
