import { LanguageLabel } from '@/components/language-label';
import {
  audienceOf,
  difficultyOf,
  domainOf,
  UNSPECIFIED_LANGUAGE,
  isInLanguage,
} from '@quiz-dock/contracts';
import { Link } from '@tanstack/react-router';
import {
  LayoutGrid,
  LibraryBig,
  List as ListIcon,
  ListChecks,
  SearchX,
  Share2,
} from 'lucide-react';
import { type ReactNode, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LikeButton } from '@/components/like-button';
import { IconAction, iconAction, ListActions, MAIN_ACTION_LINE } from '@/components/list-actions';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Notice } from '@/components/ui/notice';
import { Pagination } from '@/components/ui/pagination';
import { Segmented } from '@/components/ui/segmented';
import { FilterField } from '@/components/ui/filter-field';
import { Select } from '@/components/ui/select';
import { StoreTermsLine, tagWords } from '@/components/store-terms-line';
import { formatBytes } from '@/lib/format';
import { useStoreTerms } from '@/lib/store-terms';
import { fold } from '@/lib/text';
import { useStoredChoice } from '@/lib/use-stored-choice';
import { useStoredView } from '@/lib/use-stored-view';
import { cn } from '@/lib/utils';
import { apiErrorText } from '../api/http';
import { useRole } from '../auth/use-role';
import { languageName, nativeName } from '../i18n/languages';
import { ListSkeleton, LoadFailed } from '@/components/ui/loading';
import { QuizPicture } from '@/components/quiz-picture';
import { QuizzesHeader } from '@/components/quizzes-header';
import { EmptyState } from '@/components/ui/empty-state';
import { DownloadBar, originOf, ORIGINS } from './community-origin';
import { PublishFromList } from './publish-from-list';
import { cardLink, OriginLabel, StoreCard } from './store-card';
import type { CatalogueItem } from './store-catalogue';
import {
  InstallLabel,
  OpenInstalled,
  type Standing,
  standingOf,
  useAfterInstall,
  useCopyQuiz,
  useInstalled,
  useUpdateInstalled,
} from './store-install';
import { StorePicture } from './store-picture';
import { SelectionCard } from './store-selection-card';
import { quizzesFound, type StoreSelection } from './store-selections';
import { useInstallSelection } from './use-install-selection';
import { useStoreCatalogue } from './use-store-catalogue';

const PAGE_SIZE = 20;
/** The language filter's first choice: no language tag reads so. */
const ALL_LANGUAGES = '*';

const FILTERS = ['language', 'category', 'difficulty', 'audience', 'origin'] as const;
type Filter = (typeof FILTERS)[number];
/** The value each filter is set to; '' for all. */
type Wanted = Record<Filter, string>;
const NO_TERMS = { category: '', difficulty: '', audience: '', origin: '' };

/** What each filter reads on a quiz; a category not in the list counts as the catch-all. */
const READ_QUIZ: Record<Filter, (i: CatalogueItem) => (string | null)[]> = {
  language: ({ entry }) => [entry.language],
  category: ({ entry }) => [domainOf(entry.domain)],
  difficulty: ({ entry }) => [difficultyOf(entry.difficulty)],
  audience: ({ entry }) => [audienceOf(entry.audience)],
  // A shipped quiz shown as the project publishes it is found under both.
  origin: ({ origins }) => origins,
};
/** A selection is found by any of its quizzes, but for where it comes from. */
const read = (filter: Filter, item: StoreItem): (string | null)[] =>
  !isSelection(item)
    ? READ_QUIZ[filter](item)
    : filter === 'origin'
      ? item.origins
      : [
          ...(filter === 'language' ? [item.entry.language] : []),
          ...quizzesFound(item).flatMap(READ_QUIZ[filter]),
        ];
/** Whether a filter set to `value` keeps it. */
const keeps = (filter: Filter, item: StoreItem, value: string): boolean =>
  read(filter, item).some((said) =>
    filter === 'language' ? isInLanguage(said!, value) : said === value,
  );

type StoreItem = CatalogueItem | StoreSelection;
const isSelection = (item: StoreItem): item is StoreSelection => item.kind === 'selection';
const titleOf = (item: StoreItem) => (isSelection(item) ? item.entry.name : item.entry.title);
const questionsOf = (item: StoreItem): number =>
  isSelection(item)
    ? quizzesFound(item).reduce((n, quiz) => n + quiz.entry.questionCount, 0)
    : item.entry.questionCount;

