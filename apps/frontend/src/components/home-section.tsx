import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * A section of the home page, under the PIN: its title, a line on it, its cards. The page alone
 * scrolls, no frame inside it; it comes to rest on a section's start (`.home-page`, index.css),
 * and the title stays in sight while its cards go by.
 */
export function HomeSection({
  id,
  icon: Icon,
  iconClass,
  title,
  intro,
  children,
}: {
  id: string;
  icon: LucideIcon;
  iconClass: string;
  title: string;
  intro: string;
  children: ReactNode;
}) {
  return (
    <section
      className="home-section flex w-full max-w-5xl flex-col gap-3 text-left"
      aria-labelledby={id}
    >
      <div className="bg-background/90 sticky top-0 z-10 -mx-2 flex flex-col gap-1 rounded-b-lg px-2 py-2 backdrop-blur-sm">
        <h2 id={id} className="flex items-center gap-2 text-lg font-semibold">
          <Icon className={cn('size-5', iconClass)} aria-hidden />
          {title}
        </h2>
        <p className="text-muted-foreground text-sm">{intro}</p>
      </div>
      {children}
    </section>
  );
}
