import { isInLanguage, UNSPECIFIED_LANGUAGE } from '@quiz-dock/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import {
  CopyPlus,
  EllipsisVertical,
  ListOrdered,
  Lock,
  Pencil,
  Play,
  Plus,
  SearchX,
  Share2,
  UserRound,
} from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { IconAction, iconAction, ListActions, MAIN_ACTION_LINE } from '@/components/list-actions';
import { ListBar } from '@/components/list-bar';
import { cardLink, ListCard, ListItems } from '@/components/list-card';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { ListSkeleton } from '@/components/ui/loading';
import { MenuItem, MenuSeparator } from '@/components/ui/menu-item';
import { Pagination } from '@/components/ui/pagination';
import { Popover } from '@/components/ui/popover';
import { QuizzesHeader } from '@/components/quizzes-header';
import { FilterField } from '@/components/ui/filter-field';
import { Select } from '@/components/ui/select';
import { nativeName } from '@/i18n/languages';
import { usePages } from '@/lib/use-pages';
import { fold } from '@/lib/text';
import { isString, useSessionState } from '@/lib/use-session-state';
import { type ListView, useStoredView } from '@/lib/use-stored-view';
import { apiErrorText } from '../api/http';
import type { SelectionDto } from '../api/generated/model';
import {
  getSelectionsControllerListQueryKey,
  useSelectionsControllerCreate,
  useSelectionsControllerDuplicate,
  useSelectionsControllerList,
  useSelectionsControllerRemove,
} from '../api/generated/selections/selections';
import { useLaunchSession } from '../game/use-launch-session';
import { PublishSelection } from './publish-selection';
import { SelectionFan } from './selection-fan';

/** Where the list's filters are kept for the tab's visit. */
const FILTERS = 'quizdock.selections.filter';
/** The owner filter's value for the caller's own selections (never a name). */
const ME = '\u0000me';
type Sort = 'recent' | 'title';
const isSort = (v: unknown): v is Sort => v === 'recent' || v === 'title';

/**
 * The host's selections, and those other hosts share with them (SPECIFICATIONS-SELECTION):
 * named lists of quizzes, launched into a room in one go.
 */
