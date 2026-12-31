import { useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { Tabs } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';

export interface SettingsLineItem {
  key: string;
  title: string;
  /** What the group is for, at the top of its modal, when its fields do not say it. */
  description?: ReactNode;
  /** The current setting, read at a glance on the line. Text only: nothing clickable. */
  value?: ReactNode;
  /** A group laid out as a grid (themes): the modal takes the width it needs. */
  wide?: boolean;
  /** Given the way to close the modal, when it leads elsewhere. */
  content: ReactNode | ((close: () => void) => ReactNode);
}

/**
 * Settings as summaries on one line (wrapping when short of room), each one opening the
 * same modal on its own tab: the page does not move. The
 * modal is as wide as its widest group and as tall as its tallest, capped, the rest
 * scrolling: the tabs never move. A setting applies as it is changed: the modal
 * only closes. A single one needs no tab.
 */
export function SettingsLine({
  title,
  items,
  error,
  className,
}: {
  /** The modal's title, over its tabs. */
  title: string;
  items: SettingsLineItem[];
  /** Why the last change was refused: said in the modal, which hides the page. */
  error?: string | null;
  className?: string;
}) {
  const { t } = useTranslation('common');
  const id = useId();
  const [open, setOpen] = useState<string | null>(null);
  const panel = (key: string) => {
    const item = items.find((i) => i.key === key);
    return item ? (
      <div className="flex flex-col gap-4">
        {item.description ? (
          <p className="text-muted-foreground text-sm">{item.description}</p>
        ) : null}
        {typeof item.content === 'function' ? item.content(() => setOpen(null)) : item.content}
      </div>
    ) : null;
  };
  return (
    <div
      className={cn(
        // On a phone, one line that slides.
        'flex flex-wrap items-center gap-1.5 max-sm:w-full max-sm:flex-nowrap max-sm:[scrollbar-width:none] max-sm:overflow-x-auto',
        className,
      )}
    >
      {items.map((item) => (
        <button
          key={item.key}
          type="button"
          aria-haspopup="dialog"
          onClick={() => setOpen(item.key)}
          className="hover:bg-accent/60 flex h-8 max-w-60 min-w-0 items-center max-sm:shrink-0 gap-1.5 rounded-full border px-3 text-left text-sm"
        >
          <span className="shrink-0 font-medium">{item.title}</span>
          {item.value ? (
            <span className="text-muted-foreground min-w-0 truncate text-xs">{item.value}</span>
          ) : null}
        </button>
      ))}
      {open !== null ? (
        <Modal
          onClose={() => setOpen(null)}
          aria-labelledby={`${id}-title`}
          className={cn(
            'max-h-[calc(100dvh-2rem)] open:flex open:flex-col',
            items.some((item) => item.wide) ? 'max-w-3xl' : 'max-w-lg',
          )}
        >
          <div className="flex min-h-0 flex-1 flex-col gap-4 p-6">
            <h2 id={`${id}-title`} className="text-lg font-semibold">
              {title}
            </h2>
            {items.length > 1 ? (
              <Tabs
                label={title}
                className="min-h-0 flex-1"
                items={items.map((item) => ({ id: item.key, label: item.title }))}
                value={open}
                autoFocus
                onChange={setOpen}
                panelClassName="min-h-0 overflow-y-auto"
                panel={panel}
              />
            ) : (
              <div className="min-h-0 overflow-y-auto">{panel(items[0].key)}</div>
            )}
            {error ? (
              <p role="alert" className="text-destructive text-sm">
                {error}
              </p>
            ) : null}
            <div className="flex justify-end">
              <Button type="button" variant="outline" onClick={() => setOpen(null)}>
                {t('close')}
              </Button>
            </div>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
