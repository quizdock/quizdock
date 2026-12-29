import type { ReactNode } from 'react';
import { nativeName } from '@/i18n/languages';
import { cn } from '@/lib/utils';

/**
 * A quiz's picture on a card or a line, wherever quizzes are listed, with the quiz's
 * language in its corner: in its own words when there is room for them (« Français »),
 * else by its code, and not on a picture too small for it. `className` sizes and places the picture.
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
      <span
        className="pointer-events-none absolute right-1.5 bottom-1.5 max-w-[calc(100%-0.75rem)] truncate rounded bg-black/75 px-1.5 py-0.5 text-xs leading-tight font-medium text-white @max-[4.5rem]:hidden"
        data-testid="quiz-language"
      >
        <span className="@min-[14rem]:hidden">{language.toUpperCase()}</span>
        <span className="hidden @min-[14rem]:inline">{nativeName(language)}</span>
      </span>
    </span>
  );
}