/**
 * The store: the quizzes the hosts of this instance offered and, when the
 * instance reads it, the community store's, in one list. Each card says where
 * its quiz comes from; installing one from the community downloads it, and the
 * card shows that wait and its failure where the person looks, then the way to
 * the quiz: they stay in the store.
 */
export function TemplatesPage() {
  const { t, i18n } = useTranslation(['store', 'dashboard', 'common']);
  const installed = useInstalled();
  const afterInstall = useAfterInstall();
  const { isHost } = useRole();
  const { community, items, selections, loading, error, communityError, unavailable } =
    useStoreCatalogue();
  const copy = useCopyQuiz();
  const installSelection = useInstallSelection();
  // One install at a time: its card says so, a failure stays on its card.
  const [taking, setTaking] = useState<string | null>(null);
  const [failed, setFailed] = useState<Record<string, string>>({});

  const update = useUpdateInstalled();
  /** Runs what a card asked for, its failure kept on it. */
  const onCard = async (key: string, fallback: string, work: () => Promise<unknown>) => {
    setTaking(key);
    setFailed((all) => Object.fromEntries(Object.entries(all).filter(([at]) => at !== key)));
    try {
      await work();
    } catch (e) {
      setFailed((all) => ({ ...all, [key]: apiErrorText(e, fallback) }));
    } finally {
      setTaking(null);
    }
  };
  /** Installs a quiz, or brings the copy already there to the store's version. */
  const onTake = (item: CatalogueItem, { installed: mine, newer }: Standing) =>
    onCard(
      item.key,
      t(newer ? 'updateFailed' : item.kind === 'local' ? 'takeFailed' : 'downloadFailed'),
      async () => {
        if (mine && newer) await update.run(mine.quizId, () => copy(item, true));
        else await copy(item, false);
        await afterInstall();
      },
    );
  const [publishing, setPublishing] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'recent' | 'title' | 'questions'>('recent');
  // Any language, whether the interface speaks it or not. Not chosen yet: see `language`.
  const [chosen, setLanguage] = useStoredChoice<string>(
    'quizdock.templates.language',
    () => true,
    () => '',
  );
  const [terms, setTerms] = useState(NO_TERMS);
  // On a phone, the filters are behind one button.
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [page, setPage] = useState(1);
  // A gallery by default: a template is chosen on what it shows.
  const [view, setView] = useStoredView('quizdock.templates.view', 'grid');

  // Asked for only while the store has some: quizzes, selections, or both.
  const [wantedKind, setKind] = useState<'all' | 'quizzes' | 'selections'>('all');
  const kind = selections.length > 0 ? wantedKind : 'all';
  const all = useMemo<StoreItem[]>(
    () => [...(kind === 'quizzes' ? [] : selections), ...(kind === 'selections' ? [] : items)],
    [kind, selections, items],
  );
  const names = useStoreTerms();
  const languages = useMemo(() => {
    const said = new Set([...items, ...selections].flatMap((i) => read('language', i) as string[]));
    said.delete(UNSPECIFIED_LANGUAGE);
    return said;
  }, [items, selections]);
  // The one last chosen, else the host's own when some quiz speaks it, else all of them.
  const language =
    chosen === ALL_LANGUAGES || languages.has(chosen)
      ? chosen
      : languages.has(i18n.language)
        ? i18n.language
        : ALL_LANGUAGES;
  const wanted = useMemo<Wanted>(
    () => ({ ...terms, language: language === ALL_LANGUAGES ? '' : language }),
    [terms, language],
  );
  /** What the search and the filters leave, one of these left out to count its choices. */
  const { shown, countOf } = useMemo(() => {
    const needle = fold(search);
    const words = (i: CatalogueItem) => [
      i.entry.title,
      i.kind === 'local' ? i.entry.author.name : i.entry.author,
      names.categoryOf(i.entry),
      // "pop culture" finds pop-culture.
      ...i.entry.tags,
      ...i.entry.tags.map((tag) => tag.replaceAll('-', ' ')),
    ];
    const found = all.filter((i) => {
      // A selection by its quizzes too.
      const said = isSelection(i)
        ? [i.entry.name, i.entry.author, ...quizzesFound(i).flatMap(words)]
        : words(i);
      return !needle || fold([...said, i.entry.description].join(' ')).includes(needle);
    });
    const kept = (i: StoreItem, but?: Filter) =>
      FILTERS.every((f) => f === but || !wanted[f] || keeps(f, i, wanted[f]));
    const sorted = found.filter((i) => kept(i));
    if (sort === 'title')
      sorted.sort((a, b) => titleOf(a).localeCompare(titleOf(b), i18n.language));
    else if (sort === 'questions') sorted.sort((a, b) => questionsOf(b) - questionsOf(a));
    // A quiz without a date goes after the dated ones.
    else sorted.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
    return {
      shown: sorted,
      countOf: (filter: Filter, code: string) =>
        found.filter((i) => kept(i, filter) && keeps(filter, i, code)).length,
    };
  }, [all, search, wanted, names, sort, i18n.language]);
  // Each filter's choices: the values some quiz has, whatever the other filters leave of them.
  const filters = useMemo(() => {
    const some = (f: Filter, all: { code: string; name: string }[]) =>
      all.filter((o) => items.some((i) => read(f, i).includes(o.code)));
    return [
      {
        id: 'language' as const,
        label: t('dashboard:filterLanguage'),
        all: t('dashboard:languageAll'),
        options: [...languages]
          .map((code) => ({ code, name: nativeName(code) }))
          .sort((a, b) => a.name.localeCompare(b.name)),
      },
      {
        id: 'category' as const,
        label: t('categoryLabel'),
        all: t('categoryAll'),
        options: some('category', names.categories),
      },
      {
        id: 'difficulty' as const,
        label: t('difficultyLabel'),
        all: t('difficultyAll'),
        options: some('difficulty', names.difficulties),
      },
      {
        id: 'audience' as const,
        label: t('audienceLabel'),
        all: t('audienceAll'),
        options: some('audience', names.audiences),
      },
      {
        id: 'origin' as const,
        label: t('origin.label'),
        all: t('origin.any'),
        options: some(
          'origin',
          ORIGINS.map((code) => ({ code, name: t(`origin.${code}`) })),
        ),
      },
      // Every quiz has a language and an origin: a single one leaves nothing to choose.
    ].filter((f) => f.options.length > (f.id === 'language' || f.id === 'origin' ? 1 : 0));
  }, [items, languages, names, t]);
  const inUse = filters.filter((f) => wanted[f.id]).length;

  const pageCount = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  const current = Math.min(page, pageCount);
  const visible = shown.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const bytes = (n: number) => formatBytes(n, i18n.language);
  const reset = () => setPage(1);
  const quizCount = shown.filter((i) => !isSelection(i)).length;
  const selectionCount = shown.length - quizCount;

  return (
    <section className="flex flex-col gap-6">
      <QuizzesHeader />
      {update.dialog}
      <header className="flex flex-col gap-1">
        <p className="text-muted-foreground max-w-prose text-sm">
          {community ? t('introCommunity') : t('intro')}
        </p>
      </header>

      {loading && !items.length ? <ListSkeleton variant="grid" rows={6} /> : null}

      {error ? <LoadFailed error={error} /> : null}
      {communityError ? <LoadFailed error={communityError} /> : null}
      {unavailable ? <Notice tone="warning">{t('community.unavailable')}</Notice> : null}
      {!loading && !error && items.length === 0 ? <EmptyCatalogue /> : null}

      {items.length > 0 ? (
        <>
          <div className="flex flex-wrap items-end gap-3">
            <FilterField
              label={t('search')}
              className="basis-0 sm:flex-1 sm:basis-full lg:flex-[1.6] lg:basis-0"
            >
              <Input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  reset();
                }}
                placeholder={t('searchPlaceholder')}
                className="text-foreground"
              />
            </FilterField>
            {filters.length > 0 ? (
              <Button
                type="button"
                variant="outline"
                className="sm:hidden"
                aria-expanded={filtersOpen}
                onClick={() => setFiltersOpen(!filtersOpen)}
              >
                {inUse > 0 ? t('filtersOn', { count: inUse }) : t('filters')}
              </Button>
            ) : null}
            {filters.map((f) => (
              <FilterField
                key={f.id}
                label={f.label}
                className={cn(
                  'basis-full sm:flex-1 sm:basis-[40%] lg:basis-0',
                  !filtersOpen && 'max-sm:hidden',
                )}
              >
                <Select
                  value={wanted[f.id]}
                  className={cn(
                    'text-foreground',
                    wanted[f.id] && 'border-primary ring-primary ring-1',
                  )}
                  onChange={(e) => {
                    if (f.id === 'language') setLanguage(e.target.value || ALL_LANGUAGES);
                    else setTerms((all) => ({ ...all, [f.id]: e.target.value }));
                    reset();
                  }}
                >
                  <option value="">{f.all}</option>
                  {f.options.map((o) => (
                    <option key={o.code} value={o.code}>
                      {`${o.name} · ${countOf(f.id, o.code)}`}
                    </option>
                  ))}
                </Select>
              </FilterField>
            ))}
          </div>
          {selections.length > 0 ? (
            <Segmented
              label={t('selection.kind')}
              className="w-fit"
              value={kind}
              onChange={(next) => {
                setKind(next);
                reset();
              }}
              options={[
                { value: 'all', label: t('selection.all') },
                { value: 'quizzes', label: t('selection.quizzes') },
                { value: 'selections', label: t('selection.selections') },
              ]}
            />
          ) : null}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <p role="status">
                {kind === 'selections'
                  ? null
                  : wanted.language
                    ? t('templateCountIn', {
                        count: quizCount,
                        language: languageName(wanted.language, i18n.language),
                      })
                    : t('templateCount', { count: quizCount })}
                {selectionCount > 0 || kind === 'selections'
                  ? `${kind === 'selections' ? '' : ' · '}${t('selection.count', { count: selectionCount })}`
                  : null}
              </p>
              {/* One language hides the others, a close one included (pt-BR, pt-PT): one click away. */}
              {inUse > 0 || search ? (
                <button
                  type="button"
                  className="text-link py-1 underline-offset-4 hover:underline"
                  onClick={() => {
                    setLanguage(ALL_LANGUAGES);
                    setTerms(NO_TERMS);
                    setSearch('');
                    reset();
                  }}
                >
                  {t('showAll')}
                </button>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Select
                aria-label={t('sortBy')}
                className="w-auto"
                value={sort}
                onChange={(e) => {
                  setSort(e.target.value as typeof sort);
                  reset();
                }}
              >
                <option value="recent">{t('sortRecent')}</option>
                <option value="title">{t('sortTitle')}</option>
                <option value="questions">{t('sortQuestions')}</option>
              </Select>
              <Segmented
                label={t('dashboard:display')}
                value={view}
                onChange={setView}
                options={[
                  { value: 'list', label: t('dashboard:viewList'), icon: ListIcon },
                  { value: 'grid', label: t('dashboard:viewGrid'), icon: LayoutGrid },
                ]}
              />
            </div>
          </div>
        </>
      ) : null}

      {items.length > 0 && shown.length === 0 ? (
        <EmptyState icon={SearchX}>{t('noMatch')}</EmptyState>
      ) : null}

      {publishing ? (
        <PublishFromList key={publishing} quizId={publishing} onClose={() => setPublishing(null)} />
      ) : null}

      <ul
        className={
          view === 'grid' ? 'grid gap-4 sm:grid-cols-2 lg:grid-cols-3' : 'flex flex-col gap-2'
        }
      >
        {visible.map((item) => {
          const grid = view === 'grid';
          const from =
            item.kind === 'local' || item.origins[0] === 'here' ? null : originOf(item.entry);
          const label = <OriginLabel origin={item.origins[0]} from={from?.label ?? null} />;
          if (isSelection(item))
            return (
              <SelectionCard
                key={item.key}
                selection={item}
                grid={grid}
                label={label}
                progress={
                  installSelection.progress?.key === item.key ? installSelection.progress : null
                }
                disabled={taking !== null}
                error={failed[item.key] ?? null}
                onInstall={
                  isHost
                    ? (standing) =>
                        void onCard(
                          item.key,
                          t(standing.newer ? 'selection.updateFailed' : 'selection.failed'),
                          () => installSelection.run(standing),
                        )
                    : undefined
                }
              />
            );
          const isLocal = item.kind === 'local';
          const size = isLocal ? '' : bytes(item.entry.size);
          const standing = standingOf(installed(item.source), item.entry);
          return (
            <StoreCard
              key={item.key}
              grid={grid}
              picture={(className) => (
                <QuizPicture language={item.entry.language} className={className}>
                  <StorePicture item={item} />
                </QuizPicture>
              )}
              labels={label}
              title={
                isLocal ? (
                  <Link
                    to="/templates/$templateId"
                    params={{ templateId: item.entry.id }}
                    className={cardLink}
                  >
                    {item.entry.title}
                  </Link>
                ) : (
                  <Link to="/community/$key" params={{ key: item.entry.key }} className={cardLink}>
                    {item.entry.title}
                  </Link>
                )
              }
              description={item.entry.description}
              facts={
                <span className="text-muted-foreground flex flex-col gap-0.5 text-xs">
                  <StoreTermsLine quiz={item.entry} className="text-foreground text-sm" />
                  <span>
                    {t('questionCount', { count: item.entry.questionCount })}
                    {/* On its picture, but for a list on a phone, which shows none. */}
                    {grid ? null : (
                      <span className="sm:hidden">
                        <LanguageLabel language={item.entry.language} before=" · " />
                      </span>
                    )}
                    {item.entry.tags.length > 0 ? ` · ${tagWords(item.entry.tags)}` : null}
                  </span>
                </span>
              }
              action={
                isHost ? (
                  <TakeAction
                    standing={standing}
                    grid={grid}
                    busy={taking === item.key}
                    disabled={taking !== null}
                    error={failed[item.key] ?? null}
                    downloading={isLocal ? null : t('downloading', { size, origin: from!.label })}
                    onTake={() => void onTake(item, standing)}
                    onPublish={setPublishing}
                    heart={
                      !isLocal && item.entry.likes ? (
                        <LikeButton entryKey={item.entry.key} likes={item.entry.likes} />
                      ) : null
                    }
                  />
                ) : null
              }
            />
          );
        })}
      </ul>

      <Pagination page={current} pages={pageCount} onChange={setPage} />
    </section>
  );
}