export function SelectionsPage() {
  const { t } = useTranslation(['selections', 'dashboard', 'store']);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data, isLoading } = useSelectionsControllerList();
  // As My quizzes: one's own first, filters kept for the tab's visit, list or grid.
  const [q, setQ] = useSessionState(`${FILTERS}.search`, '', isString);
  const [owner, setOwner] = useSessionState(`${FILTERS}.owner`, ME, isString);
  const [language, setLanguage] = useSessionState(`${FILTERS}.language`, '', isString);
  const [sort, setSort] = useSessionState(`${FILTERS}.sort`, 'recent', isSort);
  const [view, setView] = useStoredView('quizdock.selections.view');
  const [toDelete, setToDelete] = useState<SelectionDto | null>(null);
  const [toPublish, setToPublish] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const create = useSelectionsControllerCreate();
  const duplicate = useSelectionsControllerDuplicate();
  const remove = useSelectionsControllerRemove();
  const { launch, isLaunching, error: launchError, dialog: launchDialog } = useLaunchSession();

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: getSelectionsControllerListQueryKey() });
  const fail = (err: unknown) => setError(apiErrorText(err));
  const open = (id: string) =>
    void navigate({ to: '/selections/$selectionId', params: { selectionId: id } });
  const onNew = () =>
    create.mutate(
      { data: { name: t('newName') } },
      { onSuccess: (res) => (void refresh(), open(res.data.id)), onError: fail },
    );
  const onCopy = (s: SelectionDto) =>
    duplicate.mutate(
      { id: s.id },
      { onSuccess: (res) => (void refresh(), open(res.data.id)), onError: fail },
    );

  const all = data?.data ?? [];
  const publishing = all.find((s) => s.id === toPublish);
  const others = [
    ...new Set(all.flatMap((s) => (!s.editable && s.ownerName ? [s.ownerName] : []))),
  ].sort((a, b) => a.localeCompare(b));
  const languages = [...new Set(all.map((s) => s.language))]
    .filter((tag) => tag !== UNSPECIFIED_LANGUAGE)
    .sort();
  const list = all
    .filter(
      (s) =>
        fold(`${s.name} ${s.description ?? ''}`).includes(fold(q)) &&
        (!language || isInLanguage(s.language, language)) &&
        (!owner || (s.editable ? ME : (s.ownerName ?? '')) === owner),
    )
    .sort((a, b) =>
      sort === 'title' ? a.name.localeCompare(b.name) : b.updatedAt.localeCompare(a.updatedAt),
    );
  const { visible, page, pages, setPage } = usePages(
    list,
    JSON.stringify([q, owner, language, sort]),
  );
  // In use: it hides something it did not at first.
  const ownerOn = owner !== '' && owner !== ME;
  const inUse = [ownerOn, language].filter(Boolean).length;
  const showAll = () => {
    setQ('');
    setOwner('');
    setLanguage('');
  };
  const newButton = (
    <Button type="button" onClick={onNew} disabled={create.isPending}>
      <Plus className="size-4" />
      {t('new')}
    </Button>
  );

  return (
    <section className="flex flex-col gap-6">
      <QuizzesHeader actions={newButton} />
      {publishing ? (
        <PublishSelection selection={publishing} onClose={() => setToPublish(null)} />
      ) : null}
      {error || launchError ? (
        <p className="text-destructive text-sm" role="alert">
          {error ?? launchError}
        </p>
      ) : null}
      {isLoading ? (
        <ListSkeleton variant="list" />
      ) : (data?.data ?? []).length === 0 ? (
        <EmptyState icon={ListOrdered} size="large" title={t('emptyTitle')} action={newButton}>
          {t('intro')} {t('empty')}
        </EmptyState>
      ) : (
        <>
          <ListBar
            search={{ label: t('search'), value: q, onChange: setQ }}
            inUse={inUse}
            sort={{
              value: sort,
              onChange: setSort,
              options: [
                { value: 'recent', label: t('dashboard:sortRecent') },
                { value: 'title', label: t('dashboard:sortTitle') },
              ],
            }}
            view={{ value: view, onChange: setView }}
            count={t('store:selection.count', { count: list.length })}
            onShowAll={inUse > 0 || q ? showAll : undefined}
          >
            {others.length > 0 ? (
              <FilterField label={t('dashboard:filterOwner')} on={ownerOn}>
                <Select value={owner} onChange={(e) => setOwner(e.target.value)}>
                  <option value={ME}>{t('dashboard:ownerMe')}</option>
                  {others.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                  <option value="">{t('dashboard:ownerAll')}</option>
                </Select>
              </FilterField>
            ) : null}
            {languages.length > 1 ? (
              <FilterField label={t('dashboard:filterLanguage')} on={language !== ''}>
                <Select value={language} onChange={(e) => setLanguage(e.target.value)}>
                  <option value="">{t('dashboard:languageAll')}</option>
                  {languages.map((l) => (
                    <option key={l} value={l}>
                      {nativeName(l)}
                    </option>
                  ))}
                </Select>
              </FilterField>
            ) : null}
          </ListBar>
          {list.length === 0 ? (
            <EmptyState icon={SearchX}>{t('noMatch')}</EmptyState>
          ) : (
            <ListItems view={view}>
              {visible.map((s) => (
                <SelectionRow
                  key={s.id}
                  selection={s}
                  view={view}
                  launching={isLaunching}
                  onPresent={() => void launch({ selectionId: s.id })}
                  onCopy={() => onCopy(s)}
                  onPublish={() => setToPublish(s.id)}
                  onDelete={() => setToDelete(s)}
                />
              ))}
            </ListItems>
          )}
          <Pagination page={page} pages={pages} onChange={setPage} />
        </>
      )}
      {launchDialog}
      <ConfirmDialog
        open={toDelete !== null}
        destructive
        title={t('deleteConfirm.title')}
        description={t('deleteConfirm.description', { name: toDelete?.name ?? '' })}
        confirmLabel={t('delete')}
        onCancel={() => setToDelete(null)}
        onConfirm={() => {
          const target = toDelete;
          setToDelete(null);
          if (target)
            remove.mutate({ id: target.id }, { onSuccess: () => void refresh(), onError: fail });
        }}
      />
    </section>
  );
}

