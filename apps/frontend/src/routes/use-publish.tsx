import { storeDetailsMissing } from '@quiz-dock/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { CircleCheck, CircleX, LoaderCircle } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { type LanguageCheck, checkLanguage, wordsOf } from '@/lib/text-language';
import { cn } from '@/lib/utils';
import { downloadFile } from '../api/download';
import type { QuizDetailDto, UpdateQuizDto } from '../api/generated/model';
import {
  getQuizzesControllerGetQueryKey,
  getQuizzesControllerListQueryKey,
  getQuizzesControllerPublicationReportQueryKey,
  quizzesControllerPublicationWithdraw,
  quizzesControllerUpdate,
  useQuizzesControllerPublicationReport,
} from '../api/generated/quizzes/quizzes';
import {
  getStoreControllerListQueryKey,
  getStoreControllerPlaceOfQueryKey,
  storeControllerShare,
  storeControllerWithdraw,
  useStoreControllerPlaceOf,
} from '../api/generated/store/store';
import { apiErrorText } from '../api/http';
import { appConfig, getDemo, hasCommunityStore } from '../config';
import { PLACES, type Place, type Places, isStore } from '@/lib/places';
import { DepositDialog, RemoveDialog, type StoreFile } from './publish-deposit';
import { PublishDialog, StoreDetailsDialog } from './publish-dialog';

/** What is being done in one place, or how it went. */
interface Job {
  on: boolean;
  state: 'running' | 'done' | 'failed';
  reason?: string;
}

/** How long a run that went well stays said. */
const SAID_MS = 6000;

/**
 * Publishing a quiz (SPECIFICATIONS-SHARED-PLAY §6): the window, what it asks next, and
 * what happens after it closes. Each place that changed is a job of its own, run in the
 * background: one that fails says why and can be tried again, the others go on.
 */
