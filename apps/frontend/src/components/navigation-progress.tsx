import { useRouterState } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';

/** A page that comes sooner than this shows no bar (ms). */
const DELAY_MS = 120;
/** How long the full bar takes to go (ms). */
const LEAVE_MS = 300;

/**
 * The bar at the top of the window while the next page comes: its code is loaded when it is
 * first opened, and the page left stays in sight until then. How far it is cannot be known:
 * the bar slows down, and fills once the page is there.
 */
export function NavigationProgress() {
  const { t } = useTranslation('common');
  const pending = useRouterState({ select: (s) => s.status === 'pending' });
  const [phase, setPhase] = useState<'idle' | 'running' | 'done'>('idle');
  useEffect(() => {
    if (pending) {
      const timer = setTimeout(() => setPhase('running'), DELAY_MS);
      return () => clearTimeout(timer);
    }
    setPhase((p) => (p === 'running' ? 'done' : p));
    const timer = setTimeout(() => setPhase('idle'), LEAVE_MS);
    return () => clearTimeout(timer);
  }, [pending]);
  if (phase === 'idle') return null;
  return (
    <div
      role="progressbar"
      aria-label={t('loading')}
      className="pointer-events-none fixed inset-x-0 top-0 z-[100] h-[3px]"
    >
      <span
        className={cn(
          'bg-primary block h-full origin-left rtl:origin-right',
          phase === 'running'
            ? 'animate-[navigation-progress_10s_ease-out_forwards] motion-reduce:animate-pulse'
            : 'opacity-0 transition-opacity duration-300 starting:opacity-100',
        )}
      />
    </div>
  );
}
