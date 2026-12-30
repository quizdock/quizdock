import { LayoutGrid, List as ListIcon, Search } from 'lucide-react';
import { type ReactNode, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { FilterField } from '@/components/ui/filter-field';
import { Input } from '@/components/ui/input';
import { Segmented } from '@/components/ui/segmented';
import { Select } from '@/components/ui/select';
import type { ListView } from '@/lib/use-stored-view';
import { cn } from '@/lib/utils';

/**
 * What stands above every list (UI system §3): the search, the filters, the order, list or grid,
 * then how many there are. On a phone all but the search is behind *Filters*.
 */
export function ListBar<S extends string>({
  search,
  children,
  inUse,
  sort,
  view,
  chips,
  count,
  onShowAll,
}: {
  search: {
    label: string;
    /** What it finds, when its label does not say enough. */
    hint?: string;
    value: string;
    onChange: (value: string) => void;
    /** On a line of its own: more filters than one line holds. */
    alone?: boolean;
  };
  /** The filters, each a `FilterField`. */
  children?: ReactNode;
  /** How many of them the host changed. */
  inUse: number;
  sort?: { value: S; onChange: (value: S) => void; options: { value: S; label: string }[] };
  view?: { value: ListView; onChange: (view: ListView) => void };
  /** Filters that are not a menu: the tags. */
  chips?: ReactNode;
  /** How many items are left, in words. */
  count: ReactNode;
  /** Takes every filter off; absent when there is none to take off. */
  onShowAll?: () => void;
}) {
  const { t } = useTranslation(['dashboard', 'store']);
  const [open, setOpen] = useState(false);
  const rest = useId();
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <label
          className={cn(
            'relative min-w-[10rem] flex-1 sm:min-w-[12rem]',
            search.alone && 'sm:basis-full',
          )}
        >
          <span className="sr-only">{search.label}</span>
          <Search
            aria-hidden
            className="text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2"
          />
          <Input
            type="search"
            value={search.value}
            onChange={(e) => search.onChange(e.target.value)}
            placeholder={search.hint ?? search.label}
            className="pl-8"
          />
        </label>
        <Button
          type="button"
          variant="outline"
          className="sm:hidden"
          aria-expanded={open}
          aria-controls={rest}
          onClick={() => setOpen(!open)}
        >
          {inUse > 0 ? t('store:filtersOn', { count: inUse }) : t('store:filters')}
        </Button>
        <div
          id={rest}
          className={cn(
            'flex basis-full flex-wrap items-end gap-3 sm:contents',
            !open && 'max-sm:hidden',
          )}
        >
          {children}
          {sort ? (
            <FilterField label={t('sortBy')}>
              <Select value={sort.value} onChange={(e) => sort.onChange(e.target.value as S)}>
                {sort.options.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </FilterField>
          ) : null}
          {view ? (
            <Segmented
              label={t('display')}
              value={view.value}
              onChange={view.onChange}
              options={[
                { value: 'list', label: t('viewList'), icon: ListIcon },
                { value: 'grid', label: t('viewGrid'), icon: LayoutGrid },
              ]}
            />
          ) : null}
        </div>
      </div>
      {chips}
      <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <p role="status">{count}</p>
        {onShowAll ? (
          <button
            type="button"
            className="text-link py-1 underline-offset-4 hover:underline"
            onClick={onShowAll}
          >
            {t('store:showAll')}
          </button>
        ) : null}
      </div>
    </div>
  );
}
