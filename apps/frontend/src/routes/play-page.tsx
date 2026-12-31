import { SOLO_ICON } from '@/lib/solo-icon';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, Play } from 'lucide-react';
import { type FormEvent, type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ShowcaseBackdrop } from '@/components/showcase-backdrop';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Spinner } from '@/components/ui/loading';
import type { SoloRun } from '@/lib/solo-run';
import { getAuthMode, isAuthenticated } from '../auth/auth-context';
import { useRole } from '../auth/use-role';
import { loadNickname, saveNickname } from '../game/game-client';
import { claimDeviceSound } from '../game/media/claim-sound';
import { NicknameField } from '../game/nickname-field';
import { useSoloStart } from '../game/use-solo-start';

/** What a tap on *Play* starts: a quiz, by itself or the first of a selection's `run`. */
export interface PlayStart {
  quizId: string;
  run?: Omit<SoloRun, 'pin' | 'last'>;
}

/**
 * Before a quiz or a selection is played alone (SPECIFICATIONS-SOLO): what it is (`children`), the
 * nickname when no account names the player, and **Play**. The tap starts the game, and lets the
 * device play its sound later; the game then runs on the participant's page, `/join/$pin`.
 */
export function PlayPage({
  loading,
  start,
  gone,
  children,
}: {
  loading: boolean;
  /** Null when it is not offered any more, which `gone` says. */
  start: PlayStart | null;
  gone: string;
  children: ReactNode;
}) {
  const { t } = useTranslation('auth');
  const { isHost } = useRole();
  const solo = useSoloStart();
  // An account names whoever has one; anyone else picks a nickname, as to join a lobby.
  const named = isHost || (getAuthMode() === 'oidc' && isAuthenticated());
  const [nickname, setNickname] = useState(loadNickname);

  const onPlay = (e: FormEvent) => {
    e.preventDefault();
    if (!start) return;
    claimDeviceSound();
    if (!named) saveNickname(nickname.trim());
    void solo.start(start.quizId, { nickname: named ? undefined : nickname, run: start.run });
  };
  return (
    <section className="content-phone flex flex-col items-center gap-6 px-4 py-12">
      <ShowcaseBackdrop />
      <Link
        to="/"
        className="text-link content-sm flex w-full items-center gap-1 text-sm font-medium"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {t('landing.play.back')}
      </Link>
      <Card className="content-sm w-full">
        <CardContent className="flex flex-col gap-4 pt-6">
          {loading ? (
            <Spinner />
          ) : !start ? (
            <p className="text-muted-foreground text-center">{gone}</p>
          ) : (
            <form className="flex flex-col gap-4" onSubmit={onPlay}>
              <div className="flex flex-col items-center gap-2 text-center">
                <span className="text-muted-foreground flex items-center gap-1.5 text-sm">
                  <SOLO_ICON className="text-primary size-4" aria-hidden />
                  {t('landing.play.kicker')}
                </span>
                {children}
                <p className="text-muted-foreground text-sm">{t('landing.solo.intro')}</p>
              </div>
              {named ? null : (
                // Under a list of quizzes, the keyboard would hide what one came to see.
                <NicknameField value={nickname} onChange={setNickname} autoFocus={!start.run} />
              )}
              {solo.error ? <p className="text-destructive text-sm">{solo.error}</p> : null}
              <Button
                type="submit"
                size="lg"
                disabled={solo.starting || (!named && !nickname.trim())}
              >
                <Play className="size-4 fill-current" />
                {solo.starting ? t('landing.play.starting') : t('landing.play.start')}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
