import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckRow } from '@/components/ui/check-row';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { formatAnd, formatEach } from '@/lib/format';
import { downloadFile } from '../api/download';
import { validationText } from '../api/error-text';
import type { QtiExportReportDto } from '../api/generated/model';
import { useQuizzesControllerQtiReport } from '../api/generated/quizzes/quizzes';
import { apiErrorText } from '../api/http';

/**
 * "Export as QTI 3": the questions for another tool, next to the ordinary export, which
 * keeps the whole quiz. The dialog says what goes, what the other tool will grade more
 * strictly and what stays, before anything is downloaded.
 */
export function QtiExportDialog({ quizId, onClose }: { quizId: string; onClose: () => void }) {
  const { t } = useTranslation('editor');
  // Read fresh every time the dialog opens: the quiz may have just changed.
  const { data, isError } = useQuizzesControllerQtiReport(quizId, {
    query: { staleTime: 0, gcTime: 0 },
  });
  const report = data?.data;
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onDownload = async () => {
    setBusy(true);
    setError(null);
    try {
      await downloadFile(`/api/v1/quizzes/${quizId}/qti/export`, 'quiz.qti.zip');
      onClose();
    } catch (e) {
      setError(apiErrorText(e, t('qtiExport.failed')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ConfirmDialog
      open
      title={t('qtiExport.title')}
      description={t('qtiExport.description')}
      confirmLabel={t('qtiExport.download')}
      confirmDisabled={!report || report.questions === 0 || busy}
      onCancel={onClose}
      onConfirm={() => void onDownload()}
    >
      {isError ? (
        <p className="text-destructive text-sm" role="alert">
          {t('qtiExport.failed')}
        </p>
      ) : !report ? (
        <p className="text-muted-foreground text-sm">{t('qtiExport.checking')}</p>
      ) : (
        <>
          <WhatGoes report={report} />
          {error ? (
            <p className="text-destructive text-sm" role="alert">
              {error}
            </p>
          ) : null}
        </>
      )}
    </ConfirmDialog>
  );
}

const PARTS = ['pictures', 'sounds', 'videos', 'explanations'] as const;

function WhatGoes({ report }: { report: QtiExportReportDto }) {
  const { t } = useTranslation('editor');
  const { questions: count, incomplete, stricter } = report;
  const questions = t('qtiExport.questions', { count });
  const parts = PARTS.filter((part) => report[part]).map((part) => t(`qtiExport.parts.${part}`));
  const goes =
    count === 0
      ? t('qtiExport.none')
      : parts.length > 0
        ? t('qtiExport.with', { questions, parts: formatAnd(parts) })
        : questions;
  const stays = [
    report.slides > 0 && t('qtiExport.staying.slides', { count: report.slides }),
    t('qtiExport.staying.time'),
    report.hints > 0 && t('qtiExport.staying.hints', { count: report.hints }),
    report.fifties > 0 && t('qtiExport.staying.fifties', { count: report.fifties }),
    t('qtiExport.staying.layouts'),
    report.theme && t('qtiExport.staying.theme'),
  ].filter((part): part is string => !!part);
  return (
    <ul className="flex flex-col gap-2 text-sm">
      <CheckRow state={count === 0 ? 'block' : 'ok'} label={goes} />
      {incomplete.length > 0 ? (
        <CheckRow state="warn" label={t('qtiExport.incomplete', { count: incomplete.length })}>
          <Questions
            lines={incomplete.map(({ question, issues }) => ({
              question,
              what: issues.map(validationText).join(' '),
            }))}
          />
        </CheckRow>
      ) : null}
      {stricter.length > 0 ? (
        <CheckRow state="warn" label={t('qtiExport.stricter')}>
          <Questions
            lines={stricter.map(({ question, reasons }) => ({
              question,
              what: formatEach(reasons.map((reason) => t(`qtiExport.reasons.${reason}`))),
            }))}
          />
        </CheckRow>
      ) : null}
      <CheckRow state="aside" label={t('qtiExport.stays')}>
        {formatEach(stays)}
      </CheckRow>
    </ul>
  );
}

/** Questions by their number, each with what is said of it; a long list scrolls in its place. */
function Questions({ lines }: { lines: { question: number; what: string }[] }) {
  const { t } = useTranslation('editor');
  return (
    <ul className="max-h-40 overflow-y-auto">
      {lines.map(({ question, what }) => (
        <li key={question}>{t('qtiExport.question', { number: question, what })}</li>
      ))}
    </ul>
  );
}
