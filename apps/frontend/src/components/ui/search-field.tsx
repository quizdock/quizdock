import { Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

/** The search of a list: its icon, its button to empty it. The label names it, and shows while it is empty. */
export function SearchField({
  label,
  hint,
  value,
  onChange,
  className,
}: {
  label: string;
  /** What it finds, when its label does not say enough. */
  hint?: string;
  value: string;
  onChange: (value: string) => void;
  className?: string;
}) {
  return (
    <label className={cn('relative', className)}>
      <span className="sr-only">{label}</span>
      <Search
        aria-hidden
        className="text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2"
      />
      <Input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={hint ?? label}
        className="pl-8"
      />
    </label>
  );
}
