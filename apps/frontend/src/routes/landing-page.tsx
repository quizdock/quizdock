import { Star } from 'lucide-react';
import { useState } from 'react';
import { ShowcaseBackdrop } from '@/components/showcase-backdrop';
import { useTranslation } from 'react-i18next';
import { APP_NAME, APP_VERSION, appConfig, getDemo, isStandalone } from '../config';
import { docsLink, feedbackLinks, starLink } from '@/lib/feedback';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Link } from '@tanstack/react-router';
import { JoinPin } from '@/components/join-pin';
import { ListedLobbies } from '@/components/listed-lobbies';
import { SoloQuizzes } from '@/components/solo-quizzes';
import { useRole } from '../auth/use-role';
import { SimpleDialog } from '../game/media/sound-button';
import { cn } from '@/lib/utils';
import { Notice } from '@/components/ui/notice';
import { useSetupControllerStatus } from '../api/generated/setup/setup';

/**
 * The home page: joining a lobby comes first, then the lobbies open now, then the quizzes
 * to play alone. A host's way in is in the header; what is only to know, in the footer.
 */
export function LandingPage() {
  const { t } = useTranslation('auth');
  const { isHost } = useRole();

  return (
    <section className="qd-home flex w-full flex-1 flex-col items-center gap-8 text-center">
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
      {/* A host lands here too: their way on, or the way in for one who is not signed in. */}
      {isHost ? (
        <Link to="/quizzes" className="text-link text-sm font-medium">
          {t('landing.continueToQuizzes')} →
        </Link>
      ) : (
        <div className="flex flex-col gap-2">
          <p className="text-muted-foreground text-sm">
            {t('landing.hosting')}{' '}
            <Link to="/login" className="text-link underline">
              {t('landing.signIn')}
            </Link>
          </p>
          <p className="text-muted-foreground text-sm">
            👨‍⚕️ Doctor Account?{' '}
            <Link to="/doctor/login" className="text-link underline font-medium">
              Doctor Portal (Face Verification)
            </Link>
          </p>
        </div>
      )}
      <HomeFooter />
    </section>
  );
}

const FOOTER_LINK = 'text-link underline underline-offset-2';

/** What is only to know, in one line: a demo's limits, the documentation, feedback, the version. */
function HomeFooter() {
  const { t, i18n } = useTranslation('auth');
  const [open, setOpen] = useState<'demo' | 'feedback' | null>(null);
  const demo = getDemo();
  const links = feedbackLinks(appConfig.feedbackUrl, {
    version: APP_VERSION,
    lang: i18n.language,
    userAgent: typeof navigator === 'undefined' ? '' : navigator.userAgent,
  });
  const docs = docsLink(appConfig.feedbackUrl);
  const close = () => setOpen(null);
  return (
    <footer className="text-muted-foreground mt-auto flex w-full flex-wrap items-center justify-center gap-x-5 gap-y-2 border-t pt-4 text-xs">
      {demo ? (
        <button type="button" className={FOOTER_LINK} onClick={() => setOpen('demo')}>
          {t('landing.demoTitle')}
        </button>
      ) : null}
      {docs ? (
        <a href={docs} target="_blank" rel="noopener noreferrer" className={FOOTER_LINK}>
          {t('landing.feedback.docs')}
        </a>
      ) : null}
      {/* One address of the operator's own: straight to it. */}
      {links.length === 1 ? (
        <a href={links[0].href} target="_blank" rel="noopener noreferrer" className={FOOTER_LINK}>
          {t('landing.feedback.other')}
        </a>
      ) : links.length > 1 ? (
        <button type="button" className={FOOTER_LINK} onClick={() => setOpen('feedback')}>
          {t('landing.feedback.label')}
        </button>
      ) : null}
      <span>{t('landing.version', { name: APP_NAME, version: APP_VERSION })}</span>
      {demo && open === 'demo' ? (
        <SimpleDialog open title={t('landing.demoTitle')} onClose={close}>
          <DemoLimits user={demo.user} />
        </SimpleDialog>
      ) : null}
      {open === 'feedback' ? (
        <SimpleDialog open title={t('landing.feedback.label')} onClose={close}>
          <Feedback links={links} />
        </SimpleDialog>
      ) : null}
    </footer>
  );
}

/**
 * An invitation to report a bug, suggest a feature, fix a translation or ask
 * a question — as GitHub forms filled in with the version, browser and
 * language —, and to star QuizDock on GitHub. The operator points it elsewhere,
 * or hides it, with `APP_FEEDBACK_URL`.
 */
function Feedback({ links }: { links: ReturnType<typeof feedbackLinks> }) {
  const { t } = useTranslation('auth');
  const star = starLink(appConfig.feedbackUrl);
  return (
    <div className="text-foreground flex flex-col gap-3 text-left text-sm">
      <p className="text-muted-foreground">{t('landing.feedback.intro')}</p>
      <ul className="flex flex-col gap-2">
        {links.map((link) => (
          <li key={link.kind}>
            <a href={link.href} target="_blank" rel="noopener noreferrer" className={FOOTER_LINK}>
              {t(`landing.feedback.${link.kind}`)}
            </a>
          </li>
        ))}
      </ul>
      {star ? (
        <p className="border-t pt-3">
          {t('landing.feedback.star')}{' '}
          <a
            href={star}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(FOOTER_LINK, 'inline-flex items-center gap-1')}
          >
            <Star aria-hidden className="size-3.5" />
            {t('landing.feedback.starLink')}
          </a>
        </p>
      ) : null}
    </div>
  );
}

/**
 * The project's own site. Hard-coded on purpose and shown **only** on a demo
 * instance: a white-labelled self-hosted instance (`APP_NAME`, `APP_LOGO_URL`)
 * never displays this block, so it never displays this link either.
 */
const PROJECT_URL = 'https://quizdock.github.io';

/**
 * What a public demo instance (`DEMO_MODE`) does **not** do. Someone trying the
 * product has to be able to tell a guard of this instance from a limit of the
 * product — hence the closing line. The banner in the header says it in one
 * sentence; this says it in full, from the footer.
 */
function DemoLimits({ user }: { user: string }) {
  const { t } = useTranslation('auth');
  const limits = [
    t('landing.demoShared', { user }),
    t('landing.demoMedia'),
    t('landing.demoReset'),
    t('landing.demoSamples'),
    // Only when the app knows it is the all-in-one image (QUIZDOCK_FLAVOR).
    ...(isStandalone() ? [t('landing.demoStandalone')] : []),
  ];
  return (
    <div className="text-foreground flex flex-col gap-3 text-left text-sm">
      <p className="text-muted-foreground">{t('landing.demoIntro')}</p>
      <ul className="text-muted-foreground list-disc space-y-1.5 pl-5">
        {limits.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <p className="border-t pt-3">
        {t('landing.demoSelfHost')}{' '}
        <a
          href={PROJECT_URL}
          target="_blank"
          rel="noreferrer"
          className="font-medium underline underline-offset-2"
        >
          {t('landing.demoSelfHostLink')} →
        </a>
      </p>
    </div>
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
