import { useQueryClient } from '@tanstack/react-query';
import { Check, Share2 } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { LoadFailed, PageLoading } from '@/components/ui/loading';
import { Select } from '@/components/ui/select';
import { mediaUrl } from '@/lib/media-url';
import { storePicture } from '@/lib/store-picture-file';
import { downloadFile } from '../api/download';
import type { SelectionDto, SelectionPublicationDtoQuizzesItem } from '../api/generated/model';
import {
  getSelectionsControllerGetQueryKey,
  getSelectionsControllerListQueryKey,
  getSelectionsControllerPublicationReportQueryKey,
  useSelectionsControllerPublicationReport,
  useSelectionsControllerUpdate,
} from '../api/generated/selections/selections';
import { apiErrorText } from '../api/http';
import { MediaUpload } from './media-upload';
import { DepositDialog, type StoreFile } from './publish-deposit';
import { PublishWindow } from './publish-dialog';
import { PublishFromList } from './publish-from-list';
import { QuizThumb, SelectionFan } from './selection-fan';

type Quiz = SelectionPublicationDtoQuizzesItem;
/** For a quiz changed since it was installed: the version the selection names. */
type Version = 'store' | 'own';
type Pictured = Pick<SelectionDto, 'id' | 'coverMediaId' | 'preview'>;

/** By which version a quiz is named: null while the store knows none. */
function namedBy(quiz: Quiz, chosen: Version | undefined): Version | null {
  if (quiz.store && !quiz.changed) return 'store';
  if (quiz.store && chosen === 'store') return 'store';
  return quiz.slug ? 'own' : null;
}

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

/**
 * Publishing a selection in the community store (SPECIFICATIONS-STORE-SELECTIONS §6): it says where
 * its quizzes are and copies none, so each has to be in a store. Then the file its owner deposits.
 */
export function PublishSelection({
  selection,
  onClose,
}: {
  selection: Pictured & Pick<SelectionDto, 'name'>;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation(['selections', 'common']);
  const { id, name, coverMediaId } = selection;
  const client = useQueryClient();
  const report = useSelectionsControllerPublicationReport(id);
  const [chosen, setChosen] = useState<Record<string, Version>>({});
  const [publishing, setPublishing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [file, setFile] = useState<StoreFile | null>(null);

  const quizzes = report.data?.data.quizzes ?? [];
  const lines = quizzes.map((quiz) => {
    const named = namedBy(quiz, chosen[quiz.quizId]);
    // Published theirs, then asked for the store's: what they chose last.
    return { quiz, named, chosen: chosen[quiz.quizId] ?? (named === 'own' ? 'own' : undefined) };
  });
  const left = lines.filter(({ named }) => named === null).length;

  const publish = async () => {
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.set('language', i18n.language);
      const fromStore = lines.filter(({ quiz, named }) => quiz.changed && named === 'store');
      if (fromStore.length > 0)
        form.set('fromStore', fromStore.map(({ quiz }) => quiz.quizId).join(','));
      if (coverMediaId) form.set('preview', await storePicture(mediaUrl(coverMediaId)));
      setFile(
        await downloadFile(
          `/api/v1/selections/${id}/publication/export`,
          'selection.quizdock-selection.zip',
          form,
        ),
      );
      void client.invalidateQueries({
        queryKey: getSelectionsControllerPublicationReportQueryKey(id),
      });
    } catch (e) {
      setError(apiErrorText(e, t('publish.failed')));
    } finally {
      setBusy(false);
    }
  };

  if (file)
    return (
      <DepositDialog
        file={file}
        selectionQuizzes={lines.flatMap(({ quiz, named }) => (named === 'own' ? [quiz.title] : []))}
        onClose={onClose}
      />
    );
  return (
    <PublishWindow
      title={t('publish.title', { name })}
      intro={t('publish.intro')}
      onClose={onClose}
      actions={
        <>
          <p className="text-muted-foreground mr-auto text-sm" role="status">
            {report.data
              ? quizzes.length === 0
                ? t('publish.empty')
                : left > 0
                  ? t('publish.left', { count: left })
                  : t('publish.ready')
              : null}
          </p>
          <Button type="button" variant="outline" onClick={onClose}>
            {t('common:cancel')}
          </Button>
          <Button
            type="button"
            disabled={busy || left > 0 || quizzes.length === 0}
            onClick={() => void publish()}
          >
            <Share2 aria-hidden className="size-4" />
            {t('publish.publish')}
          </Button>
        </>
      }
    >
      <SelectionPictureField selection={selection} />
      {publishing ? (
        <PublishFromList key={publishing} quizId={publishing} onClose={() => setPublishing(null)} />
      ) : null}
      {report.error ? <LoadFailed error={report.error} /> : null}
      {report.isLoading ? <PageLoading /> : null}
      {lines.length > 0 ? (
        <ul aria-label={t('publish.quizzes')} className="flex flex-col">
          {lines.map((line) => (
            <Line
              key={line.quiz.quizId}
              {...line}
              onChoose={(version) => setChosen((all) => ({ ...all, [line.quiz.quizId]: version }))}
              onPublish={() => setPublishing(line.quiz.quizId)}
            />
          ))}
        </ul>
      ) : null}
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </PublishWindow>
  );
}

/** One of its quizzes: where the store has it, or what is left to do for that. */
function Line({
  quiz,
  named,
  chosen,
  onChoose,
  onPublish,
}: {
  quiz: Quiz;
  named: Version | null;
  chosen: Version | undefined;
  onChoose: (version: Version) => void;
  onPublish: () => void;
}) {
  const { t } = useTranslation('selections');
  const id = useId();
  const edited = quiz.store !== null && quiz.changed;
  const where = edited
    ? 'edited'
    : quiz.store
      ? 'store'
      : quiz.slug
        ? 'published'
        : quiz.own
          ? 'unpublished'
          : 'theirs';
  return (
    <li className="grid grid-cols-[4rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2 border-t py-3 first:border-t-0 sm:grid-cols-[4rem_minmax(0,1fr)_auto]">
      <QuizThumb quizId={quiz.quizId} language={quiz.language} coverMediaId={quiz.coverMediaId} />
      <div className="min-w-0">
        <p id={id} className="truncate font-medium">
          {quiz.title}
        </p>
        <p className="text-muted-foreground text-sm">{t(`publish.where.${where}`)}</p>
      </div>
      <div className="col-start-2 flex flex-wrap items-center gap-2 sm:col-start-auto sm:justify-end">
        {edited ? (
          <Select
            aria-labelledby={id}
            className="h-8 w-auto"
            value={chosen ?? ''}
            onChange={(e) => onChoose(e.target.value as Version)}
          >
            <option value="" disabled>
              {t('publish.version.choose')}
            </option>
            <option value="store">{t('publish.version.store')}</option>
            {quiz.own ? <option value="own">{t('publish.version.own')}</option> : null}
          </Select>
        ) : null}
        {named ? (
          <span className="text-success-text flex items-center gap-1 text-sm">
            <Check aria-hidden className="size-4" />
            {t('publish.quizReady')}
          </span>
        ) : quiz.own && (!edited || chosen === 'own') ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-describedby={id}
            onClick={onPublish}
          >
            {t('publish.publish')}
          </Button>
        ) : null}
      </div>
    </li>
  );
}
