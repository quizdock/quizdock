import { EllipsisVertical, type LucideIcon } from 'lucide-react';
import { Fragment } from 'react';
import { Button } from '@/components/ui/button';
import { MenuItem, MenuSeparator } from '@/components/ui/menu-item';
import { Popover } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

/** A line of a ⋮ menu. */
export interface MenuEntry {
  label: string;
  icon?: LucideIcon;
  onClick: () => void;
  /** Cannot be undone: in red, apart from the rest. */
  destructive?: boolean;
  disabled?: boolean;
  /** Why it is disabled, said under it. */
  reason?: string | null;
}

/**
 * The ⋮ of an item or of a page (UI system §3): what is rare, the destructive last, a line above it.
 * An entry that does not apply is `null`, `'-'` a line where the menu changes subject. No entry, no
 * menu; `keepPlace` leaves its room, for the actions of a list to stand in one column.
 */
export function MoreMenu({
  label,
  entries,
  keepPlace = false,
  className,
}: {
  /** Names the button. */
  label: string;
  entries: (MenuEntry | '-' | null | false | undefined)[];
  keepPlace?: boolean;
  className?: string;
}) {
  const shown = entries.filter((e) => !!e);
  if (!shown.some((e) => e !== '-'))
    return keepPlace ? <span className="size-8 shrink-0" aria-hidden /> : null;
  return (
    <Popover
      align="end"
      trigger={({ open, toggle }) => (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className={cn('size-8', className)}
          aria-label={label}
          aria-expanded={open}
          onClick={toggle}
        >
          <EllipsisVertical className="size-4" />
        </Button>
      )}
    >
      {(close) => (
        <div className="flex min-w-48 flex-col">
          {shown.map((entry, i) => {
            const before = shown[i - 1];
            if (entry === '-') return i > 0 && shown[i + 1] ? <MenuSeparator key={i} /> : null;
            const { icon: Icon, reason } = entry;
            return (
              <Fragment key={entry.label}>
                {entry.destructive && before && before !== '-' && !before.destructive ? (
                  <MenuSeparator />
                ) : null}
                <MenuItem
                  destructive={entry.destructive}
                  disabled={entry.disabled || !!reason}
                  onClick={() => {
                    close();
                    entry.onClick();
                  }}
                >
                  {Icon ? <Icon className="size-4" aria-hidden /> : null}
                  {entry.label}
                </MenuItem>
                {reason ? (
                  <p className="text-muted-foreground max-w-56 px-2 pb-2 text-xs">{reason}</p>
                ) : null}
              </Fragment>
            );
          })}
        </div>
      )}
    </Popover>
  );
}
