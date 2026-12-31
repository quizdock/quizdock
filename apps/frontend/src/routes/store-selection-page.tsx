import { ActionButton, ActionLink } from '@/components/list-actions';
import { BackLink, PageHead } from '@/components/page-head';
import { type MenuEntry, MoreMenu } from '@/components/more-menu';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import {
  ArrowRight,
  Ban,
  Check,
  CopyPlus,
  Download,
  type LucideIcon,
  Minus,
  Pencil,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { QuizPicture } from '@/components/quiz-picture';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { LoadFailed, PageLoading } from '@/components/ui/loading';
import { Notice } from '@/components/ui/notice';
import { formatBytes } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
  getStoreControllerListSelectionsQueryKey,
  useStoreControllerWithdrawSelection,
} from '../api/generated/store/store';
import { apiErrorText } from '../api/http';
import { useRole } from '../auth/use-role';
import { getDemo } from '../config';
import { LanguageLabel } from '@/components/language-label';
import { storeSelectionRoute } from '../router';
import { originOf } from './community-origin';
import { OriginLabel } from './store-card';
import {
  type LineState,
  type SelectionLine,
  type SelectionStanding,
  useSelectionStanding,
} from './selection-standing';
import { InstallLabel, OpenInstalled } from './store-install';
import { StoreLinks, useReportEntry } from './store-links';
import { StorePicture } from './store-picture';
import { progressLabel, SelectionFacts, StoreSelectionPicture } from './store-selection-card';
import { quizzesFound, type StoreSelection } from './store-selections';
import { useInstallSelection } from './use-install-selection';
import { useStoreCatalogue } from './use-store-catalogue';

/** A selection of the store (SPECIFICATIONS-STORE-SELECTIONS §4): what it holds, and what installing it brings. */
export function StoreSelectionPage() {
  const { t } = useTranslation('store');
  const { key } = storeSelectionRoute.useParams();
  const { isHost, isManager } = useRole();
  const { selections, loading, communityError } = useStoreCatalogue();
  const selection = selections.find((s) => s.entry.key === key);
  if (!isHost && !isManager) return <Notice tone="warning">{t('selection.needsHost')}</Notice>;
  if (loading) return <PageLoading />;
  if (communityError) return <LoadFailed error={communityError} />;
  return (
    <section className="flex flex-col gap-6">
      {selection ? (
        <Selection selection={selection} />
      ) : (
        <PageHead
          back={<BackLink to="/templates" label={t('backToCatalogue')} />}
          title={t('selection.label')}
        >
          <Notice tone="warning">{t('selection.gone')}</Notice>
        </PageHead>
      )}
    </section>
  );
}

/** What installing it brings, or what updating the one installed changes; nothing once it is up to date. */
function useWhatItBrings({
  selection,
  installed,
  lines,
  added,
  removed,
  newer,
}: SelectionStanding) {
  const { t, i18n } = useTranslation('store');
  if (!installed) {
    const lacking = lines.flatMap(({ state, item }) => (state === 'toInstall' ? [item!] : []));
    const size = lacking.reduce((n, i) => n + (i.kind === 'community' ? i.entry.size : 0), 0);
    const have = quizzesFound(selection).length - lacking.length;
    if (lacking.length === 0) return t('selection.nothingToInstall');
    const toInstall =
      size > 0
        ? t('selection.toInstallSized', {
            count: lacking.length,
            size: formatBytes(size, i18n.language),
          })
        : t('selection.toInstall', { count: lacking.length });
    return [`${toInstall}.`, have > 0 ? t('selection.have', { count: have }) : null]
      .filter(Boolean)
      .join(' ');
  }
  if (!newer) return null;
  if (installed.changed) return t('selection.changedNote');
  const renewed = lines.filter(({ state }) => state === 'newVersion');
  const changes = [
    added > 0 ? t('selection.changes.added', { count: added }) : null,
    renewed.length > 0 ? t('selection.changes.renewed', { count: renewed.length }) : null,
    removed.length > 0 ? t('selection.changes.removed', { count: removed.length }) : null,
  ].filter(Boolean);
  const elsewhere = renewed.filter(({ alsoIn }) => alsoIn.length > 0);
  return [
    changes.length > 0 ? `${changes.join(', ')}.` : t('selection.changes.none'),
    elsewhere.length === 1
      ? t('selection.alsoIn', {
          count: elsewhere[0].alsoIn.length,
          quiz: elsewhere[0].item!.entry.title,
          name: elsewhere[0].alsoIn[0],
        })
      : elsewhere.length > 1
        ? t('selection.alsoInMany', { count: elsewhere.length })
        : null,
  ]
    .filter(Boolean)
    .join(' ');
}

