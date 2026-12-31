import { type ClassValue, clsx } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/** The live screens' sizes (index.css) are sizes, not colours: a later one replaces another. */
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ['live-xs', 'live-sm', 'live-md', 'live-lg', 'live-xl', 'live-2xl', 'live-3xl'],
    },
  },
});

/** Fusionne des classes Tailwind (clsx + tailwind-merge) — convention shadcn/ui. */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
