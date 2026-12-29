import {
  audienceOf,
  difficultyOf,
  domainOf,
  type MediaPosition,
  type SlideBackground,
  type SlideBlock,
  fillVariables,
  quizVariables,
} from '@quiz-dock/contracts';
import { Link } from '@tanstack/react-router';
import {
  BadgeCheck,
  Globe,
  House,
  LayoutGrid,
  type LucideIcon,
  Package,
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
import { hasCommunityStore } from '../config';
import { formatBytes } from '@/lib/format';
import { useStoreTerms } from '@/lib/store-terms';
import { fold } from '@/lib/text';
import { useStoredChoice } from '@/lib/use-stored-choice';
import { useStoredView } from '@/lib/use-stored-view';
import { cn } from '@/lib/utils';
import { VariablesContext } from '@/lib/variables';
import type { CommunityCatalogueDtoEntriesItem, StoreEntryDto } from '../api/generated/model';
import { useStoreControllerList, useStoreControllerTake } from '../api/generated/store/store';
import {
  useCommunityControllerList,
  useCommunityControllerTake,
} from '../api/generated/community-store/community-store';
import { apiErrorText } from '../api/http';
import { useRole } from '../auth/use-role';
import { languageName, nativeName } from '../i18n/languages';
import { SlideStage } from '../game/slide-stage';
import { ListSkeleton, LoadFailed } from '@/components/ui/loading';
import { QuizPicture } from '@/components/quiz-picture';
import { QuizzesHeader } from '@/components/quizzes-header';
import { EmptyState } from '@/components/ui/empty-state';
import { CommunityPicture } from './community-picture';
import {
  communityOrigin,
  DownloadBar,
  localOrigin,
  type Origin,
  originOf,
  ORIGINS,
} from './community-origin';
import { PublishFromList } from './publish-from-list';
import {
  InstallLabel,
  OpenInstalled,
  type Standing,
  standingOf,
  type StoreSource,
  useAfterInstall,
  useInstalled,
  useUpdateInstalled,
} from './store-install';

const PAGE_SIZE = 20;
/** The language filter's first choice: no language tag reads so. */
const ALL_LANGUAGES = '*';

type CommunityEntry = CommunityCatalogueDtoEntriesItem;

const FILTERS = ['language', 'category', 'difficulty', 'audience', 'origin'] as const;
type Filter = (typeof FILTERS)[number];
/** The value each filter is set to; '' for all. */
type Wanted = Record<Filter, string>;
const NO_TERMS = { category: '', difficulty: '', audience: '', origin: '' };

/** What each filter reads on a quiz; a category not in the list counts as the catch-all. */
const READ: Record<Filter, (i: Item) => string | null> = {
  language: ({ entry }) => entry.language,
  category: ({ entry }) => domainOf(entry.domain),
  difficulty: ({ entry }) => difficultyOf(entry.difficulty),
  audience: ({ entry }) => audienceOf(entry.audience),
  origin: ({ origin }) => origin,
};

/** A quiz of the store, from this instance or from the community store, as the list sorts it. */
type Item = { key: StoreSource; origin: Origin; date: string | null } & (
  | { kind: 'local'; entry: StoreEntryDto }
  | { kind: 'community'; entry: CommunityEntry }
);
const ORIGIN_ICON: Record<Origin, LucideIcon> = {
  builtin: Package,
  here: House,
  official: BadgeCheck,
  community: Globe,
};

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
  const community = hasCommunityStore() && isHost;
  const list = useStoreControllerList();
  const remote = useCommunityControllerList({ query: { enabled: community } });
  const take = useStoreControllerTake();
  const download = useCommunityControllerTake();
  // One install at a time: its card says so, a failure stays on its card.
  const [taking, setTaking] = useState<string | null>(null);
  const [failed, setFailed] = useState<Record<string, string>>({});

  const update = useUpdateInstalled();
  const copy = (item: Item, another: boolean) =>
    item.kind === 'local'
      ? take.mutateAsync({ id: item.entry.id, params: another ? { another: 'true' } : undefined })
      : download.mutateAsync({ data: { key: item.entry.key, another } });
  /** Installs a quiz, or brings the copy already there to the store's version. */
  const onTake = async (item: Item, { installed: mine, newer }: Standing) => {
    setTaking(item.key);
    setFailed((all) => {
      const rest = { ...all };
      delete rest[item.key];
      return rest;
    });
    try {
      if (mine && newer) await update.run(mine.quizId, () => copy(item, true));
      else await copy(item, false);
      await afterInstall();
    } catch (e) {
      const fallback = newer
        ? t('updateFailed')
        : item.kind === 'local'
          ? t('takeFailed')
          : t('downloadFailed');
      setFailed((all) => ({ ...all, [item.key]: apiErrorText(e, fallback) }));
    } finally {
      setTaking(null);
    }
  };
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

  const local = useMemo(() => list.data?.data ?? [], [list.data]);
  const fromCommunity = useMemo(
    () => (community ? (remote.data?.data.entries ?? []) : []),
    [community, remote.data],
  );
  const items = useMemo<Item[]>(
    () => [
      ...local.map((entry) => ({
        kind: 'local' as const,
        key: `local:${entry.id}` as const,
        entry,
        origin: localOrigin(entry),
        date: entry.sharedAt,
      })),
      ...fromCommunity.map((entry) => ({
        kind: 'community' as const,
        key: `community:${entry.key}` as const,
        entry,
        origin: communityOrigin(entry),
        date: entry.updatedAt,
      })),
    ],
    [local, fromCommunity],
  );
  const names = useStoreTerms();
  const languages = useMemo(() => new Set(items.map((i) => i.entry.language)), [items]);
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
    const found = items.filter((i) => {
      const { title, description, tags } = i.entry;
      const author = i.kind === 'local' ? i.entry.author.name : i.entry.author;
      // "pop culture" finds pop-culture.
      const words = [...tags, ...tags.map((tag) => tag.replaceAll('-', ' '))];
      return (
        !needle ||
        fold([title, description, author, names.categoryOf(i.entry), ...words].join(' ')).includes(
          needle,
        )
      );
    });
    const kept = (i: Item, but?: Filter) =>
      FILTERS.every((f) => f === but || !wanted[f] || READ[f](i) === wanted[f]);
    const sorted = found.filter((i) => kept(i));
    if (sort === 'title')
      sorted.sort((a, b) => a.entry.title.localeCompare(b.entry.title, i18n.language));
    else if (sort === 'questions')
      sorted.sort((a, b) => b.entry.questionCount - a.entry.questionCount);
    // A quiz without a date goes after the dated ones.
    else sorted.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
    return {
      shown: sorted,
      countOf: (filter: Filter, code: string) =>
        found.filter((i) => kept(i, filter) && READ[filter](i) === code).length,
    };
  }, [items, search, wanted, names, sort, i18n.language]);
  // Each filter's choices: the values some quiz has, whatever the other filters leave of them.
  const filters = useMemo(() => {
    const some = (f: Filter, all: { code: string; name: string }[]) =>
      all.filter((o) => items.some((i) => READ[f](i) === o.code));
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
  const loading = list.isPending || (community && remote.isPending);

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

      {list.isError ? <LoadFailed error={list.error} /> : null}
      {remote.isError ? <LoadFailed error={remote.error} /> : null}
      {remote.data?.data.unavailable.length ? (
        <Notice tone="warning">{t('community.unavailable')}</Notice>
      ) : null}
      {!loading && !list.isError && items.length === 0 ? <EmptyCatalogue /> : null}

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
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <p role="status">
                {wanted.language
                  ? t('templateCountIn', {
                      count: shown.length,
                      language: languageName(wanted.language, i18n.language),
                    })
                  : t('templateCount', { count: shown.length })}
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
          const isLocal = item.kind === 'local';
          const from = isLocal ? null : originOf(item.entry);
          const OriginIcon = ORIGIN_ICON[item.origin];
          const size = isLocal ? '' : bytes(item.entry.size);
          // As a quiz's card in My quizzes: the whole card hovers, its title's link covers
          // it, the action above it its own button.
          const titleLink = isLocal ? (
            <Link
              to="/templates/$templateId"
              params={{ templateId: item.entry.id }}
              className="min-w-0 truncate font-semibold after:absolute after:inset-0 after:content-['']"
            >
              {item.entry.title}
            </Link>
          ) : (
            <Link
              to="/community/$key"
              params={{ key: item.entry.key }}
              className="min-w-0 truncate font-semibold after:absolute after:inset-0 after:content-['']"
            >
              {item.entry.title}
            </Link>
          );
          const chip = (
            <span
              className={cn(
                'inline-flex w-fit max-w-full items-center gap-1 truncate rounded-full px-2 py-0.5 text-xs font-semibold',
                isLocal ? 'bg-primary text-primary-foreground' : 'bg-card border',
              )}
            >
              <OriginIcon aria-hidden className="size-3 shrink-0" />
              <span className="truncate">
                {item.origin === 'community' ? from!.label : t(`origin.${item.origin}`)}
              </span>
            </span>
          );
          const facts = (
            <span className="text-muted-foreground flex flex-col gap-0.5 text-xs">
              <StoreTermsLine quiz={item.entry} className="text-foreground text-sm" />
              <span>
                {t('questionCount', { count: item.entry.questionCount })}
                {/* On its picture, but for a list on a phone, which shows none. */}
                {view === 'list' ? (
                  <span className="sm:hidden"> · {nativeName(item.entry.language)}</span>
                ) : null}
                {item.entry.tags.length > 0 ? ` · ${tagWords(item.entry.tags)}` : null}
              </span>
            </span>
          );
          const standing = standingOf(
            installed(item.key),
            item.kind === 'local' ? String(item.entry.revision) : item.entry.version,
          );
          const action = isHost ? (
            <TakeAction
              standing={standing}
              grid={view === 'grid'}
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
          ) : null;
          const picture = isLocal ? (
            <TemplateThumb entry={item.entry} />
          ) : (
            <CommunityPicture entryKey={item.entry.picture ? item.entry.key : null} />
          );
          return view === 'grid' ? (
            <li
              key={item.key}
              className="hover:bg-accent/60 relative flex flex-col overflow-hidden rounded-lg border transition-colors"
            >
              <QuizPicture language={item.entry.language}>
                {picture}
                <span className="absolute top-2 left-2 flex max-w-[calc(100%-1rem)]">{chip}</span>
              </QuizPicture>
              <span className="flex flex-1 flex-col gap-2 p-4">
                {titleLink}
                {item.entry.description ? (
                  <span className="text-muted-foreground line-clamp-2 text-sm">
                    {item.entry.description}
                  </span>
                ) : null}
                <span className="mt-auto pt-1">{facts}</span>
              </span>
              {action ? <span className="flex flex-col border-t p-3">{action}</span> : null}
            </li>
          ) : (
            <li
              key={item.key}
              className="hover:bg-accent/60 relative flex flex-col gap-3 rounded-lg border p-3 transition-colors sm:flex-row sm:items-center sm:gap-4"
            >
              {/* Its first step, as the grid shows it, small. */}
              <QuizPicture
                language={item.entry.language}
                className="hidden w-32 shrink-0 overflow-hidden rounded-md border sm:block"
              >
                {picture}
              </QuizPicture>
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                {chip}
                {titleLink}
                {facts}
              </span>
              {action ? <span className="flex flex-col sm:w-72">{action}</span> : null}
            </li>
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
 * Ce qu'on voit d'un modèle sur sa carte : sa couverture, à défaut sa première
 * diapositive dessinée comme à l'écran, à défaut l'image ou l'énoncé de la
 * première question. Une tuile vide ne dit rien d'un quiz.
 */
function TemplateThumb({ entry }: { entry: StoreEntryDto }) {
  const slide = entry.first?.slide;
  if (!entry.coverUrl && slide) {
    // The stage is a picture here: the whole card is the link.
    return <TemplateSlide slide={slide} entry={entry} />;
  }
  const image = entry.coverUrl ?? entry.first?.media ?? null;
  const gradient = entry.first?.gradient;
  const background = gradient
    ? { backgroundImage: `linear-gradient(${gradient.angle}deg, ${gradient.colors.join(', ')})` }
    : undefined;
  return (
    <span
      className="bg-muted flex aspect-video items-center justify-center overflow-hidden p-4"
      style={background}
    >
      {image ? (
        <img src={image} alt="" className="size-full object-cover" />
      ) : entry.first?.text ? (
        <span
          className={`line-clamp-3 text-center text-sm font-medium ${gradient ? 'text-white drop-shadow' : ''}`}
        >
          {fillVariables(entry.first.text, variablesOf(entry))}
        </span>
      ) : (
        <span className="text-muted-foreground text-3xl font-semibold">
          {entry.title.slice(0, 1).toUpperCase()}
        </span>
      )}
    </span>
  );
}

/** What a template's variables (`{title}`…) read: the quiz's; the room's stay as written. */
function variablesOf(entry: StoreEntryDto) {
  return quizVariables({ ...entry, author: entry.author.name });
}

/** A slide of the catalogue, as the catalogue serves it. */
export interface ServedSlide {
  blocks: unknown[];
  background: SlideBackground | null;
  textTone: 'light' | 'dark';
  textOutline: boolean;
  /** Its own picture, and where it sits against its blocks. */
  image: { url: string; alt: string | null } | null;
  position: MediaPosition;
}

/**
 * A slide of a template drawn as on the big screen — the same miniature as the
 * quiz preview. A picture, not a control: hidden from assistive tech, no clicks.
 */
export function TemplateSlide({
  slide,
  entry,
  className,
}: {
  slide: ServedSlide;
  entry: StoreEntryDto;
  className?: string;
}) {
  return (
    <span aria-hidden="true" className={cn('pointer-events-none block', className)}>
      <VariablesContext.Provider value={variablesOf(entry)}>
        <SlideStage
          slide={{
            slideIndex: 0,
            questionIndex: 0,
            blocks: slide.blocks as SlideBlock[],
            background: slide.background,
            textTone: slide.textTone,
            textOutline: slide.textOutline,
            displayDelayS: null,
            image: slide.image,
            position: slide.position,
          }}
        />
      </VariablesContext.Provider>
    </span>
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
