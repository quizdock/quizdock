import { SOLO_ICON } from '@/lib/solo-icon';
import { useTranslation } from 'react-i18next';
import { ActionButton, ActionLink } from '@/components/list-actions';
import type { QuizDto, SelectionDto } from '../api/generated/model';
import { useRole } from '../auth/use-role';

/**
 * Playing a quiz alone, beside presenting it: in a list as on its page. A host may play alone
 * whatever they may present (SPECIFICATIONS-SOLO); nothing for a quiz that cannot be.
 */
export function SoloButton({
  quiz,
  busy,
  onPlay,
}: {
  quiz: Pick<QuizDto, 'id' | 'status' | 'questionCount' | 'editable' | 'shared'>;
  busy: boolean;
  onPlay: (quizId: string) => void;
}) {
  const { t } = useTranslation('dashboard');
  const { isHost } = useRole();
  const theirs = quiz.editable === false;
  if (!isHost || quiz.status !== 'ready' || quiz.questionCount === 0 || (theirs && !quiz.shared))
    return null;
  return (
    <ActionButton
      label={t('playAlone')}
      icon={SOLO_ICON}
      disabled={busy}
      onClick={() => onPlay(quiz.id)}
    />
  );
}

/** The same for a selection: to its own page, its quizzes played one after the other. */
export function SelectionSoloLink({
  selection,
}: {
  selection: Pick<SelectionDto, 'id' | 'playableCount'>;
}) {
  const { t } = useTranslation('dashboard');
  const { isHost } = useRole();
  if (!isHost || selection.playableCount === 0) return null;
  return (
    <ActionLink
      label={t('playAlone')}
      icon={SOLO_ICON}
      to="/play/selection/$selectionId"
      params={{ selectionId: selection.id }}
    />
  );
}
