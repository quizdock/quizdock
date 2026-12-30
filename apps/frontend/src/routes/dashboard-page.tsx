import { nativeName } from '../i18n/languages';
import { UNSPECIFIED_LANGUAGE, isInLanguage } from '@quiz-dock/contracts';
import { LanguageLabel } from '@/components/language-label';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import {
  Archive,
  ArchiveRestore,
  CopyPlus,
  EllipsisVertical,
  ExternalLink,
  History,
  LayoutGrid,
  List as ListIcon,
  ChartColumn,
  ChevronDown,
  ListChecks,
  Lock,
  Pencil,
  Play,
  Plus,
  Search,
  SearchX,
  Sparkles,
  Share2,
  Trash2,
  Upload,
  UserRound,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { isString, isStrings, useSessionState } from '@/lib/use-session-state';
import { useTranslation } from 'react-i18next';
import { QuizPicture } from '@/components/quiz-picture';
import { QuizStatusBadge } from '@/components/quiz-status-badge';
import { cn } from '@/lib/utils';
import { IconAction, iconAction, ListActions, MAIN_ACTION_LINE } from '@/components/list-actions';
import { Button, buttonVariants } from '@/components/ui/button';
import { ArchiveQuizDialog } from '@/components/archive-quiz-dialog';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { MenuItem, MenuSeparator } from '@/components/ui/menu-item';
import { Popover } from '@/components/ui/popover';
import { QuizzesHeader } from '@/components/quizzes-header';
import { Combobox } from '@/components/ui/combobox';
import { MultiSelect } from '@/components/ui/multi-select';
import { Input } from '@/components/ui/input';
import { Pagination } from '@/components/ui/pagination';
import { Segmented } from '@/components/ui/segmented';
import { FilterField } from '@/components/ui/filter-field';
import { Select } from '@/components/ui/select';
import { TagFilter, tagsOf } from '@/components/tag-filter';
import { fold } from '@/lib/text';
import { useStoredView } from '@/lib/use-stored-view';
import { useRole } from '../auth/use-role';
import { useLaunchSession } from '../game/use-launch-session';
import { addStarter } from './quiz-starter';
import { useCopyQuiz } from './use-copy-quiz';
import { PublishFromList } from './publish-from-list';
import { QuizFirstStep } from './quiz-first-step';
import {
  getQuizzesControllerListQueryKey,
  useQuizzesControllerCreate,
  useQuizzesControllerImportQuiz,
  useQuizzesControllerList,
  useQuizzesControllerRemove,
  useQuizzesControllerTransition,
} from '../api/generated/quizzes/quizzes';
import type { QuizDto } from '../api/generated/model';
import { ApiError, apiErrorText } from '../api/http';
import { ImportRefused } from './import-report';
import { ListSkeleton } from '@/components/ui/loading';
import { mediaUrl } from '@/lib/media-url';
import { EmptyState } from '@/components/ui/empty-state';
import { WhatsNewCard } from '@/components/whats-new-card';

/** Rows per page: enough to scan, short enough to stay on one screen. */
const PAGE_SIZE = 20;

export function DashboardPage() {
  const { t, i18n } = useTranslation(['dashboard', 'common', 'editor']);
  const queryClient = useQueryClient();
  const { data, isLoading, error } = useQuizzesControllerList();
  const create = useQuizzesControllerCreate();
  const importQuiz = useQuizzesControllerImportQuiz();
  const navigate = useNavigate();
  const fileInput = useRef<HTMLInputElement>(null);
  const {
    launch,
    playAlone,
    isLaunching,
    error: launchError,
    dialog: launchDialog,
  } = useLaunchSession();
  const { copy, copying, copyError } = useCopyQuiz();
  // Un gestionnaire lit l'instance ; s'il n'anime pas, il ne crée, n'importe ni ne
  // présente rien. Un compte qui cumule garde tout (RG-14).
  const { isManager, isHost } = useRole();
  const managerOnly = isManager && !isHost;
  // Stable entre deux rendus : le `?? []` fabriquerait un tableau neuf à chaque fois,
  // et le tri/filtre ci-dessous se recalculerait pour rien.
  const quizzes = useMemo(() => data?.data ?? [], [data]);
  // The filters last as long as the tab: back from a quiz, the list is as it was left.
  const [search, setSearch] = useSessionState(`${FILTERS}.search`, '', isString);
  // The statuses ticked (none = every status): the archived ones out of the way by default.
  const [statuses, setStatuses] = useSessionState(
    `${FILTERS}.statuses`,
    ['draft', 'ready'],
    isStrings,
  );
  const [sort, setSort] = useSessionState(`${FILTERS}.sort`, 'recent', isSort);
  const [language, setLanguage] = useSessionState(`${FILTERS}.language`, '', isString);
  // Whose quizzes: '' all, ME the caller's, else an owner's name (a shared quiz, a manager's view).
  // The caller's own by default; a manager who hosts nothing has none, and starts on everyone's.
  const [owner, setOwner] = useSessionState(`${FILTERS}.owner`, managerOnly ? '' : ME, isString);
  const [tags, setTags] = useSessionState<string[]>(`${FILTERS}.tags`, [], isStrings);
  const [page, setPage] = useState(1);
  const [view, setView] = useStoredView('quizdock.quizzes.view');
  const languages = useMemo(
    () =>
      [...new Set(quizzes.map((q) => q.language))]
        .filter((tag) => tag !== UNSPECIFIED_LANGUAGE)
        .sort(),
    [quizzes],
  );
  const others = useMemo(
    () =>
      [
        ...new Set(
          quizzes.flatMap((q) => (q.editable === false && q.ownerName ? [q.ownerName] : [])),
        ),
      ].sort((a, b) => a.localeCompare(b)),
    [quizzes],
  );
  // The caller first (the default), then the others by name; everyone last.
  const ownerOptions = useMemo(
    () => [
      { value: ME, label: t('ownerMe') },
      ...others.map((name) => ({ value: name, label: name })),
      { value: '', label: t('ownerAll') },
    ],
    [others, t],
  );
  const allTags = useMemo(() => tagsOf(quizzes), [quizzes]);

  // A bank grows past what one screen holds: filter first, then sort, then cut
  // into pages. All three are client-side — the API returns the caller's quizzes,
  // which stays reasonable at this scale.
  const shown = useMemo(() => {
    const needle = fold(search);
    const kept = quizzes.filter(
      (q) =>
        (statuses.length === 0 || statuses.includes(q.status)) &&
        (!language || isInLanguage(q.language, language)) &&
        (!owner || ownerKey(q) === owner) &&
        tags.every((tag) => q.tags.includes(tag)) &&
        (!needle || fold(`${q.title} ${q.description ?? ''}`).includes(needle)),
    );
    const sorted = [...kept];
    if (sort === 'title') sorted.sort((a, b) => a.title.localeCompare(b.title));
    else if (sort === 'questions') sorted.sort((a, b) => b.questionCount - a.questionCount);
    else sorted.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return sorted;
  }, [quizzes, search, statuses, language, owner, tags, sort]);

  const pageCount = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  // Filtering can leave the current page behind the end of the list.
  const current = Math.min(page, pageCount);
  const visible = shown.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const date = (iso: string) => new Date(iso).toLocaleDateString(i18n.language);
  const narrow = (next: () => void) => {
    next();
    setPage(1);
  };

  // Le backend refuse (403) quand l'identité n'a pas le rôle hôte : en mode local,
  // le siège d'hôte est tenu par quelqu'un d'autre (ou a expiré → repasser par /login).
  const seatTaken = error instanceof ApiError && error.status === 403;
  const invalidateList = () =>
    queryClient.invalidateQueries({ queryKey: getQuizzesControllerListQueryKey() });

  // A bundle (zip, or a bare quiz.json), a Kahoot sheet or a QTI package becomes a new
  // draft: straight to its editor, which shows what became of another tool's file.
  const onImportFile = (file: File | undefined) => {
    if (!file) return;
    importQuiz.mutate(
      { data: { file } },
      {
        onSuccess: (res) => {
          invalidateList();
          void navigate({
            to: '/quizzes/$quizId',
            params: { quizId: res.data.id },
            state: {
              importReport: res.data.importReport,
              importFile: file.name,
              importWarnings: res.data.importWarnings,
            },
          });
        },
      },
    );
  };

  // Held from the click to the editor: the starter content is added after the quiz
  // is created, and a second click meanwhile would make a second quiz.
  const [creating, setCreating] = useState(false);
  const onCreate = () => {
    if (creating) return;
    setCreating(true);
    create.mutate(
      // In the host's language, as its first texts are.
      { data: { title: t('newQuiz'), language: i18n.language } },
      {
        onSuccess: async (res) => {
          // A draft to start from: an intro slide and a first question (see `addStarter`).
          await addStarter(res.data.id, {
            prompt: t('starter.prompt'),
            answer1: t('starter.answer1'),
            answer2: t('starter.answer2'),
          }).catch(() => undefined);
          await queryClient.invalidateQueries({
            queryKey: getQuizzesControllerListQueryKey(),
          });
          // Straight to what was created: its editor.
          void navigate({ to: '/quizzes/$quizId', params: { quizId: res.data.id } });
        },
        onError: () => setCreating(false),
      },
    );
  };

  // The rare actions of a card (its ⋮): archive or restore, delete after a confirmation.
  const transition = useQuizzesControllerTransition();
  const remove = useQuizzesControllerRemove();
  const [pendingDelete, setPendingDelete] = useState<QuizDto | null>(null);
  const [pendingArchive, setPendingArchive] = useState<QuizDto | null>(null);
  const [publishing, setPublishing] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const act = async (action: () => Promise<unknown>) => {
    setActionError(null);
    try {
      await action();
      await invalidateList();
    } catch (e) {
      setActionError(apiErrorText(e));
    }
  };
  const setStatus = (quiz: QuizDto, status: 'draft' | 'archived') =>
    act(() => transition.mutateAsync({ id: quiz.id, data: { status } }));

  return (
    <section className="flex flex-col gap-6">
      <QuizzesHeader
        actions={
          <div className={cn('flex flex-wrap items-center gap-2', managerOnly && 'hidden')}>
            <input
              ref={fileInput}
              type="file"
              accept=".zip,.json,.xlsx,.xml,application/zip,application/json,application/xml,text/xml,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="hidden"
              aria-label={t('import')}
              onChange={(e) => {
                onImportFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            {/* Three ways to start a quiz: blank, from a template, from a file. */}
            <Popover
              align="end"
              trigger={({ open, toggle }) => (
                <Button
                  type="button"
                  onClick={toggle}
                  aria-expanded={open}
                  aria-haspopup="menu"
                  disabled={creating || importQuiz.isPending}
                >
                  <Plus className="size-4" />
                  {importQuiz.isPending ? t('importing') : t('newQuiz')}
                  <ChevronDown className="size-4" />
                </Button>
              )}
            >
              {(close) => (
                <div className="flex min-w-48 flex-col">
                  <MenuItem
                    onClick={() => {
                      close();
                      onCreate();
                    }}
                  >
                    <Plus className="size-4" />
                    {t('newQuizBlank')}
                  </MenuItem>
                  <MenuItem
                    onClick={() => {
                      close();
                      void navigate({ to: '/templates' });
                    }}
                  >
                    <Sparkles className="size-4" />
                    {t('newQuizFromTemplate')}
                  </MenuItem>
                  <MenuItem
                    onClick={() => {
                      close();
                      fileInput.current?.click();
                    }}
                  >
                    <Upload className="size-4" />
                    {t('newQuizImport')}
                  </MenuItem>
                </div>
              )}
            </Popover>
          </div>
        }
      />
      <WhatsNewCard />
      {importQuiz.error ? (
        <ImportRefused
          error={importQuiz.error}
          fallback={t('importError')}
          onClose={() => importQuiz.reset()}
        />
      ) : null}
      {/* A quiz that could not be created or copied says why (the server's reason, or a generic one). */}
      {actionError ? (
        <p className="text-destructive text-sm" role="alert">
          {actionError}
        </p>
      ) : null}
      {[create.error, copyError].map((err, i) =>
        err ? (
          <p key={i} className="text-destructive text-sm" role="alert">
            {apiErrorText(err)}
          </p>
        ) : null,
      )}

      {isLoading && <ListSkeleton variant={view} rows={view === 'grid' ? 6 : 5} />}
      {error ? (
        <p className="text-destructive" role="alert">
          {seatTaken ? t('seatTaken') : t('loadError')}{' '}
          {seatTaken ? (
            <Link to="/login" className="underline">
              {t('seatBackToLogin')}
            </Link>
          ) : null}
        </p>
      ) : null}
      {launchError ? <p className="text-destructive">{launchError}</p> : null}
      {launchDialog}

      {!isLoading && !error && quizzes.length === 0 && !managerOnly && (
        <EmptyState
          icon={ListChecks}
          size="large"
          title={t('empty')}
          action={
            <>
              {/* Les deux façons de commencer, côte à côte : partir de rien, ou partir
                  d'un modèle — les exemples ne sont plus versés d'office (#39). */}
              <div className="flex flex-wrap justify-center gap-2">
                <Button type="button" onClick={onCreate} disabled={creating}>
                  <Plus className="size-4" />
                  {t('newQuiz')}
                </Button>
                <Link to="/templates">
                  <Button type="button" variant="outline">
                    <Sparkles className="size-4" />
                    {t('browseTemplates')}
                  </Button>
                </Link>
              </div>
              <small className="text-muted-foreground">{t('browseTemplatesHint')}</small>
            </>
          }
        />
      )}

      {!isLoading && !error && quizzes.length > 0 ? (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-end gap-3">
            <label className="relative min-w-[12rem] flex-1 basis-full sm:basis-auto">
              <span className="sr-only">{t('search')}</span>
              <Search className="text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
              <Input
                value={search}
                onChange={(e) => narrow(() => setSearch(e.target.value))}
                placeholder={t('search')}
                className="pl-8"
              />
            </label>
            {/* Not a <label>: it holds a list of its own labelled boxes. */}
            <FilterField label={t('filterStatus')} as="div">
              <MultiSelect
                aria-label={t('filterStatus')}
                className="w-full sm:w-44"
                options={(['draft', 'ready', 'archived'] as const).map((v) => ({
                  value: v,
                  label: t(`common:quizStatus.${v}`),
                }))}
                value={statuses}
                onChange={(v) => narrow(() => setStatuses(v))}
                allLabel={t('statusAll')}
                countLabel={(count) => t('statusCount', { count })}
              />
            </FilterField>
            {others.length > 0 ? (
              <FilterField label={t('filterOwner')}>
                {others.length > OWNER_SELECT_MAX ? (
                  // Many hosts share: a list to type into rather than to scroll.
                  <Combobox
                    aria-label={t('filterOwner')}
                    className="w-full sm:w-48"
                    options={ownerOptions}
                    value={owner}
                    onChange={(v) => narrow(() => setOwner(v))}
                    emptyText={t('ownerNone')}
                  />
                ) : (
                  <Select value={owner} onChange={(e) => narrow(() => setOwner(e.target.value))}>
                    {ownerOptions.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </Select>
                )}
              </FilterField>
            ) : null}
            {languages.length > 1 ? (
              <FilterField label={t('filterLanguage')}>
                <Select
                  value={language}
                  onChange={(e) => narrow(() => setLanguage(e.target.value))}
                >
                  <option value="">{t('languageAll')}</option>
                  {languages.map((l) => (
                    <option key={l} value={l}>
                      {nativeName(l)}
                    </option>
                  ))}
                </Select>
              </FilterField>
            ) : null}
            <FilterField label={t('sortBy')}>
              <Select
                value={sort}
                onChange={(e) => narrow(() => setSort(e.target.value as typeof sort))}
              >
                <option value="recent">{t('sortRecent')}</option>
                <option value="title">{t('sortTitle')}</option>
                <option value="questions">{t('sortQuestions')}</option>
              </Select>
            </FilterField>
            <Segmented
              label={t('display')}
              value={view}
              onChange={setView}
              options={[
                { value: 'list', label: t('viewList'), icon: ListIcon },
                { value: 'grid', label: t('viewGrid'), icon: LayoutGrid },
              ]}
            />
          </div>
          <TagFilter
            label={t('filterTags')}
            tags={allTags}
            selected={tags}
            onChange={(next) => narrow(() => setTags(next))}
          />
          <p className="text-muted-foreground text-sm" role="status">
            {t('matchCount', { count: shown.length })}
          </p>
        </div>
      ) : null}

      {!isLoading && !error && quizzes.length > 0 && shown.length === 0 ? (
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
        {visible.map((quiz) => {
          // Someone else's: shared with the instance (or a manager's overview) — read, copied.
          const readOnly = quiz.editable === false;
          const grid = view === 'grid';
          const wide = grid ? undefined : MAIN_ACTION_LINE;
          const lock = readOnly ? (
            <Lock className="text-muted-foreground size-3.5 shrink-0" aria-label={t('readOnly')} />
          ) : null;
          // One action in words, what the quiz calls for: present it, go on writing a draft, restore
          // an archived one (UI system §3). Marking a draft as ready is the editor's, where what is
          // missing shows.
          const presentShared =
            readOnly && quiz.shared && quiz.status === 'ready' && quiz.questionCount > 0;
          const main = managerOnly ? null : presentShared ||
            (!readOnly && quiz.status === 'ready') ? (
            <Button
              // Another host's: presented as it is, keeping nothing — said beside its facts too.
              title={presentShared ? t('presentWithoutResults').replace('\n', ' ') : undefined}
              type="button"
              size="sm"
              variant="main-action"
              className={wide}
              disabled={isLaunching}
              onClick={() => void launch(quiz.id)}
            >
              <Play className="size-4" />
              {t('present')}
            </Button>
          ) : readOnly ? null : quiz.status === 'archived' ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className={wide}
              onClick={() => void setStatus(quiz, 'draft')}
            >
              <ArchiveRestore className="size-4" />
              {t('editor:broadcast.restore')}
            </Button>
          ) : (
            <Link
              to="/quizzes/$quizId"
              params={{ quizId: quiz.id }}
              className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), wide)}
            >
              <Pencil className="size-4" />
              {t('edit')}
            </Link>
          );
          const others = (
            <>
              {/* Its results, once played: part of a teacher's way, not hidden in the menu. */}
              {quiz.sessionCount ? (
                <IconAction label={t('results')}>
                  <Link
                    aria-label={t('results')}
                    to="/quizzes/$quizId/history"
                    params={{ quizId: quiz.id }}
                    className={iconAction}
                  >
                    <ChartColumn className="size-4" />
                  </Link>
                </IconAction>
              ) : null}
              {presentShared && !managerOnly ? (
                <IconAction label={t('createFrom').replace('\n', ' ')}>
                  <button
                    type="button"
                    aria-label={t('createFrom').replace('\n', ' ')}
                    className={iconAction}
                    disabled={copying}
                    onClick={() => copy(quiz.id)}
                  >
                    <CopyPlus className="size-4" />
                  </button>
                </IconAction>
              ) : null}
              {/* Its editor, though the card opens it too: a card's click is not obvious. */}
              {!readOnly && !managerOnly && quiz.status !== 'draft' ? (
                <IconAction label={t('edit')}>
                  <Link
                    aria-label={t('edit')}
                    to="/quizzes/$quizId"
                    params={{ quizId: quiz.id }}
                    className={iconAction}
                  >
                    <Pencil className="size-4" />
                  </Link>
                </IconAction>
              ) : null}
            </>
          );
          const actions = (
            <ListActions
              grid={grid}
              others={others}
              main={main}
              menu={
                <QuizMenu
                  quiz={quiz}
                  own={!readOnly && !managerOnly}
                  onArchive={() => setPendingArchive(quiz)}
                  onPublish={() => setPublishing(quiz.id)}
                  onDelete={() => setPendingDelete(quiz)}
                  // Whatever the host may present, they may play alone (SPECIFICATIONS-SOLO).
                  onPlayAlone={
                    !managerOnly &&
                    quiz.status === 'ready' &&
                    quiz.questionCount > 0 &&
                    (!readOnly || quiz.shared) &&
                    !isLaunching
                      ? () => void playAlone(quiz.id)
                      : undefined
                  }
                />
              }
            />
          );
          const facts = (
            <QuizFacts
              quiz={quiz}
              date={date}
              pictured={grid}
              keptNothing={presentShared && !managerOnly}
            />
          );
          // The title's link covers the whole card: one target, no link wrapping buttons.
          const titleLink = (
            <Link
              to="/quizzes/$quizId"
              params={{ quizId: quiz.id }}
              className="min-w-0 truncate font-semibold after:absolute after:inset-0 after:content-['']"
            >
              {quiz.title}
            </Link>
          );
          return view === 'grid' ? (
            <li
              key={quiz.id}
              className="hover:bg-accent/60 @container relative flex flex-col overflow-hidden rounded-lg border transition-colors"
            >
              <QuizPicture language={quiz.language}>
                <QuizFirstStep
                  quizId={quiz.id}
                  hasCover={!!quiz.coverMediaId}
                  fallback={<QuizCover quiz={quiz} className="aspect-video w-full" />}
                />
              </QuizPicture>
              <span className="flex flex-1 flex-col gap-2 p-4">
                <span className="flex items-start justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-1.5">
                    {lock}
                    {titleLink}
                  </span>
                  <QuizStatusBadge status={quiz.status} />
                </span>
                {quiz.description ? (
                  <span className="text-muted-foreground line-clamp-2 text-sm">
                    {quiz.description}
                  </span>
                ) : null}
                <span className="mt-auto pt-1">{facts}</span>
              </span>
              <span className="flex justify-end border-t p-3">{actions}</span>
            </li>
          ) : (
            <li
              key={quiz.id}
              className="hover:bg-accent/60 @container relative flex flex-col gap-3 rounded-lg border p-3 transition-colors sm:flex-row sm:items-center sm:gap-4"
            >
              {/* Its first step, as the grid shows it, small. */}
              <QuizPicture
                language={quiz.language}
                className="hidden w-32 shrink-0 overflow-hidden rounded-md border sm:block"
              >
                <QuizFirstStep
                  quizId={quiz.id}
                  hasCover={!!quiz.coverMediaId}
                  fallback={<QuizCover quiz={quiz} className="h-full w-full" />}
                />
              </QuizPicture>
              {/* Le titre peut être long : il tronque au lieu de pousser les actions hors écran. */}
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="flex min-w-0 items-center gap-2">
                  {lock}
                  {titleLink}
                  <QuizStatusBadge status={quiz.status} />
                </span>
                {facts}
              </span>
              {actions}
            </li>
          );
        })}
      </ul>

      <ArchiveQuizDialog
        title={pendingArchive?.title ?? null}
        onCancel={() => setPendingArchive(null)}
        onConfirm={() => {
          const quiz = pendingArchive;
          setPendingArchive(null);
          if (quiz) void setStatus(quiz, 'archived');
        }}
      />
      <ConfirmDialog
        open={pendingDelete !== null}
        destructive
        title={t('editor:deleteConfirm.title')}
        description={t('editor:deleteConfirm.description', { title: pendingDelete?.title ?? '' })}
        confirmLabel={t('editor:deleteConfirm.confirmLabel')}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          const quiz = pendingDelete;
          setPendingDelete(null);
          if (quiz) void act(() => remove.mutateAsync({ id: quiz.id }));
        }}
      />

      <Pagination page={current} pages={pageCount} onChange={setPage} />
    </section>
  );
}

