import { NICKNAME_MAX } from '@quiz-dock/contracts';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { ArrowLeft, Play, UserRound } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { QuizLine } from '@/components/quiz-line';
import { ShowcaseBackdrop } from '@/components/showcase-backdrop';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Spinner } from '@/components/ui/loading';
import { type RunQuiz, saveRun } from '@/lib/solo-run';
import { useGameControllerSolo } from '../api/generated/games/games';
import { useSelectionsControllerGet } from '../api/generated/selections/selections';
import { getAuthMode, isAuthenticated } from '../auth/auth-context';
import { useRole } from '../auth/use-role';
import { loadNickname, saveNickname, startSolo } from '../game/game-client';
import { unlockAudio } from '../game/media/audio-unlock';
import { claimMediaElements } from '../game/media/media-pool';

/**
 * A selection, before it is played alone (SPECIFICATIONS-SOLO §1.2): its quizzes in their order, the
 * nickname when no account names the player, and **Play**, which starts the first one. Offered
 * on the home page, or one of the host's own, offered or not.
 */
export function PlaySelectionPage() {
  const { t } = useTranslation(['auth', 'live', 'dashboard']);
  const { selectionId } = useParams({ from: '/play/selection/$selectionId' });
  const navigate = useNavigate();
  const { isHost } = useRole();
  const listing = useGameControllerSolo({ query: { retry: false } });
  const offered =
    listing.data?.status === 200
      ? listing.data.data.selections.find((s) => s.id === selectionId)
      : undefined;
  const own = useSelectionsControllerGet(selectionId, {
    query: { enabled: isHost && !listing.isLoading && !offered, retry: false },
  });
  const mine = own.data?.status === 200 ? own.data.data : undefined;
  const selection: { name: string; description: string | null; quizzes: RunQuiz[] } | undefined =
    offered ??
    (mine && {
      name: mine.name,
      description: mine.description,
      quizzes: mine.items
        .filter((item) => item.unplayable === null)
        .map(({ quizId, ...quiz }) => ({ ...quiz, id: quizId })),
    });
  const named = isHost || (getAuthMode() === 'oidc' && isAuthenticated());
  const [nickname, setNickname] = useState(loadNickname);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onPlay = async (e: FormEvent) => {
    e.preventDefault();
    if (!selection?.quizzes.length) return;
    // Inside the tap: the only moment a phone lets its media start with sound later.
    claimMediaElements();
    void unlockAudio();
    setError(null);
    setStarting(true);
    try {
      const name = nickname.trim();
      if (!named) saveNickname(name);
      const { pin } = await startSolo(
        selection.quizzes[0].id,
        isHost ? { host: true } : { host: false, nickname: named ? undefined : name },
        selectionId,
      );
      saveRun({ selectionId, name: selection.name, quizzes: selection.quizzes, scores: [], pin });
      await navigate({ to: '/join/$pin', params: { pin } });
    } catch (err) {
      setError(err instanceof Error ? err.message : t('live:player.joinFailed'));
      setStarting(false);
    }
  };

  const loading = listing.isLoading || (isHost && !offered && own.isLoading);
  const questions = selection?.quizzes.reduce((n, quiz) => n + quiz.questionCount, 0) ?? 0;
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
          ) : !selection?.quizzes.length ? (
            <p className="text-muted-foreground text-center">{t('landing.play.selectionGone')}</p>
          ) : (
            <form className="flex flex-col gap-4" onSubmit={(e) => void onPlay(e)}>
              <div className="flex flex-col items-center gap-2 text-center">
                <span className="text-muted-foreground flex items-center gap-1.5 text-sm">
                  <UserRound className="text-primary size-4" aria-hidden />
                  {t('landing.play.kicker')}
                </span>
                <h1 className="text-[1.3em] font-bold">{selection.name}</h1>
                <span className="text-muted-foreground text-sm">
                  {t('landing.solo.quizzes', { count: selection.quizzes.length })} ·{' '}
                  {t('dashboard:questionCount', { count: questions })}
                </span>
                {selection.description ? <p className="text-sm">{selection.description}</p> : null}
              </div>
              <ol className="flex flex-col gap-2">
                {selection.quizzes.map((quiz, i) => (
                  <li key={quiz.id}>
                    <QuizLine quiz={quiz}>
                      <span className="text-muted-foreground px-1 tabular-nums">{i + 1}</span>
                    </QuizLine>
                  </li>
                ))}
              </ol>
              <p className="text-muted-foreground text-center text-sm">{t('landing.solo.intro')}</p>
              {named ? null : (
                <Label>
                  {t('live:player.nickname')}
                  <Input
                    value={nickname}
                    maxLength={NICKNAME_MAX}
                    onChange={(e) => setNickname(e.target.value)}
                    placeholder={t('live:player.nicknamePlaceholder')}
                    required
                  />
                </Label>
              )}
              {error ? <p className="text-destructive text-sm">{error}</p> : null}
              <Button type="submit" size="lg" disabled={starting || (!named && !nickname.trim())}>
                <Play className="size-4 fill-current" />
                {t(starting ? 'landing.play.starting' : 'landing.play.start')}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
