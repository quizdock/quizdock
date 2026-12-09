import type { QuestionFiftyPayload } from '@quiz-dock/contracts';
import { CircleSlash2, Lightbulb } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';

/**
 * A revealed hint on the projection (SPECIFICATIONS-HINTS): over the stage, in the
 * middle, readable from the back of the room, with what it costs. A 50:50 out with it
 * says itself there, under it, rather than beside the answers where the hint covers it.
 */
export function HintOverlay({
  text,
  image,
  media,
  hidden = false,
  penaltyPct,
  fifty,
}: {
  text: string;
  /** Its picture, above its words. */
  image?: { url: string };
  /** Its video or sound, played in the picture's place. */
  media?: ReactNode;
  /** Hidden by the host: still mounted, so its sound plays on (it is not the hint's to stop). */
  hidden?: boolean;
  penaltyPct: number;
  fifty?: QuestionFiftyPayload | null;
}) {
  const { t } = useTranslation('live');
  return (
    <div
      role="status"
      aria-hidden={hidden || undefined}
      className={cn(
        hidden && 'pointer-events-none opacity-0',
        'qd-hint border-warning absolute top-1/2 left-1/2 z-30 flex max-w-[80%] -translate-x-1/2 -translate-y-1/2 items-center gap-[0.6em] rounded-[0.6em] border-[0.12em] bg-black/75 px-[1em] py-[0.6em] text-white shadow-2xl',
      )}
    >
      <Lightbulb className="size-[1.6em] shrink-0 text-warning" aria-hidden />
      <span className="flex flex-col gap-[0.4em]">
        {media}
        {image ? (
          <img
            src={image.url}
            alt={text || t('hint.imageAlt')}
            className="max-h-[8em] w-auto self-start rounded-[0.3em] object-contain"
          />
        ) : null}
        {text ? <span className="text-[1.6em] leading-tight font-semibold">{text}</span> : null}
        <span className="text-[0.85em] opacity-80">{t('hint.costs', { penalty: penaltyPct })}</span>
        {fifty ? (
          <span className="border-warning/50 flex items-center gap-[0.5em] border-t pt-[0.4em]">
            <CircleSlash2 className="text-warning size-[1.2em] shrink-0" aria-hidden />
            <span className="flex flex-col">
              <span className="text-[1.2em] font-semibold">
                {t('fifty.struck', { count: fifty.struck.length })}
              </span>
              <span className="text-[0.85em] opacity-80">
                {t('fifty.costs', { penalty: fifty.penaltyPct })}
              </span>
            </span>
          </span>
        ) : null}
      </span>
    </div>
  );
}
