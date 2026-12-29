import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { useAudienceLanguage } from '../i18n/interface-language';
import { useWakeLock } from '@/lib/use-wake-lock';
import { OpeningCountdown } from '../game/opening-countdown';
import { LiveMotion } from '../game/motion/level';
import { BackdropFade, StepEnter } from '../game/motion/step-transition';
import { type Backdrop, stepKeyOf } from '../game/motion/step';
import { FittedStage } from '../game/slide-stage';
import { NICKNAME_MAX, type PlayerPresence, fillVariables, playsSound } from '@quiz-dock/contracts';
import {
  Ban,
  Check,
  Loader2,
  PartyPopper,
  RotateCcw,
  Trophy,
  ListChecks,
  LogIn,
  LogOut,
  MonitorPlay,
  Share2,
  Shuffle,
  Users,
  Volume2,
  Wifi,
  X,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { APP_NAME } from '../config';
import { ScreenSurface } from './screen-page';
import { type FormEvent, useContext, useEffect, useState } from 'react';
import { VariablesContext } from '@/lib/variables';
import { createPortal } from 'react-dom';
import { Trans, useTranslation } from 'react-i18next';
import { Markdown } from '@/components/markdown';
import { Button, buttonVariants } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { hasGameSounds, useRoomMedia } from '../game/media/use-room-media';
import { Avatar } from '../game/avatar';
import { SoloRunEnd } from '../game/solo-run-end';
import {
  joinSession,
  clearPlayerSession,
  loadAvatarSeed,
  loadNickname,
  loadPlayerSession,
  peekSession,
  type SessionPeek,
  saveAvatarSeed,
  disconnectGame,
  startSolo,
} from '../game/game-client';
import { ResultMark } from '../game/result-mark';
import {
  ConnectionLost,
  AnswerExplanation,
  AnswerRules,
  QuestionMedia,
  QuestionClockBar,
  SlideView,
  TYPE_BASE,
} from '../game/live-components';
import { type SoloRun, runOf, saveRun } from '@/lib/solo-run';
import { cn } from '@/lib/utils';
import { Surface } from '../game/surface';
import { LiveTheme, themeBackdrop } from '../game/theme';
import { RevealEffect } from '../game/reveal-effect';
import { unlockAudio } from '../game/media/audio-unlock';
import { claimMediaElements, mediaElementsClaimed } from '../game/media/media-pool';
import { FollowedWaveform, QuestionMediaStage } from '../game/media/question-media-stage';
import { SlidePlaybackContext } from '../game/media/slide-media';
import { RoomVariables } from '../game/slide-variables';
import { anchorOf, followed } from '../game/media/followed';
import { answerPicture, revealOf } from '../game/media/media-frame';
import { PhoneHint } from '../game/phone-hint';
import { HintMedia, useHintSounding } from '../game/hint-media';
import { RatingPanel } from '../game/rating-panel';
import { setDeviceMuted, useDeviceSound } from '../game/media/audio-mixer';
import { SoundButton } from '../game/media/sound-button';
import { roomLabel } from '../game/room-components';
import { useCountdown, useQuestionClock } from '../game/use-countdown';
import { type GameView, useGameSession } from '../game/use-game-session';
import { getAuthMode, isAuthenticated, rememberAfterLogin } from '../auth/auth-context';
import { useRole } from '../auth/use-role';
import { Spinner } from '@/components/ui/loading';
import { takesSeveral } from '../game/interaction';
import { AnswerControl, PhoneReveal, interactionScreens } from '../interactions/screens';

/**
 * The answer page's pinned bars (the clock, the tiles) over a question's background:
 * the local palette's panel, not the page's white, so what scrolls under them stays
 * hidden without a band across the picture.
 */
const STICKY_ON_BACKDROP =
  'on-backdrop:bg-card on-backdrop:px-[0.75em] on-backdrop:backdrop-blur-md on-backdrop:[text-shadow:none]';

/**
 * Avis de transparence (§2.10, RG-16) : ce que la session enregistre de ce
 * participant. Sans compte (mode local, ou partie en accès libre #57) rien n'est
 * rattaché à un compte : le texte parle du pseudo, faute de quoi il promettrait
 * l'inverse de ce qui se passe.
 */
function trackingNotice(
  t: (key: string) => string,
  view: Pick<GameView, 'personalTracking' | 'fullCapture' | 'participantAccess' | 'keepResults'>,
): string {
  if (!view.keepResults) return t('player.nothingRecordedNotice');
  if (!view.personalTracking) return t('player.noTrackingNotice');
  const account = getAuthMode() === 'oidc' && view.participantAccess === 'account';
  if (view.fullCapture) return t(account ? 'player.captureNotice' : 'player.captureNoticeGuest');
  return t(account ? 'player.trackingNotice' : 'player.trackingNoticeGuest');
}

/**
 * Client participant (mobile, §5). Machine à états pilotée par `useGameSession` :
 * une session locale relance la partie (`player:reconnect`), sinon l'écran de join
 * (pseudo) s'affiche (§6.1). Après le join, on suit l'état serveur (attente →
 * réponse → feedback → podium), grille verrouillée à 1 réponse (RG-06).
 */
export function PlayerPage() {
  const { pin } = useParams({ from: '/join/$pin' });
  const session = useGameSession(pin, 'player');
  // Once in the game, the interface speaks the audience's language (#209).
  useAudienceLanguage(session.view.language, true);
  // The phone stays on between two questions, from the lobby to the end.
  useWakeLock(session.view.status === 'ready' && session.view.state !== 'ENDED');
  return (
    <>
      <ConnectionLost lost={session.view.connectionLost} />
      <RoomVariables view={session.view} pin={pin}>
        <PlayerAnnouncer view={session.view} />
        {/* A hook for override.css, with the game's state (no box: the layout is the page's). */}
        <div className="qd-player contents" data-state={session.view.state ?? 'none'}>
          <PlayerView pin={pin} session={session} />
        </div>
      </RoomVariables>
    </>
  );
}

/**
 * One region a screen reader follows for the whole game, kept on the page (a
 * region that appears with its text is often not read): the new question, the
 * answer taken or waiting, the verdict. The screen changes; this says how.
 */
function PlayerAnnouncer({ view }: { view: ReturnType<typeof useGameSession>['view'] }) {
  const { t } = useTranslation('live');
  const variables = useContext(VariablesContext);
  const question = view.question;
  let said = '';
  if (view.state === 'ANSWERING' && question) {
    said = view.answerPending
      ? t('player.announce.pending')
      : view.answerAccepted
        ? t('player.announce.saved')
        : t('player.announce.question', { prompt: fillVariables(question.prompt, variables) });
  } else if ((view.state === 'REVEAL' || view.state === 'LEADERBOARD') && view.result) {
    const { correct, credit, points } = view.result;
    const verdict = correct ? 'player.correct' : credit ? 'player.partly' : 'player.wrong';
    // As the screen says it: a poll has neither verdict nor points.
    said =
      question && !question.interaction.graded
        ? t('player.pollThanks')
        : `${t(verdict)} ${t('player.points', { points })}`;
  }
  return (
    <p className="sr-only" aria-live="polite" role="status">
      {said}
    </p>
  );
}

/** The participant's side of the session the page follows, in each state of the game. */
function PlayerView({ pin, session }: { pin: string; session: ReturnType<typeof useGameSession> }) {
  const { t } = useTranslation('live');
  const { view, socket, markJoined, markReady, showOnScreen } = session;
  // A solo game leads back where it came from: a host's quizzes, or the home page.
  const { isHost } = useRole();
  const soloHome = isHost ? '/quizzes' : '/';
  const soloOver = !!view.solo && (view.state === 'PODIUM' || view.state === 'ENDED');
  const soloScore = soloOver ? view.podium?.you?.score : undefined;
  useEffect(() => {
    const run = runOf(pin);
    if (run && soloScore !== undefined) saveRun({ ...run, last: soloScore });
  }, [pin, soloScore]);
  const [nickname, setNickname] = useState(() => loadPlayerSession()?.nickname ?? loadNickname());
  const [joining, setJoining] = useState(false);
  // Asked only when the quiz plays sound: a remote player then gets it on their device.
  const [hasSound, setHasSound] = useState(false);
  // Whose room this PIN opens, said on the nickname form (the peek tells before joining).
  const [peek, setPeek] = useState<SessionPeek | null>(null);
  // Their own choice, else the one the host has ticked ahead.
  const [chosenPresence, setPresence] = useState<PlayerPresence | null>(null);
  const wantedPresence = chosenPresence ?? peek?.defaultPresence ?? 'room';
  // This device's own sound (SPECIFICATIONS-MEDIA §9.2): its mute, kept on it.
  const { muted } = useDeviceSound();
  // The big screen on this phone (#104), in place of the answers, and back.
  const [showScreen, setShowScreen] = useState(false);
  useEffect(() => showOnScreen(showScreen), [showOnScreen, showScreen]);
  // "Share the projection": the link once copied (and its QR code) when the phone cannot share.
  const [sharedLink, setSharedLink] = useState<string | null>(null);
  // Leaving on purpose: the seat and the score are gone, so it is confirmed first.
  const [confirmLeave, setConfirmLeave] = useState(false);
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [order, setOrder] = useState<string[]>([]);
  const [freeValue, setFreeValue] = useState('');
  const [submitted, setSubmitted] = useState(false);
  // What was sent, as sent: the reveal shows that, never what is still typed or
  // ticked on the screen (an ordering left as it came, a text never sent).
  const [sent, setSent] = useState<string | string[] | number | null>(null);
  // Graine d'avatar persistée localement (réinjectée d'une partie à l'autre).
  const [avatarSeed, setAvatarSeed] = useState(() => loadAvatarSeed() ?? '');
  // Whether this phone's media elements were claimed in a gesture (at the join when
  // the quiz had sound); read at each render, `claimSound` re-renders after the tap.
  const [, setClaims] = useState(0);
  const soundReady = mediaElementsClaimed();
  const claimSound = () => {
    claimMediaElements();
    void unlockAudio();
    setClaims((n) => n + 1);
  };

  const question = view.question;
  // The 50:50 out: a ticked answer it strikes is ticked no more.
  const struckNow =
    view.fifty?.questionIndex === question?.questionIndex ? view.fifty?.struck : null;
  useEffect(() => {
    if (struckNow) setSelected((prev) => prev.filter((id) => !struckNow.includes(id)));
  }, [struckNow]);
  const isMulti = !!question && takesSeveral(question.interaction);
  const clock = useQuestionClock(view);
  // Délai de lecture (§6/§8) : la fenêtre de réponse n'ouvre qu'à `startedAt`. Avant,
  // une réponse serait rejetée par le serveur (« trop tôt ») sans être comptée — on
  // bloque donc la saisie pendant la lecture pour ne jamais perdre de réponse.
  const runningReadingLeft = useCountdown(question && !view.paused ? question.startedAt : null);
  const readingLeft =
    view.paused && question && view.pausedRemainingMs !== null
      ? Math.max(
          0,
          Math.ceil((view.pausedRemainingMs - (question.endsAt - question.startedAt)) / 1000),
        )
      : runningReadingLeft;
  const reading = readingLeft !== null && readingLeft > 0;
  // Avatar affiché : dans le lobby, la graine choisie localement (aperçu avant
  // enregistrement) ; une fois la partie lancée, **celle que le serveur connaît**
  // (la même que sur le podium, la projection et la console) — un rechargement
  // sans graine locale ou un choix non enregistré ne doivent pas diverger.
  const myId = loadPlayerSession()?.playerId;
  // Where this device follows from: in the room, or remote (it then gets the whole
  // question, its sound when the room's reaches remote devices, the game's sounds).
  const presence = view.players.find((p) => p.playerId === myId)?.presence ?? 'room';
  const remote = presence === 'remote';
  // The game's sounds (#93) on a remote phone, when the room's sound reaches remote
  // devices; on the big screen view (#104), the projection's surface plays them.
  const gameSoundsHere =
    remote && view.gameAudioTarget !== 'projection' && hasGameSounds(view.sounds);
  // What the next question will show or play here is fetched while the room waits,
  // and the host's console hears when this device is ready to play it.
  useRoomMedia(view, pin, socket, { sounds: gameSoundsHere && !showScreen, preload: 'ready' });
  const serverAvatar = view.players.find((p) => p.playerId === myId)?.avatar;
  const inLobby = view.state === null || view.state === 'LOBBY';
  // Graine déjà synchronisée vers le serveur (pour n'émettre que sur changement réel).
  const [syncedSeed, setSyncedSeed] = useState(avatarSeed);
  const joinedRoom = view.status !== 'no-session';
  // The lobby card previews a new draw; everywhere else (the top bar, the podium)
  // shows the avatar the room knows, until the player saves the new one.
  const avatarOf = (seed: string) =>
    (inLobby ? seed || serverAvatar : serverAvatar || seed) || nickname || '?';
  const avatarPreview = avatarOf(avatarSeed);
  const avatarName = avatarOf(syncedSeed);

  /**
   * Randomise l'avatar **localement** uniquement (aperçu) : pas d'émission réseau
   * ici, pour éviter d'inonder le serveur/animateur à chaque clic. Once in the room
   * the draw waits for « Enregistrer » (or « Annuler »); before joining, the join
   * itself carries it.
   */
  const randomizeAvatar = () => {
    const seed = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    setAvatarSeed(seed);
    if (!joinedRoom) {
      setSyncedSeed(seed);
      saveAvatarSeed(seed);
    }
  };

  /** Synchronise l'avatar choisi vers la room (refusé côté serveur après le démarrage). */
  const commitAvatar = () => {
    socket?.emit('player:avatar', { pin, avatar: avatarPreview });
    setSyncedSeed(avatarSeed);
    saveAvatarSeed(avatarSeed);
  };

  /** Back to the avatar the room knows. */
  const cancelAvatar = () => setAvatarSeed(syncedSeed);

  // Nouvelle question → réinitialise la saisie locale.
  useEffect(() => {
    setSelected([]);
    setFreeValue('');
    setSubmitted(false);
    setSent(null);
  }, [view.questionIndex]);
  // Refused as too early (the answers were not open yet): the answer box comes back.
  useEffect(() => {
    if (view.answerRefusal === 'early') setSubmitted(false);
  }, [view.answerRefusal, view.answerAckAt]);
  // L'ordre de départ suit l'arrivée d'une question (remise en ordre) : une nouvelle
  // question, pas un nouvel objet — l'hôte qui ajuste le chrono renvoie la même.
  const questionKey = question ? question.questionIndex : null;
  useEffect(() => {
    setOrder(question?.interaction.choices.map((c) => c.id) ?? []);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset per question only
  }, [questionKey]);

  const needsJoin = view.status === 'no-session';
  useEffect(() => {
    if (!needsJoin) return;
    let cancelled = false;
    // No answer (game over, network): the form stays as it was, the join says why.
    peekSession(pin)
      .then((res) => {
        if (cancelled) return;
        // A game that requires accounts, and no session here: sign in first, then
        // back to this invitation (RG-15). Only reachable when open access is
        // offered — otherwise the route guard already sent them (#57).
        if (res.participantAccess === 'account' && getAuthMode() === 'oidc' && !isAuthenticated()) {
          rememberAfterLogin(window.location.pathname + window.location.search);
          void navigate({ to: '/login' });
          return;
        }
        setHasSound(res.hasSound);
        setPeek(res);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [needsJoin, pin, navigate]);

  const onJoin = async (e: FormEvent) => {
    e.preventDefault();
    // Inside the click: the only moment a phone lets its media start with sound later.
    if (hasSound) {
      claimMediaElements();
      void unlockAudio();
    }
    setError(null);
    setJoining(true);
    try {
      const joined = await joinSession(
        pin,
        nickname.trim(),
        avatarSeed || undefined,
        wantedPresence,
      );
      // Le serveur a pu retenir un autre nom (compte, homonyme) : l'écran suit.
      if (joined.nickname && joined.nickname !== nickname.trim()) setNickname(joined.nickname);
      markJoined();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('player.joinFailed'));
    } finally {
      setJoining(false);
    }
  };

  /** "Ready!" or "Not yet" (#104), shown once the server took it. */
  const sayReady = async (ready: boolean) => {
    if (!socket) return;
    const res = await socket.emitWithAck('player:ready', { pin, ready }).catch(() => null);
    if (res?.ok) markReady(ready);
  };

  /** Shares the projection's copy: the share sheet where there is one, else the link copied and its QR code. */
  const shareProjection = async () => {
    const url = `${window.location.origin}/join/${pin}/screen${remote ? '?sound=1' : ''}`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: t('player.shareProjectionTitle', { appName: APP_NAME }),
          url,
        });
        return;
      }
      await navigator.clipboard?.writeText(url);
    } catch {
      /* cancelled or refused: the QR code below still carries it */
    }
    setSharedLink(url);
  };

  /**
   * A solo game played again: another one, on its own PIN. In a selection (`run`), its next quiz,
   * or its first again, with the scores so far.
   */
  const playAgain = async (quizId: string, run?: Omit<SoloRun, 'pin'>) => {
    setError(null);
    setJoining(true);
    try {
      const { pin: next } = await startSolo(
        quizId,
        isHost ? { host: true } : { host: false, nickname: nickname.trim() || undefined },
        run?.selectionId,
      );
      if (run) saveRun({ ...run, last: undefined, pin: next });
      await navigate({ to: '/join/$pin', params: { pin: next } });
    } catch (err) {
      setError(err instanceof Error ? err.message : t('player.joinFailed'));
      setJoining(false);
    }
  };

  const submit = (answer: string | string[] | number) => {
    setSubmitted(true);
    setSent(answer);
    session.submitAnswer(view.questionIndex, answer);
  };

  // QCM unique / V-F / sondage : le tap soumet ; multi-réponses : le tap (dé)sélectionne,
  // la soumission attend le bouton « Valider » (sinon on perdrait au 1ᵉʳ clic — RG-06).
  const onPick = (optionId: string) => {
    if (isMulti) {
      setSelected((prev) =>
        prev.includes(optionId) ? prev.filter((x) => x !== optionId) : [...prev, optionId],
      );
    } else {
      setSelected([optionId]);
      submit(optionId);
    }
  };

  /** Widget de réponse selon l'interaction de la question (§4/§5.3). */
  const renderAnswerInput = () => {
    if (!question) return <p className="text-muted-foreground">{t('player.waitingQuestion')}</p>;
    // Struck by the 50:50 once it is out: grey and never picked.
    const struckIds =
      view.fifty?.questionIndex === question.questionIndex ? view.fifty.struck : undefined;
    // Its interaction's control: tiles to tap, an order to put right, a value to type.
    return (
      <AnswerControl
        question={question}
        draft={{
          selected,
          setSelected,
          order,
          setOrder,
          typed: freeValue,
          setTyped: setFreeValue,
        }}
        onPick={onPick}
        submit={submit}
        remote={remote}
        struckIds={struckIds}
      />
    );
  };

  // `wide` lets a screen use a laptop's width (the reveal lays out side by side);
  // `center` places the content in the middle of the remaining height.
  // Identity and the way out live in the topbar (same place on every screen), not in the page.
  // The slot exists once the layout is in the DOM (after the first commit), hence the effect.
  const [topbarSlot, setTopbarSlot] = useState<HTMLElement | null>(null);
  const [topbarStart, setTopbarStart] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setTopbarSlot(document.getElementById('participant-topbar'));
    setTopbarStart(document.getElementById('participant-topbar-start'));
  }, []);
  // Whether the current question sounds here. A remote participant gets the whole question
  // (a muted video when the sound is not theirs); in the room, the phone shows the image
  // unless the sound is meant for it too.
  const hears = !!question?.audioTarget && playsSound(question.audioTarget, presence);
  const playsHere = remote || hears;
  // The hint's sound plays where the question's does, and takes over meanwhile.
  const hintSounding = useHintSounding(
    view.hint && question && view.hint.questionIndex === question.questionIndex ? view.hint : null,
    !!view.paused,
  );

  const participantTop =
    topbarSlot && view.status === 'ready' && view.state !== 'ENDED' && !view.kicked
      ? createPortal(
          <>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 px-2"
              onClick={() => setConfirmLeave(true)}
            >
              <LogOut className="size-4" />
              {t('player.leave')}
            </Button>
            {/* This device's sound: when it plays something (the question here, or the game's). */}
            {hears || gameSoundsHere || remote ? <SoundButton onUnmute={claimSound} /> : null}
            <span
              className="hidden max-w-[10rem] truncate text-sm font-medium sm:inline"
              title={nickname}
            >
              {nickname}
            </span>
            <Avatar name={avatarName} size={32} />
            <ConfirmDialog
              open={confirmLeave}
              destructive
              title={t(view.solo ? 'player.solo.leaveTitle' : 'player.leaveConfirmTitle')}
              description={t(
                view.solo ? 'player.solo.leaveDescription' : 'player.leaveConfirmDescription',
              )}
              confirmLabel={t('player.leave')}
              onCancel={() => setConfirmLeave(false)}
              onConfirm={() => {
                setConfirmLeave(false);
                clearPlayerSession();
                disconnectGame();
                // A solo game was the host's: back to their quizzes, not to a PIN form.
                void navigate({ to: view.solo ? soloHome : '/join' });
              }}
            />
          </>,
          topbarSlot,
        )
      : null;

  // The answers or the big screen, next to the logo: a switch, both sides always in sight.
  const screenSwitch =
    topbarStart && view.status === 'ready' && view.state !== 'ENDED' && !view.kicked
      ? createPortal(
          <div
            role="group"
            aria-label={t('player.viewSwitch')}
            className="bg-muted flex items-center rounded-full p-0.5"
          >
            {(
              [
                [false, ListChecks, t('player.showAnswers')],
                [true, MonitorPlay, t('player.showScreen')],
              ] as const
            ).map(([screenSide, Icon, label]) => (
              <button
                key={label}
                type="button"
                aria-pressed={showScreen === screenSide}
                aria-label={label}
                title={label}
                onClick={() => setShowScreen(screenSide)}
                className={cn(
                  'flex h-7 w-9 items-center justify-center rounded-full transition-colors',
                  showScreen === screenSide
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <Icon className="size-4" />
              </button>
            ))}
          </div>,
          topbarStart,
        )
      : null;
  const participantBar = (
    <>
      {participantTop}
      {screenSwitch}
    </>
  );

  // The question's background covers the whole viewport under the header, in every
  // phase of that question; the phone column is centred inside it.
  // The motion layer (UI system §1.8): the step, and the background this page draws it on.
  const stepKey = stepKeyOf(view);
  // The question's own background, else the quiz theme's (docs/themes.md).
  const themed = themeBackdrop(view.theme);
  const phoneBackdrop: Backdrop = view.question?.background
    ? { background: view.question.background, textTone: view.question.textTone ?? 'light' }
    : themed;
  const surface = (children: React.ReactNode) => (
    <LiveTheme theme={view.theme}>
      <LiveMotion on={view.motion}>
        <Surface
          background={
            phoneBackdrop && 'background' in phoneBackdrop ? phoneBackdrop.background : null
          }
          textTone={phoneBackdrop?.textTone}
          textOutline={
            view.question?.background
              ? view.question.textOutline
              : !!themed && 'url' in themed.background
          }
          className={cn('min-h-0 flex-1', TYPE_BASE.phone)}
          contentClassName="min-h-0"
          overlay={
            <>
              <BackdropFade stepKey={stepKey} backdrop={phoneBackdrop} />
              {/* The theme's reveal effect: for the players who found the answer. */}
              {view.state === 'REVEAL' && view.result?.correct ? (
                <RevealEffect playKey={`reveal:${view.questionIndex}`} />
              ) : null}
            </>
          }
        >
          {participantBar}
          <StepEnter
            stepKey={stepKey}
            className="flex min-h-0 flex-1 flex-col px-4 py-[min(1rem,3dvh)]"
          >
            {children}
          </StepEnter>
        </Surface>
      </LiveMotion>
    </LiveTheme>
  );

  const wrap = (children: React.ReactNode, opts: { wide?: boolean; center?: boolean } = {}) =>
    surface(
      <section
        className={cn(
          'mx-auto flex min-h-0 w-full flex-1 flex-col items-center gap-[1.5em] overflow-y-auto overscroll-y-contain py-[1.5em] text-center [&>*]:shrink-0',
          opts.wide ? 'max-w-[24em] md:max-w-[36em]' : 'max-w-[24em]',
        )}
      >
        {opts.center ? (
          <div className="my-auto flex w-full flex-col items-center gap-[1.5em]">{children}</div>
        ) : (
          children
        )}
      </section>,
    );

  // Where this participant stands in the room (#89), once it has played more than one quiz.
  const roomYou = view.standings && view.standings.quizzesPlayed > 1 ? view.standings.you : null;
  const roomLine = roomYou ? (
    <p className="text-muted-foreground">
      {t('player.roomRank', {
        rank: roomYou.rank,
        score: roomYou.score,
      })}
    </p>
  ) : null;

  // A quiz of a selection played alone, over: its score and what comes next — also when the page is
  // read again, its room gone since.
  const run = runOf(pin);
  const runScore = soloOver ? (view.podium?.you?.score ?? run?.last ?? 0) : run?.last;
  if (run && runScore !== undefined) {
    const scores = [...run.scores, runScore];
    return wrap(
      <SoloRunEnd
        run={run}
        score={runScore}
        busy={joining}
        error={error}
        home={isHost ? '/selections' : '/'}
        onNext={() => void playAgain(run.quizzes[scores.length].id, { ...run, scores })}
        onAgain={() => void playAgain(run.quizzes[0].id, { ...run, scores: [] })}
      />,
    );
  }

  // ── Écran « Rejoindre » (pas de session locale valide) ─────────────────────
  if (view.status === 'no-session') {
    return wrap(
      <form
        className="flex w-full flex-1 flex-col gap-4 text-left"
        onSubmit={(e) => void onJoin(e)}
      >
        {/* Who is being joined, before anything is asked (UI system §4). */}
        <div className="flex flex-col items-center gap-0.5 text-center">
          <span className="text-muted-foreground text-sm">{t('player.joining')}</span>
          <h1 className="text-[1.3em] font-bold">
            {roomLabel(t, peek?.roomName ?? view.roomName, peek?.hostName ?? view.hostName)}
          </h1>
          <span className="text-muted-foreground text-sm">
            {t('player.pinLine', { pin })} ·{' '}
            <Link to="/join" className="underline underline-offset-2">
              {t('player.changePin')}
            </Link>
          </span>
        </div>
        <div className="flex flex-col items-center gap-2">
          <Avatar name={avatarPreview} size={88} />
          <Button type="button" variant="outline" size="sm" onClick={randomizeAvatar}>
            <Shuffle className="size-4" />
            {t('player.randomAvatar')}
          </Button>
        </div>
        <Label>
          {t('player.nickname')}
          <Input
            autoFocus
            value={nickname}
            maxLength={NICKNAME_MAX}
            onChange={(e) => setNickname(e.target.value)}
            placeholder={t('player.nicknamePlaceholder')}
            required
          />
          {/* The limit is shown before it is met, never refused after. */}
          <span className="text-muted-foreground self-end text-xs tabular-nums">
            {nickname.length} / {NICKNAME_MAX}
          </span>
        </Label>
        <PresenceChoice value={wantedPresence} onChange={setPresence} />
        {error ? <p className="text-destructive text-sm">{error}</p> : null}
        <Button type="submit" size="lg" className="mt-auto" disabled={joining || !nickname.trim()}>
          <LogIn className="size-4" />
          {joining ? t('player.connecting') : t('player.joinRoom')}
        </Button>
      </form>,
    );
  }

  if (view.status === 'connecting') {
    return wrap(<Spinner label={t('player.connectingToSession')} showLabel />);
  }

  // Exclu par l'hôte : écran terminal (la session locale a été purgée, pas de reprise).
  if (view.kicked) {
    return wrap(
      <>
        <span className="bg-muted flex size-16 items-center justify-center rounded-full">
          <Ban className="text-muted-foreground size-8" aria-hidden />
        </span>
        <p className="text-xl font-semibold">{t('player.kickedTitle')}</p>
        <p className="text-muted-foreground">
          {t('player.kickedDescription', { count: view.kicked.minutes })}
        </p>
        {/* Never a dead end: another room is one tap away. */}
        <Link to="/join" className={cn(buttonVariants({ size: 'lg' }), 'w-full')}>
          {t('player.joinAnother')}
        </Link>
      </>,
    );
  }

  // The big screen on this phone (#104): the projection as it is, from this
  // participant's own session — the sound only where it would play here anyway.
  // Drawn as the 16:9 stage, scaled to the phone like a preview: laid out for a
  // window, a portrait phone would pile its bands up. As large as it fits, either way.
  if (showScreen && view.state && view.state !== 'ENDED') {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="content-phone">{participantBar}</div>
        <div className="flex min-h-0 flex-1 flex-col px-2 py-4">
          <FittedStage className="rounded-lg border">
            <ScreenSurface
              pin={pin}
              view={view}
              socket={socket}
              role="follow"
              sound={remote && !muted}
              embedded
              fit="box"
            />
          </FittedStage>
        </div>
      </div>
    );
  }

  // ── États de jeu ───────────────────────────────────────────────────────────
  // A slide is projected, not read: it takes the whole viewport under the header, content centred.
  if (view.state === 'SLIDE_SHOW' && view.slide) {
    const slide = view.slide;
    const step = { questionIndex: slide.questionIndex, slideIndex: slide.slideIndex };
    // Its media as a question's (#125): a remote participant sees the videos and hears
    // the sound meant for them; a phone in the room plays only a sound meant for everyone.
    const slideHears = !!slide.audioTarget && playsSound(slide.audioTarget, presence);
    return (
      <div
        className={cn(
          'flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-y-contain',
          TYPE_BASE.phone,
        )}
      >
        {participantBar}
        <SlidePlaybackContext.Provider
          value={{
            mode: view.nav?.review ? 'still' : view.paused ? 'pause' : 'play',
            audible: slideHears,
            muted,
            startAt: slide.mediaStartAt ?? null,
            anchor: anchorOf(view, step),
            resumeKey: `${pin}:s${slide.slideIndex}`,
            follow: slideHears ? undefined : followed(view, step),
            catchUp: followed(view, step),
            videos: remote,
          }}
        >
          <SlideView key={slide.slideIndex} slide={slide} />
        </SlidePlaybackContext.Provider>
      </div>
    );
  }
  // Waiting states show that they wait: a spinner and what is awaited.
  if (view.state === 'HOST_DISCONNECTED') {
    return wrap(
      <>
        <Loader2 className="text-primary size-8 animate-spin" aria-hidden />
        <p className="text-xl font-semibold">{t('player.waitingHost')}</p>
        <p className="text-muted-foreground">
          {t('player.hostBack', { host: view.hostName ?? t('player.theHost') })}
        </p>
      </>,
      { center: true },
    );
  }
  if (view.state === 'MEDIA_LOADING') {
    return wrap(
      <>
        <Loader2 className="text-primary size-8 animate-spin" aria-hidden />
        <p className="text-xl font-semibold">{t('player.questionComing')}</p>
      </>,
      { center: true },
    );
  }
  // Fin de partie (podium ou terminée) : on propose de noter le quiz. Les deux états
  // partagent la même structure pour que le panneau d'avis (et le commentaire en
  // cours de saisie) survive à la transition PODIUM → ENDED déclenchée par l'hôte.
  // A solo game's end (SPECIFICATIONS-SOLO): the score alone, nothing to rate or join.
  if (soloOver) {
    const quizId = view.podium?.quizId;
    return wrap(
      <>
        <Trophy className="text-podium-1 size-14" aria-hidden />
        <Avatar name={avatarName} size={72} />
        <h2 className="text-[1.5em] font-bold">{t('player.solo.done')}</h2>
        {view.podium?.you ? (
          <p className="text-lg">
            <Trans
              t={t}
              i18nKey="player.solo.score"
              values={{ score: view.podium.you.score }}
              components={{ b: <span className="font-semibold" /> }}
            />
          </p>
        ) : null}
        {error ? <p className="text-destructive">{error}</p> : null}
        <div className="flex w-full flex-col gap-2">
          {quizId ? (
            <Button
              type="button"
              size="lg"
              disabled={joining}
              onClick={() => void playAgain(quizId)}
            >
              <RotateCcw className="size-4" />
              {t('player.solo.again')}
            </Button>
          ) : null}
          <Link to={soloHome} className={cn(buttonVariants({ variant: 'outline' }), 'w-full')}>
            {t(isHost ? 'player.solo.back' : 'player.solo.home')}
          </Link>
        </div>
      </>,
    );
  }
  if (view.state === 'PODIUM' || view.state === 'ENDED') {
    return wrap(
      <>
        {view.state === 'PODIUM' ? (
          <>
            <Trophy className="text-podium-1 size-14" aria-hidden />
            <Avatar name={avatarName} size={72} />
            <h2 className="text-[1.5em] font-bold">{t('player.podium')}</h2>
            {view.podium?.you ? (
              <p className="text-lg">
                <Trans
                  t={t}
                  i18nKey="player.rankLine"
                  values={{ rank: view.podium.you.rank, score: view.podium.you.score }}
                  components={{ b: <span className="font-semibold" /> }}
                />
              </p>
            ) : null}
            {roomLine}
          </>
        ) : (
          <>
            <PartyPopper className="text-primary size-14" aria-hidden />
            <p className="text-xl font-semibold">{t('player.thanks')}</p>
            <p className="text-muted-foreground">
              {t('player.roomClosed', { room: roomLabel(t, view.roomName, view.hostName) })}
            </p>
          </>
        )}
        {/* Only a quiz they played, keyed by it: a room plays several under one PIN. */}
        {view.rateable?.feedbackEnabled ? (
          <RatingPanel pin={pin} quizId={view.rateable.quizId} socket={socket} />
        ) : null}
        {/* Only once the room is closed: at a podium the participant is still in it (the host
            may open the next quiz), and leaving goes through "Leave", which really leaves. */}
        {view.state === 'ENDED' ? (
          <Link to="/join" className={cn(buttonVariants({ variant: 'outline' }), 'w-full')}>
            {t('player.joinAnother')}
          </Link>
        ) : null}
      </>,
    );
  }

  if (view.state === 'REVEAL' || view.state === 'LEADERBOARD') {
    // A refused answer did not count: nothing of it is shown as the player's.
    const yourAnswer = view.answerAccepted === false ? null : sent;
    const r = view.result;
    // Classement perso : `you` (du leaderboard) est toujours présent au reveal, même
    // si le joueur n'a pas répondu (pas de `result`). On l'affiche systématiquement.
    const you = view.leaderboard?.you;
    // One column, in reading order: verdict, explanation, then the ranking — with
    // even spacing, centred in the remaining height so nothing floats in a blank.
    return wrap(
      <div className="flex w-full flex-col items-center gap-[1.5em]">
        {question && !question.interaction.graded ? (
          // A poll has no right answer: no verdict, no points — just the picture.
          <p className="text-[1.5em] font-semibold">{t('player.pollThanks')}</p>
        ) : r ? (
          <div className="flex flex-col items-center gap-[0.5em]">
            {/* A part of the answer right earned points: neither found nor missed. */}
            {r.correct || !r.credit ? <ResultMark correct={r.correct} /> : null}
            <p
              className={cn(
                'text-[2em] font-bold',
                r.correct ? 'text-success-text' : !r.credit && 'text-destructive',
              )}
            >
              {t(r.correct ? 'player.correct' : r.credit ? 'player.partly' : 'player.wrong')}
            </p>
            <p className="text-[1.25em]">{t('player.points', { points: r.points })}</p>
            {r.hint ? (
              // What the hint took: its share, and the points it cost.
              <p className="text-warning-text text-[1em]">
                {t('hint.penaltyApplied', { penalty: r.hint.penaltyPct, lost: r.hint.lost })}
              </p>
            ) : null}
            {r.fifty ? (
              <p className="text-warning-text text-[1em]">
                {t('fifty.penaltyApplied', { penalty: r.fifty.penaltyPct, lost: r.fifty.lost })}
              </p>
            ) : null}
            {r.closestRank ? (
              <p className="text-muted-foreground text-[1em]">
                {t('player.yourClosest', {
                  rank: r.closestRank,
                  distance: +(r.distance ?? 0).toFixed(2),
                })}
              </p>
            ) : r.credit ? (
              <p className="text-muted-foreground text-[1em]">
                {t('player.yourCredit', { percent: Math.round(r.credit * 100) })}
              </p>
            ) : null}
          </div>
        ) : (
          <p className="text-muted-foreground">{t('player.answersRevealed')}</p>
        )}
        {/* The question's picture, sharp: the question may have closed before it was (everyone
            answered), and the answer is checked against it. A tap opens it. */}
        {question ? (
          <QuestionMedia
            media={answerPicture(question) ?? undefined}
            zoomable
            className="max-h-[25dvh] w-auto"
          />
        ) : null}
        {/* What was asked and what this participant answered, next to the right answer. */}
        {question && view.reveal ? (
          <PhoneReveal question={question} reveal={view.reveal} yourAnswer={yourAnswer} />
        ) : null}
        {view.reveal?.answerExplanation ? <AnswerExplanation reveal={view.reveal} /> : null}
        {you && view.solo ? (
          // Alone: no rank, the score so far.
          <p className="w-full border-t pt-[1em] text-[1.5em]">
            <Trans
              t={t}
              i18nKey="player.solo.score"
              values={{ score: you.score }}
              components={{ b: <span className="font-bold" /> }}
            />
          </p>
        ) : you ? (
          <p className="w-full border-t pt-[1em] text-[1.5em]">
            <Trans
              t={t}
              i18nKey="player.rankLineShort"
              values={{ rank: you.rank, score: you.score }}
              components={{
                b: <span className="font-bold" />,
                muted: <span className="text-muted-foreground" />,
              }}
            />
          </p>
        ) : r && !view.solo ? (
          <p className="text-muted-foreground">{t('player.rank', { rank: r.rank })}</p>
        ) : null}
      </div>,
      { wide: true, center: true },
    );
  }

  if ((view.state === 'ANSWERING' || view.state === 'QUESTION_SHOW') && question) {
    // A refused answer is never shown as saved: too early, the box is back; an
    // earlier answer that counts is the saved one; otherwise it did not count.
    const refusal = view.answerAccepted === false ? view.answerRefusal : null;
    const lost = refusal === 'closed' || refusal === 'late' || refusal === 'unknown';
    const done = !lost && refusal !== 'early' && (submitted || view.answerAccepted === true);
    // Tap tiles (QCM, V-F, poll): pinned to the bottom of the screen. Typed answers
    // and ordering stay in the flow (the keyboard would fight a pin).
    const tiled =
      question.interaction.choices.length > 0 &&
      interactionScreens(question.interaction.kind).pinned;
    // Layout en 3 zones, identique d'une question à l'autre (UX first) : le chrono
    // reste en haut, l'énoncé occupe le centre et **défile** s'il est long, la zone
    // de réponse est ancrée en bas (position constante, jamais repoussée hors écran).
    return surface(
      // Fills the viewport under the header: the chrono on top, the prompt centred in
      // the remaining height, the answer zone at the bottom.
      <section className="mx-auto flex min-h-0 w-full max-w-[24em] flex-1 flex-col gap-[min(0.75em,2dvh)] text-center md:max-w-[36em]">
        {clock ? (
          // Pinned on top while the rest scrolls; above an opened picture too.
          <QuestionClockBar
            clock={clock}
            className={cn(
              'bg-background sticky top-0 z-50 shrink-0 py-[0.5em] text-[1.25em]',
              // On a background, the page's white would be a band across it: the panel instead.
              STICKY_ON_BACKDROP,
              'on-backdrop:rounded-b-[0.75em]',
            )}
          />
        ) : null}
        <div className="flex min-h-[3em] flex-1 flex-col justify-center-safe gap-[0.75em] overflow-y-auto overscroll-y-contain py-[0.5em] [&>*]:shrink-0">
          {/* The prompt first, then the picture: a small one in the room (it is big on the
              projection), a tap to open it over the screen (#92). */}
          <Markdown
            role="heading"
            aria-level={1}
            className="qd-prompt text-[1.5em] font-semibold text-balance"
          >
            {question.prompt}
          </Markdown>
          {playsHere ? (
            <QuestionMediaStage
              key={question.questionIndex}
              media={question.media}
              mode={view.paused ? 'pause' : 'play'}
              reveal={revealOf(question, !!view.paused)}
              audible={hears}
              muted={muted || hintSounding}
              follow={hears ? undefined : followed(view, { questionIndex: question.questionIndex })}
              catchUp={followed(view, { questionIndex: question.questionIndex })}
              startAt={question.mediaStartAt ?? null}
              zoomable
              boxClassName="w-full max-h-[30dvh]"
              resumeKey={`${pin}:${question.questionIndex}`}
              anchor={anchorOf(view, { questionIndex: question.questionIndex })}
            />
          ) : (
            <>
              <QuestionMedia
                media={question.media}
                zoomable
                reveal={revealOf(question, !!view.paused)}
                className="max-h-[18dvh] w-auto"
              />
              {/* In the room the sound plays on the projection; its playhead shows here only
                  when the sound is the question (listen first), not a background (#92). */}
              {question.media?.audio && question.listenFirst ? (
                <FollowedWaveform
                  audio={question.media.audio}
                  follow={followed(view, { questionIndex: question.questionIndex })}
                />
              ) : null}
            </>
          )}
        </div>
        <div
          className={cn(
            'flex min-h-0 w-full flex-col items-center gap-[0.75em] overflow-y-auto overscroll-y-contain pb-[max(0.5em,env(safe-area-inset-bottom))] [&>*]:shrink-0',
            tiled &&
              'bg-background sticky bottom-0 pt-[0.5em] pb-[max(0.5em,env(safe-area-inset-bottom))]',
            tiled && STICKY_ON_BACKDROP,
            tiled && 'on-backdrop:rounded-t-[0.75em]',
          )}
        >
          {/* The hint, attached on top of the tiles: it unfolds upwards, over the question. */}
          {view.hint?.questionIndex === question.questionIndex ? (
            <PhoneHint
              key={question.questionIndex}
              text={view.hint?.questionIndex === question.questionIndex ? view.hint.text : ''}
              image={
                view.hint?.questionIndex === question.questionIndex ? view.hint.image : undefined
              }
              media={
                playsHere && view.hint?.questionIndex === question.questionIndex ? (
                  <HintMedia
                    hint={view.hint}
                    mode={view.paused ? 'pause' : 'play'}
                    audible={hears}
                    muted={muted}
                    boxClassName="w-full max-h-[25dvh]"
                  />
                ) : null
              }
            />
          ) : null}
          <AnswerRules question={question} />
          {reading ? (
            <OpeningCountdown
              remaining={readingLeft}
              label={question.listenFirst ? t('player.listenFirst') : t('player.readQuestion')}
              paused={view.paused}
            />
          ) : lost ? (
            <p role="alert" className="text-destructive text-[1.1em] font-semibold">
              {t(`player.answerRefused.${refusal}`)}
            </p>
          ) : done && view.answerPending ? (
            <p role="status" className="text-[1.1em] font-semibold">
              {t('player.answerPending')}
            </p>
          ) : done ? (
            <p className="text-[1.25em] font-semibold">{t('player.answerSaved')}</p>
          ) : (
            <>
              {refusal === 'early' ? (
                <p role="alert" className="text-muted-foreground">
                  {t('player.answerRefused.early')}
                </p>
              ) : null}
              {renderAnswerInput()}
            </>
          )}
        </div>
      </section>,
    );
  }

  if (view.state === 'ANSWERING' || view.state === 'QUESTION_SHOW') {
    return wrap(<p className="text-muted-foreground">{t('player.waitingQuestion')}</p>);
  }

  // ── LOBBY / attente ──────────────────────────────────────────────────────────
  // Who I am first, then what the room waits for; « I'm ready » is the one action, at the
  // bottom within the thumb's reach; the rest (sound, the projection elsewhere) is secondary.
  const players = view.lobbyCount?.total ?? view.players.length;
  return wrap(
    <>
      <div className="flex flex-col items-center gap-1.5">
        <Avatar name={avatarPreview} size={80} />
        {nickname ? <p className="text-[1.3em] font-bold">{nickname}</p> : null}
        <p className="text-muted-foreground text-sm">
          {t('player.inRoom', { room: roomLabel(t, view.roomName, view.hostName) })}
        </p>
        {/* Avatar modifiable tant que la partie n'a pas démarré : on randomise en local
            puis on synchronise explicitement (évite d'inonder le serveur à chaque clic). */}
        <div className="flex flex-wrap items-center justify-center gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={randomizeAvatar}>
            <Shuffle className="size-4" />
            {t('player.randomAvatar')}
          </Button>
          {avatarSeed !== syncedSeed ? (
            <>
              <Button
                type="button"
                size="icon"
                onClick={commitAvatar}
                aria-label={t('player.saveAvatar')}
                title={t('player.saveAvatar')}
              >
                <Check className="size-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={cancelAvatar}
                aria-label={t('player.cancelAvatar')}
                title={t('player.cancelAvatar')}
              >
                <X className="size-4" />
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {/* What the wait is about: the quiz to come and the room filling up. */}
      <div className="bg-muted flex w-full flex-col items-center gap-1 rounded-lg px-3 py-2.5 text-sm">
        {view.youReady ? (
          <p className="text-success-text flex items-center gap-1.5 font-semibold">
            <Check className="size-4" />
            {t('player.readyDone')}
          </p>
        ) : null}
        {view.quizTitle ? (
          <p className="font-medium">{t('player.upNext', { title: view.quizTitle })}</p>
        ) : (
          <p>{view.standings ? t('player.waitingNextQuiz') : t('player.waitingHost')}</p>
        )}
        <p className="text-muted-foreground flex items-center gap-1.5">
          <Users className="size-4" />
          {t('player.lobbyPlayers', { count: players })}
          {view.lobbyCount && view.quizTitle ? (
            <span>· {t('player.lobbyReady', view.lobbyCount)}</span>
          ) : null}
        </p>
        {/* Between two quizzes of a room (#89): where they stand. */}
        {view.standings?.you ? (
          <p className="text-muted-foreground">
            {t('player.roomRank', {
              rank: view.standings.you.rank,
              score: view.standings.you.score,
            })}
          </p>
        ) : null}
      </div>

      <div className="flex w-full flex-wrap items-start justify-center gap-2">
        {/* The next quiz plays sound and this device never enabled it (it joined a
            silent one): the tap is the only way a phone lets it play later. */}
        {(view.quizHasSound || gameSoundsHere) && !soundReady && !muted ? (
          <>
            <Button type="button" variant="outline" size="sm" onClick={claimSound}>
              <Volume2 className="size-4" />
              {t('player.enableSound')}
            </Button>
            {/* The tap still readies the phone; its sound stays off until the sound button. */}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                claimSound();
                setDeviceMuted(true);
              }}
            >
              {t('media.withoutSound')}
            </Button>
          </>
        ) : null}
        {/* The whole question, big, on a tablet or a computer (#104). The link
            carries the PIN, never this participant's seat. */}
        <Button
          type="button"
          variant="outline"
          size="sm"
          title={t('player.shareProjectionHint')}
          onClick={() => void shareProjection()}
        >
          <Share2 className="size-4" />
          {t('player.shareProjection')}
        </Button>
      </div>
      {sharedLink ? (
        <div className="flex flex-col items-center gap-1">
          <div className="rounded-md bg-white p-2">
            <QRCodeSVG value={sharedLink} size={120} aria-label={t('player.shareProjection')} />
          </div>
          <p className="text-muted-foreground text-xs">{t('player.projectionLinkCopied')}</p>
        </div>
      ) : null}

      {/* "Ready!" (#104): the host sees one count and still starts when they choose.
          Ready for a quiz only: none asked while the host has not picked the next. */}
      <div className="mt-auto flex w-full flex-col items-center gap-2">
        {!view.quizTitle ? null : view.youReady ? (
          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={() => void sayReady(false)}
          >
            {t('player.notYet')}
          </Button>
        ) : (
          // Breathes until pressed: the one thing the room waits for from this phone.
          <Button
            type="button"
            size="lg"
            variant="main-action"
            className="qd-breathe w-full transition-transform active:scale-95"
            onClick={() => void sayReady(true)}
          >
            {t('player.ready')}
          </Button>
        )}
        <p className="text-muted-foreground text-xs">{trackingNotice(t, view)}</p>
      </div>
      {/* The host moved on while they were rating the quiz just played: it stays open. */}
      {view.rateable?.feedbackEnabled ? (
        <RatingPanel pin={pin} quizId={view.rateable.quizId} socket={socket} hideWhenDone />
      ) : null}
    </>,
  );
}

