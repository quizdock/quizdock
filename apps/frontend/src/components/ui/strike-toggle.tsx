import { Circle, X } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Whether the 50:50 strikes an answer, as a pill read at a glance, as the right answer's:
 * crossed out in the hint's colour, or an empty circle. `disabled` with its reason when
 * it may not be struck (the last wrong answer stays).
 */
export function StrikeToggle({
  checked,
  label,
  disabled,
  reason,
  onChange,
}: {
  checked: boolean;
  label: string;
  disabled?: boolean;
  /** Why it cannot be struck, said in place of its label. */
  reason?: string;
  onChange: (checked: boolean) => void;
}) {
  const Icon = checked ? X : Circle;
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      disabled={disabled}
      title={disabled ? reason : undefined}
      onClick={() => onChange(!checked)}
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors',
        'focus-visible:ring-ring/50 outline-none focus-visible:ring-[3px]',
        'disabled:cursor-not-allowed disabled:opacity-50',
        checked
          ? 'border-warning bg-warning/15 text-foreground font-semibold'
          : 'border-input text-muted-foreground enabled:hover:text-foreground',
      )}
    >
      <Icon className={cn('size-3.5', checked && 'text-warning-text')} aria-hidden />
      {disabled && reason ? reason : label}
    </button>
  );
}
