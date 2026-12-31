import { type EdgeFocus, MEDIA_FOCI, type MediaFocus } from '@quiz-dock/contracts';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';

/**
 * Where a picture that fills its frame is cropped around, among nine places set as they
 * are in the picture: a step's background, a theme's, or a picture of its own. The centre,
 * the default, is no setting.
 */
export function FocusPicker({
  value = 'center',
  onChange,
}: {
  value?: MediaFocus;
  onChange: (focus: MediaFocus | undefined) => void;
}) {
  const { t } = useTranslation(['editor', 'common']);
  const label = t('timeline.picture.focus');
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">{label}</span>
      <div
        role="group"
        aria-label={label}
        className="bg-muted grid w-fit grid-cols-3 gap-1 rounded-md p-1"
      >
        {MEDIA_FOCI.map((focus) => {
          // A corner is its two edges, side by side: two labels, no text of its own.
          const name = (focus.split(' ') as EdgeFocus[])
            .map((place) => t(`common:place.${place}`))
            .join(' · ');
          const chosen = focus === value;
          return (
            <button
              key={focus}
              type="button"
              aria-pressed={chosen}
              aria-label={name}
              title={name}
              onClick={() => onChange(focus === 'center' ? undefined : focus)}
              className={cn(
                'group grid h-8 w-11 place-items-center rounded',
                chosen ? 'bg-background shadow-sm' : 'hover:bg-background/60',
              )}
            >
              <span
                aria-hidden
                className={cn(
                  'rounded-full',
                  chosen
                    ? 'bg-primary size-3'
                    : 'bg-muted-foreground/50 group-hover:bg-foreground size-1.5',
                )}
              />
            </button>
          );
        })}
      </div>
    </div>
  );
}
