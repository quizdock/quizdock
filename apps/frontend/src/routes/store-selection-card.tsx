import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Fan } from '@/components/cover-fan';
import { QuizPicture } from '@/components/quiz-picture';
import { ListActions, MAIN_ACTION_LINE } from '@/components/list-actions';
import { cardLink, ListCard } from '@/components/list-card';
import { Button } from '@/components/ui/button';
import type { ListView } from '@/lib/use-stored-view';
import { cn } from '@/lib/utils';
import { CommunityPicture } from './community-picture';
import { type SelectionStanding, useSelectionStanding } from './selection-standing';
import { SelectionLabel, StoreActions } from './store-card';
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
  const pictured = (picture: ReactNode) => (
    <QuizPicture language={selection.entry.language} className={cn('overflow-hidden', className)}>
      {picture}
    </QuizPicture>
  );
  if (selection.entry.picture)
    return pictured(
      selection.origins[0] === 'here' ? (
        <img
          src={`/api/v1/store/selections/${selection.entry.key}/picture?v=${selection.entry.version.slice(0, 8)}`}
          alt=""
          className="aspect-video w-full object-cover"
        />
      ) : (
        <CommunityPicture entryKey={selection.entry.key} />
      ),
    );
  return pictured(
    <Fan
      quizzes={quizzesFound(selection)
        .slice(0, 3)
        .map((item) => ({
          id: item.key,
          picture: <StorePicture item={item} />,
        }))}
    />,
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

/** While a selection is installed or updated: which of its quizzes. */
export function progressLabel(
  t: (
    key: 'selection.installing' | 'selection.updating',
    values: { at: number; of: number },
  ) => string,
  { at, of, updating }: InstallProgress,
): string | undefined {
  if (of === 0) return undefined;
  return t(updating ? 'selection.updating' : 'selection.installing', { at, of });
}

/** A selection among the store's quizzes. */
export function SelectionCard({
  selection,
  view,
  label,
  progress,
  disabled,
  error,
  onInstall,
}: {
  selection: StoreSelection;
  view: ListView;
  /** Where it comes from. */
  label: ReactNode;
  progress: InstallProgress | null;
  disabled: boolean;
  error: string | null;
  /** Installs it, or updates the one installed; none for who hosts nothing. */
  onInstall?: (standing: SelectionStanding) => void;
}) {
  const { t } = useTranslation('store');
  const grid = view === 'grid';
  const wide = grid ? undefined : MAIN_ACTION_LINE;
  const standing = useSelectionStanding(selection);
  const { installed, newer } = standing;
  return (
    <ListCard
      view={view}
      picture={(className) => <StoreSelectionPicture selection={selection} className={className} />}
      labels={
        <>
          {label}
          <SelectionLabel />
        </>
      }
      title={
        <Link
          to="/templates/selections/$key"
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
      actions={
        !onInstall ? null : (
          <StoreActions grid={grid}>
            <ListActions
              grid={grid}
              others={
                error ? (
                  <span role="alert" className="text-destructive text-sm">
                    {error}
                  </span>
                ) : installed ? (
                  <span role="status" className="text-muted-foreground text-sm">
                    {t(
                      newer
                        ? 'newVersion'
                        : installed.own
                          ? 'selection.own'
                          : 'selection.installed',
                    )}
                  </span>
                ) : null
              }
              main={
                installed && (!newer || installed.changed) ? (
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
                    onClick={() => onInstall?.(standing)}
                  >
                    <InstallLabel
                      busy={progress !== null}
                      newer={newer}
                      label={progress ? progressLabel(t, progress) : undefined}
                    />
                  </Button>
                )
              }
            />
          </StoreActions>
        )
      }
    />
  );
}
