import { BUILTIN_THEMES, type BuiltinTheme, THEME_NAME_MAX } from '@quiz-dock/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import {
  Accessibility,
  ChevronDown,
  CopyPlus,
  EllipsisVertical,
  Pencil,
  Plus,
  SearchX,
  Sparkles,
  Star,
  Upload,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { IconAction, iconAction, ListActions, MAIN_ACTION_LINE } from '@/components/list-actions';
import { ListBar } from '@/components/list-bar';
import { cardLink, ListCard, ListItems } from '@/components/list-card';
import { TagFilter } from '@/components/tag-filter';
import { EmptyState } from '@/components/ui/empty-state';
import { Pagination } from '@/components/ui/pagination';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { MenuItem } from '@/components/ui/menu-item';
import { QuizzesHeader } from '@/components/quizzes-header';
import { Popover } from '@/components/ui/popover';
import { FilterField } from '@/components/ui/filter-field';
import { Select } from '@/components/ui/select';
import { fold } from '@/lib/text';
import { usePages } from '@/lib/use-pages';
import { isBoolean, isString, useSessionState } from '@/lib/use-session-state';
import { builtinValues, isAccessible, themeValuesOf } from '@/lib/themes';
import { cn } from '@/lib/utils';
import { useRole } from '../auth/use-role';
import { downloadFile } from '../api/download';
import { apiErrorText } from '../api/http';
import type { ThemeDto } from '../api/generated/model';
import {
  getThemesControllerListQueryKey,
  useThemesControllerDuplicate,
  useThemesControllerImportTheme,
  useThemesControllerList,
  useThemesControllerRemove,
  useThemesControllerSetDefault,
} from '../api/generated/themes/themes';
import { ThemeThumbnail } from '../game/theme-preview';
import { type ListView, useStoredView } from '@/lib/use-stored-view';
import { useNewTheme } from './use-new-theme';

type Sort = 'recent' | 'title';
/** The origin filter's value for the themes shipped with QuizDock (never a host's id). */
const SHIPPED = 'shipped';
const isSort = (v: unknown): v is Sort => v === 'recent' || v === 'title';

/**
 * The library of quiz themes (docs/themes.md): the shipped ones, then the hosts'. Every
 * host uses every theme; its owner and the administrators change it.
 */