function SelectionRow({
  selection: s,
  view,
  launching,
  onPresent,
  onCopy,
  onPublish,
  onDelete,
}: {
  selection: SelectionDto;
  view: ListView;
  launching: boolean;
  onPresent: () => void;
  onCopy: () => void;
  /** Opens its *Publish* window. */
  onPublish: () => void;
  onDelete: () => void;
}) {
  const { t, i18n } = useTranslation(['selections', 'dashboard', 'editor']);
  const grid = view === 'grid';
  const navigate = useNavigate();
  const others = !s.editable;
  return (
    <ListCard
      view={view}
      // Its first quizzes fanned out, as a quiz's card shows its first step.
      picture={(className) => (
        <SelectionFan
          language={s.language}
          coverMediaId={s.coverMediaId}
          preview={s.preview}
          className={className}
        />
      )}
      mark={
        others ? (
          <Lock className="text-muted-foreground size-3.5 shrink-0" aria-label={t('readOnly')} />
        ) : null
      }
      title={
        <Link to="/selections/$selectionId" params={{ selectionId: s.id }} className={cardLink}>
          {s.name}
        </Link>
      }
      description={s.description}
      facts={
        <span className="text-muted-foreground flex flex-wrap gap-x-2 text-xs">
          <span>{t('quizCount', { count: s.quizCount })}</span>
          {s.playableCount < s.quizCount ? (
            <span>· {t('playableCount', { count: s.playableCount })}</span>
          ) : null}
          <span>
            ·{' '}
            {t('dashboard:updatedOn', {
              date: new Date(s.updatedAt).toLocaleDateString(i18n.language),
            })}
          </span>
          {others ? <span>· {t('ownedBy', { name: s.ownerName ?? '' })}</span> : null}
          {s.shared && !others ? (
            <span className="inline-flex items-center gap-1">
              · <Share2 className="size-3" aria-hidden />
              {t('sharedMark')}
            </span>
          ) : null}
        </span>
      }
      actions={
        <ListActions
          grid={grid}
          others={
            others ? (
              <IconAction label={t('createFrom').replace('\n', ' ')}>
                <button
                  type="button"
                  aria-label={t('createFrom').replace('\n', ' ')}
                  className={iconAction}
                  onClick={onCopy}
                >
                  <CopyPlus className="size-4" />
                </button>
              </IconAction>
            ) : (
              <IconAction label={t('dashboard:edit')}>
                <Link
                  aria-label={t('dashboard:edit')}
                  to="/selections/$selectionId"
                  params={{ selectionId: s.id }}
                  className={iconAction}
                >
                  <Pencil className="size-4" />
                </Link>
              </IconAction>
            )
          }
          main={
            <Button
              type="button"
              size="sm"
              variant="main-action"
              className={grid ? undefined : MAIN_ACTION_LINE}
              disabled={launching || s.playableCount === 0}
              onClick={onPresent}
            >
              <Play className="size-4" />
              {t('present')}
            </Button>
          }
          menu={
            others ? (
              // No ⋮ on another host's: its place kept, so the main actions line up.
              <span className="size-8 shrink-0" aria-hidden />
            ) : (
              <Popover
                align="end"
                trigger={({ toggle }) => (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-8"
                    onClick={toggle}
                    aria-label={t('actions', { name: s.name })}
                  >
                    <EllipsisVertical className="size-4" />
                  </Button>
                )}
              >
                {(close) => (
                  <div className="flex min-w-48 flex-col">
                    {s.playableCount > 0 ? (
                      <>
                        <MenuItem
                          onClick={() => {
                            close();
                            void navigate({
                              to: '/play/selection/$selectionId',
                              params: { selectionId: s.id },
                            });
                          }}
                        >
                          <UserRound className="size-4" />
                          {t('dashboard:playAlone')}
                        </MenuItem>
                        <MenuSeparator />
                      </>
                    ) : null}
                    <MenuItem
                      onClick={() => {
                        close();
                        onPublish();
                      }}
                    >
                      <Share2 className="size-4" />
                      {t('editor:publish.open')}
                    </MenuItem>
                    <MenuSeparator />
                    <MenuItem
                      destructive
                      onClick={() => {
                        close();
                        onDelete();
                      }}
                    >
                      {t('delete')}
                    </MenuItem>
                  </div>
                )}
              </Popover>
            )
          }
        />
      }
    />
  );
}
