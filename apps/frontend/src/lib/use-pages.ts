import { useState } from 'react';

/** Items per page of every list: enough to scan, short enough to stay on one screen. */
export const PAGE_SIZE = 20;

/**
 * A list cut into pages. `filters` says what narrows or sorts it: another one starts again
 * from the first page.
 */
export function usePages<T>(
  items: T[],
  filters: string,
): { visible: T[]; page: number; pages: number; setPage: (page: number) => void } {
  const [at, setAt] = useState({ filters, page: 1 });
  const pages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  // The list may have become shorter than the page it was on.
  const page = at.filters === filters ? Math.min(at.page, pages) : 1;
  return {
    visible: items.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    page,
    pages,
    setPage: (next) => setAt({ filters, page: next }),
  };
}
