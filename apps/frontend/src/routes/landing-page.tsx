import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { JoinPin } from '@/components/join-pin';
import { ListedLobbies } from '@/components/listed-lobbies';
import { ShowcaseBackdrop } from '@/components/showcase-backdrop';
import { SoloQuizzes } from '@/components/solo-quizzes';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Notice } from '@/components/ui/notice';
import { useRole } from '../auth/use-role';
import { useSetupControllerStatus } from '../api/generated/setup/setup';

/**
 * The home page: joining a lobby comes first, then the lobbies open now, then the quizzes
 * to play alone. A host's way in is in the header; nothing stands under the lists.
 */
export function LandingPage() {
  const { t } = useTranslation('auth');
  const { isHost } = useRole();

  return (
    <section className="qd-home home-page flex w-full flex-1 flex-col items-center gap-8 text-center">
      <ShowcaseBackdrop />
      <SetupInvite />
      {/* A signed-in host lands here too: their way on, before anything to scroll past. */}
      {isHost ? (
        <Link to="/quizzes" className="text-link text-sm font-medium">
          {t('landing.continueToQuizzes')} →
        </Link>
      ) : null}
      <Card className="content-sm">
        <CardHeader>
          <h1 className="text-lg leading-none font-semibold">{t('landing.joinTitle')}</h1>
        </CardHeader>
        <CardContent>
          <JoinPin />
        </CardContent>
      </Card>
      <ListedLobbies />
      <SoloQuizzes />
    </section>
  );
}

/** A fresh instance: the way to its setup wizard (§3.8). */
function SetupInvite() {
  const { t } = useTranslation('admin');
  const { data } = useSetupControllerStatus({ query: { retry: false, staleTime: 60_000 } });
  if (!data?.data.open) return null;
  return (
    <Notice tone="info" className="content-sm text-left">
      {t('setup.invite')}{' '}
      <Link to="/setup" className="font-medium underline">
        {t('setup.inviteLink')}
      </Link>
    </Notice>
  );
}
