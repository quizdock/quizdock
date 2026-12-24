import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { useSessionState } from '@/lib/use-session-state';

const isBoolean = (v: unknown): v is boolean => typeof v === 'boolean';

/** What a public demo says above every page, until closed: for the tab's visit only. */
export function DemoBanner({ user }: { user: string }) {
  const { t } = useTranslation('common');
  const [closed, setClosed] = useSessionState('quizdock.demoBannerClosed', false, isBoolean);
  if (closed) return null;
  return (
    <div
      role="note"
      className="bg-warning/15 text-warning-text flex items-center gap-2 border-b py-0.5 pr-2 pl-4 text-xs"
    >
      <p className="flex-1 py-1 text-center">{t('demo.banner', { user })}</p>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-7 shrink-0"
        aria-label={t('close')}
        onClick={() => setClosed(true)}
      >
        <X className="size-4" />
      </Button>
    </div>
  );
}
