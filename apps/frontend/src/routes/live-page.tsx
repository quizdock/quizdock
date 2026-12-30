import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { MonitorPlay, Play, SearchX, Square } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { apiErrorText } from '../api/http';
import { CheckboxField } from '@/components/ui/checkbox-field';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { IconAction, iconAction, ListActions, MAIN_ACTION_LINE } from '@/components/list-actions';
import { ListBar } from '@/components/list-bar';
import { cardLink, ListCard, ListItems } from '@/components/list-card';
import { usePages } from '@/lib/use-pages';
import { Pagination } from '@/components/ui/pagination';
import { FilterField } from '@/components/ui/filter-field';
import { Select } from '@/components/ui/select';
import { fold } from '@/lib/text';
import {
  getGameControllerMineQueryKey,
  useGameControllerEnd,
  useGameControllerMine,
} from '../api/generated/games/games';
import type { ActiveGameDto } from '../api/generated/model';
import { ListSkeleton, LoadFailed } from '@/components/ui/loading';
import { PageTitle } from '@/components/ui/page-title';
import { EmptyState } from '@/components/ui/empty-state';

/** Below this many lobbies, one look finds the right one: no bar. */
const BAR_FROM = 5;
const REFRESH_MS = 10_000;

/**
 * Les sessions en cours, en pleine page (#39 bis) : le menu de la barre n'en
 * montre que les premières, et une instance active en compte des dizaines —
 * voire des centaines pour un `admin`, qui voit celles de toute l'instance.
 * Mêmes contrôles que « Mes quiz » : recherche, filtre, tri, pages.
 */
