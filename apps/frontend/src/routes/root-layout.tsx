import { Link, Outlet, useLocation, useMatches, useNavigate } from '@tanstack/react-router';
import { useColorModeFor } from '@/lib/color-mode';
import { LogIn } from 'lucide-react';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { AppFooter } from '@/components/app-footer';
import { AppNav } from '@/components/app-nav';
import { BrandLogo } from '@/components/brand-logo';
import { DemoBanner } from '@/components/demo-banner';
import { useAuth } from '../auth/auth-context';
import { useInterfaceLanguage } from '../i18n/interface-language';
import { usePersonalLanguage } from '@/lib/personal-language';
import { LanguageButton } from '@/components/language-switch';
import { NavigationProgress } from '@/components/navigation-progress';
import { APP_NAME, getDemo } from '../config';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useParticipantViewport } from '@/lib/use-participant-viewport';

/** Route id → `titles.*` key in `common`; the document title reads "<page> · <app>". */
const TITLE_KEYS: Record<string, string> = {
  '/login': 'login',
  '/quizzes': 'dashboard',
  '/live': 'live',
  '/profile': 'profile',
  '/templates': 'templates',
  '/community': 'templates',
  '/community/$key': 'template',
  '/templates/$templateId': 'template',
  '/themes': 'themes',
  '/themes/$themeId': 'theme',
  '/quizzes/$quizId': 'editor',
  '/quizzes/$quizId/preview': 'preview',
  '/quizzes/$quizId/reviews': 'feedback',
  '/quizzes/$quizId/history': 'sessions',
  '/history': 'history',
  '/history/$roomId': 'historyRoom',
  '/quizzes/$quizId/history/$sessionId': 'session',
  '/quizzes/$quizId/history/$sessionId/players/$playerResultId': 'player',
  '/session/$pin/console': 'control',
  '/session/$pin/projection': 'screen',
  '/join': 'join',
  '/join/$pin': 'join',
  '/join/$pin/screen': 'screen',
  '/admin/media': 'instanceMedia',
  '/admin': 'admin',
  '/setup': 'setup',
};

/**
 * Pages of the app shell without its footer: the visitors' (whose lists come by batches, a
 * footer under them would keep moving away) and those that fill the window.
 */
const WITHOUT_FOOTER = new Set([
  '/',
  '/login',
  '/auth/callback',
  '/setup',
  '/play/$quizId',
  '/play/selection/$selectionId',
  '/quizzes/$quizId',
  '/themes/$themeId',
  '/session/$pin/console',
]);

