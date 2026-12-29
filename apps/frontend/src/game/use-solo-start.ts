import { useNavigate } from '@tanstack/react-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type SoloRun, saveRun } from '@/lib/solo-run';
import { useRole } from '../auth/use-role';
import { startSolo } from './game-client';

/**
 * Starts a solo game (SPECIFICATIONS-SOLO) and goes to its page, wherever it is started from: the
 * home page, a quiz's menu, the end of the one before. A host plays as themselves; anyone else
 * under `nickname`, or their account's name without one. In a selection, `run` is what the device
 * keeps of it.
 */
export function useSoloStart() {
  const { t } = useTranslation('live');
  const navigate = useNavigate();
  const { isHost } = useRole();
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const start = useCallback(
    async (
      quizId: string,
      { nickname, run }: { nickname?: string; run?: Omit<SoloRun, 'pin' | 'last'> } = {},
    ) => {
      setError(null);
      setStarting(true);
      try {
        const { pin } = await startSolo(
          quizId,
          isHost ? { host: true } : { host: false, nickname: nickname?.trim() || undefined },
          run?.selectionId,
        );
        if (run) saveRun({ ...run, last: undefined, pin });
        await navigate({ to: '/join/$pin', params: { pin } });
      } catch (e) {
        setError(e instanceof Error ? e.message : t('player.joinFailed'));
      } finally {
        setStarting(false);
      }
    },
    [isHost, navigate, t],
  );
  return { start, starting, error };
}
