import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Check, CircleCheck } from 'lucide-react';
import { type ReactNode, useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, buttonVariants } from '@/components/ui/button';
import { LoadFailed, PageLoading } from '@/components/ui/loading';
import { Notice } from '@/components/ui/notice';
import { Select } from '@/components/ui/select';
import { mediaUrl } from '@/lib/media-url';
import { PLACES, type Place, type Places } from '@/lib/places';
import { storePicture } from '@/lib/store-picture-file';
import { type LanguageCheck, checkLanguage, wordsOf } from '@/lib/text-language';
import { downloadFile } from '../api/download';
import type { QuizDetailDto, SelectionDto } from '../api/generated/model';
import {
  getQuizzesControllerGetQueryKey,
  getQuizzesControllerListQueryKey,
  quizzesControllerUpdate,
  useQuizzesControllerGet,
} from '../api/generated/quizzes/quizzes';
import {
  selectionPublicationControllerForget,
  useSelectionPublicationControllerReport,
} from '../api/generated/selection-publication/selection-publication';
import {
  getSelectionsControllerGetQueryKey,
  getSelectionsControllerListQueryKey,
  selectionsControllerUpdate,
  useSelectionsControllerGet,
  useSelectionsControllerUpdate,
} from '../api/generated/selections/selections';
import { storeControllerWithdrawSelection } from '../api/generated/store/store';
import { apiErrorText, customFetch } from '../api/http';
import { appConfig, getDemo, hasCommunityStore } from '../config';
import { MediaUpload } from './media-upload';
import { DepositDialog, RemoveDialog, type StoreFile } from './publish-deposit';
import { PlaceList, PublishWindow, StoreDetailsDialog } from './publish-dialog';
import { PublishFromList } from './publish-from-list';
import { QuizThumb, SelectionFan } from './selection-fan';
import { type Quiz, settle, type Settled, type Version } from './selection-quizzes';

type Pictured = Pick<SelectionDto, 'id' | 'coverMediaId' | 'preview'>;

/** How long what went well stays said. */
const SAID_MS = 6000;

/**
 * A selection's own picture, shown wherever it is; without one, the pictures of its first quizzes.
 * The same field in the selection's settings and in its *Publish* window.
 */
export function SelectionPictureField({ selection }: { selection: Pictured }) {
  const { t } = useTranslation('selections');
  const client = useQueryClient();
  const update = useSelectionsControllerUpdate();
  const { id, coverMediaId, preview } = selection;
  return (
    <div className="flex flex-wrap items-start gap-4">
      <SelectionFan
        coverMediaId={coverMediaId}
        preview={preview}
        className="w-40 shrink-0 rounded-md border"
      />
      <div className="flex min-w-0 flex-1 basis-48 flex-col gap-2 text-sm">
        <p className="text-muted-foreground">{t(coverMediaId ? 'picture.own' : 'picture.fan')}</p>
        <MediaUpload
          value={coverMediaId}
          preview={false}
          withDetails={false}
          label={t('picture.choose')}
          onChange={(next) =>
            update.mutate(
              { id, data: { coverMediaId: next } },
              {
                onSuccess: (res) => {
                  client.setQueryData(getSelectionsControllerGetQueryKey(id), res);
                  void client.invalidateQueries({
                    queryKey: getSelectionsControllerListQueryKey(),
                  });
                },
              },
            )
          }
        />
        {update.error ? (
          <p role="alert" className="text-destructive">
            {apiErrorText(update.error)}
          </p>
        ) : null}
      </div>
    </div>
  );
}

/** What becomes of its owner's own quizzes when it is offered to the hosts here, or to anyone alone. */
export function useOfferNotes(id: string): Partial<Record<Place, string>> {
  const { t } = useTranslation('selections');
  const detail = useSelectionsControllerGet(id).data?.data;
  if (!detail) return {};
  const { unsharedCount, soloAddedCount, soloMissingCount } = detail;
  return {
    hosts: unsharedCount ? t('unsharedWarning', { count: unsharedCount }) : undefined,
    home:
      [
        soloAddedCount ? t('soloAdded', { count: soloAddedCount }) : null,
        soloMissingCount ? t('soloMissing', { count: soloMissingCount }) : null,
      ]
        .filter(Boolean)
        .join(' ') || undefined,
  };
}

/**
 * Where a selection can be found (SPECIFICATIONS-STORE-SELECTIONS §6): a switch a place, as for a
 * quiz. In a store it says where its quizzes are and copies none, so each has to be in one: those
 * its owner has not published here are with it, what else is missing is asked for. What it did is
 * said where it was opened from; `onClose` once there is nothing left to say.
 */