export function LivePage() {
  const { t } = useTranslation(['dashboard', 'common', 'live']);
  const queryClient = useQueryClient();
  const { data, isPending, error, refetch } = useGameControllerMine({
    query: { refetchInterval: REFRESH_MS, retry: false },
  });
  const [stopError, setStopError] = useState<string | null>(null);
  const endGame = useGameControllerEnd();
  const [ending, setEnding] = useState<ActiveGameDto | null>(null);
  const [archive, setArchive] = useState(true);
  // One comes here to resume, project or close a lobby: nothing is kept from one visit to the next.
  const [search, setSearch] = useState('');
  const [state, setState] = useState<'all' | 'lobby' | 'playing'>('all');
  const [sort, setSort] = useState<'players' | 'title' | 'pin'>('players');

  const sessions = useMemo(() => data?.data ?? [], [data]);

  const shown = useMemo(() => {
    const needle = fold(search);
    const kept = sessions.filter((s) => {
      const inLobby = s.state === 'LOBBY';
      if (state === 'lobby' && !inLobby) return false;
      if (state === 'playing' && inLobby) return false;
      // Le PIN et l'hôte se cherchent autant que le titre : c'est par là qu'on
      // retrouve une session dont on n'a que le code sous les yeux.
      return !needle || fold(`${s.title} ${s.pin} ${s.host ?? ''}`).includes(needle);
    });
    const sorted = [...kept];
    if (sort === 'title') sorted.sort((a, b) => a.title.localeCompare(b.title));
    else if (sort === 'pin') sorted.sort((a, b) => a.pin.localeCompare(b.pin));
    else sorted.sort((a, b) => b.playerCount - a.playerCount);
    return sorted;
  }, [sessions, search, state, sort]);

  const { visible, page, pages, setPage } = usePages(shown, JSON.stringify([search, state, sort]));
  const inUse = state === 'all' ? 0 : 1;
  const narrowed = inUse > 0 || search !== '';

  // Something was played, and the game may keep it: said, and kept unless the host unticks it.
  const offerArchive = !!ending && ending.state !== 'LOBBY' && ending.keepResults;
  const onEnd = (pin: string) => {
    setEnding(null);
    setStopError(null);
    endGame.mutate(
      { pin, params: { archive: offerArchive && archive ? 'true' : 'false' } },
      {
        onSuccess: () =>
          queryClient.invalidateQueries({ queryKey: getGameControllerMineQueryKey() }),
        // A room that would not stop says so, rather than staying listed in silence.
        onError: (err) => setStopError(apiErrorText(err)),
      },
    );
  };

  const overview = sessions.some((s) => s.host);

  return (
    <section className="flex flex-col gap-6">
      <PageTitle>{overview ? t('allSessions') : t('activeSessions')}</PageTitle>

      {isPending ? <ListSkeleton rows={2} /> : null}
      {error ? <LoadFailed error={error} onRetry={() => void refetch()} /> : null}
      {stopError ? (
        <p className="text-destructive text-sm" role="alert">
          {stopError}
        </p>
      ) : null}

      {!isPending && !error && sessions.length === 0 ? (
        <EmptyState icon={MonitorPlay} size="large">
          {t('noLiveSession')}
        </EmptyState>
      ) : null}

      {sessions.length >= BAR_FROM || narrowed ? (
        <ListBar
          search={{ label: t('searchSessions'), value: search, onChange: setSearch }}
          inUse={inUse}
          sort={{
            value: sort,
            onChange: setSort,
            options: [
              { value: 'players', label: t('sortPlayers') },
              { value: 'title', label: t('sortTitle') },
              { value: 'pin', label: t('sortPin') },
            ],
          }}
          count={t('sessionCount', { count: shown.length })}
          onShowAll={
            narrowed
              ? () => {
                  setSearch('');
                  setState('all');
                }
              : undefined
          }
        >
          <FilterField label={t('filterState')} on={inUse > 0}>
            <Select value={state} onChange={(e) => setState(e.target.value as typeof state)}>
              <option value="all">{t('statusAll')}</option>
              <option value="lobby">{t('stateLobby')}</option>
              <option value="playing">{t('statePlaying')}</option>
            </Select>
          </FilterField>
        </ListBar>
      ) : null}

      {sessions.length > 0 && shown.length === 0 ? (
        <EmptyState icon={SearchX}>{t('noSessionMatch')}</EmptyState>
      ) : null}

      <ListItems view="list">
        {visible.map((session) => (
          <ListCard
            key={session.pin}
            view="list"
            title={
              <Link to="/session/$pin/console" params={{ pin: session.pin }} className={cardLink}>
                {session.title || t('live:room.noQuizYet')}
              </Link>
            }
            badge={
              <Badge variant={session.state === 'LOBBY' ? 'default' : 'success'}>
                {session.state === 'LOBBY' ? t('stateLobby') : t('statePlaying')}
              </Badge>
            }
            facts={
              <span className="text-muted-foreground text-xs">
                <span className="text-foreground font-semibold tabular-nums">
                  {t('playerCount', { count: session.playerCount })}
                </span>
                {' · '}
                <span className="font-mono tracking-widest">{session.pin}</span>
                {session.host ? ` · ${t('hostedBy', { name: session.host })}` : null}
              </span>
            }
            actions={
              <ListActions
                grid={false}
                others={
                  <>
                    <IconAction label={t('stop')}>
                      <button
                        type="button"
                        aria-label={t('stop')}
                        className={cn(iconAction, 'text-destructive')}
                        disabled={endGame.isPending}
                        onClick={() => {
                          setArchive(true);
                          setEnding(session);
                        }}
                      >
                        <Square className="size-4" />
                      </button>
                    </IconAction>
                    <IconAction label={t('projection')}>
                      <Link
                        aria-label={t('projection')}
                        to="/session/$pin/projection"
                        params={{ pin: session.pin }}
                        className={iconAction}
                      >
                        <MonitorPlay className="size-4" />
                      </Link>
                    </IconAction>
                  </>
                }
                main={
                  <Link
                    to="/session/$pin/console"
                    params={{ pin: session.pin }}
                    className={cn(
                      buttonVariants({ size: 'sm', variant: 'main-action' }),
                      MAIN_ACTION_LINE,
                    )}
                  >
                    <Play className="size-4" />
                    {t('resume')}
                  </Link>
                }
              />
            }
          />
        ))}
      </ListItems>

      <Pagination page={page} pages={pages} onChange={setPage} />

      <ConfirmDialog
        open={ending !== null}
        destructive
        title={t('stopConfirmTitle')}
        description={t('stopConfirmDescription')}
        confirmLabel={t('stopConfirmLabel')}
        onCancel={() => setEnding(null)}
        onConfirm={() => ending && onEnd(ending.pin)}
      >
        {offerArchive ? (
          <CheckboxField
            className="rounded-md border p-3"
            checked={archive}
            onChange={setArchive}
            label={t(
              ending.state === 'PODIUM'
                ? 'live:control.archiveLabel'
                : 'live:control.archiveSoFarLabel',
            )}
            hint={t('live:control.archiveHint')}
          />
        ) : null}
      </ConfirmDialog>
    </section>
  );
}
