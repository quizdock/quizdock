import { NICKNAME_MAX } from '@quiz-dock/contracts';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { ArrowLeft, Play, UserRound } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useGameControllerSolo } from '../api/generated/games/games';
import { getAuthMode, isAuthenticated } from '../auth/auth-context';
import { useRole } from '../auth/use-role';
import { SoloCover, soloFacts } from '@/components/solo-quizzes';
import { ShowcaseBackdrop } from '@/components/showcase-backdrop';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Spinner } from '@/components/ui/loading';
import { loadNickname, saveNickname, startSolo } from '../game/game-client';
import { unlockAudio } from '../game/media/audio-unlock';
import { claimMediaElements } from '../game/media/media-pool';

/**
 * A quiz offered on the home page, before it is played alone (SPECIFICATIONS-SOLO):
 * what it is, the nickname when no account names the player, and **Play**. The tap
 * starts the game, and lets the device play its sound later; the game then runs on
 * the participant's page, `/join/$pin`.
 */
export function PlayAlonePage() {
  const { t } = useTranslation(['auth', 'live', 'dashboard']);
  const { quizId } = useParams({ from: '/play/$quizId' });
  const navigate = useNavigate();
  const { isHost } = useRole();
  const { data, isLoading } = useGameControllerSolo({ query: { retry: false } });
  const quiz = data?.status === 200 ? data.data.quizzes.find((q) => q.id === quizId) : undefined;
  // An account names whoever has one; anyone else picks a nickname, as to join a lobby.
  const named = isHost || (getAuthMode() === 'oidc' && isAuthenticated());
  const [nickname, setNickname] = useState(loadNickname);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onPlay = async (e: FormEvent) => {
    e.preventDefault();
    // Inside the tap: the only moment a phone lets its media start with sound later.
    claimMediaElements();
    void unlockAudio();
    setError(null);
    setStarting(true);
    try {
      const name = nickname.trim();
      if (!named) saveNickname(name);
      const { pin } = await startSolo(
        quizId,
        isHost ? { host: true } : { host: false, nickname: named ? undefined : name },
      );
      await navigate({ to: '/join/$pin', params: { pin } });
    } catch (err) {
      setError(err instanceof Error ? err.message : t('live:player.joinFailed'));
      setStarting(false);
    }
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
          {isLoading ? (
            <Spinner />
          ) : !quiz ? (
            <p className="text-muted-foreground text-center">{t('landing.play.gone')}</p>
          ) : (
            <form className="flex flex-col gap-4" onSubmit={(e) => void onPlay(e)}>
              <div className="flex flex-col items-center gap-2 text-center">
                <span className="text-muted-foreground flex items-center gap-1.5 text-sm">
                  <UserRound className="text-primary size-4" aria-hidden />
                  {t('landing.play.kicker')}
                </span>
                <SoloCover
                  language={quiz.language}
                  coverMediaId={quiz.coverMediaId}
                  className="aspect-video w-full rounded-md"
                />
                <h1 className="text-[1.3em] font-bold">{quiz.title}</h1>
                <span className="text-muted-foreground text-sm">{soloFacts(t, quiz)}</span>
                {quiz.description ? <p className="text-sm">{quiz.description}</p> : null}
                <p className="text-muted-foreground text-sm">{t('landing.solo.intro')}</p>
              </div>
              {named ? null : (
                <Label>
                  {t('live:player.nickname')}
                  <Input
                    autoFocus
                    value={nickname}
                    maxLength={NICKNAME_MAX}
                    onChange={(e) => setNickname(e.target.value)}
                    placeholder={t('live:player.nicknamePlaceholder')}
                    required
                  />
                  <span className="text-muted-foreground self-end text-xs tabular-nums">
                    {nickname.length} / {NICKNAME_MAX}
                  </span>
                </Label>
              )}
              {error ? <p className="text-destructive text-sm">{error}</p> : null}
              <Button type="submit" size="lg" disabled={starting || (!named && !nickname.trim())}>
                <Play className="size-4 fill-current" />
                {starting ? t('landing.play.starting') : t('landing.play.start')}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