export function ThemesPage() {
  const { t } = useTranslation(['themes', 'dashboard', 'store']);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { isManager } = useRole();
  const { data } = useThemesControllerList();
  const list = data?.data;
  const [q, setQ] = useSessionState('quizdock.themes.filter.search', '', isString);
  // '' every theme, SHIPPED, or the id of the host who made them.
  const [origin, setOrigin] = useSessionState('quizdock.themes.filter.origin', '', isString);
  const [sort, setSort] = useSessionState('quizdock.themes.filter.sort', 'recent', isSort);
  const [accessibleOnly, setAccessibleOnly] = useSessionState(
    'quizdock.themes.filter.accessible',
    false,
    isBoolean,
  );
  const [view, setView] = useStoredView('quizdock.themes.view', 'grid');
  const [toDelete, setToDelete] = useState<ThemeDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: getThemesControllerListQueryKey() });
  const fail = (err: unknown) => setError(apiErrorText(err));
  const { start: newTheme, busy: creating } = useNewTheme(fail);
  const duplicate = useThemesControllerDuplicate();
  const remove = useThemesControllerRemove();
  const setDefault = useThemesControllerSetDefault();
  const importTheme = useThemesControllerImportTheme();

  const defaultRef = list?.defaultTheme ?? { builtin: 'classic' };
  const matches = (name: string, accessible: boolean) =>
    fold(name).includes(fold(q)) && (!accessibleOnly || accessible);
  const shipped = BUILTIN_THEMES.map((key) => ({
    key,
    name: t(`builtin.${key}`),
    values: builtinValues(key),
  }));
  // Every host uses every theme: all of them at first, narrowed to one host's on demand.
  const owners = [
    ...new Map((list?.themes ?? []).map((th) => [th.owner.id, th.owner])).values(),
  ].sort((a, b) => a.name.localeCompare(b.name));
  // The hosts' first, the last changed on top; the shipped ones, which have no date, after them.
  const shown = [
    ...(list?.themes ?? [])
      .filter((th) => matches(th.name, isAccessible(th)) && (!origin || th.owner.id === origin))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((theme) => ({ name: theme.name, theme, builtin: null })),
    ...shipped
      .filter((b) => matches(b.name, isAccessible(b.values)) && (!origin || origin === SHIPPED))
      .map((builtin) => ({ name: builtin.name, theme: null, builtin })),
  ];
  if (sort === 'title') shown.sort((a, b) => a.name.localeCompare(b.name));
  const { visible, page, pages, setPage } = usePages(
    shown,
    JSON.stringify([q, origin, accessibleOnly, sort]),
  );
  const inUse = [origin, accessibleOnly].filter(Boolean).length;
  const showAll = () => {
    setQ('');
    setOrigin('');
    setAccessibleOnly(false);
  };

  const openEditor = (id: string) =>
    void navigate({ to: '/themes/$themeId', params: { themeId: id } });
  const onImport = (file: File | undefined) => {
    if (!file) return;
    importTheme.mutate(
      { data: { file } },
      {
        onSuccess: (res) => {
          void refresh();
          openEditor(res.data.theme.id);
        },
        onError: fail,
      },
    );
  };
  const onDuplicate = (th: ThemeDto) =>
    duplicate.mutate(
      { id: th.id, data: { name: t('copyName', { name: th.name }).slice(0, THEME_NAME_MAX) } },
      { onSuccess: (res) => (void refresh(), openEditor(res.data.id)), onError: fail },
    );
  const onDefault = (ref: { builtin?: BuiltinTheme; id?: string }) =>
    setDefault.mutate({ data: ref }, { onSuccess: () => void refresh(), onError: fail });

  return (
    <section className="flex flex-col gap-6">
      <QuizzesHeader
        actions={
          <div className="flex gap-2">
            <input
              ref={fileRef}
              type="file"
              accept=".zip,application/zip"
              className="hidden"
              onChange={(e) => {
                onImport(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            {/* As New quiz: blank, from a shipped theme, from a file. */}
            <Popover
              align="end"
              trigger={({ open, toggle }) => (
                <Button
                  onClick={toggle}
                  aria-expanded={open}
                  aria-haspopup="menu"
                  disabled={creating || importTheme.isPending}
                >
                  <Plus className="size-4" />
                  {importTheme.isPending ? t('importing') : t('new')}
                  <ChevronDown className="size-4" />
                </Button>
              )}
            >
              {(close) => (
                <div className="flex min-w-48 flex-col">
                  <MenuItem
                    onClick={() => {
                      close();
                      newTheme('classic');
                    }}
                  >
                    <Plus className="size-4" />
                    {t('newBlank')}
                  </MenuItem>
                  <MenuItem
                    onClick={() => {
                      close();
                      showAll();
                      setOrigin(SHIPPED);
                    }}
                  >
                    <Sparkles className="size-4" />
                    {t('newFromShipped')}
                  </MenuItem>
                  <MenuItem
                    onClick={() => {
                      close();
                      fileRef.current?.click();
                    }}
                  >
                    <Upload className="size-4" />
                    {t('newImport')}
                  </MenuItem>
                </div>
              )}
            </Popover>
          </div>
        }
      />
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}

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
        chips={
          // Pressed or not, as a tag.
          <TagFilter
            label={t('accessible')}
            tags={[t('accessibleOnly')]}
            selected={accessibleOnly ? [t('accessibleOnly')] : []}
            onChange={(on) => setAccessibleOnly(on.length > 0)}
          />
        }
        count={t('count', { count: shown.length })}
        onShowAll={inUse > 0 || q ? showAll : undefined}
      >
        <FilterField label={t('store:origin.label')} on={origin !== ''}>
          <Select value={origin} onChange={(e) => setOrigin(e.target.value)}>
            <option value="">{t('store:origin.any')}</option>
            <option value={SHIPPED}>{t('store:origin.builtin')}</option>
            {owners.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </Select>
        </FilterField>
      </ListBar>

      {shown.length === 0 ? <EmptyState icon={SearchX}>{t('noThemeMatch')}</EmptyState> : null}
      <ListItems view={view}>
        {visible.map(({ name, builtin, theme: th }) => {
          if (builtin)
            return (
              <ThemeCard
                key={builtin.key}
                name={name}
                meta={t('shippedMeta')}
                values={builtin.values}
                accessible={isAccessible(builtin.values)}
                isDefault={defaultRef.builtin === builtin.key}
                to={builtin.key}
                view={view}
                onCustomize={() => newTheme(builtin.key)}
                busy={creating}
                menu={
                  isManager && defaultRef.builtin !== builtin.key
                    ? [
                        {
                          label: t('makeDefault'),
                          onClick: () => onDefault({ builtin: builtin.key }),
                        },
                      ]
                    : []
                }
              />
            );
          // Refused by the server too; greyed here with its reason (UI system §1.1).
          const why = th.isDefault
            ? t('cannotDelete.default')
            : th.quizCount
              ? t('cannotDelete.used', { count: th.quizCount })
              : null;
          return (
            <ThemeCard
              key={th.id}
              name={th.name}
              meta={t('libraryMeta', {
                parent: t(`builtin.${th.parent}`),
                owner: th.owner.name,
              })}
              values={themeValuesOf(th)}
              accessible={isAccessible(th)}
              isDefault={th.isDefault}
              usedIn={th.quizCount}
              to={th.id}
              view={view}
              canEdit={th.canEdit}
              onCustomize={() => onDuplicate(th)}
              busy={duplicate.isPending}
              menu={[
                {
                  label: t('export'),
                  onClick: () =>
                    void downloadFile(
                      `/api/v1/themes/${th.id}/export`,
                      'theme.quizdock-theme.zip',
                    ).catch(fail),
                },
                ...(isManager && !th.isDefault
                  ? [{ label: t('makeDefault'), onClick: () => onDefault({ id: th.id }) }]
                  : []),
                ...(th.canEdit
                  ? [
                      {
                        label: t('delete'),
                        destructive: true,
                        disabledReason: why,
                        onClick: () => setToDelete(th),
                      },
                    ]
                  : []),
              ]}
            />
          );
        })}
      </ListItems>
      <Pagination page={page} pages={pages} onChange={setPage} />

      <ConfirmDialog
        open={!!toDelete}
        title={t('deleteTitle')}
        description={t('deleteText', { name: toDelete?.name ?? '' })}
        confirmLabel={t('delete')}
        destructive
        onCancel={() => setToDelete(null)}
        onConfirm={() =>
          toDelete &&
          remove.mutate(
            { id: toDelete.id },
            {
              onSuccess: () => (setToDelete(null), void refresh()),
              onError: (e) => (setToDelete(null), fail(e)),
            },
          )
        }
      />
    </section>
  );
}

interface MenuEntry {
  label: string;
  onClick: () => void;
  destructive?: boolean;
  /** Greyed, and why. */
  disabledReason?: string | null;
}

function ThemeCard({
  name,
  meta,
  values,
  accessible,
  isDefault,
  usedIn,
  to,
  view,
  canEdit = false,
  onCustomize,
  busy,
  menu,
}: {
  name: string;
  meta: string;
  values: Parameters<typeof ThemeThumbnail>[0]['theme'];
  accessible: boolean;
  isDefault: boolean;
  usedIn?: number;
  /** The theme's page: a shipped one's key, a library one's id. */
  to: string;
  view: ListView;
  /** The caller may change it: its editor, one click away. */
  canEdit?: boolean;
  /** Starts a theme of one's own from it. */
  onCustomize: () => void;
  busy: boolean;
  menu: MenuEntry[];
}) {
  const { t } = useTranslation('themes');
  const grid = view === 'grid';
  const facts = (
    <>
      <span className="text-muted-foreground text-xs">{meta}</span>
      <span className="text-muted-foreground flex flex-wrap gap-x-3 text-xs">
        {isDefault ? (
          <span className="text-foreground inline-flex items-center gap-1 font-medium">
            <Star className="size-3.5" />
            {t('isDefault')}
          </span>
        ) : null}
        {usedIn !== undefined ? (
          <span>{usedIn ? t('usedIn', { count: usedIn }) : t('unused')}</span>
        ) : null}
      </span>
    </>
  );
  const more = menu.length ? (
    <Popover
      align="end"
      trigger={({ open, toggle }) => (
        <Button
          variant="ghost"
          size="icon"
          className="size-8"
          aria-expanded={open}
          onClick={toggle}
          aria-label={t('more', { name })}
        >
          <EllipsisVertical className="size-4" />
        </Button>
      )}
    >
      {(close) =>
        menu.map((m) => (
          <div key={m.label}>
            <MenuItem
              disabled={!!m.disabledReason}
              destructive={m.destructive}
              onClick={() => {
                close();
                m.onClick();
              }}
            >
              {m.label}
            </MenuItem>
            {m.disabledReason ? (
              <p className="text-muted-foreground max-w-56 px-2 pb-2 text-xs">{m.disabledReason}</p>
            ) : null}
          </div>
        ))
      }
    </Popover>
  ) : (
    // No ⋮: its place kept, so the main actions line up.
    <span className="size-8 shrink-0" aria-hidden />
  );
  return (
    <ListCard
      view={view}
      picture={(className) => (
        <span className={cn('block', className)}>
          <ThemeThumbnail theme={values} />
        </span>
      )}
      title={
        <Link to="/themes/$themeId" params={{ themeId: to }} className={cardLink}>
          {name}
        </Link>
      }
      badge={accessible ? <AccessibleBadge /> : null}
      facts={<span className="flex flex-col gap-1">{facts}</span>}
      actions={
        <ListActions
          grid={grid}
          others={
            canEdit ? (
              <IconAction label={t('edit')}>
                <Link
                  aria-label={t('edit')}
                  to="/themes/$themeId"
                  params={{ themeId: to }}
                  className={iconAction}
                >
                  <Pencil className="size-4" />
                </Link>
              </IconAction>
            ) : null
          }
          main={
            <Button
              size="sm"
              variant="outline"
              className={grid ? undefined : MAIN_ACTION_LINE}
              onClick={onCustomize}
              disabled={busy}
            >
              <CopyPlus className="size-4" />
              {t('customize')}
            </Button>
          }
          menu={more}
        />
      }
    />
  );
}

/** Only an accessible theme says so; the others carry no mark (docs/themes.md). */
export function AccessibleBadge() {
  const { t } = useTranslation('themes');
  return (
    <Badge variant="success" className="gap-1" title={t('accessibleHint')}>
      <Accessibility className="size-3" />
      {t('accessible')}
    </Badge>
  );
}

/** A link to the library, from where a theme is picked. */
export function ManageThemesLink() {
  const { t } = useTranslation('themes');
  return (
    <Link to="/themes" className="text-link text-xs hover:underline">
      {t('manage')}
    </Link>
  );
}
