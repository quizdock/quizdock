import type { ParticipantAccess } from '@quiz-dock/contracts';
import { useNavigate } from '@tanstack/react-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { meControllerGetPreferences, meControllerUpdatePreferences } from '../api/generated/me/me';
import { getAuthMode } from '../auth/auth-context';
import { allowsAnonymousParticipants } from '../config';
import { type LaunchTarget, type SessionOptions, createSession, startSolo } from './game-client';
import { LaunchAccessDialog } from './launch-access-dialog';

/**
 * Lance une partie pour un quiz `ready` (ou une sélection) puis route vers la console hôte. La création
 * se fait dans le **handler de clic** (pas un effet de montage) pour éviter le
 * double-déclenchement (StrictMode) → deux PIN orphelins.
 *
 * When the server lets hosts open a game to all (#57), the host first picks how
 * participants get in — fixed for the whole game — in a dialog, unless they asked
 * it to remember their choice (account preferences, changed in the profile): the
 * game then starts at once with it, as it does when open access is not offered.
 * Render `dialog` wherever the hook is used.
 */
export function useLaunchSession() {
  const { t } = useTranslation('live');
  const navigate = useNavigate();
  const [isLaunching, setIsLaunching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<{ target: LaunchTarget; options: SessionOptions } | null>(
    null,
  );

  const start = useCallback(
    async (target: LaunchTarget, options: SessionOptions) => {
      setError(null);
      setIsLaunching(true);
      try {
        const { pin } = await createSession(target, options);
        await navigate({ to: '/session/$pin/console', params: { pin } });
      } catch (e) {
        setError(e instanceof Error ? e.message : t('errors.launchFailed'));
      } finally {
        setIsLaunching(false);
      }
    },
    [navigate, t],
  );

  const launch = useCallback(
    async (target: LaunchTarget, options: SessionOptions = {}) => {
      if (getAuthMode() !== 'oidc' || !allowsAnonymousParticipants()) {
        await start(target, options);
        return;
      }
      setError(null);
      // Unreadable preferences only cost the shortcut: the dialog asks.
      const remembered = await meControllerGetPreferences()
        .then((res) => res.data.participantAccess)
        .catch(() => undefined);
      if (remembered) {
        await start(target, { ...options, participantAccess: remembered });
        return;
      }
      setPending({ target, options });
    },
    [start],
  );

  /**
   * The host plays the quiz alone (SPECIFICATIONS-SOLO): no access to choose, nobody
   * else gets in; straight to the participant's page, the game already started.
   */
  const playAlone = useCallback(
    async (quizId: string) => {
      setError(null);
      setIsLaunching(true);
      try {
        const { pin } = await startSolo(quizId);
        await navigate({ to: '/join/$pin', params: { pin } });
      } catch (e) {
        setError(e instanceof Error ? e.message : t('errors.launchFailed'));
      } finally {
        setIsLaunching(false);
      }
    },
    [navigate, t],
  );

  const onConfirm = (access: ParticipantAccess, remember: boolean) => {
    if (!pending) return;
    setPending(null);
    if (remember) {
      // Used without asking from now on, wherever the host signs in; a failure
      // only means being asked again next time.
      void meControllerUpdatePreferences({ participantAccess: access }).catch(() => undefined);
    }
    void start(pending.target, { ...pending.options, participantAccess: access });
  };

  const dialog = (
    <LaunchAccessDialog
      open={pending !== null}
      onConfirm={onConfirm}
      onCancel={() => setPending(null)}
    />
  );

  return { launch, playAlone, isLaunching, error, dialog };
}
