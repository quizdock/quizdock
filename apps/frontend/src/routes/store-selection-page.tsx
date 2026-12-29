import { Link } from '@tanstack/react-router';
import { ArrowLeft, Ban, Check, CopyPlus, Download } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { QuizPicture } from '@/components/quiz-picture';
import { Button } from '@/components/ui/button';
import { LoadFailed, PageLoading } from '@/components/ui/loading';
import { Notice } from '@/components/ui/notice';
import { PageTitle } from '@/components/ui/page-title';
import { formatBytes } from '@/lib/format';
import { cn } from '@/lib/utils';
import { apiErrorText } from '../api/http';
import { useRole } from '../auth/use-role';
import { nativeName } from '../i18n/languages';
import { storeSelectionRoute } from '../router';
import { originOf } from './community-origin';
import { OriginLabel } from './store-card';
import type { CatalogueItem } from './store-catalogue';
import { InstallLabel, OpenInstalled, useInstalled } from './store-install';
import { StorePicture } from './store-picture';
import { progressLabel, SelectionFacts, StoreSelectionPicture } from './store-selection-card';
import { quizzesFound, type StoreSelection } from './store-selections';
import { useInstalledSelections, useInstallSelection } from './use-install-selection';
import { useStoreCatalogue } from './use-store-catalogue';

/** A selection of the store (SPECIFICATIONS-STORE-SELECTIONS §4): what it holds, and what installing it brings. */
export function StoreSelectionPage() {
  const { t } = useTranslation('store');
  const { key } = storeSelectionRoute.useParams();
  const { isHost } = useRole();
  const { selections, loading, communityError } = useStoreCatalogue();
  const selection = selections.find((s) => s.entry.key === key);
  if (!isHost) return <Notice tone="warning">{t('selection.needsHost')}</Notice>;
  if (loading) return <PageLoading />;
  if (communityError) return <LoadFailed error={communityError} />;
  return (
    <section className="flex flex-col gap-6">
      <Link to="/templates" className="text-muted-foreground flex w-fit items-center gap-1 text-sm">
        <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden />
        {t('backToCatalogue')}
      </Link>
      {selection ? (
        <Selection selection={selection} />
      ) : (
        <Notice tone="warning">{t('selection.gone')}</Notice>
      )}
    </section>
  );
}