export function usePublish(quiz: QuizDetailDto, { opened = false }: { opened?: boolean } = {}) {
  const { t } = useTranslation(['editor', 'store']);
  const queryClient = useQueryClient();
  const [step, setStep] = useState<'places' | 'details' | null>(opened ? 'places' : null);
  const [guide, setGuide] = useState<'deposit' | 'remove' | null>(null);
  const [jobs, setJobs] = useState<Partial<Record<Place, Job>>>({});
  const [file, setFile] = useState<StoreFile | null>(null);
  /** What the details window holds back until it is answered. */
  const [asked, setAsked] = useState<{ changes: Partial<Places>; check: LanguageCheck } | null>(
    null,
  );

  // A demo's store is read-only; the community's, where the instance reads it.
  const available: Places = {
    hosts: true,
    home: Boolean(appConfig.soloListing) || quiz.soloListed,
    local: !getDemo(),
    community: hasCommunityStore(),
  };
  const place = useStoreControllerPlaceOf(quiz.id, {
    query: { enabled: available.local && quiz.status !== 'archived', retry: false },
  });
  const report = useQuizzesControllerPublicationReport(quiz.id, {
    query: { enabled: available.community && quiz.status !== 'archived', retry: false },
  });
  const entryId = place.data?.data.entryId ?? null;
  const community = report.data?.data.community ?? null;
  const live: Places = {
    hosts: Boolean(quiz.shared),
    home: Boolean(quiz.soloListed),
    local: entryId !== null,
    community: community !== null,
  };
  const outdated: Partial<Places> = {
    local: live.local && Boolean(place.data?.data.changed),
    community: Boolean(community?.changed),
  };

  const readStores = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: getStoreControllerPlaceOfQueryKey(quiz.id) }),
      queryClient.invalidateQueries({
        queryKey: getQuizzesControllerPublicationReportQueryKey(quiz.id),
      }),
      // A selection it is in may be waiting for it, to be published too.
      queryClient.invalidateQueries({
        predicate: ({ queryKey: [url] }) =>
          typeof url === 'string' && /\/selections\/[^/]+\/publication$/.test(url),
      }),
    ]);
  // Edited: whether a store's copy still is the quiz is asked again.
  const seen = useRef(quiz);
  useEffect(() => {
    if (seen.current === quiz) return;
    seen.current = quiz;
    void readStores();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quiz]);

  const readQuiz = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: getQuizzesControllerGetQueryKey(quiz.id) }),
      queryClient.invalidateQueries({ queryKey: getQuizzesControllerListQueryKey() }),
    ]);

  const doIt: Record<Place, (on: boolean) => Promise<unknown>> = {
    hosts: (shared) => quizzesControllerUpdate(quiz.id, { shared }),
    home: (soloListed) => quizzesControllerUpdate(quiz.id, { soloListed }),
    local: (on) =>
      on
        ? storeControllerShare({ quizId: quiz.id })
        : entryId
          ? storeControllerWithdraw(entryId)
          : Promise.resolve(),
    community: async (on) => {
      if (!on) return quizzesControllerPublicationWithdraw(quiz.id);
      const slug = report.data?.data.slug ?? 'quiz';
      setFile(
        await downloadFile(
          `/api/v1/quizzes/${quiz.id}/publication/export`,
          `${slug}.quizdock.zip`,
          { slug },
        ),
      );
    },
  };

  const run = async (changes: Partial<Places>) => {
    const places = PLACES.filter((p) => changes[p] !== undefined);
    const say = (p: Place, job: Job) => setJobs((all) => ({ ...all, [p]: job }));
    setJobs((all) => ({
      ...all,
      ...Object.fromEntries(places.map((p) => [p, { on: changes[p]!, state: 'running' }])),
    }));
    const done = await Promise.all(
      places.map(async (p) => {
        const on = changes[p]!;
        try {
          await doIt[p](on);
          say(p, { on, state: 'done' });
          return true;
        } catch (e) {
          say(p, { on, state: 'failed', reason: apiErrorText(e, t('publish.job.failed')) });
          return false;
        }
      }),
    );
    // The store's own step is its author's: QuizDock cannot write in a collection.
    if (done[places.indexOf('community')]) setGuide(changes.community ? 'deposit' : 'remove');
    await Promise.all([
      readQuiz(),
      readStores(),
      queryClient.invalidateQueries({ queryKey: getStoreControllerListQueryKey() }),
    ]);
  };

  // All well: said for a moment, then the header is itself again.
  const allDone =
    Object.values(jobs).length > 0 && Object.values(jobs).every((j) => j.state === 'done');
  useEffect(() => {
    if (!allDone) return;
    const timer = setTimeout(() => setJobs({}), SAID_MS);
    return () => clearTimeout(timer);
  }, [allDone, jobs]);

  /** Runs what changed, once a store has what it asks. */
  const apply = async (changes: Partial<Places>) => {
    const toStore = PLACES.some((p) => isStore(p) && changes[p]);
    if (toStore) {
      const check = await checkLanguage(wordsOf(quiz), quiz.language).catch(
        (): LanguageCheck => ({ state: 'unsure' }),
      );
      // Never in a store yet: its language is confirmed, unless the text says it is right.
      const first = !live.local && !live.community;
      if (storeDetailsMissing(quiz).length > 0 || (first && check.state !== 'same')) {
        setAsked({ changes, check });
        setStep('details');
        return;
      }
    }
    setStep(null);
    void run(changes);
  };

  const said = (p: Place, job: Job) => {
    if (job.state === 'failed') return job.reason;
    if (job.state === 'running')
      return t(job.on ? 'publish.job.publishing' : 'publish.job.withdrawing');
    if (p === 'community') return t(job.on ? 'publish.job.fileReady' : 'publish.job.toRemove');
    return t(job.on ? 'publish.job.published' : 'publish.job.withdrawn');
  };
  const shownJobs = PLACES.flatMap((p) => (jobs[p] ? [{ place: p, job: jobs[p] }] : []));
  const toUpdate = PLACES.filter((p) => outdated[p] && !jobs[p] && quiz.status === 'ready');

  return {
    open: () => setStep('places'),
    /** Nothing on screen, nothing going on. */
    idle: step === null && guide === null && shownJobs.length === 0,
    /** Where it is now, for the settings' summary. */
    live,
    /** Under the title: what is going on, how it went, and what a store has an older copy of. */
    status:
      shownJobs.length > 0 || toUpdate.length > 0 ? (
        <ul className="flex flex-col gap-1.5 text-sm" role="status">
          {shownJobs.map(({ place: p, job }) => (
            <li key={p} className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {job.state === 'running' ? (
                <LoaderCircle
                  className="text-muted-foreground size-4 animate-spin motion-reduce:animate-none"
                  aria-hidden
                />
              ) : job.state === 'done' ? (
                <CircleCheck className="text-success-text size-4" aria-hidden />
              ) : (
                <CircleX className="text-destructive size-4" aria-hidden />
              )}
              <span className="font-medium">{t(`publish.place.${p}`)}</span>
              <span
                className={cn(
                  'min-w-0',
                  job.state === 'failed' ? 'text-destructive' : 'text-muted-foreground',
                )}
              >
                {said(p, job)}
              </span>
              {job.state === 'failed' ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void run({ [p]: job.on })}
                >
                  {t('store:tryAgain')}
                </Button>
              ) : null}
            </li>
          ))}
          {toUpdate.map((p) => (
            <li key={p} className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="font-medium">{t(`publish.place.${p}`)}</span>
              <span className="text-muted-foreground">{t('publish.changed')}</span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void apply({ [p]: true })}
              >
                {t('publish.update')}
              </Button>
            </li>
          ))}
        </ul>
      ) : null,
    dialogs: (
      <>
        {step === 'places' ? (
          <PublishDialog
            title={quiz.title}
            ready={quiz.status === 'ready'}
            available={available}
            live={live}
            outdated={outdated}
            report={report.data?.data}
            onDone={apply}
            onClose={() => setStep(null)}
          />
        ) : null}
        {step === 'details' && asked ? (
          <StoreDetailsDialog
            quiz={quiz}
            check={asked.check}
            onSave={async (details: UpdateQuizDto) => {
              await quizzesControllerUpdate(quiz.id, details);
              await readQuiz();
            }}
            onDone={() => {
              setStep(null);
              void run(asked.changes);
            }}
            onLater={() => {
              setStep(null);
              void run(
                Object.fromEntries(
                  Object.entries(asked.changes).filter(([p, on]) => !(on && isStore(p as Place))),
                ),
              );
            }}
            onClose={() => setStep(null)}
          />
        ) : null}
        {guide === 'deposit' ? (
          <DepositDialog file={file} onClose={() => setGuide(null)} />
        ) : guide === 'remove' ? (
          <RemoveDialog slug={report.data?.data.slug ?? ''} onClose={() => setGuide(null)} />
        ) : null}
      </>
    ),
  };
}
