import { Copy } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';

/** A command to run on the server: selectable, and copied in one press. */
export function CommandLine({ command }: { command: string }) {
  const { t } = useTranslation('admin');
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // No clipboard (plain http): the command stays selectable.
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <code className="bg-background max-w-full overflow-x-auto rounded-sm border px-2 py-1 text-xs select-all">
        {command}
      </code>
      <Button type="button" size="sm" variant="outline" onClick={() => void copy()}>
        <Copy aria-hidden className="size-4" />
        {copied ? t('update.copied') : t('update.copy')}
      </Button>
    </div>
  );
}