/** "In the room" or "remote": whether this device will get the question's video and sound. */
function PresenceChoice({
  value,
  onChange,
}: {
  value: PlayerPresence;
  onChange: (presence: PlayerPresence) => void;
}) {
  const { t } = useTranslation('live');
  const choices = [
    {
      id: 'room',
      icon: Users,
      label: t('player.presenceRoom'),
      hint: t('player.presenceRoomHint'),
    },
    {
      id: 'remote',
      icon: Wifi,
      label: t('player.presenceRemote'),
      hint: t('player.presenceRemoteHint'),
    },
  ] as const;
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-medium">{t('player.presenceLegend')}</legend>
      {choices.map(({ id, icon: Icon, label, hint }) => (
        <label
          key={id}
          className={cn(
            'flex cursor-pointer items-start gap-3 rounded-md border p-3 transition-colors',
            value === id ? 'border-primary bg-primary/5' : 'hover:bg-accent',
          )}
        >
          <input
            type="radio"
            name="presence"
            value={id}
            checked={value === id}
            onChange={() => onChange(id)}
            className="accent-primary mt-1"
          />
          <Icon className="text-muted-foreground mt-0.5 size-4 shrink-0" aria-hidden />
          <span className="flex flex-col">
            <span className="text-sm font-medium">{label}</span>
            <span className="text-muted-foreground text-xs">{hint}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}
