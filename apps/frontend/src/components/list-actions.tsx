import { Link, type LinkProps } from '@tanstack/react-router';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Tooltip } from '@/components/ui/tooltip';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** An icon alone, its name in its tooltip and for assistive tech. For a button or a link. */
export const iconAction = cn(buttonVariants({ variant: 'outline', size: 'icon' }), 'size-8');

/** On a line, every main action as wide as the others: they stand in one column. */
export const MAIN_ACTION_LINE = 'sm:min-w-38';

/** One of a card's other actions: `children` is the button or the link, in `iconAction`. */
export function IconAction({ label, children }: { label: string; children: ReactNode }) {
  return <Tooltip label={label}>{children}</Tooltip>;
}

interface Named {
  /** Its name: the tooltip's, and assistive tech's. */
  label: string;
  icon: LucideIcon;
  className?: string;
}

/** An action as an icon. */
export function ActionButton({
  label,
  icon: Icon,
  className,
  disabled,
  onClick,
}: Named & { disabled?: boolean; onClick: () => void }) {
  return (
    <IconAction label={label}>
      <button
        type="button"
        aria-label={label}
        className={cn(iconAction, className)}
        disabled={disabled}
        onClick={onClick}
      >
        <Icon className="size-4" aria-hidden />
      </button>
    </IconAction>
  );
}

/** A page of QuizDock as an icon. */
export function ActionLink({ label, icon: Icon, className, ...to }: Named & LinkProps) {
  return (
    <IconAction label={label}>
      <Link {...to} aria-label={label} className={cn(iconAction, className)}>
        <Icon className="size-4" aria-hidden />
      </Link>
    </IconAction>
  );
}

/** An address outside, or a page beside this one, as an icon: in a tab of its own. */
export function ActionAnchor({ label, icon: Icon, className, href }: Named & { href: string }) {
  return (
    <IconAction label={label}>
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={label}
        className={cn(iconAction, className)}
      >
        <Icon className="size-4" aria-hidden />
      </a>
    </IconAction>
  );
}

/**
 * The actions of a quiz, a selection or a store's quiz in a list (UI system §3): the main one in
 * words, always at the right, its ⋮ last; the others as icons at its left — on a card and on
 * a phone, at the other end. Above the card's own link, so that each stays its own button.
 */
export function ListActions({
  grid,
  others,
  main,
  menu,
}: {
  /** At the foot of a card; otherwise at the end of a line. */
  grid: boolean;
  /** Icons (`IconAction`), or a few words on where it stands. */
  others?: ReactNode;
  main?: ReactNode;
  menu?: ReactNode;
}) {
  return (
    <span className={cn('relative z-10 flex w-full items-center gap-2', !grid && 'sm:w-auto')}>
      <span className={cn('mr-auto flex items-center gap-2', !grid && 'sm:mr-0 sm:ml-auto')}>
        {others}
      </span>
      {main}
      {menu}
    </span>
  );
}