function Selection({ selection }: { selection: StoreSelection }) {
  const { t, i18n } = useTranslation('store');
  const standing = useSelectionStanding(selection);
  const { installed, newer, lines, removed } = standing;
  const { run, progress } = useInstallSelection();
  const [error, setError] = useState<string | null>(null);
  const [left, setLeft] = useState({ missing: 0, notUpdated: 0 });
  const { entry } = selection;
  const here = selection.origins[0] === 'here';
  const { isHost, isManager } = useRole();
  const note = useWhatItBrings(standing);
  const updates = newer && !installed?.changed;

  const install = async (another: boolean) => {
    setError(null);
    try {
      setLeft(await run(standing, another));
    } catch (e) {
      setError(apiErrorText(e, t(updates ? 'selection.updateFailed' : 'selection.failed')));
    }
  };
  const label = (
    <InstallLabel
      busy={!!progress}
      newer={newer}
      label={progress ? progressLabel(t, progress) : undefined}
    />
  );
  const report = useReportEntry();
  const withdrawal = useWithdrawSelection(entry.key);
  return (
    <>
      <PageHead
        back={<BackLink to="/templates" label={t('backToCatalogue')} />}
        title={entry.name}
        state={
          <OriginLabel origin={selection.origins[0]} from={here ? null : originOf(entry).label} />
        }
        icons={
          <>
            {here ? null : <StoreLinks entry={{ page: entry.page }} />}
            {isHost && installed && updates ? (
              <ActionLink
                label={t('open')}
                icon={ArrowRight}
                to="/selections/$selectionId"
                params={{ selectionId: installed.selectionId }}
              />
            ) : isHost && installed && !installed.own ? (
              <ActionButton
                label={t(newer ? 'changed.confirm' : 'anotherCopy')}
                icon={CopyPlus}
                disabled={!!progress}
                onClick={() => void install(true)}
              />
            ) : null}
          </>
        }
        main={
          !isHost ? null : installed && !updates && !progress ? (
            <OpenInstalled selectionId={installed.selectionId} size="sm" />
          ) : (
            <Button
              type="button"
              size="sm"
              disabled={!!progress || (!installed && lines.every((l) => l.state === 'notFound'))}
              onClick={() => void install(false)}
            >
              {label}
            </Button>
          )
        }
        menu={
          <MoreMenu
            label={t('more')}
            entries={[
              !here && report(entry.reportUrl),
              here && !getDemo() && (entry.own || isManager) && withdrawal.entry,
            ]}
          />
        }
        facts={
          <div className="flex flex-col gap-1">
            {entry.description ? <p className="text-foreground">{entry.description}</p> : null}
            <p className="flex flex-wrap items-center gap-2">
              <span>
                <SelectionFacts selection={selection} />
                <LanguageLabel language={entry.language} before=" · " />
              </span>
              {here && selection.date ? (
                <span>
                  {t('sharedBy', {
                    name: entry.author,
                    date: new Date(selection.date).toLocaleDateString(i18n.language),
                  })}
                </span>
              ) : null}
            </p>
            {note && isHost ? <p>{note}</p> : null}
            {installed && !newer && !left.missing ? (
              <p role="status">{t(installed.own ? 'selection.own' : 'selection.installed')}</p>
            ) : null}
          </div>
        }
      >
        {left.missing > 0 ? (
          <Notice tone="warning">{t('selection.missing', { count: left.missing })}</Notice>
        ) : null}
        {left.notUpdated > 0 ? (
          <Notice tone="warning">{t('selection.notUpdated', { count: left.notUpdated })}</Notice>
        ) : null}
        {error ? (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        ) : null}
        {withdrawal.dialog}
      </PageHead>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        <span className="group overflow-hidden rounded-lg border">
          <StoreSelectionPicture selection={selection} />
        </span>
        <div className="flex min-w-0 flex-col gap-3">
          <h2 className="text-lg font-semibold">{t('selection.content')}</h2>
          <ol className="flex flex-col gap-2">
            {lines.map((line, i) => (
              <Line key={line.source} place={i + 1} line={line} />
            ))}
            {newer
              ? removed.map(({ quizId, title }) => (
                  <li key={quizId} className={cn(LINE, 'border-dashed')}>
                    <span className="col-start-2 col-end-4 min-w-0 truncate">
                      <Link to="/quizzes/$quizId" params={{ quizId }} className={LINE_LINK}>
                        {title}
                      </Link>
                    </span>
                    <Said state="removed" />
                  </li>
                ))
              : null}
          </ol>
        </div>
      </div>
    </>
  );
}

