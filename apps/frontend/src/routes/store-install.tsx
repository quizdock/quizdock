import { ActionButton, ActionLink } from '@/components/list-actions';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ArrowRight, CopyPlus, Download, LoaderCircle, RefreshCw, Share2 } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, buttonVariants } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { cn } from '@/lib/utils';
import { useCommunityControllerTake } from '../api/generated/community-store/community-store';
import type { InstalledQuizDto } from '../api/generated/model';
import { getQuizzesControllerListQueryKey } from '../api/generated/quizzes/quizzes';
import {
  getStoreControllerInstalledQueryKey,
  useStoreControllerInstalled,
  useStoreControllerTake,
  useStoreControllerUpdate,
} from '../api/generated/store/store';
import { ApiError } from '../api/http';
import { useRole } from '../auth/use-role';
import { PublishFromList } from './publish-from-list';
import type { CatalogueItem } from './store-catalogue';

/** What the host has of the store already: the copies they installed, the quizzes they published. */
export function useInstalled(): (source: string) => InstalledQuizDto | undefined {
  const { isHost } = useRole();
  const { data } = useStoreControllerInstalled({ query: { enabled: isHost } });
  const quizzes = isHost && data?.status === 200 ? data.data : [];
  return (source) => quizzes.find((quiz) => quiz.source === source);
}

/** What the host has of a quiz, and whether the store now holds another version of it. */
export interface Standing {
  installed?: InstalledQuizDto;
  newer: boolean;
}

/** The version of a quiz the store holds: a community quiz's file, a local or shipped one's number. */
export interface HeldVersion {
  /** A community quiz's SHA-256. */
  version?: string;
  revision?: number | null;
}

/** Whether the store went back, both numbers known: a stale index, a former file put back. */
export const isOlder = (store: number | null | undefined, held: number | null | undefined) =>
  store != null && held != null && store < held;

/**
 * Installed at a version, against the one the store holds now. One quiz may be installed as
 * shipped, by its number, and be shown from the community store, by its file: only what can be
 * compared makes a newer one.
 */
export function standingOf(
  installed: InstalledQuizDto | undefined,
  { version, revision }: HeldVersion,
): Standing {
  const at = installed?.version;
  if (!at || isOlder(revision, installed.revision)) return { installed, newer: false };
  const newer = /^\d+$/.test(at)
    ? // A shipped quiz goes forward only: an older one is no update.
      revision != null &&
      (version || !installed.source.startsWith('local:')
        ? revision > Number(at)
        : revision !== Number(at))
    : version !== undefined && version !== at;
  return { installed, newer };
}

/**
 * Updates an installed quiz: the store's version takes its place. A copy its host changed is
 * never touched: they are asked, and the new version is installed beside it.
 */
export function useUpdateInstalled() {
  const { t } = useTranslation('store');
  const update = useStoreControllerUpdate();
  const [asked, setAsked] = useState<{ answer: (beside: boolean) => void } | null>(null);
  /** `beside` installs another copy. Resolves once it is done, or given up. */
  const run = async (quizId: string, beside: () => Promise<unknown>) => {
    try {
      await update.mutateAsync({ quizId });
    } catch (e) {
      if (
        !(
          e instanceof ApiError &&
          (e.data as { code?: string } | null)?.code === 'store.copy_changed'
        )
      )
        throw e;
      const yes = await new Promise<boolean>((answer) => setAsked({ answer }));
      setAsked(null);
      if (yes) await beside();
    }
  };
  const dialog = (
    <ConfirmDialog
      open={asked !== null}
      title={t('changed.title')}
      description={t('changed.description')}
      confirmLabel={t('changed.confirm')}
      onCancel={() => asked?.answer(false)}
      onConfirm={() => asked?.answer(true)}
    />
  );
  return { run, dialog };
}

/** Installs a quiz of the store, wherever it comes from: one copy, or `another` beside it. */
export function useCopyQuiz(): (item: CatalogueItem, another: boolean) => Promise<unknown> {
  const take = useStoreControllerTake();
  const download = useCommunityControllerTake();
  return (item, another) =>
    item.kind === 'local'
      ? take.mutateAsync({ id: item.entry.id, params: another ? { another: 'true' } : undefined })
      : download.mutateAsync({ data: { key: item.entry.key, another } });
}

