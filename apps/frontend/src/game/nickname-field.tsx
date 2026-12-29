import { NICKNAME_MAX } from '@quiz-dock/contracts';
import { useTranslation } from 'react-i18next';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

/** The nickname a participant picks, to join a lobby as to play alone. */
export function NicknameField({
  value,
  onChange,
  autoFocus = true,
}: {
  value: string;
  onChange: (nickname: string) => void;
  autoFocus?: boolean;
}) {
  const { t } = useTranslation('live');
  return (
    <Label>
      {t('player.nickname')}
      <Input
        autoFocus={autoFocus}
        value={value}
        maxLength={NICKNAME_MAX}
        onChange={(e) => onChange(e.target.value)}
        placeholder={t('player.nicknamePlaceholder')}
        required
      />
      {/* The limit is shown before it is met, never refused after. */}
      <span className="text-muted-foreground self-end text-xs tabular-nums">
        {value.length} / {NICKNAME_MAX}
      </span>
    </Label>
  );
}
