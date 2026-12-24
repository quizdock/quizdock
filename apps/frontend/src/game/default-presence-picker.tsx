import type { PlayerPresence } from '@quiz-dock/contracts';
import { CircleHelp, Users } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/segmented';

/**
 * Where the lobby's participants play, on site or remote: the choice their join form
 * has ticked ahead, in its own words. Under the invitation, to be set before it is shared.
 */
export function DefaultPresencePicker({
  value,
  onChange,
}: {
  value: PlayerPresence;
  onChange: (presence: PlayerPresence) => void;
}) {
  const { t } = useTranslation('live');
  const [showHelp, setHelp] = useState(false);
  return (
    <div className="flex flex-col gap-2 text-[1em]">
      <div className="flex flex-wrap items-center gap-2">
        <Users className="text-muted-foreground size-4" aria-hidden />
        <span className="text-muted-foreground">{t('control.defaultPresence')}</span>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-7"
          aria-label={t('control.defaultPresenceHelpToggle')}
          aria-expanded={showHelp}
          onClick={() => setHelp(!showHelp)}
        >
          <CircleHelp className="size-4" />
        </Button>
        <Segmented
          label={t('control.defaultPresence')}
          value={value}
          onChange={onChange}
          options={[
            { value: 'room', label: t('player.presenceRoom') },
            { value: 'remote', label: t('player.presenceRemote') },
          ]}
        />
      </div>
      {showHelp ? (
        <p className="text-muted-foreground max-w-md text-sm">{t('control.defaultPresenceHelp')}</p>
      ) : null}
    </div>
  );
}
