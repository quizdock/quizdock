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
 * What a card of the store offers: on a line as wide on every one, whatever it says of the
 * install — a wait, a failure.
 */
export function StoreActions({ grid, children }: { grid: boolean; children: ReactNode }) {
  return <span className={cn('flex w-full flex-col', !grid && 'sm:w-72')}>{children}</span>;
}