function Selection({ selection }: { selection: StoreSelection }) {
  const { t, i18n } = useTranslation('store');
  const quizInstalled = useInstalled();
  const installed = useInstalledSelections()(selection.source);
  const { run, progress } = useInstallSelection();
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState(0);
  const { entry } = selection;
  const from = originOf(entry);

  const found = quizzesFound(selection);
  const lacking = found.filter((item) => !quizInstalled(item.source));
  const size = lacking.reduce((n, i) => n + (i.kind === 'community' ? i.entry.size : 0), 0);
  const have = found.length - lacking.length;
  const install = async (another: boolean) => {
    setError(null);
    try {
      setMissing((await run(selection, another)).missing.length);
    } catch (e) {
      setError(apiErrorText(e, t('selection.failed')));
    }
  };
  const note = [
    lacking.length === 0
      ? t('selection.nothingToInstall')
      : size > 0
        ? `${t('selection.toInstallSized', { count: lacking.length, size: formatBytes(size, i18n.language) })}.`
        : `${t('selection.toInstall', { count: lacking.length })}.`,
    lacking.length > 0 && have > 0 ? t('selection.have', { count: have }) : null,
  ];
  const label = (
    <InstallLabel busy={!!progress} label={progress ? progressLabel(t, progress) : undefined} />
  );
  return (
    <>
      <header className="grid items-start gap-6 md:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
        <span className="group overflow-hidden rounded-lg border">
          <StoreSelectionPicture selection={selection} />
        </span>
        <div className="flex flex-col gap-3">
          <PageTitle>{entry.name}</PageTitle>
          {entry.description ? <p>{entry.description}</p> : null}
          <p className="text-muted-foreground flex flex-wrap items-center gap-2 text-sm">
            <span className="text-foreground">
              <OriginLabel origin={selection.origins[0]} from={from.label} />
            </span>
            <span>
              <SelectionFacts selection={selection} />
            </span>
          </p>
          {installed ? null : (
            <p className="bg-muted rounded-md px-4 py-2 text-sm">
              {note.filter(Boolean).join(' ')}
            </p>
          )}
          <span className="flex flex-wrap gap-2">
            {installed ? (
              <>
                <OpenInstalled selectionId={installed.selectionId} />
                <Button
                  type="button"
                  variant="outline"
                  disabled={!!progress}
                  onClick={() => void install(true)}
                >
                  {progress ? (
                    label
                  ) : (
                    <>
                      <CopyPlus aria-hidden className="size-4" />
                      {t('anotherCopy')}
                    </>
                  )}
                </Button>
              </>
            ) : (
              <Button
                type="button"
                disabled={!!progress || found.length === 0}
                onClick={() => void install(false)}
              >
                {label}
              </Button>
            )}
          </span>
          {installed && !missing ? (
            <span role="status" className="text-muted-foreground text-sm">
              {t('selection.installed')}
            </span>
          ) : null}
          {missing > 0 ? (
            <Notice tone="warning">{t('selection.missing', { count: missing })}</Notice>
          ) : null}
          {error ? (
            <p role="alert" className="text-destructive text-sm">
              {error}
            </p>
          ) : null}
        </div>
      </header>
      <div className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{t('selection.content')}</h2>
        <ol className="flex flex-col gap-2">
          {selection.quizzes.map(({ source, item }, i) => (
            <Line
              key={source}
              place={i + 1}
              source={source}
              item={item}
              installed={!!quizInstalled(source)}
            />
          ))}
        </ol>
      </div>
    </>
  );
}

/** One of its quizzes, and what becomes of it. */
function Line({
  place,
  source,
  item,
  installed,
}: {
  place: number;
  source: string;
  item: CatalogueItem | null;
  installed: boolean;
}) {
  const { t } = useTranslation('store');
  const [Icon, said] = installed
    ? ([Check, t('selection.quiz.installed')] as const)
    : item
      ? ([Download, t('selection.quiz.toInstall')] as const)
      : ([Ban, t('selection.quiz.notFound')] as const);
  const className =
    "font-semibold after:absolute after:inset-0 after:content-[''] min-w-0 truncate";
  return (
    <li
      className={cn(
        'relative grid grid-cols-[1.25rem_5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-1 rounded-lg border p-3 sm:grid-cols-[1.25rem_6rem_minmax(0,1fr)_auto]',
        item ? 'hover:bg-accent/60 transition-colors' : 'border-dashed',
      )}
    >
      <span className="text-muted-foreground tabular-nums">{place}</span>
      {item ? (
        <QuizPicture language={item.entry.language} className="overflow-hidden rounded-sm border">
          <StorePicture item={item} />
        </QuizPicture>
      ) : (
        <span className="bg-muted block aspect-video rounded-sm" />
      )}
      <span className="flex min-w-0 flex-col">
        {!item ? (
          <span className="text-muted-foreground break-all">{source}</span>
        ) : item.kind === 'local' ? (
          <Link
            to="/templates/$templateId"
            params={{ templateId: item.entry.id }}
            className={className}
          >
            {item.entry.title}
          </Link>
        ) : (
          <Link to="/community/$key" params={{ key: item.entry.key }} className={className}>
            {item.entry.title}
          </Link>
        )}
        {item ? (
          <span className="text-muted-foreground text-sm">
            {t('questionCount', { count: item.entry.questionCount })} ·{' '}
            {nativeName(item.entry.language)}
          </span>
        ) : null}
      </span>
      <span
        className={cn(
          'col-start-3 flex items-center gap-1.5 text-sm sm:col-start-auto',
          item && !installed ? 'text-link font-medium' : 'text-muted-foreground',
        )}
      >
        <Icon aria-hidden className="size-4 shrink-0" />
        {said}
      </span>
    </li>
  );
}
