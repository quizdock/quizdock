import { Link, useNavigate } from '@tanstack/react-router';
import { ArrowLeft, History, Layers, SearchX } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ListBar } from '@/components/list-bar';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { DataTable, type DataColumn } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/empty-state';
import { FilterField } from '@/components/ui/filter-field';
import { Select } from '@/components/ui/select';
import { fold } from '@/lib/text';
import { isString, useSessionState } from '@/lib/use-session-state';
import { ListSkeleton, LoadFailed, PageLoading } from '@/components/ui/loading';
import { PageTitle } from '@/components/ui/page-title';
import { cn } from '@/lib/utils';
import {
  useHistoryControllerList,
  useHistoryControllerRoom,
} from '../api/generated/history/history';
import type { HistoryListDtoRoomsItem } from '../api/generated/model';
import { historyRoomRoute } from '../router';
import { fmtDate, fmtDuration, RoomCard } from './sessions-page';

/** The month of a date where one is, as the filter names it: `2026-10`. */
const monthOf = (iso: string) => {
  const date = new Date(iso);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
};

/**
 * The history by gathering: one line per room, the quizzes played in it, the most
 * participants; a quiz played alone is a line of its own. A room opens its page (its
 * quizzes, its standings); a quiz alone opens its report.
 */
export function HistoryPage() {
  const { t, i18n } = useTranslation(['sessions', 'common', 'store']);
  const navigate = useNavigate();
  const { data, isLoading, error, refetch } = useHistoryControllerList();
  const rooms = data?.data.rooms;
  const [search, setSearch] = useSessionState('quizdock.history.filter.search', '', isString);
  // A month of the history (`2026-10`); '' for all of it.
  const [month, setMonth] = useSessionState('quizdock.history.filter.month', '', isString);
  const months = [...new Set((rooms ?? []).map((r) => monthOf(r.startedAt)))].sort().reverse();
  const needle = fold(search);
  const nameOf = (r: HistoryListDtoRoomsItem) =>
    r.roomId ? r.name || t('detail.room.defaultName', { host: r.hostName }) : t('gatherings.alone');
  const shown = (rooms ?? []).filter(
    (r) =>
      (!month || monthOf(r.startedAt) === month) &&
      fold([nameOf(r), ...r.sessions.map((s) => s.quizTitle)].join(' ')).includes(needle),
  );
  const target = (r: HistoryListDtoRoomsItem) =>
    r.roomId
      ? ({ to: '/history/$roomId', params: { roomId: r.roomId } } as const)
      : ({
          to: '/quizzes/$quizId/history/$sessionId',
          params: { quizId: r.sessions[0].quizId, sessionId: r.sessions[0].id },
        } as const);

  const columns: DataColumn<HistoryListDtoRoomsItem>[] = [
    {
      id: 'date',
      accessorFn: (r) => r.startedAt,
      header: t('list.thDate'),
      sortFn: 'datetime',
      cell: ({ row }) => {
        const r = row.original;
        return (
          <div className="min-w-0">
            {/* The row leads to the gathering; the link is the keyboard's way there. */}
            <Link
              {...target(r)}
              className="font-medium hover:underline"
              onClick={(e) => e.stopPropagation()}
            >
              {fmtDate(r.startedAt, i18n.language)}
            </Link>
            <p className="text-muted-foreground text-xs">
              {fmtDuration(t, r.startedAt, r.endedAt)}
            </p>
          </div>
        );
      },
    },
    {
      id: 'room',
      accessorFn: (r) => r.name ?? '',
      header: t('gatherings.thRoom'),
      cell: ({ row }) => {
        const r = row.original;
        return r.roomId ? (
          <span className="flex items-center gap-1.5">
            <Layers className="text-muted-foreground size-4" aria-hidden />
            {nameOf(r)}
          </span>
        ) : (
          <span className="text-muted-foreground">{nameOf(r)}</span>
        );
      },
    },
    {
      id: 'quizzes',
      accessorFn: (r) => r.sessions.length,
      header: t('gatherings.thQuizzes'),
      enableSorting: false,
      meta: { className: 'max-w-sm' },
      cell: ({ row }) => (
        <span className="line-clamp-2">
          {row.original.sessions.map((s) => s.quizTitle || t('detail.fallbackTitle')).join(' · ')}
        </span>
      ),
    },
    {
      id: 'players',
      accessorFn: (r) => r.playerCount,
      header: t('list.thPlayers'),
      meta: { align: 'right' },
    },
  ];

  return (
    <section className="flex flex-col gap-6">
      <PageTitle>{t('gatherings.title')}</PageTitle>
      {isLoading ? <ListSkeleton rows={4} /> : null}
      {error ? <LoadFailed error={error} onRetry={() => void refetch()} /> : null}
      {rooms && rooms.length === 0 ? (
        <EmptyState icon={History}>
          <p>{t('gatherings.intro')}</p>
          <p className="mt-2">{t('gatherings.none')}</p>
        </EmptyState>
      ) : null}
      {rooms && rooms.length > 0 ? (
        <>
          <ListBar
            search={{ label: t('gatherings.search'), value: search, onChange: setSearch }}
            inUse={month ? 1 : 0}
            count={t('gatherings.count', { count: shown.length })}
            onShowAll={
              month || search
                ? () => {
                    setSearch('');
                    setMonth('');
                  }
                : undefined
            }
          >
            {months.length > 1 ? (
              <FilterField label={t('list.thDate')} on={month !== ''}>
                <Select value={month} onChange={(e) => setMonth(e.target.value)}>
                  <option value="">{t('store:selection.all')}</option>
                  {months.map((m) => (
                    <option key={m} value={m}>
                      {new Date(`${m}-15T12:00`).toLocaleDateString(i18n.language, {
                        month: 'long',
                        year: 'numeric',
                      })}
                    </option>
                  ))}
                </Select>
              </FilterField>
            ) : null}
          </ListBar>
          {shown.length === 0 ? (
            <EmptyState icon={SearchX}>{t('gatherings.noMatch')}</EmptyState>
          ) : (
            <Card>
              <CardContent className="pt-4">
                <DataTable
                  columns={columns}
                  data={shown}
                  initialSort={[{ id: 'date', desc: true }]}
                  paged={`${search}|${month}`}
                  onRowClick={(r) => void navigate(target(r))}
                />
              </CardContent>
            </Card>
          )}
        </>
      ) : null}
    </section>
  );
}

/** A room of the history: its quizzes, each leading to its report, and its standings. */
export function HistoryRoomPage() {
  const { t, i18n } = useTranslation(['sessions', 'common']);
  const { roomId } = historyRoomRoute.useParams();
  const { data, error, refetch } = useHistoryControllerRoom(roomId);
  if (error) return <LoadFailed error={error} onRetry={() => void refetch()} />;
  const room = data?.data;
  if (!room) return <PageLoading />;
  const day = room.sessions[0]?.startedAt;
  return (
    <section className="flex flex-col gap-6">
      <header className="flex flex-wrap items-center gap-3">
        <div className="flex flex-col gap-1">
          <PageTitle>
            {room.name || t('detail.room.defaultName', { host: room.hostName })}
          </PageTitle>
          {day ? (
            <p className="text-muted-foreground text-sm">{fmtDate(day, i18n.language)}</p>
          ) : null}
        </div>
        <Link
          to="/history"
          className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'ml-auto')}
        >
          <ArrowLeft className="size-4" />
          {t('gatherings.back')}
        </Link>
      </header>
      <RoomCard room={room} pin={day ? day.slice(0, 10) : roomId.slice(0, 8)} />
    </section>
  );
}
