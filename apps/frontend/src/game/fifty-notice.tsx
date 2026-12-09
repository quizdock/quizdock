import type { QuestionFiftyPayload } from '@quiz-dock/contracts';
import { CircleSlash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';

/**
 * A revealed 50:50 on the projection (SPECIFICATIONS-HINTS): above the answers it struck,
 * how many and what it costs, in the hint's colours.
 */
export function FiftyNotice({
  fifty,
  className,
}: {
  fifty: QuestionFiftyPayload;
  className?: string;
}) {
  const { t } = useTranslation('live');
  return (
    <div
      role="status"
      className={cn(
        'qd-hint border-warning inline-flex shrink-0 items-center gap-[0.5em] rounded-[0.6em] border-[0.1em] bg-black/75 px-[0.9em] py-[0.35em] text-white shadow-lg',
        className,
      )}
    >
      <CircleSlash2 className="text-warning size-[1.2em] shrink-0" aria-hidden />
      <span className="font-semibold">{t('fifty.struck', { count: fifty.struck.length })}</span>
      <span className="text-[0.8em] opacity-80">
        {t('fifty.costs', { penalty: fifty.penaltyPct })}
      </span>
    </div>
  );
}
