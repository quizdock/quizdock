import { OPTIONS_MAX, OPTIONS_MIN, TIME_LIMIT_S } from '@quiz-dock/contracts';
import { useNavigate, useRouterState } from '@tanstack/react-router';
import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Disclosure } from '@/components/ui/disclosure';
import { Notice } from '@/components/ui/notice';
import type { QuizImportDtoImportReport } from '../api/generated/model';
import { ApiError, apiErrorText } from '../api/http';

type KahootReport = Extract<QuizImportDtoImportReport, { source: 'kahoot' }>;
type QtiReport = Extract<QuizImportDtoImportReport, { source: 'qti' }>;
type LeftOut = QtiReport['left'][number];

/** Up to this many, a list is open at first: nothing to unfold for a few lines. */
const OPEN_UP_TO = 5;

/** A question of the quiz as it is now, by its id. */
interface InTheQuiz {
  /** Its number; null once it is removed. */
  numberOf: (id: string) => number | null;
  onOpen: (id: string) => void;
}

/**
 * Arrived from a quiz bundle whose theme could not come along: what is used instead.
 * Arrived from another tool's file: how many questions came in, which ones to look at,
 * what was left out and why. It stays while the questions are gone through; closed, it
 * does not come back.
 */
export function ImportReportNotice({ quizId, ...quiz }: { quizId: string } & InTheQuiz) {
  const navigate = useNavigate();
  const { t } = useTranslation('editor');
  const {
    importReport: report,
    importFile: file,
    importWarnings: warnings,
  } = useRouterState({ select: (s) => s.location.state });
  if (!report && !warnings?.length) return null;
  const close = () =>
    void navigate({ to: '/quizzes/$quizId', params: { quizId }, state: {}, replace: true });
  // A quiz bundle: the quiz came in whole, but for its theme.
  if (!report) {
    return (
      <Closable tone="warning" onClose={close}>
        {warnings?.map((code) => (
          <p key={code}>{t(`importReport.warnings.${code.replace('.', '_')}`)}</p>
        ))}
      </Closable>
    );
  }
  return (
    <Closable tone="info" onClose={close}>
      {report.source === 'kahoot' ? (
        <Kahoot report={report} />
      ) : (
        <Qti report={report} file={file ?? ''} {...quiz} />
      )}
    </Closable>
  );
}

/** A file that could not be imported: why, item by item when it says it. */
export function ImportRefused({
  error,
  fallback,
  onClose,
}: {
  error: unknown;
  fallback: string;
  onClose: () => void;
}) {
  const text = apiErrorText(error, fallback);
  const data = error instanceof ApiError ? (error.data as { left?: LeftOut[] } | null) : null;
  if (!data?.left?.length) {
    return (
      <p className="text-destructive text-sm" role="alert">
        {text}
      </p>
    );
  }
  return (
    <Closable tone="warning" onClose={onClose}>
      <p className="font-medium">{text}</p>
      <LeftOutList left={data.left} />
    </Closable>
  );
}

function Closable({
  tone,
  onClose,
  children,
}: {
  tone: 'info' | 'warning';
  onClose: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation('common');
  return (
    <Notice tone={tone} role={tone === 'info' ? 'status' : 'alert'}>
      <div className="flex items-start gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-1">{children}</div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="-my-1 size-7"
          aria-label={t('close')}
          onClick={onClose}
        >
          <X className="size-4" />
        </Button>
      </div>
    </Notice>
  );
}

function Kahoot({ report }: { report: KahootReport }) {
  const { t } = useTranslation('editor');
  return (
    <>
      <p className="font-medium">{t('importReport.imported', { count: report.converted })}</p>
      <p>{t('importReport.media')}</p>
      <ToFinish count={report.incomplete.length} />
      {report.skipped.length > 0 ? (
        <ul className="text-muted-foreground list-disc pl-5">
          {report.skipped.map(({ row, reason }) => (
            <li key={row}>
              {t('importReport.skipped', {
                row,
                reason: t(`importReport.reasons.${reason}`, TIME_LIMIT_S),
              })}
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

function Qti({ report, file, numberOf, onOpen }: { report: QtiReport; file: string } & InTheQuiz) {
  const { t } = useTranslation('editor');
  const { simplified, left } = report;
  return (
    <>
      <p className="font-medium">
        {t('importReport.qti.imported', { count: report.converted, file })}
      </p>
      <ToFinish count={report.incomplete.length} />
      {simplified.length > 0 ? (
        <Disclosure
          flush
          defaultOpen={simplified.length <= OPEN_UP_TO}
          title={t('importReport.qti.simplified', { count: simplified.length })}
        >
          <Rows>
            {simplified.map(({ id, question, prompt, changes }) => {
              const number = numberOf(id);
              const name = t('importReport.qti.question', { number: number ?? question, prompt });
              return (
                <Row
                  key={question}
                  name={
                    number === null ? (
                      <s className="text-muted-foreground truncate">{name}</s>
                    ) : (
                      <button
                        type="button"
                        className="text-link max-w-full justify-self-start truncate text-left hover:underline"
                        onClick={() => onOpen(id)}
                      >
                        {name}
                      </button>
                    )
                  }
                >
                  {changes
                    .map(({ code, ...said }) => t(`importReport.qti.changes.${code}`, said))
                    .join(' ')}
                </Row>
              );
            })}
          </Rows>
        </Disclosure>
      ) : null}
      {left.length > 0 ? (
        <Disclosure
          flush
          defaultOpen={simplified.length === 0 && left.length <= OPEN_UP_TO}
          title={t('importReport.qti.left', { count: left.length })}
        >
          <LeftOutList left={left} />
        </Disclosure>
      ) : null}
      <p className="text-muted-foreground">{t('importReport.qti.dropped')}</p>
    </>
  );
}

function ToFinish({ count }: { count: number }) {
  const { t } = useTranslation('editor');
  return count > 0 ? <p>{t('importReport.incomplete', { count })}</p> : null;
}

/** The items left out, each with its reason: its way to answer when it is what QuizDock lacks. */
function LeftOutList({ left }: { left: LeftOut[] }) {
  const { t } = useTranslation('editor');
  const why = ({ reason, interaction }: LeftOut) => {
    const said = t(`importReport.qti.reasons.${reason}`, { min: OPTIONS_MIN, max: OPTIONS_MAX });
    return interaction
      ? t(`importReport.qti.interactions.${interaction}`, { defaultValue: said })
      : said;
  };
  return (
    <Rows>
      {left.map((item, i) => (
        // Two items may bear one title.
        <Row key={i} name={<span className="truncate">{item.title}</span>}>
          <span className="text-muted-foreground">{why(item)}</span>
        </Row>
      ))}
    </Rows>
  );
}

/** Lines of two columns; a long list scrolls in its place, the editor under it stays near. */
function Rows({ children }: { children: ReactNode }) {
  return <ul className="max-h-56 divide-y overflow-y-auto pl-1">{children}</ul>;
}

function Row({ name, children }: { name: ReactNode; children: ReactNode }) {
  return (
    <li className="grid gap-x-4 gap-y-0.5 py-1 pr-2 sm:grid-cols-[minmax(0,5fr)_minmax(0,8fr)]">
      {name}
      <span>{children}</span>
    </li>
  );
}
