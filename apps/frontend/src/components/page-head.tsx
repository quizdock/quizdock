import type { LinkProps } from '@tanstack/react-router';
import { ArrowLeft, Lock } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActionLink } from '@/components/list-actions';
import { Input } from '@/components/ui/input';
import { PageTitle } from '@/components/ui/page-title';
import { Textarea } from '@/components/ui/textarea';

/**
 * The head of the page of one thing (UI system §3): a quiz, a selection, a theme, an item of the
 * store, a session. Two lines. On the first, the way back, what it is and where it stands; at the
 * right, as in a list, the other actions as icons, the main one in words, the ⋮ last. On the
 * second, what there is to know, and the settings at the right. On a phone the actions take a line.
 */
export function PageHead({
  back,
  title,
  state,
  icons,
  main,
  menu,
  facts,
  settings,
  children,
}: {
  /** A `BackLink`. */
  back: ReactNode;
  /** Its name, or an `EditableTitle`. */
  title: ReactNode;
  /** Beside its name: a status, a `ReadOnlyMark`, a `SaveState`. */
  state?: ReactNode;
  /** `IconAction`s. */
  icons?: ReactNode;
  /** The one action in words. */
  main?: ReactNode;
  /** A `MoreMenu`. */
  menu?: ReactNode;
  facts?: ReactNode;
  /** A `SettingsLine`. */
  settings?: ReactNode;
  /** What it has to say: an error, a warning. */
  children?: ReactNode;
}) {
  return (
    <header className="flex w-full min-w-0 flex-col gap-2">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2 sm:items-center">
        <div className="flex min-w-0 flex-1 basis-[calc(100%-3rem)] items-start gap-1 sm:basis-64">
          {back}
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5 gap-y-1">
            {typeof title === 'string' ? (
              <PageTitle className="min-w-0 break-words">{title}</PageTitle>
            ) : (
              title
            )}
            {state}
          </div>
        </div>
        {icons || main ? (
          <div className="order-1 flex basis-full flex-wrap items-center gap-2 sm:order-none sm:basis-auto">
            <span className="mr-auto flex items-center gap-2 sm:mr-0">{icons}</span>
            {main}
          </div>
        ) : null}
        {menu}
      </div>
      {facts || settings ? (
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div className="text-muted-foreground min-w-0 flex-1 basis-64 text-sm">{facts}</div>
          {settings}
        </div>
      ) : null}
      {children}
    </header>
  );
}

/** The way back to where it is listed, an arrow before the title; `label` says where. */
export function BackLink({ label, ...to }: { label: string } & LinkProps) {
  return (
    <span className="-ml-2">
      <ActionLink
        {...to}
        label={label}
        icon={ArrowLeft}
        className="text-muted-foreground border-transparent bg-transparent shadow-none rtl:-scale-x-100"
      />
    </span>
  );
}

/** Someone else's: seen, not changed. */
export function ReadOnlyMark() {
  const { t } = useTranslation('common');
  return (
    <span className="text-muted-foreground inline-flex items-center gap-1 text-xs">
      <Lock className="size-3.5" aria-hidden />
      {t('readOnly')}
    </span>
  );
}

/** The name of something of one's own, changed where it is read. Saved when it is left, or on Enter. */
export function EditableTitle({
  label,
  value,
  maxLength,
  onChange,
  onCommit,
}: {
  label: string;
  value: string;
  maxLength?: number;
  onChange: (value: string) => void;
  onCommit?: () => void;
}) {
  return (
    <Input
      aria-label={label}
      // As wide as the title: what follows it stays beside it.
      className="hover:bg-accent/60 focus-visible:bg-accent/60 -ml-2 h-auto w-auto max-w-full min-w-0 rounded-md border-0 bg-transparent px-2 py-0.5 text-2xl font-bold tracking-tight shadow-none [field-sizing:content] focus-visible:ring-0"
      value={value}
      maxLength={maxLength}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
      }}
      onBlur={onCommit}
    />
  );
}

/** Its description, plain text: one line, the whole of it opens with a click. Saved when it is left. */
export function EditableDescription({
  label,
  placeholder,
  value,
  maxLength,
  onChange,
  onCommit,
}: {
  label: string;
  placeholder: string;
  value: string;
  maxLength?: number;
  onChange: (value: string) => void;
  onCommit: () => void;
}) {
  const [editing, setEditing] = useState(false);
  return editing ? (
    <Textarea
      aria-label={label}
      rows={3}
      autoFocus
      className="text-foreground max-w-(--container-content-sm) text-sm"
      placeholder={placeholder}
      value={value}
      maxLength={maxLength}
      onChange={(e) => onChange(e.target.value)}
      onBlur={() => {
        setEditing(false);
        onCommit();
      }}
    />
  ) : (
    <button
      type="button"
      aria-label={label}
      title={value || undefined}
      className="hover:bg-accent/60 -mx-2 h-8 w-full truncate rounded-md px-2 text-left"
      onClick={() => setEditing(true)}
    >
      {value || <span className="italic">{placeholder}</span>}
    </button>
  );
}