export function RootLayout() {
  const { t } = useTranslation(['auth', 'common']);
  const matches = useMatches();
  useEffect(() => {
    const key = [...matches]
      .reverse()
      .map((m) => TITLE_KEYS[m.routeId])
      .find(Boolean);
    document.title = key ? `${t(`common:titles.${key}`)} · ${APP_NAME}` : APP_NAME;
  }, [matches, t]);
  const { user, mode, logout } = useAuth();
  // Light or dark, page by page: a live screen never is dark.
  useColorModeFor(useLocation().pathname);
  const demo = getDemo();
  const navigate = useNavigate();
  // Three shells: the projected screen has no chrome at all; participants (guests on a
  // phone) get the brand only; hosts and editors get the full app navigation.
  const routeId = matches[matches.length - 1]?.routeId ?? '';
  // The console drops the page's side margins short of a spacious screen: the bar follows it.
  const onConsole = routeId === '/session/$pin/console';
  // A participant's copy of the projection (#104) is a projected screen too.
  const shell =
    routeId.startsWith('/session/$pin/projection') || routeId === '/join/$pin/screen'
      ? 'bare'
      : routeId.startsWith('/join')
        ? 'participant'
        : 'app';
  const participantHeight = useParticipantViewport(shell === 'participant');
  // The interface's language (#209): the one this person picked, kept in their account
  // or on the device; the game screens ask for the room's themselves.
  useInterfaceLanguage(usePersonalLanguage().language);

  if (shell === 'bare') {
    return (
      <div className="qd-shell flex min-h-screen flex-col" data-shell="bare">
        <NavigationProgress />
        <Outlet />
      </div>
    );
  }

  return (
    <div
      className={cn(
        'qd-shell flex min-h-screen flex-col',
        // A phone is read outdoors: its hints a step darker (light theme; the dark one keeps its own).
        shell === 'participant' &&
          'h-dvh min-h-0 overflow-hidden not-dark:[--muted-foreground:oklch(0.45_0_0)]',
      )}
      data-shell={shell}
      style={participantHeight === undefined ? undefined : { height: participantHeight }}
    >
      <NavigationProgress />
      {/* La barre traverse l'écran — c'est la limite du cadre — mais son contenu
          suit exactement les marges de `main` : la marque s'aligne sur le titre
          de la page. Le nom s'efface sous `sm` pour laisser la place à la
          navigation sur un téléphone, et revient dès qu'il y a de la place. */}
      <header className={cn('qd-header border-b py-3', shell === 'participant' && 'shrink-0')}>
        <div
          className={
            shell === 'participant'
              ? 'content-phone flex flex-wrap items-center justify-between gap-3 px-4'
              : cn(
                  'content-shell flex items-center justify-between gap-3 px-6 lg:px-10',
                  onConsole && 'max-md:px-3 md:max-[120rem]:px-2',
                )
          }
        >
          {shell === 'participant' ? (
            <span className="flex items-center gap-3">
              <span className="flex items-center gap-2 text-lg font-bold">
                <BrandLogo className="h-7 w-auto rounded-md" />
                <span className="hidden sm:inline">{APP_NAME}</span>
              </span>
              {/* Filled by the player page (the answers / big screen switch) through a portal. */}
              <span id="participant-topbar-start" className="flex items-center" />
            </span>
          ) : (
            <Link
              to="/"
              aria-label={APP_NAME}
              className="flex shrink-0 items-center gap-2 text-lg font-bold"
            >
              <BrandLogo className="h-7 w-auto rounded-md" />
              <span className="hidden sm:inline">{APP_NAME}</span>
            </Link>
          )}
          {/* Filled by the console on a phone (its lobby / quiz / players panes) through a portal. */}
          {shell === 'participant' ? null : (
            <span id="console-topbar" className="flex min-w-0 flex-1 justify-center md:hidden" />
          )}
          {shell === 'participant' ? (
            <span className="flex flex-wrap items-center gap-2">
              <LanguageButton />
              {/* Filled by the player page (avatar, nickname, Leave) through a portal. */}
              <div id="participant-topbar" className="flex items-center gap-2" />
            </span>
          ) : user ? (
            <AppNav
              user={user}
              mode={mode}
              onLogout={() => {
                void Promise.resolve(logout()).then(() => navigate({ to: '/login' }));
              }}
            />
          ) : (
            <span className="flex items-center gap-3">
              <LanguageButton />
              {/* The hosts' way in, on every page; on a phone, the button says it alone. */}
              <Link to="/login" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
                <LogIn className="size-4" aria-hidden />
                <span className="text-muted-foreground max-sm:hidden">{t('landing.hosting')}</span>
                {t('landing.signIn')}
              </Link>
            </span>
          )}
        </div>
      </header>
      {demo ? <DemoBanner user={demo.user} /> : null}
      {/* The whole width, up to a cap for UHD screens (index.css). Pages fill it;
          only the ones that would look lost in it narrow themselves (see `content-*`).
          A participant's page gets the whole viewport under the header: a question's
          background covers it edge to edge, and the page centres its own phone column. */}
      <main
        className={cn(
          'qd-main',
          shell === 'participant'
            ? cn(
                'flex min-h-0 flex-1 flex-col',
                routeId === '/join' ? 'overflow-y-auto overscroll-y-contain' : 'overflow-hidden',
              )
            : 'content-shell flex-1 px-6 py-6 lg:px-10',
          // The home page fills the window.
          routeId === '/' && 'flex flex-col',
        )}
      >
        <Outlet />
      </main>
      {shell === 'app' && user && !WITHOUT_FOOTER.has(routeId) ? <AppFooter /> : null}
    </div>
  );
}
