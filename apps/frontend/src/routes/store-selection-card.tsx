import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Fan } from '@/components/cover-fan';
import { ListActions, MAIN_ACTION_LINE } from '@/components/list-actions';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { InstalledSelectionDto } from '../api/generated/model';
import { CommunityPicture } from './community-picture';
import { cardLink, SelectionLabel, StoreCard } from './store-card';
import { InstallLabel, OpenInstalled } from './store-install';
import { StorePicture } from './store-picture';
import { quizzesFound, type StoreSelection } from './store-selections';
import type { InstallProgress } from './use-install-selection';

/** A selection's picture in the store: its author's, else the fan of its first quizzes. */
export function StoreSelectionPicture({
  selection,
  className,
}: {
  selection: StoreSelection;
  className?: string;
}) {
  if (selection.entry.picture)
    return (
      <span className={cn('block', className)}>
        <CommunityPicture entryKey={selection.entry.key} />
      </span>
    );
  return (
    <Fan
      className={className}
      quizzes={quizzesFound(selection)
        .slice(0, 3)
        .map((item) => ({
          id: item.key,
          language: item.entry.language,
          picture: <StorePicture item={item} />,
        }))}
    />
  );
}

/** What a selection holds, in a few words. */
export function SelectionFacts({ selection }: { selection: StoreSelection }) {
  const { t } = useTranslation('store');
  const questions = quizzesFound(selection).reduce((n, q) => n + q.entry.questionCount, 0);
  return (
    <>
      {t('templateCount', { count: selection.quizzes.length })} ·{' '}
      {t('questionCount', { count: questions })}
    </>
  );
}

/** While a selection is installed: which of its quizzes. */
export function progressLabel(
  t: (key: 'selection.installing', values: { at: number; of: number }) => string,
  { at, of }: InstallProgress,
): string | undefined {
  return of > 0 ? t('selection.installing', { at, of }) : undefined;
}

/** A selection among the store's quizzes. */
export function SelectionCard({
  selection,
  grid,
  label,
  installed,
  progress,
  disabled,
  error,
  onInstall,
}: {
  selection: StoreSelection;
  grid: boolean;
  /** Where it comes from. */
  label: ReactNode;
  installed: InstalledSelectionDto | undefined;
  progress: InstallProgress | null;
  disabled: boolean;
  error: string | null;
  onInstall: () => void;
}) {
  const { t } = useTranslation('store');
  const wide = grid ? undefined : MAIN_ACTION_LINE;
  return (
    <StoreCard
      grid={grid}
      picture={(className) => <StoreSelectionPicture selection={selection} className={className} />}
      labels={
        <>
          {label}
          <SelectionLabel />
        </>
      }
      title={
        <Link
          to="/community/selections/$key"
          params={{ key: selection.entry.key }}
          className={cardLink}
        >
          {selection.entry.name}
        </Link>
      }
      description={selection.entry.description}
      facts={
        <span className="text-muted-foreground text-xs">
          <SelectionFacts selection={selection} />
        </span>
      }
      action={
        <ListActions
          grid={grid}
          others={
            error ? (
              <span role="alert" className="text-destructive text-sm">
                {error}
              </span>
            ) : installed ? (
              <span role="status" className="text-muted-foreground text-sm">
                {t('selection.installed')}
              </span>
            ) : null
          }
          main={
            installed ? (
              <OpenInstalled
                selectionId={installed.selectionId}
                variant="outline"
                size="sm"
                className={wide}
              />
            ) : (
              <Button
                type="button"
                size="sm"
                className={wide}
                disabled={disabled}
                onClick={onInstall}
              >
                <InstallLabel
                  busy={progress !== null}
                  label={progress ? progressLabel(t, progress) : undefined}
                />
              </Button>
            )
          }
        />
      }
    />
  );
}
