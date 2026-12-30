import type { ReactNode } from 'react';
import { UNSPECIFIED_LANGUAGE } from '@quiz-dock/contracts';
import { cn } from '@/lib/utils';
import { LanguageLabel } from './language-label';

/**
 * A label laid on a picture: outlined in its own text's colour, it stands out on any photo, light
 * or dark, as its text does on its ground.
 */
export const labelOnPicture = 'ring-1 ring-current/70';

/**
 * A quiz's or a selection's picture on a card or a line, wherever they are listed, with its
 * language in its corner: in its own words when there is room for them (« Français »),
 * else by its code, and not on a picture too small for it, nor when it is not said. `className` sizes and places the picture.
 */
export function QuizPicture({
  language,
  className,
  children,
}: {
  language: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span className={cn('@container relative block', className)}>
      {children}
      {language === UNSPECIFIED_LANGUAGE ? null : (
        <span
          className={cn(
            'pointer-events-none absolute right-1.5 bottom-1.5 max-w-[calc(100%-0.75rem)] truncate rounded bg-black/75 px-1.5 py-0.5 text-xs leading-tight font-medium text-white @max-[4.5rem]:hidden',
            labelOnPicture,
          )}
          data-testid="quiz-language"
        >
          <span className="@min-[14rem]:hidden">
            <LanguageLabel language={language} short />
          </span>
          <span className="hidden @min-[14rem]:inline">
            <LanguageLabel language={language} />
          </span>
        </span>
      )}
    </span>
  );
}
