import { BadgeCheck, Globe, House, ListOrdered, type LucideIcon, Package } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { labelOnPicture } from '@/components/quiz-picture';
import { cn } from '@/lib/utils';
import type { Origin } from './community-origin';

const ORIGIN_ICON: Record<Origin, LucideIcon> = {
  builtin: Package,
  here: House,
  official: BadgeCheck,
  community: Globe,
};

const LABEL =
  'inline-flex w-fit max-w-full items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold';

/** Where a quiz or a selection of the store comes from; a community one names its author's account. */
export function OriginLabel({ origin, from }: { origin: Origin; from: string | null }) {
  const { t } = useTranslation('store');
  const Icon = ORIGIN_ICON[origin];
  const here = origin === 'builtin' || origin === 'here';
  return (
    <span
      className={cn(LABEL, labelOnPicture, here ? 'bg-primary text-primary-foreground' : 'bg-card')}
    >
      <Icon aria-hidden className="size-3 shrink-0" />
      <span className="truncate">
        {origin === 'community' && from ? from : t(`origin.${origin}`)}
      </span>
    </span>
  );
}

/** Tells a selection from a quiz, among the store's cards. */
export function SelectionLabel() {
  const { t } = useTranslation('store');
  return (
    <span className={cn(LABEL, labelOnPicture, 'bg-foreground text-background')}>
      <ListOrdered aria-hidden className="size-3 shrink-0" />
      {t('selection.label')}
    </span>
  );
}

/**
 * A quiz or a selection in the store's list, a card of the grid or a line: the whole of it hovers,
 * its title's link covers it, the action above it stays its own button.
 */
export function StoreCard({
  grid,
  picture,
  labels,
  title,
  description,
  facts,
  action,
}: {
  grid: boolean;
  /** Sized by the class it is given. */
  picture: (className: string) => ReactNode;
  /** Where it comes from, and what it is. */
  labels: ReactNode;
  /** A link, with `cardLink`. */
  title: ReactNode;
  description: string | null;
  facts: ReactNode;
  action: ReactNode;
}) {
  return grid ? (
    <li className="hover:bg-accent/60 group relative flex flex-col overflow-hidden rounded-lg border transition-colors">
      <span className="relative block">
        {picture('')}
        <span className="absolute inset-x-2 top-2 z-20 flex items-start justify-between gap-2">
          {labels}
        </span>
      </span>
      <span className="flex flex-1 flex-col gap-2 p-4">
        {title}
        {description ? (
          <span className="text-muted-foreground line-clamp-2 text-sm">{description}</span>
        ) : null}
        <span className="mt-auto pt-1">{facts}</span>
      </span>
      {action ? <span className="flex flex-col border-t p-3">{action}</span> : null}
    </li>
  ) : (
    <li className="hover:bg-accent/60 group relative flex flex-col gap-3 rounded-lg border p-3 transition-colors sm:flex-row sm:items-center sm:gap-4">
      {/* As the grid shows it, small. */}
      {picture('hidden w-32 shrink-0 overflow-hidden rounded-md border sm:block')}
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex flex-wrap gap-2">{labels}</span>
        {title}
        {facts}
      </span>
      {action ? <span className="flex flex-col sm:w-72">{action}</span> : null}
    </li>
  );
}

/** The title's link of a `StoreCard`. */
export const cardLink =
  "min-w-0 truncate font-semibold after:absolute after:inset-0 after:content-['']";