/** Once a copy is made: the store and My quizzes both know it. */
export function useAfterInstall(): () => Promise<void> {
  const client = useQueryClient();
  return async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: getStoreControllerInstalledQueryKey() }),
      client.invalidateQueries({ queryKey: getQuizzesControllerListQueryKey() }),
    ]);
  };
}

/** The way to a quiz the host has already, or to a selection. */
export function OpenInstalled({
  quizId,
  selectionId,
  variant = 'default',
  size = 'default',
  className,
}: {
  quizId?: string;
  selectionId?: string;
  variant?: 'default' | 'outline';
  size?: 'default' | 'sm';
  className?: string;
}) {
  const { t } = useTranslation('store');
  const look = {
    className: cn(buttonVariants({ variant, size }), className),
    children: (
      <>
        <ArrowRight aria-hidden className="size-4 rtl:rotate-180" />
        {t('open')}
      </>
    ),
  };
  return selectionId ? (
    <Link to="/selections/$selectionId" params={{ selectionId }} {...look} />
  ) : (
    <Link to="/quizzes/$quizId" params={{ quizId: quizId! }} {...look} />
  );
}

/** What the main button says, and while the copy is made. */
export function InstallLabel({
  busy,
  newer = false,
  label,
}: {
  busy: boolean;
  newer?: boolean;
  /** Said instead: how far an installation of several is. */
  label?: string;
}) {
  const { t } = useTranslation('store');
  const Icon = busy ? LoaderCircle : newer ? RefreshCw : Download;
  return (
    <>
      <Icon aria-hidden className={busy ? 'size-4 motion-safe:animate-spin' : 'size-4'} />
      {label ?? (newer ? t(busy ? 'updating' : 'update') : t(busy ? 'installing' : 'install'))}
    </>
  );
}

/**
 * A store quiz's own page: what its head offers. Install it; or open the one already there and,
 * beside it, make another copy, or bring it to the store's new version. `note` says what that gives.
 */
export function useStoreInstall({
  source,
  held,
  size,
  busy,
  disabled = false,
  waiting,
  onInstall,
  onUpdate,
}: {
  /** The quiz's identity (`store-catalogue.ts`). */
  source: string;
  /** The version the store holds. */
  held: HeldVersion;
  /** What there is to download, as shown; none for a quiz of this server. */
  size?: string;
  busy: boolean;
  disabled?: boolean;
  /** Shown in place of the main action while it runs (a download). */
  waiting?: ReactNode;
  onInstall: (another: boolean) => void;
  onUpdate: (installed: InstalledQuizDto) => void;
}): { icons: ReactNode; main: ReactNode; note: ReactNode } {
  const { t } = useTranslation(['store', 'editor']);
  const [publishing, setPublishing] = useState(false);
  const { installed, newer } = standingOf(useInstalled()(source), held);
  const off = busy || disabled;
  const said = newer
    ? t('updateNote')
    : installed
      ? t(installed.own ? 'own' : 'installed')
      : size
        ? t('copyNoteSized', { size })
        : t('copyNote');
  const note = <p role="status">{said}</p>;
  if (busy && waiting)
    return { icons: null, main: <span className="w-72 max-w-full">{waiting}</span>, note };
  if (!installed)
    return {
      icons: null,
      main: (
        <Button type="button" size="sm" disabled={off} onClick={() => onInstall(false)}>
          <InstallLabel busy={busy} />
        </Button>
      ),
      note,
    };
  if (newer)
    return {
      icons: (
        <ActionLink
          label={t('open')}
          icon={ArrowRight}
          to="/quizzes/$quizId"
          params={{ quizId: installed.quizId }}
        />
      ),
      main: (
        <Button type="button" size="sm" disabled={off} onClick={() => onUpdate(installed)}>
          <InstallLabel busy={busy} newer />
        </Button>
      ),
      note,
    };
  return {
    icons: (
      <>
        {installed.own ? null : (
          <ActionButton
            label={t('anotherCopy')}
            icon={CopyPlus}
            disabled={off}
            onClick={() => onInstall(true)}
          />
        )}
        <ActionButton
          label={t('editor:publish.open')}
          icon={Share2}
          onClick={() => setPublishing(true)}
        />
        {publishing ? (
          <PublishFromList quizId={installed.quizId} onClose={() => setPublishing(false)} />
        ) : null}
      </>
    ),
    main: <OpenInstalled quizId={installed.quizId} size="sm" />,
    note,
  };
}