const LINE =
  'relative grid grid-cols-[1.25rem_5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-1 rounded-lg border p-3 sm:grid-cols-[1.25rem_6rem_minmax(0,1fr)_auto]';
const LINE_LINK = "font-semibold after:absolute after:inset-0 after:content-[''] min-w-0 truncate";

const ICONS: Record<LineState | 'removed', LucideIcon> = {
  installed: Check,
  toInstall: Download,
  notFound: Ban,
  newVersion: RefreshCw,
  kept: Pencil,
  removed: Minus,
};

/** What becomes of a quiz: what an installation or an update changes stands out. */
function Said({ state }: { state: LineState | 'removed' }) {
  const { t } = useTranslation('store');
  const Icon = ICONS[state];
  return (
    <span
      className={cn(
        'col-start-3 flex items-center gap-1.5 text-sm sm:col-start-auto',
        state === 'toInstall' || state === 'newVersion'
          ? 'text-link font-medium'
          : 'text-muted-foreground',
      )}
    >
      <Icon aria-hidden className="size-4 shrink-0" />
      {t(`selection.quiz.${state}`)}
    </span>
  );
}

/** Takes one out of this server's store: its author, or an administrator. */
function useWithdrawSelection(entryKey: string): { entry: MenuEntry; dialog: ReactNode } {
  const { t } = useTranslation('store');
  const client = useQueryClient();
  const navigate = useNavigate();
  const withdraw = useStoreControllerWithdrawSelection();
  const [confirming, setConfirming] = useState(false);
  const entry: MenuEntry = {
    label: t('withdraw'),
    icon: Trash2,
    destructive: true,
    onClick: () => setConfirming(true),
  };
  const dialog = (
    <>
      {withdraw.error ? (
        <p role="alert" className="text-destructive text-sm">
          {apiErrorText(withdraw.error, t('selection.withdrawFailed'))}
        </p>
      ) : null}
      <ConfirmDialog
        open={confirming}
        destructive
        title={t('selection.withdrawConfirm.title')}
        description={t('selection.withdrawConfirm.description')}
        confirmLabel={t('withdraw')}
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          withdraw.mutate(
            { key: entryKey },
            {
              onSuccess: async () => {
                await client.invalidateQueries({
                  queryKey: getStoreControllerListSelectionsQueryKey(),
                });
                await navigate({ to: '/templates' });
              },
            },
          );
        }}
      />
    </>
  );
  return { entry, dialog };
}

/** One of its quizzes, and what becomes of it. */
function Line({ place, line: { source, item, state } }: { place: number; line: SelectionLine }) {
  const { t } = useTranslation('store');
  return (
    <li className={cn(LINE, item ? 'hover:bg-accent/60 transition-colors' : 'border-dashed')}>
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
            className={LINE_LINK}
          >
            {item.entry.title}
          </Link>
        ) : (
          <Link to="/community/$key" params={{ key: item.entry.key }} className={LINE_LINK}>
            {item.entry.title}
          </Link>
        )}
        {item ? (
          <span className="text-muted-foreground text-sm">
            {t('questionCount', { count: item.entry.questionCount })}
            <LanguageLabel language={item.entry.language} before=" · " />
          </span>
        ) : null}
      </span>
      <Said state={state} />
    </li>
  );
}