/** Past this many other owners, the filter becomes a list to type into. */
const OWNER_SELECT_MAX = 8;

/** Where the list's filters are kept for the tab's visit. */
const FILTERS = 'quizdock.quizzes.filter';

type Sort = 'recent' | 'title' | 'questions';
const isSort = (v: unknown): v is Sort => v === 'recent' || v === 'title' || v === 'questions';

/** The owner filter's value for the caller's own quizzes (never a name). */
const ME = '\u0000me';

/** Whose a quiz is, as the owner filter reads it. */
const ownerKey = (q: QuizDto) => (q.editable === false ? (q.ownerName ?? '') : ME);

/** The quiz's cover, or a neutral tile: a list of pictures reads faster than titles alone. */
function QuizCover({ quiz, className }: { quiz: QuizDto; className?: string }) {
  return quiz.coverMediaId ? (
    <img
      src={mediaUrl(quiz.coverMediaId)}
      alt=""
      loading="lazy"
      className={cn('object-cover', className)}
    />
  ) : (
    <span
      className={cn('bg-muted text-muted-foreground flex items-center justify-center', className)}
    >
      <ListChecks className="size-6" aria-hidden />
    </span>
  );
}

/**
 * What tells one quiz from another at a glance: size, when, whose, tags, licence — and its
 * language where its picture, which says it, is not shown (a list on a phone).
 */