export function PublishSelection({
  selection,
  onClose,
}: {
  selection: SelectionDto;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation(['selections', 'common', 'editor']);
  const { id, name, coverMediaId } = selection;
  const client = useQueryClient();
  const report = useSelectionPublicationControllerReport(id);
  const at = report.data?.data;
  const offers = useOfferNotes(id);
  const [wanted, setWanted] = useState<Partial<Places>>({});
  const [chosen, setChosen] = useState<Record<string, Version>>({});
  /** A quiz of its owner's being published for the community store, or completed. */
  const [settling, setSettling] = useState<{ quizId: string; how: 'file' | 'complete' } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<{ place: Place; reason: string }[]>([]);
  const [done, setDone] = useState<{ place: Place; said: string }[] | null>(null);
  const [guide, setGuide] = useState<
    { deposit: StoreFile; beside: string[] } | { remove: string } | null
  >(null);

  const available: Places = {
    hosts: true,
    home: Boolean(appConfig.soloListing) || selection.soloListed,
    // A demo's store is read-only.
    local: !getDemo(),
    community: hasCommunityStore(),
  };
  const live: Places = {
    hosts: selection.shared,
    home: selection.soloListed,
    local: Boolean(at?.local),
    community: Boolean(at?.community),
  };
  const changed: Partial<Places> = {
    local: Boolean(at?.local?.changed),
    community: Boolean(at?.community?.changed),
  };
  const on = (p: Place) => wanted[p] ?? live[p];
  /** What "Done" publishes: where it is not yet, or where an older one is. */
  const goes = (p: Place) => on(p) && (!live[p] || Boolean(changed[p]));
  const goal = { local: goes('local'), community: goes('community') };
  const toStore = goal.local || goal.community;
  const lines = (at?.quizzes ?? []).map((quiz) => ({
    quiz,
    ...settle(quiz, chosen[quiz.quizId], goal),
  }));
  const left = toStore ? lines.filter(({ todo }) => todo !== null).length : 0;
  const blocked = toStore && (left > 0 || lines.length === 0);

  const refresh = () =>
    client.invalidateQueries({
      predicate: ({ queryKey: [url] }) =>
        typeof url === 'string' && /^\/api\/v1\/(selections|store|quizzes)/.test(url),
    });

  /** What a store is sent: the language it is written in, the versions chosen, its picture. */
  const formOf = async () => {
    const form = new FormData();
    form.set('language', i18n.language);
    const fromStore = lines.filter(({ quiz, version }) => quiz.changed && version === 'store');
    if (fromStore.length > 0)
      form.set('fromStore', fromStore.map(({ quiz }) => quiz.quizId).join(','));
    if (coverMediaId) form.set('preview', await storePicture(mediaUrl(coverMediaId)));
    return form;
  };
  /** One place, done or undone; what is said of it. */
  const apply: Record<Place, (next: boolean) => Promise<string>> = {
    hosts: async (shared) => {
      await selectionsControllerUpdate(id, { shared });
      return t(shared ? 'publish.said.published' : 'publish.said.withdrawn');
    },
    home: async (soloListed) => {
      await selectionsControllerUpdate(id, { soloListed });
      return t(soloListed ? 'publish.said.published' : 'publish.said.withdrawn');
    },
    local: async (next) => {
      if (!next) {
        await storeControllerWithdrawSelection(at!.local!.entryId);
        return t('publish.said.withdrawn');
      }
      const { data } = await customFetch<{ data: { quizzesPublished: number } }>(
        `/api/v1/selections/${id}/publication/here`,
        { method: 'POST', body: await formOf() },
      );
      const count = data.quizzesPublished;
      if (count > 0) return t('publish.said.withQuizzes', { count });
      return t(live.local ? 'publish.said.updated' : 'publish.said.published');
    },
    community: async (next) => {
      if (!next) {
        await selectionPublicationControllerForget(id);
        setGuide({ remove: `${at!.community!.slug}.quizdock-selection` });
        return t('publish.said.toRemove');
      }
      const deposit = await downloadFile(
        `/api/v1/selections/${id}/publication/export`,
        'selection.quizdock-selection.zip',
        await formOf(),
      );
      setGuide({
        deposit,
        beside: lines.flatMap(({ quiz, version }) => (version === 'own' ? [quiz.title] : [])),
      });
      return t('publish.said.fileReady');
    },
  };
  const run = async () => {
    setBusy(true);
    const went: { place: Place; said: string }[] = [];
    const not: typeof failed = [];
    // One after the other: they change the same selection.
    for (const place of PLACES) {
      if (!goes(place) && on(place) === live[place]) continue;
      try {
        went.push({ place, said: await apply[place](on(place)) });
      } catch (e) {
        not.push({ place, reason: apiErrorText(e, t('publish.failed')) });
      }
    }
    await refresh();
    setBusy(false);
    setFailed(not);
    // What went is where it is now; what did not is still asked for, and can be tried again.
    setWanted((all) =>
      Object.fromEntries(Object.entries(all).filter(([p]) => not.some((n) => n.place === p))),
    );
    if (not.length > 0) return;
    if (went.length === 0) onClose();
    else setDone(went);
  };

  useEffect(() => {
    if (!done || guide) return;
    const timer = setTimeout(onClose, SAID_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done, guide]);

  const guideWindow =
    guide === null ? null : 'deposit' in guide ? (
      <DepositDialog
        file={guide.deposit}
        selectionQuizzes={guide.beside}
        onClose={() => setGuide(null)}
      />
    ) : (
      <RemoveDialog slug={guide.remove} selection onClose={() => setGuide(null)} />
    );
  if (done)
    return (
      <>
        <Notice tone="info">
          <span className="font-semibold">{name}</span>
          <ul className="flex flex-col gap-1.5 text-sm" role="status">
            {done.map(({ place, said }) => (
              <li key={place} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <CircleCheck className="text-success-text size-4" aria-hidden />
                <span className="font-medium">{t(`editor:publish.place.${place}`)}</span>
                <span className="text-muted-foreground">{said}</span>
              </li>
            ))}
          </ul>
        </Notice>
        {guideWindow}
      </>
    );
  return (
    <PublishWindow
      title={t('editor:publish.title', { title: name })}
      intro={t('publish.where')}
      onClose={onClose}
      actions={
        <>
          <p className="text-muted-foreground mr-auto text-sm" role="status">
            {!toStore || !at
              ? null
              : lines.length === 0
                ? t('publish.empty')
                : left > 0
                  ? t('publish.left', { count: left })
                  : t('publish.ready')}
          </p>
          <Button type="button" variant="outline" onClick={onClose}>
            {t('common:cancel')}
          </Button>
          <Button type="button" disabled={busy || !at || blocked} onClick={() => void run()}>
            {t('editor:publish.done')}
          </Button>
        </>
      }
    >
      {report.error ? <LoadFailed error={report.error} /> : null}
      {report.isLoading ? <PageLoading /> : null}
      {at ? (
        <PlaceList
          available={available}
          on={on}
          locked={() => busy}
          help={(p) => t(`publish.help.${p}`)}
          note={(p) =>
            changed[p]
              ? t(on(p) ? 'publish.changed' : 'publish.leaves')
              : p === 'local' && live.local && !on(p)
                ? t('publish.leaves')
                : null
          }
          onChange={(p, next) => setWanted((all) => ({ ...all, [p]: next }))}
        >
          {(p, here) =>
            here && !live[p] && offers[p] ? (
              <p className="text-muted-foreground text-sm">{offers[p]}</p>
            ) : null
          }
        </PlaceList>
      ) : null}
      {settling?.how === 'file' ? (
        <PublishFromList
          key={settling.quizId}
          quizId={settling.quizId}
          onClose={() => setSettling(null)}
        />
      ) : settling ? (
        <CompleteQuiz quizId={settling.quizId} onClose={() => setSettling(null)} />
      ) : null}
      {toStore && lines.length > 0 ? (
        <>
          <SelectionPictureField selection={selection} />
          <div className="flex flex-col gap-1">
            <h3 className="font-semibold">{t('publish.quizzes')}</h3>
            <p className="text-muted-foreground text-sm">{t('publish.intro')}</p>
            <ul aria-label={t('publish.quizzes')} className="flex flex-col">
              {lines.map(({ quiz, ...settled }) => (
                <Line
                  key={quiz.quizId}
                  quiz={quiz}
                  settled={settled}
                  onChoose={(version) => setChosen((all) => ({ ...all, [quiz.quizId]: version }))}
                  onSettle={(how) => setSettling({ quizId: quiz.quizId, how })}
                />
              ))}
            </ul>
          </div>
        </>
      ) : null}
      {failed.map(({ place, reason }) => (
        <p key={place} role="alert" className="text-destructive text-sm">
          <span className="font-medium">{t(`editor:publish.place.${place}`)}</span> {reason}
        </p>
      ))}
    </PublishWindow>
  );
}

/** One of its quizzes: where a store has it, or what is left to do for that. */
function Line({
  quiz,
  settled: { edited, version, todo, withIt },
  onChoose,
  onSettle,
}: {
  quiz: Quiz;
  settled: Settled;
  onChoose: (version: Version) => void;
  onSettle: (how: 'file' | 'complete') => void;
}) {
  const { t } = useTranslation(['selections', 'editor', 'store']);
  const id = useId();
  const where = edited
    ? 'edited'
    : quiz.store
      ? 'store'
      : !quiz.own
        ? 'theirs'
        : quiz.slug || quiz.here
          ? 'published'
          : 'unpublished';
  const labels = {
    license: t('editor:settings.licenseLabel'),
    domain: t('store:categoryLabel'),
    audience: t('store:audienceLabel'),
    difficulty: t('store:difficultyLabel'),
  };
  const missing = quiz.missing.flatMap((code) => (code === 'not_ready' ? [] : [labels[code]]));
  const good = (text: string) => (
    <span className="text-success-text flex items-center gap-1.5">
      <Check aria-hidden className="size-4 shrink-0" />
      {text}
    </span>
  );
  const act = (text: string, label: string, how: 'file' | 'complete') =>
    ask(
      text,
      <Button
        type="button"
        size="sm"
        variant="outline"
        aria-describedby={id}
        onClick={() => onSettle(how)}
      >
        {label}
      </Button>,
    );
  const ask = (text: string, action?: ReactNode) => (
    <span className="flex flex-wrap items-center gap-2">
      {text}
      {action}
    </span>
  );
  return (
    <li className="grid grid-cols-[5rem_minmax(0,1fr)] gap-x-3 border-t py-3 first:border-t-0">
      <QuizThumb
        quizId={quiz.quizId}
        language={quiz.language}
        coverMediaId={quiz.coverMediaId}
        className="self-start"
      />
      <div className="flex min-w-0 flex-col gap-1.5 text-sm">
        <div>
          <p id={id} className="truncate text-base font-medium">
            {quiz.title}
          </p>
          <p className="text-muted-foreground">{t(`publish.is.${where}`)}</p>
        </div>
        {edited ? (
          <Select
            aria-labelledby={id}
            className="h-9 w-fit"
            value={version ?? ''}
            onChange={(e) => onChoose(e.target.value as Version)}
          >
            <option value="" disabled>
              {t('publish.version.choose')}
            </option>
            <option value="store">{t('publish.version.store')}</option>
            {quiz.own ? <option value="own">{t('publish.version.own')}</option> : null}
          </Select>
        ) : null}
        {withIt && (todo === null || todo === 'file') ? good(t('publish.withIt')) : null}
        {todo === null
          ? withIt
            ? null
            : good(t('publish.quizReady'))
          : todo === 'complete'
            ? act(
                t('editor:publish.details.missing', { list: missing.join(', ') }),
                t('publish.complete'),
                'complete',
              )
            : todo === 'file'
              ? act(t('publish.needsFile'), t('editor:publish.open'), 'file')
              : todo === 'not_ready'
                ? ask(
                    t('publish.notReady'),
                    <Link
                      to="/quizzes/$quizId"
                      params={{ quizId: quiz.quizId }}
                      className={buttonVariants({ variant: 'outline', size: 'sm' })}
                    >
                      {t('openQuiz')}
                    </Link>,
                  )
                : todo === 'theirs'
                  ? ask(t('publish.theirs'))
                  : null}
      </div>
    </li>
  );
}

/** What a store asks of a quiz and it does not say yet: the window its own publication opens. */
function CompleteQuiz({ quizId, onClose }: { quizId: string; onClose: () => void }) {
  const { data, error } = useQuizzesControllerGet(quizId);
  const quiz = data?.status === 200 ? data.data : null;
  const [check, setCheck] = useState<LanguageCheck | null>(null);
  useEffect(() => {
    if (!quiz) return;
    let current = true;
    void checkLanguage(wordsOf(quiz), quiz.language)
      .catch((): LanguageCheck => ({ state: 'unsure' }))
      .then((next) => current && setCheck((known) => known ?? next));
    return () => {
      current = false;
    };
  }, [quiz]);
  const client = useQueryClient();
  if (error) return <LoadFailed error={error} />;
  if (!quiz || !check) return null;
  const save = async (details: Parameters<typeof quizzesControllerUpdate>[1]) => {
    await quizzesControllerUpdate(quizId, details);
    await Promise.all(
      [getQuizzesControllerGetQueryKey(quizId), getQuizzesControllerListQueryKey()].map(
        (queryKey) => client.invalidateQueries({ queryKey }),
      ),
    );
    await client.invalidateQueries({
      predicate: ({ queryKey: [url] }) =>
        typeof url === 'string' && /\/selections\/[^/]+\/publication$/.test(url),
    });
  };
  return (
    <StoreDetailsDialog
      quiz={quiz as QuizDetailDto}
      check={check}
      onSave={save}
      onDone={onClose}
      onLater={onClose}
      onClose={onClose}
    />
  );
}