/**
 * A card's action: install, open the quiz already there, or bring it to a new version; while the copy is made, a wait
 * the server cannot measure (a bar that slides, for a download); after a failure, why, and again.
 */
function TakeAction({
  grid,
  standing: { installed, newer },
  busy,
  disabled,
  error,
  downloading,
  onTake,
  onPublish,
  heart,
}: {
  grid: boolean;
  standing: Standing;
  busy: boolean;
  disabled: boolean;
  error: string | null;
  /** What a download says while it runs; none for a copy made on the instance. */
  downloading: string | null;
  onTake: () => void;
  /** Opens where the host's quiz can be found: the home page, the other hosts… */
  onPublish: (quizId: string) => void;
  /** A community quiz's likes. */
  heart: ReactNode;
}) {
  const { t } = useTranslation(['store', 'editor']);
  if (busy && downloading) return <DownloadBar label={downloading} />;
  const wide = grid ? undefined : MAIN_ACTION_LINE;
  if (installed && !newer) {
    return (
      <ListActions
        grid={grid}
        others={
          <>
            {heart}
            <span role="status" className="text-muted-foreground text-sm">
              {t(installed.own ? 'own' : 'installed')}
            </span>
            <IconAction label={t('editor:publish.open')}>
              <button
                type="button"
                aria-label={t('editor:publish.open')}
                className={iconAction}
                onClick={() => onPublish(installed.quizId)}
              >
                <Share2 className="size-4" />
              </button>
            </IconAction>
          </>
        }
        main={
          <OpenInstalled quizId={installed.quizId} variant="outline" size="sm" className={wide} />
        }
      />
    );
  }
  if (error) {
    return (
      <span className="relative z-10 flex items-center justify-between gap-3">
        <span role="alert" className="text-destructive text-sm">
          {error}
        </span>
        <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={onTake}>
          {t('tryAgain')}
        </Button>
      </span>
    );
  }
  return (
    <ListActions
      grid={grid}
      others={
        <>
          {heart}
          {newer ? <span className="text-muted-foreground text-sm">{t('newVersion')}</span> : null}
        </>
      }
      main={
        <Button type="button" size="sm" className={wide} disabled={disabled} onClick={onTake}>
          <InstallLabel busy={busy} newer={newer} />
        </Button>
      }
    />
  );
}

/**
 * No template on the instance yet: the same empty state as the editor's — what
 * is missing, how to fill it, and the way to the quizzes a template is shared from.
 */
function EmptyCatalogue() {
  const { t } = useTranslation(['store', 'auth']);
  return (
    <EmptyState
      icon={LibraryBig}
      size="large"
      title={t('emptyTitle')}
      className="min-h-[20rem]"
      action={
        <Link to="/quizzes" className={buttonVariants({ variant: 'outline' })}>
          <ListChecks className="size-4" />
          {t('auth:nav.myQuizzes')}
        </Link>
      }
    >
      {t('empty')}
    </EmptyState>
  );
}