function QuizFacts({
  quiz,
  date,
  pictured,
  keptNothing,
}: {
  quiz: QuizDto;
  date: (iso: string) => string;
  pictured: boolean;
  /** Another host's, which one may present: its results are not kept. */
  keptNothing: boolean;
}) {
  const { t } = useTranslation('dashboard');
  return (
    <span className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
      <span>{t('questionCount', { count: quiz.questionCount })}</span>
      {quiz.durationS ? (
        // Its length in auto mode, by the editor's timeline rule, in whole minutes.
        <span title={t('durationHint')}>
          · {t('duration', { n: Math.max(1, Math.round(quiz.durationS / 60)) })}
        </span>
      ) : null}
      {pictured ? null : (
        <span className="empty:hidden sm:hidden">
          <LanguageLabel language={quiz.language} short before="· " />
        </span>
      )}
      <span>· {t('updatedOn', { date: date(quiz.updatedAt) })}</span>
      {quiz.ownerName ? <span>· {t('ownedBy', { name: quiz.ownerName })}</span> : null}
      {keptNothing ? <span>· {t('resultsNotKept')}</span> : null}
      {quiz.license ? <span>· {quiz.license}</span> : null}
      {quiz.tags.slice(0, 3).map((tag) => (
        <span key={tag} className="bg-muted rounded px-1">
          {tag}
        </span>
      ))}
      {quiz.tags.length > 3 ? <span>+{quiz.tags.length - 3}</span> : null}
    </span>
  );
}

