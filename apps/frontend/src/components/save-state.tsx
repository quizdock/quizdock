import { Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export type SaveStatus = 'idle' | 'saving' | 'saved';

/** Beside the title of a page that saves by itself: saving, then saved. Nothing before a first change. */
export function SaveState({ state }: { state: SaveStatus }) {
  const { t } = useTranslation('editor');
  if (state === 'idle') return null;
  return (
    <span className="text-muted-foreground flex shrink-0 items-center gap-1 text-xs" role="status">
      {state === 'saving' ? (
        t('settings.saving')
      ) : (
        <>
          <Check className="text-success-text size-3.5" aria-hidden />
          {t('settings.saved')}
        </>
      )}
    </span>
  );
}
