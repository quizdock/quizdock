import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ArrowRight, CopyPlus, Download, LoaderCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { InstalledQuizDto } from '../api/generated/model';
import { getQuizzesControllerListQueryKey } from '../api/generated/quizzes/quizzes';
import {
  getStoreControllerInstalledQueryKey,
  useStoreControllerInstalled,
} from '../api/generated/store/store';
import { useRole } from '../auth/use-role';

/** A quiz of the store, as the copies made of it name it: `local:<id>`, `community:<key>`. */
export type StoreSource = `${'local' | 'community'}:${string}`;

/** What the host has of the store already: the copies they installed, the quizzes they published. */
export function useInstalled(): (source: StoreSource) => InstalledQuizDto | undefined {
  const { isHost } = useRole();
  const { data } = useStoreControllerInstalled({ query: { enabled: isHost } });
  const quizzes = isHost && data?.status === 200 ? data.data : [];
  return (source) => quizzes.find((quiz) => quiz.source === source);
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

/** The way to a quiz the host has already. */
export function OpenInstalled({
  quizId,
  main = false,
  className,
}: {
  quizId: string;
  main?: boolean;
  className?: string;
}) {
  const { t } = useTranslation('store');
  return (
    <Link
      to="/quizzes/$quizId"
      params={{ quizId }}
      className={cn(buttonVariants(main ? {} : { variant: 'outline', size: 'sm' }), className)}
    >
      <ArrowRight aria-hidden className="size-4 rtl:rotate-180" />
      {t('open')}
    </Link>
  );
}

/** What the install button says, and while the copy is made. */
export function InstallLabel({ busy }: { busy: boolean }) {
  const { t } = useTranslation('store');
  const Icon = busy ? LoaderCircle : Download;
  return (
    <>
      <Icon aria-hidden className={busy ? 'size-4 motion-safe:animate-spin' : 'size-4'} />
      {t(busy ? 'installing' : 'install')}
    </>
  );
}

/**
 * The action of a store quiz's own page: install it, or open the one already there and,
 * beside it, make another copy. Under it, what installing gives.
 */
export function StoreInstall({
  source,
  size,
  busy,
  disabled = false,
  waiting,
  onInstall,
}: {
  source: StoreSource;
  /** What there is to download, as shown; none for a quiz of this instance. */
  size?: string;
  busy: boolean;
  disabled?: boolean;
  /** Shown in place of the buttons while it runs (a download). */
  waiting?: ReactNode;
  onInstall: (another: boolean) => void;
}) {
  const { t } = useTranslation('store');
  const installed = useInstalled()(source);
  if (busy && waiting) return <span className="w-72 max-w-full">{waiting}</span>;
  return (
    <span className="flex flex-col gap-1.5 sm:items-end">
      <span className="flex flex-wrap gap-2">
        {installed ? (
          <>
            {installed.own ? null : (
              <Button
                type="button"
                variant="outline"
                disabled={busy || disabled}
                onClick={() => onInstall(true)}
              >
                <CopyPlus aria-hidden className="size-4" />
                {t('anotherCopy')}
              </Button>
            )}
            <OpenInstalled quizId={installed.quizId} main />
          </>
        ) : (
          <Button type="button" disabled={busy || disabled} onClick={() => onInstall(false)}>
            <InstallLabel busy={busy} />
          </Button>
        )}
      </span>
      <span role="status" className="text-muted-foreground text-xs">
        {installed
          ? t(installed.own ? 'own' : 'installed')
          : size
            ? t('copyNoteSized', { size })
            : t('copyNote')}
      </span>
    </span>
  );
}