/** A quiz card's ⋮: play alone, preview, history, archive or restore, then delete. */
function QuizMenu({
  quiz,
  own,
  onPublish,
  onArchive,
  onDelete,
  onPlayAlone,
}: {
  quiz: QuizDto;
  /** The caller's own quiz: they may archive and delete it. */
  own: boolean;
  onPublish: () => void;
  onArchive: () => void;
  onDelete: () => void;
  /** Absent when the caller may not play it (not ready, not theirs to present). */
  onPlayAlone?: () => void;
}) {
  const { t } = useTranslation(['dashboard', 'editor']);
  const navigate = useNavigate();
  return (
    <Popover
      align="end"
      trigger={({ open, toggle }) => (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-8"
          aria-label={t('quizActions', { title: quiz.title })}
          aria-expanded={open}
          onClick={toggle}
        >
          <EllipsisVertical className="size-4" />
        </Button>
      )}
    >
      {(close) => (
        <div className="flex min-w-48 flex-col">
          {onPlayAlone ? (
            <MenuItem
              onClick={() => {
                close();
                onPlayAlone();
              }}
            >
              <UserRound className="size-4" />
              {t('playAlone')}
            </MenuItem>
          ) : null}
          <MenuItem
            onClick={() => {
              close();
              window.open(`/quizzes/${quiz.id}/preview`, '_blank', 'noopener');
            }}
          >
            <ExternalLink className="size-4" />
            {t('editor:header.preview')}
          </MenuItem>
          <MenuItem
            onClick={() => {
              close();
              void navigate({ to: '/quizzes/$quizId/history', params: { quizId: quiz.id } });
            }}
          >
            <History className="size-4" />
            {t('editor:header.history')}
          </MenuItem>
          {own ? (
            <>
              {quiz.status === 'archived' ? null : (
                <MenuItem
                  onClick={() => {
                    close();
                    onPublish();
                  }}
                >
                  <Share2 className="size-4" />
                  {t('editor:publish.open')}
                </MenuItem>
              )}
              {/* An archived one is restored from its card. */}
              {quiz.status === 'archived' ? null : (
                <MenuItem
                  onClick={() => {
                    close();
                    onArchive();
                  }}
                >
                  <Archive className="size-4" />
                  {t('editor:broadcast.archive')}
                </MenuItem>
              )}
              <MenuSeparator />
              <MenuItem
                destructive
                onClick={() => {
                  close();
                  onDelete();
                }}
              >
                <Trash2 className="size-4" />
                {t('editor:header.deleteQuiz')}
              </MenuItem>
            </>
          ) : null}
        </div>
      )}
    </Popover>
  );
}
