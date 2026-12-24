import { GameSoundsControls } from '../game/game-sounds-panel';
import { RoomVolumeButton } from '../game/room-volume-button';
import { SimpleDialog } from '../game/media/sound-button';
import { languageName, supportedLngs } from '../i18n/languages';
import { appConfig } from '../config';
import {
  LobbyCountdown,
  BackToLobbyButton,
  RoomSelectionPanel,
  SaveAsSelectionButton,
  QuizPickButton,
  RoomStandingsPanel,
  roomLabel,
} from '../game/room-components';
import {
  type GameMode,
  type GameStep,
  type HostScoreRow,
  type MediaReadinessPayload,
  type OutlineQuestion,
  type OutlineMedia,
  type OutlineSlide,
  type PlayerPresence,
  type RoomAudioPayload,
  slideSoundMedia,
} from '@quiz-dock/contracts';
import { Link, useParams } from '@tanstack/react-router';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Info,
  LayoutTemplate,
  Loader2,
  Lock,
  LockOpen,
  Eye,
  Cast,
  ExternalLink,
  House,
  DoorOpen,
  ListOrdered,
  Users,
  MonitorPlay,
  Pause,
  Pencil,
  Power,
  ListPlus,
  Square,
  Play,
  Radio,
  Share2,
  SkipForward,
  Smartphone,
  UserCheck,
  Settings,
  VolumeX,
  Wifi,
  Trash2,
  ChartColumn,
  Image as ImageIcon,
  type LucideIcon,
  Music,
  Video,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { createPortal } from 'react-dom';
import { useSessionState } from '@/lib/use-session-state';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Markdown } from '@/components/markdown';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Notice } from '@/components/ui/notice';
import { Tabs } from '@/components/ui/tabs';
import { QuestionTypeIcon, questionTypeColor } from '@/lib/question-type-icon';
import { PageTitle, SectionTitle } from '@/components/ui/page-title';
import { MenuItem } from '@/components/ui/menu-item';
import { Popover } from '@/components/ui/popover';
import { Button, buttonVariants } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { ReadinessMeter } from '../game/media/readiness-meter';
import { ConsoleTransport } from '../game/media/console-transport';
import { SlidePlaybackContext } from '../game/media/slide-media';
import { RoomVariables } from '../game/slide-variables';
import { anchorOf, followed } from '../game/media/followed';
import { serverNow } from '../game/clock';
import { Switch } from '@/components/ui/switch';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Tooltip } from '@/components/ui/tooltip';
import { useMediaQuery } from '@/lib/use-media-query';
import { cn } from '@/lib/utils';
import { getAuthMode } from '../auth/auth-context';
import { Avatar } from '../game/avatar';
import {
  ConnectionLost,
  AnswerExplanation,
  LeaderboardList,
  Podium,
  SlideView,
  timeTone,
} from '../game/live-components';
import { type QuestionClock, useQuestionClock } from '../game/use-countdown';
import { ChromiumNotice } from '@/components/chromium-notice';
import { HintControls } from '../game/hint-controls';
import { QuestionMediaStage } from '../game/media/question-media-stage';
import { answerPicture } from '../game/media/media-frame';
import { ParticipantPreview } from '../game/participant-preview';
import { LiveThemeAnswers } from '../game/theme';
import { InAudienceLanguage } from '../i18n/audience-language';
import { ScaledStage } from '../game/slide-stage';
import { joinBase, joinHostLabel, joinUrlFor } from '../game/join-url';
import { DefaultLobbyButton } from '../game/default-lobby-button';
import { DefaultPresencePicker } from '../game/default-presence-picker';
import { JoinAddressPicker } from '../game/join-address-picker';
import { type GameView, type RosterPlayer, useGameSession } from '../game/use-game-session';
import { ScreenSurface } from './screen-page';
import { PageLoading } from '@/components/ui/loading';
import { CheckboxField } from '@/components/ui/checkbox-field';
import { useHotkeys } from 'react-hotkeys-hook';
import { choiceLabel, foundBy, rightChoices } from '../game/interaction';
import { Answers, RoomReveal } from '../interactions/screens';
import { formatSeconds } from '@/lib/format';

/** Boutons d'ajustement du chrono (§8) : retire/ajoute des secondes en direct. */
const CHRONO_STEPS = [-5, -1, 1, 5] as const;

/**
 * Console d'animation (hôte, §3). Tableau de bord de **contrôle** privé : récap du
 * quiz, déroulé des questions, rythme (manuel/auto), pause et ajustement du chrono.
 * Volontairement distinct du grand écran à vidéoprojeter (`/session/$pin/projection`) —
 * le QR d'invitation y reste discret (simple info), pour ne pas confondre les deux.
 */
/**
 * A console screen fills the viewport under the header (4rem) and the main
 * padding (2 × 1.5rem): its action bar (`mt-auto`, sticky) then sits at the
 * bottom of the screen whatever the height of the slide or question on screen.
 */
// On a wide screen the console holds in the window: the header, the stage and the side
// columns (each scrolling on its own), the action bar under the stage; nothing slides
// under the bar. The header (3.75rem) and the page's top margin (1.5rem) above it; below,
// a short margin of its own in place of the page's.
// No top padding of its own: the page's already sits under the top bar, as on every page.
const CONSOLE_SECTION =
  'flex min-h-[calc(100dvh-7rem)] flex-col pb-6 lg:-mb-6 lg:h-[calc(100dvh-5.25rem)] lg:min-h-0 lg:pb-4';

export function ControlPage() {
  const { pin } = useParams({ from: '/session/$pin/console' });
  const session = useGameSession(pin, 'host');
  return (
    <>
      <ConnectionLost lost={session.view.connectionLost} />
      {/* A hook for override.css, with the game's state (no box: the layout is the page's). */}
      <div className="qd-console contents" data-state={session.view.state ?? 'none'}>
        <RoomVariables view={session.view} pin={pin}>
          <HostConsole pin={pin} session={session} />
        </RoomVariables>
      </div>
    </>
  );
}

/** The console of the session the page follows, in each state of the game. */
function HostConsole({
  pin,
  session,
}: {
  pin: string;
  session: ReturnType<typeof useGameSession>;
}) {
  const { t } = useTranslation(['live', 'common']);
  // Same explanation as in the editor before switching full capture on (GDPR, archive size).
  const [confirmCapture, setConfirmCapture] = useState(false);
  const { view, socket } = session;
  const [shareNote, setShareNote] = useState<string | null>(null);
  const [screenShareNote, setScreenShareNote] = useState<string | null>(null);
  // Pairing a projection window on another computer: the code it shows, and the outcome.
  const [pairCode, setPairCode] = useState('');
  const [pairResult, setPairResult] = useState<'paired' | 'failed' | null>(null);

  const joinUrl = joinUrlFor(view, pin);
  const screenUrl = `${window.location.origin}/session/${pin}/projection`;
  // A double click on Next moves one step: the second, within a moment, is dropped (the
  // reveal's Next would otherwise skip the quiz's standings that follow it).
  const lastNext = useRef(0);
  const emit = (event: 'host:start' | 'host:reveal' | 'host:next') => {
    if (event === 'host:next') {
      if (Date.now() - lastNext.current < NEXT_DEBOUNCE_MS) return;
      lastNext.current = Date.now();
    }
    socket?.emit(event, { pin });
  };
  const [tab, setTab] = useState<HostTab>('control');
  // The right column's tab; null = the phase's default (players in the lobby, the outline after).
  const [side, setSide] = useState<SideTab | null>(null);
  // On a phone one pane at a time, picked in the top bar: the lobby's stage, the quiz, the players.
  const [pane, setPane] = useState<'stage' | SideTab>('stage');
  // Which way of stopping the Stop menu opened: its dialog, or none.
  const [stopping, setStopping] = useState<'quiz' | 'lobby' | null>(null);
  const [topbar, setTopbar] = useState<HTMLElement | null>(null);
  useEffect(() => setTopbar(document.getElementById('console-topbar')), []);
  // Wide (90rem and up): the quiz and the players side by side, no tabs.
  const wideSide = useMediaQuery('(min-width: 90rem)');
  // From a tablet up, a question shows as the room sees it, scaled, with the host's own
  // context under it; a phone keeps the console's own drawing, sized for the hand.
  const roomy = useMediaQuery('(min-width: 48rem)');
  // The step the game is live on, kept while the host looks back at another one.
  const liveStep = useRef<number | null>(null);
  // Whether the live position is a question being answered, kept the same way.
  const liveAnswering = useRef(false);
  // Looking back over played steps (no replay): the server tells what is reachable.
  const review = (step: GameStep) => socket?.emit('host:review', { pin, ...step });
  const endGame = (archive: boolean) => socket?.emit('host:end', { pin, archive });
  const setMode = (mode: GameMode) => socket?.emit('host:mode', { pin, mode });
  const setCapture = (fullCapture: boolean) => socket?.emit('host:capture', { pin, fullCapture });
  const setJoinLocked = (locked: boolean) => socket?.emit('host:lock', { pin, locked });
  // Open access (#57): guests only — nothing personal to track, no account name.
  const openAccess = view.participantAccess === 'open';
  const setOptions = (opts: {
    personalTracking?: boolean;
    pickOwnName?: boolean;
    audienceLanguage?: string;
    defaultPresence?: PlayerPresence;
  }) => socket?.emit('host:options', { pin, ...opts });
  // Le nom affiché ne peut venir d'un compte qu'en mode OIDC (RG-15).
  const authMode = getAuthMode();
  const banPlayer = (playerId: string, minutes: number) =>
    socket?.emit('host:ban', { pin, playerId, minutes });
  const setPaused = (paused: boolean) => socket?.emit('host:pause', { pin, paused });
  // The space bar pauses the game or resumes it, as its button does — once the quiz
  // runs, and never while the host types, holds a control or reads a dialog.
  const pauseToggle = useRef<(() => void) | null>(null);
  pauseToggle.current =
    view.state && !['LOBBY', 'PODIUM', 'ENDED'].includes(view.state)
      ? () => setPaused(!view.paused)
      : null;
  useHotkeys('space', () => pauseToggle.current?.(), {
    enabled: () => !!pauseToggle.current,
    preventDefault: true,
    ignoreEventWhen: (e) => e.repeat || onControl(e),
  });
  // The question's sound or video, steered from here while it runs.
  const steerable =
    view.state === 'ANSWERING' &&
    !!(
      view.question?.media?.audio ||
      (view.question?.media?.visual?.kind === 'video' &&
        view.question.media.visual.source === 'upload')
    );
  // The screens' clock: a listen-first question before its answers open (the point
  // cannot move), or the answers' time, stood still when paused.
  const clock = useQuestionClock(view);
  const listening = clock?.listening ?? false;
  const adjustTime = (deltaS: number) => socket?.emit('host:adjust-time', { pin, deltaS });

  const openScreen = () => window.open(screenUrl, '_blank', 'noopener,noreferrer');
  const pairScreen = (e: FormEvent) => {
    e.preventDefault();
    socket?.emit('host:pair-screen', { pin, code: pairCode }, (res: { ok: boolean }) => {
      setPairResult(res.ok ? 'paired' : 'failed');
      if (res.ok) setPairCode('');
    });
  };
  const screenButton = (
    <div className="flex items-center">
      <Tooltip label={t('control.screenButtonTooltip')}>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="rounded-r-none"
          onClick={openScreen}
        >
          <Eye className="size-4" />
          {/* On a phone its short name: the window is said by the arrow after it. */}
          <span className="md:hidden">{t('control.tabs.screen')}</span>
          <span className="max-md:hidden">{t('control.screenButton')}</span>
          {/* It opens in a new tab: said before the click. */}
          <ExternalLink className="text-muted-foreground size-3.5" aria-hidden />
        </Button>
      </Tooltip>
      {/* The projection on another computer: opened with the PIN, then paired by its code. */}
      <Popover
        className="w-80"
        trigger={({ toggle, open }) => (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="rounded-l-none border-l-0 px-2"
            onClick={() => {
              setPairResult(null);
              setScreenShareNote(null);
              toggle();
            }}
            aria-expanded={open}
            aria-label={t('control.screenElsewhere')}
          >
            {/* Sending to another screen, not sharing: the cast icon. */}
            <Cast className="size-4" />
          </Button>
        )}
      >
        <form className="flex flex-col gap-3" onSubmit={pairScreen} noValidate>
          <span className="font-semibold">{t('control.screenElsewhere')}</span>
          <p className="text-muted-foreground text-sm">{t('control.screenElsewhereHint')}</p>
          <div className="self-center rounded-md border bg-white p-2">
            <QRCodeSVG value={screenUrl} size={120} aria-label={t('control.screenElsewhere')} />
          </div>
          <span className="font-mono text-xs break-all select-all">{screenUrl}</span>
          {/* Sent to the other computer as the invitation is: the link alone. */}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="self-start"
            onClick={() => void shareLink(screenUrl, setScreenShareNote)}
          >
            <Share2 className="size-4" />
            {t('control.share')}
          </Button>
          {screenShareNote ? (
            <p className="text-muted-foreground text-xs">{screenShareNote}</p>
          ) : null}
          <Label htmlFor="pair-code">{t('control.pairCodeLabel')}</Label>
          <div className="flex gap-2">
            <Input
              id="pair-code"
              value={pairCode}
              onChange={(e) => {
                setPairCode(e.target.value.replace(/\D/g, '').slice(0, 4));
                setPairResult(null);
              }}
              inputMode="numeric"
              autoComplete="off"
              className="w-24 font-mono tracking-[0.3em]"
              aria-describedby="pair-result"
            />
            <Button type="submit" variant="outline" size="sm" disabled={pairCode.length !== 4}>
              {t('control.pairButton')}
            </Button>
          </div>
          <p id="pair-result" role="status" className="text-sm">
            {pairResult === 'paired' ? t('control.paired') : null}
            {pairResult === 'failed' ? (
              <span className="text-destructive">{t('control.pairFailed')}</span>
            ) : null}
          </p>
        </form>
      </Popover>
    </div>
  );

  // The link alone — no text beside it, which some targets glued to it — and never a
  // picture of the QR code: it opens in one tap wherever it lands, its PIN in it.
  const shareLink = async (url: string, note: (text: string | null) => void) => {
    try {
      if (navigator.share) {
        await navigator.share({ url });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(url);
        note(t('control.shareCopied'));
      } else {
        // Plain http on a local network: neither the share sheet nor the clipboard
        // exists there. The address is shown to be copied by hand.
        note(t('control.shareByHand', { url }));
      }
    } catch {
      /* partage annulé / non supporté */
    }
  };
  const onShare = () => shareLink(joinUrl, setShareNote);

  if (view.status === 'connecting') {
    return <PageLoading label={t('control.connecting')} />;
  }
  if (view.status === 'error') {
    return <SessionOver message={view.error ?? t('control.sessionUnavailable')} muted />;
  }
  if (view.state === 'HOST_DISCONNECTED') {
    return (
      <p className="text-muted-foreground py-16 text-center">{t('control.hostDisconnected')}</p>
    );
  }
  if (view.state === 'ENDED') {
    // A game that kept nothing has no results to see.
    return (
      <SessionOver
        message={t('control.sessionEnded')}
        quizId={view.keepResults ? view.quizId : null}
        saveAsSelection={
          !view.selection && (view.standings?.quizzesPlayed ?? 0) > 0 ? pin : undefined
        }
      />
    );
  }

  // ── The frame (UI system §2.1): the same in every phase ─────────────────────
  const state = view.state;
  const inLobby = state === 'LOBBY' || state === null;
  // A lobby the room went back to after a quiz: the next is picked here first.
  const noQuiz = state === 'LOBBY' && view.totalQuestions === 0;
  const reviewing = !!view.nav?.review;
  const steps = outlineSteps(view.outline, view.outlineSlides);
  const here = stepPosition(steps, view);
  // Where the game really is: while looking back, the view shows the step looked at.
  if (!reviewing && here !== null) liveStep.current = here;
  if (!reviewing) liveAnswering.current = state === 'ANSWERING';
  const live = reviewing ? liveStep.current : here;
  const phase: PhaseKey = reviewing
    ? 'review'
    : inLobby
      ? 'lobby'
      : state === 'MEDIA_LOADING'
        ? 'media'
        : state === 'SLIDE_SHOW'
          ? 'slide'
          : state === 'REVEAL'
            ? 'reveal'
            : state === 'LEADERBOARD'
              ? 'leaderboard'
              : state === 'PODIUM'
                ? 'podium'
                : 'question';
  const sideTab: SideTab = side ?? (phase === 'lobby' || phase === 'media' ? 'players' : 'outline');
  // A question the host paused, its clock standing still: they may look back meanwhile.
  const pausedQuestion = liveAnswering.current && view.paused;
  // Looking back is offered between questions, or in a paused one (the server refuses it otherwise).
  const canLookBack =
    ['slide', 'reveal', 'leaderboard', 'podium', 'review'].includes(phase) ||
    (phase === 'question' && pausedQuestion);
  // Looking back from a paused question, Resume stays: it brings the question back and runs it.
  const pausable =
    (phase === 'review' && pausedQuestion) ||
    ((view.mode === 'auto' || state === 'ANSWERING') &&
      !['lobby', 'media', 'podium', 'review'].includes(phase));

  const invite = (
    <div className="flex flex-col gap-3">
      {/* On a narrow screen the PIN's column goes under the QR rather than past the edge. */}
      <div className="flex flex-wrap items-center gap-4">
        <Tooltip label={t('control.shareScreenTooltip')} side="bottom">
          <div className="rounded-md border bg-white p-2">
            <QRCodeSVG
              value={joinUrl}
              size={inLobby ? 132 : 96}
              aria-label={t('control.qrLabel')}
            />
          </div>
        </Tooltip>
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-muted-foreground text-xs">{t('control.invite')}</span>
          {/* The address, a link to the players' join page in a new tab. */}
          <a
            href={joinUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1 font-semibold break-all hover:underline"
          >
            {joinHostLabel(view)}
            <ExternalLink className="text-muted-foreground size-3.5" aria-hidden />
          </a>
          <span
            className="font-mono text-3xl font-bold tracking-[0.2em]"
            aria-label={t('control.pinLabel')}
          >
            {pin}
          </span>
          <Tooltip label={t('control.shareTooltip')}>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="self-start"
              onClick={() => void onShare()}
            >
              <Share2 className="size-4" />
              {t('control.share')}
            </Button>
          </Tooltip>
        </div>
      </div>
      {shareNote ? <p className="text-muted-foreground text-sm">{shareNote}</p> : null}
      {/* Where the QR and the link point: a console opened on localhost must not invite to localhost. */}
      <JoinAddressPicker
        current={joinBase(view)}
        onChange={(baseUrl) => socket?.emit('host:join-url', { pin, baseUrl })}
        room={pin}
      />
    </div>
  );

  // In the lobby, the invitation fills the stage's 16:9 frame; the settings follow under it.
  const inviteFrame = (
    <div className="flex aspect-video shrink-0 items-center justify-center rounded-xl border p-5 max-md:-mx-3 max-md:rounded-none max-md:border-x-0">
      <div className="flex flex-col gap-2">
        {invite}
        <DefaultPresencePicker
          value={view.defaultPresence}
          onChange={(defaultPresence) => setOptions({ defaultPresence })}
        />
      </div>
    </div>
  );

  // The stage's head: the lobby, by its name.
  const lobbyTitle = (
    <RecapHeader
      view={view}
      onRename={inLobby ? (name) => socket?.emit('host:room-name', { pin, name }) : undefined}
    />
  );
  // The players' column's head: who gets in, by which PIN, and whether the lobby is listed.
  // The way in, by the PIN: beside the players' column's name.
  const pinChip = (
    <>
      {/* The invitation behind the PIN, in every phase: in the lobby it also fills the centre. */}
      <Popover
        trigger={({ toggle, open }) => (
          <button
            type="button"
            onClick={toggle}
            aria-expanded={open}
            aria-label={t('control.invite')}
            className="bg-muted hover:bg-accent flex items-center gap-2 rounded-full px-2.5 py-1 text-sm"
          >
            <span className="font-mono font-semibold tracking-widest">{pin}</span>
            {/* The PIN read, then what the click does: two parts, a rule between them. */}
            <span className="bg-muted-foreground/40 h-4 w-px" aria-hidden />
            <Share2 className="size-3.5" />
          </button>
        )}
        className="w-96"
      >
        {invite}
      </Popover>
    </>
  );
  const playersHead = (
    <div className="flex flex-wrap items-center gap-2">
      <LockButton locked={view.joinLocked} onToggle={setJoinLocked} />
      {view.listed?.offered ? (
        <ListedButton
          listed={view.listed.on}
          onToggle={(on) => socket?.emit('host:listed', { pin, on })}
        />
      ) : null}
    </div>
  );

  // What the room sees and hears, set once a session: behind a gear, beside the
  // projection's window.
  const roomLook = (
    <RoomSettingsButton
      sounds={view.sounds}
      roomAudio={view.roomAudio}
      musicSettings={view.musicSettings}
      musicActions={{
        save: (name, replace) => socket?.emit('host:music:save', { pin, name, replace }),
        rename: (id, name) => socket?.emit('host:music:rename', { pin, id, name }),
        remove: (id) => socket?.emit('host:music:delete', { pin, id }),
      }}
      theme={view.theme}
      onSounds={(patch) => socket?.emit('host:sounds', { pin, ...patch })}
      motion={view.motion ?? appConfig.liveMotion !== false}
      onMotion={(on) => socket?.emit('host:motion', { pin, on })}
      language={view.roomLanguage}
      onLanguage={(audienceLanguage) => socket?.emit('host:options', { pin, audienceLanguage })}
    />
  );
  // Where the game is, at the head of the bottom bar's status, by what moves it on.
  const phasePill = (
    <span
      className={cn(
        'rounded-full px-2.5 py-1 text-xs font-semibold',
        reviewing ? 'bg-warning/25 text-warning-text' : 'bg-primary text-primary-foreground',
      )}
    >
      {t(`control.phase.${phase}`)}
    </span>
  );

  // On the bottom bar's left, what holds the game: play or pause, the next quiz in a
  // lobby; then stopping — the quiz while one runs, closing
  // the lobby only from its menu; the lobby itself when no quiz runs.
  const quizRuns = !inLobby && phase !== 'podium';
  // Who moves the quiz on, the host's click or the game itself: beside the primary action.
  const autoplay = (
    <Tooltip label={t('control.modeAutoTooltip')}>
      {/* The switch, its short name under it: clearer and narrower than a name beside it. */}
      <label className="flex flex-col items-center gap-0.5 text-[0.7rem] leading-none font-medium">
        <Switch
          checked={view.mode === 'auto'}
          onCheckedChange={(auto) => setMode(auto ? 'auto' : 'manual')}
          aria-label={t('control.modeAuto')}
        />
        <span aria-hidden className="uppercase">
          {t('control.modeAutoShort')}
        </span>
      </label>
    </Tooltip>
  );
  const controls = (
    <div className="flex flex-wrap items-center gap-3 max-md:shrink-0 max-md:flex-nowrap max-md:gap-2">
      <PauseButton paused={view.paused} disabled={!pausable} onToggle={setPaused} />
      {/* One Stop, two ways of equal weight: the quiz back to the lobby, or the lobby closed. */}
      <Popover
        align="start"
        className="w-64"
        trigger={({ toggle, open }) => (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={toggle}
            aria-expanded={open}
            aria-label={t('control.stop')}
          >
            <Square className="size-3.5 fill-current" />
            <span className="max-md:hidden">{t('control.stop')}</span>
            <ChevronDown className="size-3.5 max-md:hidden" />
          </Button>
        )}
      >
        {(close) => (
          <div className="flex flex-col">
            {/* Both, always: stopping the quiz greyed while none runs. */}
            <MenuItem
              disabled={!quizRuns}
              onClick={() => {
                close();
                setStopping('quiz');
              }}
            >
              <ListPlus className="size-4" />
              {t('control.closeQuiz')}
            </MenuItem>
            <MenuItem
              onClick={() => {
                close();
                setStopping('lobby');
              }}
            >
              <Power className="size-4" />
              {`${t('control.endSession')}…`}
            </MenuItem>
          </div>
        )}
      </Popover>
      <BackToLobbyButton
        pin={pin}
        socket={socket}
        mode="stop"
        offerArchive={view.keepResults}
        open={stopping === 'quiz'}
        onClose={() => setStopping(null)}
      />
      <EndGameButton
        label={t('control.endSession')}
        offerArchive={!inLobby && view.keepResults}
        onConfirm={endGame}
        open={stopping === 'lobby'}
        onClose={() => setStopping(null)}
      />
    </div>
  );

  // What the quiz column says of the quiz: its title, its steps, how far the game is.
  const playedQuestions =
    live === null || live < 0
      ? 0
      : steps.slice(0, live + 1).filter((s) => s.kind === 'question').length;
  const quizHead = !view.quizTitle ? (
    // No quiz picked yet (back from one): the column keeps its place, waiting for the next.
    <p className="text-muted-foreground border-b px-1 pb-3 text-sm">{t('control.noQuizYetHint')}</p>
  ) : (
    <div className="flex flex-col gap-1.5 border-b px-1 pb-3">
      <span className="leading-snug font-bold" title={view.quizTitle}>
        {view.quizTitle}
      </span>
      <span className="text-muted-foreground text-sm">
        {[
          t('control.outlineQuestionCount', { count: view.outline.length }),
          view.outlineSlides.length > 0
            ? t('control.outlineSlideCount', { count: view.outlineSlides.length })
            : null,
        ]
          .filter(Boolean)
          .join(' · ')}
      </span>
      {!inLobby && view.outline.length > 0 ? (
        <div className="flex items-center gap-2 text-sm">
          <div className="flex-1">
            <ProgressBar
              pct={(playedQuestions / view.outline.length) * 100}
              barClassName="bg-primary"
            />
          </div>
          <span className="font-semibold tabular-nums">
            {playedQuestions} / {view.outline.length}
          </span>
        </div>
      ) : null}
    </div>
  );
  // The panes, each said by its icon and its key figure, no label to make room for: the
  // phone's top bar has the three, a narrow screen's side column the quiz and the players.
  const paneTabs = [
    [
      'stage',
      DoorOpen,
      <span key="v" className="font-mono tracking-wider">
        {pin}
      </span>,
      t('control.phase.lobby'),
    ],
    [
      'outline',
      ListOrdered,
      <span key="v" className="tabular-nums">
        {inLobby ? view.outline.length : `${playedQuestions}/${view.outline.length}`}
      </span>,
      t('control.sideTabs.outline'),
    ],
    [
      'players',
      Users,
      <span key="v" className="flex items-center gap-0.5 tabular-nums">
        {view.players.length}
        {view.joinLocked ? <Lock className="text-destructive size-3" aria-hidden /> : null}
      </span>,
      t('control.sideTabs.players'),
    ],
  ] as const;
  const paneTab = (
    [id, Icon, figure, label]: (typeof paneTabs)[number],
    selected: boolean,
    onPick: () => void,
    /** With room for it (the side column's tabs), its name too, between icon and figure. */
    labelled = false,
  ) => (
    <button
      key={id}
      type="button"
      role="tab"
      aria-selected={selected}
      aria-label={labelled ? undefined : label}
      onClick={onPick}
      className={cn(
        'flex items-center gap-1 rounded px-2 py-1 font-medium',
        selected ? 'bg-background shadow-sm' : 'text-muted-foreground',
      )}
    >
      <Icon className="size-4" aria-hidden />
      {labelled ? <span>{label}</span> : null}
      {labelled ? <span className="text-muted-foreground">{figure}</span> : figure}
    </button>
  );
  // What the players' column says of them: how many, and the way in.
  const playersBlock = (
    <div className="flex flex-col gap-2 border-b px-1 pb-3">
      <span className="font-bold">
        <span data-testid="player-count">{view.players.length}</span>{' '}
        <span className="font-normal">
          {t('control.participantsConnected', { count: view.players.length })}
        </span>
      </span>
      {playersHead}
    </div>
  );

  // The players and the quiz: side by side once there is room for both, else one column
  // and its tabs, the way out on a narrow screen.
  const sidePanel = (panel: SideTab, tabs: boolean) => (
    <aside
      key={panel}
      className={cn(
        'bg-card flex min-h-0 min-w-0 flex-col gap-2 rounded-xl border p-3 max-md:rounded-none max-md:border-x-0 lg:row-span-2',
        pane === 'stage' && 'max-md:hidden',
      )}
    >
      <div className="flex items-center gap-2">
        {tabs ? (
          <div role="tablist" className="bg-muted flex rounded-md p-0.5 text-sm max-md:hidden">
            {paneTabs
              .filter((tab) => tab[0] !== 'stage')
              .map((tab) =>
                paneTab(tab, sideTab === tab[0], () => setSide(tab[0] as SideTab), true),
              )}
          </div>
        ) : (
          <h2 className="text-muted-foreground px-1 py-1 text-xs font-semibold tracking-wide uppercase">
            {t(`control.sideTabs.${panel}`)}
          </h2>
        )}
        <span className="flex-1" />
        {/* At the right of the column's name: the quiz's other pick (before anyone played it),
            the players' PIN. */}
        {panel === 'outline' ? (
          inLobby ? (
            <QuizPickButton
              pin={pin}
              socket={socket}
              currentQuizId={view.quizId}
              playedQuizIds={view.standings?.playedQuizIds}
              short
            />
          ) : null
        ) : (
          pinChip
        )}
        {panel === 'outline' && view.nav && canLookBack ? (
          <>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="size-7"
              disabled={!view.nav.prev}
              aria-label={t('control.lookBackPrev')}
              title={t('control.lookBackPrev')}
              onClick={() => view.nav?.prev && review(view.nav.prev)}
            >
              <ChevronLeft className="size-4" />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="size-7"
              disabled={!view.nav.next}
              aria-label={t('control.lookBackNext')}
              title={t('control.lookBackNext')}
              onClick={() => view.nav?.next && review(view.nav.next)}
            >
              <ChevronRight className="size-4" />
            </Button>
          </>
        ) : null}
      </div>
      {panel === 'outline' ? quizHead : playersBlock}
      <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
        {panel === 'outline' ? (
          <OutlineList
            steps={steps}
            live={live}
            looked={reviewing ? here : null}
            paused={view.paused}
            onPick={canLookBack ? (step) => review(step) : undefined}
            onBackToLive={reviewing ? () => emit('host:next') : undefined}
          />
        ) : (
          <ParticipantsList
            players={view.players}
            scores={view.scores}
            readiness={view.readiness}
            onBan={banPlayer}
          />
        )}
      </div>
      {panel === 'outline' && canLookBack ? (
        <p className="text-muted-foreground text-xs">{t('control.playedHint')}</p>
      ) : null}
    </aside>
  );
  const sideColumns = wideSide ? (
    <>
      {/* The outline beside the stage it drives; the players at the edge. */}
      {sidePanel('outline', false)}
      {sidePanel('players', false)}
    </>
  ) : (
    sidePanel(sideTab, true)
  );

  const next = steps[(live ?? -1) + 1];
  const nextLabel = !next
    ? t('control.showPodium')
    : next.kind === 'slide'
      ? t('control.showSlide')
      : t('control.showQuestion', { n: next.question.index + 1 });
  const autoStatus =
    view.mode === 'auto' && view.paused ? (
      <span className="text-muted-foreground text-sm">{t('control.autoPaused')}</span>
    ) : view.mode === 'auto' && view.autoNextAt ? (
      <AutoAdvanceCountdown deadline={view.autoNextAt} totalMs={view.autoNextMs ?? 0} />
    ) : null;
  const backToLive = (
    <Button type="button" size="lg" onClick={() => emit('host:next')}>
      <SkipForward className="size-4" />
      {t('control.backToLive')}
    </Button>
  );

  // ── The centre and the bottom bar, phase by phase ───────────────────────────
  let centre: React.ReactNode;
  // The question is drawn by the projection's own preview: the centre holds the rest.
  let previewed = false;
  let status: React.ReactNode;
  let primary: React.ReactNode;
  // The room's selection, or, once it played something, the way to keep it as one.
  const selectionBlock = view.selection ? (
    <RoomSelectionPanel selection={view.selection} />
  ) : (view.standings?.quizzesPlayed ?? 0) > 0 ? (
    <SaveAsSelectionButton pin={pin} />
  ) : null;

  if (phase === 'lobby' && noQuiz) {
    // Back from a quiz: the room waits in its lobby for the host to pick the next.
    centre = (
      <>
        {inviteFrame}
        {view.standings ? <RoomStandingsPanel standings={view.standings} max={5} /> : null}
        {selectionBlock}
        {/* Said by the quiz column when there is room for it. */}
        {wideSide ? null : (
          <p className="text-muted-foreground text-sm">{t('control.noQuizYetHint')}</p>
        )}
      </>
    );
    status = <ReadinessLine readiness={view.readiness} fallbackCount={view.players.length} />;
    primary = (
      <QuizPickButton
        pin={pin}
        socket={socket}
        currentQuizId={null}
        playedQuizIds={view.standings?.playedQuizIds}
      />
    );
  } else if (phase === 'lobby') {
    centre = (
      <>
        {inviteFrame}
        {view.standings ? <RoomStandingsPanel standings={view.standings} max={5} /> : null}
        {selectionBlock}
        {/* The rest of the column's height, its settings scrolling under their title: the
            invitation above stays in view, the console itself does not scroll. */}
        <section className="flex flex-col gap-3 lg:min-h-48 lg:flex-1">
          <div>
            <div className="flex items-center justify-between gap-2">
              <SectionTitle>{t('control.beforeStarting')}</SectionTitle>
              <DefaultLobbyButton
                current={{
                  defaultPresence: view.defaultPresence,
                  audienceLanguage: view.roomLanguage,
                  motion: view.motion ?? appConfig.liveMotion !== false,
                  // Only where the choice exists: elsewhere, what was kept of it stays.
                  ...(authMode === 'oidc' && !openAccess ? { pickOwnName: view.pickOwnName } : {}),
                }}
              />
            </div>
            <p className="text-muted-foreground text-sm">{t('control.beforeStartingHint')}</p>
          </div>
          <div className="flex flex-col gap-3 lg:min-h-0 lg:flex-1 lg:basis-0 lg:overflow-y-auto">
            <ConfirmDialog
              open={confirmCapture}
              title={t('common:captureConfirm.title')}
              description={t('common:captureConfirm.description')}
              confirmLabel={t('common:captureConfirm.confirmLabel')}
              onCancel={() => setConfirmCapture(false)}
              onConfirm={() => {
                setConfirmCapture(false);
                setCapture(true);
              }}
            />
            {/* One list (MEDIA §11 took the sound to the lobby's settings): what the session
              keeps of the participants, how participants get in; the screens' language is in the room's settings. */}
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {/* Another host's shared quiz: nothing of it is kept, whatever the room chose. */}
              <SettingSwitch
                checked={view.fullCapture}
                disabled={!view.keepResults}
                onChange={(checked) => (checked ? setConfirmCapture(true) : setCapture(false))}
                label={t('control.captureLabel')}
                hint={view.keepResults ? t('control.captureHint') : t('control.keepsNothingHint')}
              />
              <SettingSwitch
                checked={view.personalTracking}
                disabled={openAccess || !view.keepResults}
                onChange={(personalTracking) => setOptions({ personalTracking })}
                label={t('control.trackingLabel')}
                hint={
                  !view.keepResults
                    ? t('control.keepsNothingHint')
                    : openAccess
                      ? t('control.trackingOpenAccessHint')
                      : t('control.trackingHint')
                }
              />
              {/* Nom affiché (RG-15) : n'a de sens que si les participants ont un compte. */}
              {authMode === 'oidc' && !openAccess ? (
                <SettingSwitch
                  checked={view.pickOwnName}
                  onChange={(pickOwnName) => setOptions({ pickOwnName })}
                  label={t('control.ownNameLabel')}
                  hint={t('control.ownNameHint')}
                />
              ) : null}
            </div>
            {/* How participants get in (#57), and the media sent ahead (media brief §5.3). */}
            {authMode === 'oidc' ? (
              <p className="text-muted-foreground flex items-start gap-2 text-sm">
                {openAccess ? (
                  <LockOpen className="mt-0.5 size-4 shrink-0" />
                ) : (
                  <UserCheck className="mt-0.5 size-4 shrink-0" />
                )}
                {openAccess ? t('control.accessOpen') : t('control.accessAccount')}
              </p>
            ) : null}
            {view.quizHasMedia ? (
              <p className="text-muted-foreground flex items-start gap-2 text-sm">
                <Info className="mt-0.5 size-4 shrink-0" />
                {t('control.preloadNotice')}
              </p>
            ) : null}
          </div>
        </section>
      </>
    );
    status = <ReadinessLine readiness={view.readiness} fallbackCount={view.players.length} />;
    primary = (
      <span className="flex items-center gap-3">
        {/* The next quiz starts on its own (#198); the host may stop it to take the floor. */}
        {view.lobbyStartAt ? (
          <LobbyCountdown
            startAt={view.lobbyStartAt}
            onStop={() => socket?.emit('host:lobby-countdown-stop', { pin })}
            className="text-muted-foreground text-sm"
          />
        ) : null}
        <Tooltip label={t('control.startTooltip')}>
          <Button
            type="button"
            variant="main-action"
            size="lg"
            disabled={view.players.length === 0}
            onClick={() => emit('host:start')}
          >
            <Play className="size-4" />
            {t('control.start')}
          </Button>
        </Tooltip>
      </span>
    );
  } else if (phase === 'media') {
    const late = view.players.filter((p) =>
      view.readiness?.players.some((r) => r.playerId === p.playerId && !r.ready),
    );
    centre = (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 py-6 text-center">
        <p className="text-xl font-semibold">{t('control.mediaLoadingTitle')}</p>
        <ReadinessMeter readiness={view.readiness} until={view.mediaWait?.until ?? null} />
        {late.length > 0 ? (
          <p className="text-muted-foreground text-sm">
            {t('control.mediaLate', { names: late.map((p) => p.nickname).join(', ') })}
          </p>
        ) : null}
      </div>
    );
    status = <ReadinessLine readiness={view.readiness} />;
    primary = (
      <Button type="button" variant="main-action" size="lg" onClick={() => emit('host:next')}>
        <Play className="size-4" />
        {t('control.startAnyway')}
      </Button>
    );
  } else if (state === 'SLIDE_SHOW' && view.slide) {
    const slide = view.slide;
    const step = { questionIndex: slide.questionIndex, slideIndex: slide.slideIndex };
    // The slide's one sound (#125): the host steers it as a question's; a muted
    // video alone has nothing to steer, only its mute to say.
    const soundMedia = reviewing ? null : slideSoundMedia(slide);
    const mutedVideo = !!slide.video && !slide.video.sound;
    centre = (
      <>
        {reviewing ? <ReviewBanner step={t('control.stepSlide')} /> : null}
        {/* The slide as the projection draws it: its 16:9 canvas, scaled to the card. */}
        <ScaledStage className="rounded-xl border">
          <SlidePlaybackContext.Provider
            value={{
              mode: 'still',
              audible: false,
              startAt: null,
              anchor: null,
              resumeKey: null,
              follow: followed(view, step),
            }}
          >
            <SlideView key={slide.slideIndex} slide={slide} />
          </SlidePlaybackContext.Provider>
        </ScaledStage>
        {soundMedia ? (
          <ConsoleTransport
            key={`s${slide.slideIndex}`}
            media={soundMedia}
            follow={followed(view, step)}
            anchor={anchorOf(view, step)}
            listening={false}
            gamePaused={view.paused}
            onCommand={(command) => socket?.emit('host:media', { pin, ...command })}
            onGamePause={setPaused}
          />
        ) : null}
        {mutedVideo && !slide.audio ? (
          <p className="text-muted-foreground flex items-center gap-2 self-center text-sm">
            <VolumeX className="size-4" />
            {t('control.slideVideoMuted')}
          </p>
        ) : null}
      </>
    );
    status = reviewing ? t('control.statusLookingBack') : autoStatus;
    primary = reviewing ? (
      backToLive
    ) : (
      <Button type="button" size="lg" onClick={() => emit('host:next')}>
        <SkipForward className="size-4" />
        {nextLabel}
      </Button>
    );
  } else if (phase === 'podium') {
    centre = (
      <div className="flex flex-col items-center gap-6">
        <SectionTitle className="text-2xl">{t('control.podium')}</SectionTitle>
        {view.podium ? <Podium rows={view.podium.podium} /> : null}
        {/* The quiz's podium first, then the room's (#89) once it has played more than one. */}
        {view.standings && view.standings.quizzesPlayed > 1 ? (
          <RoomStandingsPanel standings={view.standings} />
        ) : null}
      </div>
    );
    status = t('control.statusQuizOver');
    primary = (
      <BackToLobbyButton pin={pin} socket={socket} mode="podium" offerArchive={view.keepResults} />
    );
  } else if (state === 'LEADERBOARD' && !reviewing) {
    // The quiz's standings after a reveal (#198): what the projection shows.
    centre = (
      <div className="flex flex-col gap-2">
        <SectionTitle className="text-2xl">{t('control.leaderboard')}</SectionTitle>
        {view.leaderboard ? (
          <LeaderboardList rows={view.leaderboard.top} max={10} track="console" />
        ) : null}
      </div>
    );
    status = autoStatus;
    primary = (
      <Button type="button" size="lg" onClick={() => emit('host:next')}>
        <SkipForward className="size-4" />
        {nextLabel}
      </Button>
    );
  } else if ((state === 'REVEAL' || state === 'LEADERBOARD') && view.question) {
    const question = view.question;
    const reveal = view.reveal;
    const found = foundBy(question, reveal);
    // Looking back, the projection shows the live step, not this one: the console draws it.
    previewed = roomy && !reviewing;
    const picture = answerPicture(question);
    centre = (
      <>
        {reviewing ? (
          <ReviewBanner step={t('control.stepQuestion', { n: question.questionIndex + 1 })} />
        ) : null}
        {previewed ? (
          <span className="text-muted-foreground text-sm font-medium">
            {t('control.questionProgress', {
              current: question.questionIndex + 1,
              total: view.totalQuestions,
            })}
          </span>
        ) : (
          <>
            {/* The picture as the room sees it with the answer: sharp, without its sound
                (previewed, the projection's preview shows it). */}
            {picture ? (
              <QuestionMediaStage
                key={question.questionIndex}
                media={picture}
                mode="still"
                boxClassName="h-56"
              />
            ) : null}
            <Markdown role="heading" aria-level={2} className="text-2xl font-semibold">
              {question.prompt}
            </Markdown>
            <LiveThemeAnswers theme={view.theme}>
              {reveal ? <RoomReveal question={question} reveal={reveal} surface="console" /> : null}
            </LiveThemeAnswers>
            {reveal ? <AnswerExplanation reveal={reveal} /> : null}
          </>
        )}
        {view.leaderboard ? (
          <div className="flex flex-col gap-2">
            <SectionTitle>{t('control.leaderboard')}</SectionTitle>
            <LeaderboardList rows={view.leaderboard.top} max={5} track="console" />
          </div>
        ) : null}
      </>
    );
    status = reviewing
      ? t('control.statusLookingBack')
      : (autoStatus ??
        (found ? t('control.statusFound', { count: found.right, total: found.answered }) : null));
    // The quiz's standings come next (#198), as the server has it: not after the last
    // question nor after a poll.
    const standingsNext =
      state === 'REVEAL' &&
      question.interaction.graded &&
      question.basePoints > 0 &&
      question.questionIndex + 1 < view.totalQuestions;
    primary = reviewing ? (
      backToLive
    ) : (
      <Button type="button" size="lg" onClick={() => emit('host:next')}>
        <SkipForward className="size-4" />
        {standingsNext ? t('control.showStandings') : nextLabel}
      </Button>
    );
  } else {
    // ── ANSWERING / QUESTION_SHOW ─────────────────────────────────────────────
    const answered = view.answerCount?.answered ?? 0;
    const totalPlayers = view.answerCount?.total ?? view.players.length;
    // Out of what is being counted, as on the screens: the listening, or the answers'
    // window as it is now (the host may have lengthened it).
    const timePct =
      clock && clock.totalS > 0 ? Math.min(1, clock.remaining / clock.totalS) * 100 : 0;
    // Before the answers open, as on the screens: stripes that run, red.
    const tone = clock?.reading
      ? 'qd-reading bg-destructive'
      : timeTone(timePct / 100, view.paused);
    const answeredPct = totalPlayers > 0 ? (answered / totalPlayers) * 100 : 0;
    // The answer key, for the host only (the outline carries it; never sent to players).
    const correct = view.outline.find((q) => q.index === view.questionIndex)?.correct;
    const correctIds = view.question ? rightChoices(view.question.interaction, correct) : [];
    // Struck by the 50:50 once it is out, as the room sees them.
    const fiftyStruck =
      view.fifty && view.fifty.questionIndex === view.question?.questionIndex
        ? view.fifty.struck
        : undefined;
    const key = (view.question?.interaction.choices ?? []).filter((c) => correctIds.includes(c.id));
    previewed = roomy;
    centre = (
      <article className="flex flex-col gap-4 md:min-h-0 md:flex-1 md:gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-muted-foreground text-sm font-medium">
            {t('control.questionProgress', {
              current: view.questionIndex + 1,
              total: view.totalQuestions,
            })}
          </span>
          <ChronoControls clock={clock} onAdjust={adjustTime} />
        </div>
        <ProgressBar pct={timePct} barClassName={tone} label={t('control.timeRemaining')} />
        <HintControls
          question={view.question}
          hint={view.hint}
          fifty={view.fifty}
          enabled={view.hintsEnabled}
          onEnabled={(enabled) => socket?.emit('host:hints', { pin, enabled })}
          onShown={(shown) => socket?.emit('host:hint-shown', { pin, shown })}
          onReplay={() => socket?.emit('host:hint-replay', { pin })}
        />
        {/* Shown still: the projection is the one place that plays the sound; its
            waveform follows where the projection is in it. While the question runs,
            the sound is the transport's to draw, with the host's hand on it. */}
        {previewed ? null : (
          <QuestionMediaStage
            key={view.question?.questionIndex}
            media={
              steerable && view.question?.media
                ? { ...view.question.media, audio: null }
                : view.question?.media
            }
            mode="still"
            follow={
              view.question ? followed(view, { questionIndex: view.question.questionIndex }) : null
            }
            showHiddenWaveform
            // In the 16:9 frame the picture takes the height the rest leaves, up to its own.
            className="md:min-h-0 md:flex-1"
            boxClassName="h-56 md:h-full md:max-h-56 md:min-h-16"
          />
        )}
        {steerable && view.question?.media ? (
          <ConsoleTransport
            key={view.question.questionIndex}
            media={view.question.media}
            follow={followed(view, { questionIndex: view.question.questionIndex })}
            anchor={anchorOf(view, { questionIndex: view.question.questionIndex })}
            listening={listening}
            gamePaused={view.paused}
            onCommand={(command) => socket?.emit('host:media', { pin, ...command })}
            onGamePause={setPaused}
          />
        ) : null}
        {previewed ? null : (
          <>
            <Markdown
              role="heading"
              aria-level={2}
              className="max-w-prose text-2xl font-semibold sm:text-3xl md:text-2xl"
            >
              {view.question?.prompt}
            </Markdown>
            <LiveThemeAnswers theme={view.theme}>
              {view.question ? (
                <Answers
                  question={view.question}
                  surface="console"
                  highlightIds={correctIds}
                  struckIds={fiftyStruck}
                />
              ) : null}
            </LiveThemeAnswers>
          </>
        )}
        {key.length ? (
          <p className="text-sm">
            <span className="text-muted-foreground">{t('control.answerKey')}</span>{' '}
            <span className="text-success-text font-semibold">
              {key.map((c) => choiceLabel(c)).join(' · ')}
            </span>
          </p>
        ) : null}
        <div className="flex items-center gap-3 text-sm">
          <span className="text-muted-foreground">{t('control.answersReceived')}</span>
          <div className="flex-1">
            <ProgressBar pct={answeredPct} barClassName="bg-primary" />
          </div>
          <span className="font-semibold tabular-nums">
            {answered} / {totalPlayers}
          </span>
        </div>
      </article>
    );
    status = [
      t('control.statusAnswered', { answered, total: totalPlayers }),
      clock ? t('control.statusTimeLeft', { seconds: clock.remaining }) : null,
    ]
      .filter(Boolean)
      .join(' · ');
    primary = (
      <Button type="button" size="lg" onClick={() => emit('host:reveal')}>
        <Eye className="size-4" />
        {t('control.revealNow')}
      </Button>
    );
  }

  // The phone's panes, each said by its icon and its key figure: no label to make room for.
  const panes = (
    <div
      role="tablist"
      aria-label={t('control.viewSwitch')}
      className="bg-muted flex rounded-md p-0.5 text-sm"
    >
      {paneTabs.map((tab) =>
        paneTab(tab, pane === tab[0], () => {
          setPane(tab[0]);
          if (tab[0] !== 'stage') setSide(tab[0]);
        }),
      )}
    </div>
  );

  return (
    // No page margins at the sides short of a spacious screen (a 22-inch HD, 120rem): on a
    // narrow one (a phone) the frames and columns reach the edges, the text keeping a short
    // inset of its own; on a restricted one (tablet, laptop) a thin 0.5rem keeps their corners.
    <section
      className={cn(
        CONSOLE_SECTION,
        'gap-4 max-lg:-mx-6 md:max-[120rem]:px-2 lg:max-[120rem]:-mx-10',
        // Nor the page's top margin: 0.5rem under the bar, the height it frees given back.
        'max-[120rem]:-mt-6 max-[120rem]:min-h-[calc(100dvh-5.5rem)] max-[120rem]:pt-2 lg:max-[120rem]:h-[calc(100dvh-3.875rem)]',
      )}
    >
      {topbar ? createPortal(panes, topbar) : null}
      {/* No band over the columns: each one heads what it shows — the stage the lobby,
          the quiz its quiz, the players theirs. */}
      <div
        className={cn(
          'grid flex-1 grid-cols-[minmax(0,1fr)] items-start gap-4 lg:min-h-0 lg:grid-cols-[minmax(0,1fr)_22rem] lg:grid-rows-[minmax(0,1fr)_auto] lg:items-stretch lg:gap-y-0',
          wideSide &&
            'min-[90rem]:grid-cols-[minmax(0,1fr)_22rem_22rem] min-[120rem]:grid-cols-[minmax(0,1fr)_24rem_24rem]',
        )}
      >
        <div
          className={cn(
            'flex min-w-0 flex-col gap-3 max-md:px-3 lg:min-h-0',
            pane !== 'stage' && 'max-md:hidden',
          )}
        >
          {/* The lobby, by its name, and what is set for its room: its sound, its settings. */}
          <div className="flex items-center gap-2">
            {lobbyTitle}
            <div className="ml-auto flex shrink-0 items-center gap-2">{roomLook}</div>
          </div>
          <div className="empty:hidden">
            <ChromiumNotice />
          </div>
          {/* What I look at, and the projection's own window, over what it shows. */}
          <div className="flex flex-wrap items-center gap-2">
            <ViewSwitch tab={tab} onTab={setTab} />
            <div className="ml-auto flex items-center gap-2">{screenButton}</div>
          </div>
          {/* Only what is shown scrolls: the lobby's controls above stay in sight. */}
          <div className="flex min-w-0 flex-col gap-3 lg:min-h-0 lg:flex-1 lg:overflow-x-hidden lg:overflow-y-auto">
            {tab === 'screen' ? (
              // The projection's 16:9, scaled to the column. The console's own session: a
              // second one would re-join the room on the host's socket.
              // In the room's language, as the projection speaks it (#209).
              <InAudienceLanguage tag={view.language}>
                <ScaledStage className="rounded-xl border">
                  <ScreenSurface pin={pin} view={view} socket={socket} role="preview" fit="box" />
                </ScaledStage>
              </InAudienceLanguage>
            ) : tab === 'player' ? (
              <InAudienceLanguage tag={view.language}>
                <ParticipantPreview view={view} pin={pin} />
              </InAudienceLanguage>
            ) : previewed ? (
              // The question as the room sees it, at scale: its pictures and answers keep their
              // proportions. Under it, what only the host sees takes the height left.
              <div className="flex min-w-0 flex-col gap-3 lg:min-h-0 lg:flex-1">
                <InAudienceLanguage tag={view.language}>
                  <ScaledStage className="shrink-0 rounded-xl border">
                    <ScreenSurface pin={pin} view={view} socket={socket} role="preview" fit="box" />
                  </ScaledStage>
                </InAudienceLanguage>
                <div className="flex min-h-0 flex-col gap-3 rounded-xl border p-4 lg:flex-1 lg:overflow-y-auto">
                  {centre}
                </div>
              </div>
            ) : (
              // The console in the projection's 16:9, as its own preview: a slide brings its own.
              <div
                className={cn(
                  'flex min-w-0 flex-col gap-5',
                  phase === 'lobby' || state === 'SLIDE_SHOW'
                    ? 'lg:min-h-0 lg:flex-1'
                    : // Strictly 16:9 from a tablet up, its picture giving way so the rest fits;
                      // on a phone it takes the height it needs.
                      // Its answers are sized in em: on a phone a smaller base keeps their words whole.
                      'shrink-0 rounded-xl border p-5 max-md:-mx-3 max-md:rounded-none max-md:border-x-0 max-md:px-3 max-md:text-[0.75rem] max-md:[&_.qd-answer]:gap-[0.4em] max-md:[&_.qd-answer]:px-[0.6em] md:aspect-video md:overflow-y-auto',
                )}
              >
                {centre}
              </div>
            )}
          </div>
        </div>
        {sideColumns}
        {/* Under what it drives, the centre, beside the columns going down to the end: its
            primary action never strays far from the stage. */}
        <ActionBar
          controls={controls}
          phase={phasePill}
          status={status}
          autoplay={autoplay}
          primary={primary}
        />
      </div>
    </section>
  );
}

/**
 * The console's action bar, the same on every screen so the hands never search:
 * on the left what decides when to move on — the pace, stopping, where the room is —
 * on the right the one primary action. Nothing else sits next to it (UI system §2.1).
 */
function ActionBar({
  controls,
  phase,
  status,
  autoplay,
  primary,
}: {
  controls?: React.ReactNode;
  phase?: React.ReactNode;
  status?: React.ReactNode;
  /** Whether the game moves on by itself: read with the primary action, so it sits beside it. */
  autoplay?: React.ReactNode;
  primary?: React.ReactNode;
}) {
  return (
    // Short of room (a narrow centre), where the room is goes on a line of its own above:
    // the controls stay on the left, autoplay and the primary action on the right. Between
    // the two, it takes the room left and wraps its status there, down to 12rem.
    <div className="bg-background/95 supports-[backdrop-filter]:bg-background/80 @container sticky bottom-0 z-10 -mx-6 max-lg:mx-0 md:max-lg:px-0 mt-auto flex flex-wrap items-center max-md:flex-nowrap gap-3 border-t px-6 py-3 max-md:gap-2 max-md:px-4 backdrop-blur lg:col-start-1 lg:row-start-2 lg:mx-0 lg:px-0">
      {controls}
      {controls && (phase || status) ? (
        <span className="bg-border hidden h-6 w-px @[48rem]:block" aria-hidden />
      ) : null}
      {/* On a phone the bar is one line: the phase between the controls and the action, its
          status left out (the panes in the top bar carry the key figures). */}
      <div className="text-muted-foreground flex min-w-0 items-center gap-3 text-sm md:@max-[48rem]:order-first md:@max-[48rem]:basis-full @[48rem]:min-w-48 @[48rem]:flex-1 @[48rem]:basis-0">
        {phase}
        <span className="contents max-md:hidden">{status}</span>
      </div>
      {/* On a phone the primary action takes a regular button's size and cuts a long name
          short ("…"): the bar stays one line. */}
      <div className="ml-auto flex items-center gap-3 max-md:min-w-0 max-md:gap-2">
        {autoplay}
        <div className="flex min-w-0 items-center max-md:[&_*]:min-w-0 max-md:[&_button]:block max-md:[&_button]:h-9 max-md:[&_button]:truncate max-md:[&_button]:px-3 max-md:[&_button]:text-sm max-md:[&_svg]:hidden">
          {primary}
        </div>
      </div>
    </div>
  );
}

/** The console's phases, as the frame names them (UI system §2.1). */
type PhaseKey =
  | 'lobby'
  | 'media'
  | 'slide'
  | 'question'
  | 'reveal'
  | 'leaderboard'
  | 'review'
  | 'podium';
type SideTab = 'outline' | 'players';

/** A step of the quiz, as the outline lists it: slides among the questions. */
const OUTLINE_MEDIA_ICON: Record<OutlineMedia, LucideIcon> = {
  image: ImageIcon,
  video: Video,
  audio: Music,
};

type OutlineStep =
  | { kind: 'slide'; slide: OutlineSlide }
  | { kind: 'question'; question: OutlineQuestion };

/** Every step in playing order: each question preceded by the slides placed before it. */
function outlineSteps(questions: OutlineQuestion[], slides: OutlineSlide[]): OutlineStep[] {
  const steps: OutlineStep[] = [];
  for (let qi = 0; qi <= questions.length; qi++) {
    for (const slide of slides.filter((s) => s.beforeQuestionIndex === qi)) {
      steps.push({ kind: 'slide', slide });
    }
    if (qi < questions.length) steps.push({ kind: 'question', question: questions[qi] });
  }
  return steps;
}

/** Where the view stands in the steps: -1 before the first, the count after the last. */
function stepPosition(steps: OutlineStep[], view: GameView): number | null {
  if (view.state === 'LOBBY' || view.state === null) return -1;
  if (view.state === 'PODIUM') return steps.length;
  if (view.state === 'SLIDE_SHOW' && view.slide) {
    const i = steps.findIndex(
      (s) => s.kind === 'slide' && s.slide.slideIndex === view.slide!.slideIndex,
    );
    return i >= 0 ? i : null;
  }
  const i = steps.findIndex(
    (s) => s.kind === 'question' && s.question.index === view.questionIndex,
  );
  return i >= 0 ? i : null;
}

/** The outline as a column: every step, its type and duration; played steps open again. */
function OutlineList({
  steps,
  live,
  looked,
  paused = false,
  onPick,
  onBackToLive,
}: {
  steps: OutlineStep[];
  live: number | null;
  looked: number | null;
  /** The game stands still: the live step says so, and stops moving. */
  paused?: boolean;
  onPick?: (step: GameStep) => void;
  /** While the host looks back: the live step, clicked, brings the game back to it. */
  onBackToLive?: () => void;
}) {
  const { t } = useTranslation('live');
  if (steps.length === 0) return null;
  return (
    <ol className="flex flex-col gap-1">
      {steps.map((s, i) => {
        const lookedAt = i === looked;
        // The live step stays marked while the host looks back at another one.
        const current = i === live && !lookedAt;
        const played = live !== null && i < live;
        const target: GameStep =
          s.kind === 'slide'
            ? { questionIndex: s.slide.beforeQuestionIndex, slideIndex: s.slide.slideIndex }
            : { questionIndex: s.question.index };
        const clickable = Boolean(onPick) && played && !lookedAt;
        const label =
          s.kind === 'slide' ? s.slide.title || t('control.stepSlide') : s.question.prompt;
        const meta =
          s.kind === 'slide'
            ? `${t('control.stepSlide')} · ${
                s.slide.displayDelayS === null
                  ? t('control.slideAuto', { seconds: 5 })
                  : s.slide.displayDelayS === 0
                    ? t('control.slideManual')
                    : t('control.slideAuto', { seconds: s.slide.displayDelayS })
              }`
            : `${t(`control.types.${s.question.type}`, { defaultValue: s.question.type })} · ${formatSeconds(s.question.timeLimitS)}`;
        const body = (
          <>
            <span
              className={cn(
                'grid size-6 shrink-0 place-items-center text-xs font-bold',
                // A slide's mark is drawn as the editor's list draws it: grey, filled once live.
                s.kind === 'slide'
                  ? 'bg-muted text-muted-foreground rounded'
                  : 'bg-muted rounded-full',
                current && 'bg-primary text-primary-foreground',
              )}
            >
              {s.kind === 'slide' ? <LayoutTemplate className="size-3.5" /> : s.question.index + 1}
            </span>
            <span className={cn('min-w-0 flex-1', played && !lookedAt && 'text-muted-foreground')}>
              <Markdown
                profile="inline"
                className={cn('block truncate', (current || lookedAt) && 'font-semibold')}
              >
                {label}
              </Markdown>
              {/* A question says its type by its icon too, as in the editor. */}
              <span className="text-muted-foreground flex min-w-0 items-center gap-1 text-xs">
                {s.kind === 'question' ? (
                  <QuestionTypeIcon
                    type={s.question.type}
                    className="size-3.5 shrink-0"
                    style={{ color: questionTypeColor(s.question.type) }}
                    aria-hidden
                  />
                ) : null}
                <span className="min-w-0 truncate">{meta}</span>
                {/* Its media, at the end of the line, so the host sees a video or a sound coming. */}
                <span className="ml-auto flex shrink-0 gap-1 pl-1">
                  {(s.kind === 'slide' ? s.slide.media : s.question.media)?.map((m) => {
                    const Media = OUTLINE_MEDIA_ICON[m];
                    return (
                      <Media
                        key={m}
                        className="size-3.5 shrink-0"
                        role="img"
                        aria-label={t(`control.media.${m}`)}
                      />
                    );
                  })}
                </span>
              </span>
            </span>
            {lookedAt ? (
              <Eye
                className="text-warning-text size-4 shrink-0"
                aria-label={t('control.phase.review')}
              />
            ) : current && paused ? (
              // Paused: a pause in the live icon's place, blinking slowly.
              <Pause
                className="paused-blink text-primary size-4 shrink-0"
                aria-label={t('control.pause')}
              />
            ) : current ? (
              <Radio
                className="text-primary size-4 shrink-0"
                aria-label={t('control.questionCurrent')}
              />
            ) : played ? (
              <>
                <Check
                  className={cn(
                    'text-muted-foreground size-4 shrink-0',
                    clickable && 'group-hover:hidden group-focus-visible:hidden',
                  )}
                  aria-label={t('control.questionDone')}
                />
                {/* Pointed at, a step that can be looked back at says so: the eye of review. */}
                {clickable ? (
                  <Eye
                    className="text-foreground hidden size-4 shrink-0 group-hover:block group-focus-visible:block"
                    aria-hidden
                  />
                ) : null}
              </>
            ) : null}
          </>
        );
        const row = cn(
          // A faint ground marks each step off; the current and reviewed ones colour it. Under a
          // 1080 px high screen the rows tighten, so more of the quiz shows.
          'bg-foreground/[0.04] flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left text-sm [@media(max-height:1079px)]:py-1',
          current && 'bg-primary/10',
          // Running, its row breathes; paused, it stands framed, its pause icon blinking slowly
          // (both still for a reduced motion).
          current &&
            (paused ? 'bg-primary/15 ring-primary/60 ring-1 ring-inset' : 'live-step-breathe'),
          lookedAt && 'bg-warning/20',
        );
        // Each step on its type's faint ground, as on the quiz's timeline; the live and the
        // reviewed ones keep their own.
        const tint =
          current || lookedAt
            ? undefined
            : {
                background: `color-mix(in oklab, ${
                  s.kind === 'slide' ? 'var(--timeline-slide)' : questionTypeColor(s.question.type)
                } ${played ? 10 : 20}%, transparent)`,
              };
        return (
          <li
            key={s.kind === 'slide' ? `s${s.slide.slideIndex}` : `q${s.question.index}`}
            aria-current={current ? 'step' : undefined}
          >
            {current && onBackToLive ? (
              <button
                type="button"
                title={t('control.backToLive')}
                onClick={onBackToLive}
                className={cn(row, 'hover:bg-primary/20 cursor-pointer')}
                style={tint}
              >
                {body}
              </button>
            ) : clickable ? (
              <button
                type="button"
                title={t('control.reviewHint')}
                onClick={() => onPick?.(target)}
                className={cn(row, 'group hover:bg-accent cursor-pointer')}
                style={tint}
              >
                {body}
              </button>
            ) : (
              <div className={row} style={tint}>
                {body}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** Said in the centre while the host looks back: everyone sees it, nothing is replayed. */
function ReviewBanner({ step }: { step: string }) {
  const { t } = useTranslation('live');
  return (
    <Notice
      role="status"
      icon={<Eye aria-hidden className="text-warning-text mt-0.5 size-4 shrink-0" />}
    >
      <b>{t('control.reviewBannerTitle', { step })}</b> {t('control.reviewBannerText')}
    </Notice>
  );
}

/** A setting of the lobby: a switch, its name and what it does. */
function SettingSwitch({
  checked,
  onChange,
  label,
  hint,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  hint: string;
  disabled?: boolean;
}) {
  return (
    <label
      className={cn(
        'flex items-start gap-3 rounded-lg border p-3 text-sm',
        disabled && 'opacity-60',
      )}
    >
      <Switch
        className="mt-0.5"
        checked={checked}
        disabled={disabled}
        onCheckedChange={onChange}
        aria-label={label}
      />
      <span>
        <span className="font-medium">{label}</span>
        <span className="text-muted-foreground block">{hint}</span>
      </span>
    </label>
  );
}

/**
 * Compte à rebours d'enchaînement automatique (mode auto, §8) : « suivante dans N s »
 * + barre qui se vide. Tic local 100 ms pour une barre fluide, borné sur la deadline
 * serveur autoritaire.
 */
function AutoAdvanceCountdown({ deadline, totalMs }: { deadline: number; totalMs: number }) {
  const { t } = useTranslation('live');
  const [now, setNow] = useState(() => serverNow());
  useEffect(() => {
    const id = setInterval(() => setNow(serverNow()), 100);
    return () => clearInterval(id);
  }, []);
  const remainingMs = Math.max(0, deadline - now);
  const pct = totalMs > 0 ? (remainingMs / totalMs) * 100 : 0;
  return (
    <div className="flex flex-col gap-1">
      <span className="text-muted-foreground text-sm">
        <Trans
          t={t}
          i18nKey="control.autoNextInTime"
          values={{ time: formatSeconds(Math.ceil(remainingMs / 1000)) }}
          components={{ n: <span className="tabular-nums" /> }}
        />
      </span>
      <ProgressBar pct={pct} barClassName="bg-primary" />
    </div>
  );
}

/** Barre de progression générique (piste neutre + remplissage coloré animé). */
/** Where the console has nothing left to run: why, and the way back to the quizzes. */
function SessionOver({
  message,
  muted = false,
  quizId,
  saveAsSelection,
}: {
  message: string;
  muted?: boolean;
  /** The quiz just played: its results come first once the room is closed. */
  quizId?: string | null;
  /** The room just closed, when it played quizzes: offered to keep as a selection. */
  saveAsSelection?: string;
}) {
  const { t } = useTranslation('live');
  return (
    <section className="flex flex-col items-center gap-4 py-16 text-center">
      <p className={muted ? 'text-muted-foreground' : 'text-xl font-semibold'}>{message}</p>
      {quizId ? (
        <Link
          to="/quizzes/$quizId/history"
          params={{ quizId }}
          className={cn(buttonVariants({ variant: 'default' }))}
        >
          <ChartColumn className="size-4" />
          {t('control.seeResults')}
        </Link>
      ) : null}
      {saveAsSelection ? <SaveAsSelectionButton pin={saveAsSelection} /> : null}
      <Link to="/quizzes" className="underline">
        {t('control.backToQuizzes')}
      </Link>
    </section>
  );
}

function ProgressBar({
  pct,
  barClassName,
  label,
}: {
  pct: number;
  barClassName?: string;
  label?: string;
}) {
  return (
    <div
      className="bg-muted h-2.5 w-full overflow-hidden rounded-full"
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className={cn('h-full rounded-full transition-[width] duration-300', barClassName)}
        style={{ width: `${Math.max(0, Math.min(100, pct))}%` }}
      />
    </div>
  );
}

/**
 * The room's name (renamed from its lobby, `onRename`) and the quiz played in it,
 * on one line of the console's first row.
 */
function RecapHeader({ view, onRename }: { view: GameView; onRename?: (name: string) => void }) {
  const { t } = useTranslation('live');
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const label = roomLabel(t, view.roomName, view.hostName);
  const fallback = roomLabel(t, null, view.hostName);
  const save = () => {
    setEditing(false);
    if (draft.trim() !== (view.roomName ?? '')) onRename?.(draft);
  };
  return (
    // The stage's head: a long name is cut, never pushed past the column.
    <div className="flex min-w-0 flex-1 flex-col">
      {editing ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <Input
            autoFocus
            value={draft}
            maxLength={60}
            placeholder={fallback}
            aria-label={t('control.roomNameLabel')}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={save}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setEditing(false);
            }}
            className="h-8 max-w-xs text-lg font-bold"
          />
        </form>
      ) : (
        <div className="flex items-center gap-1">
          <PageTitle className="truncate text-xl">{label}</PageTitle>
          {onRename ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-7"
              aria-label={t('control.renameRoom')}
              title={t('control.renameRoom')}
              onClick={() => {
                setDraft(view.roomName ?? '');
                setEditing(true);
              }}
            >
              <Pencil className="size-4" />
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
}

/** Liste des participants avec action de bannissement (lobby + console en jeu). */
/**
 * How far the devices waited for have loaded the next question's sound or
 * video: a count, and the projection's own state (the one that must be ready).
 */
function ReadinessLine({
  readiness,
  fallbackCount,
}: {
  readiness: MediaReadinessPayload | null;
  /** Said when nothing is waited for: how many are in. */
  fallbackCount?: number;
}) {
  const { t } = useTranslation('live');
  if (!readiness || readiness.total === 0) {
    return fallbackCount !== undefined ? (
      <span>
        {fallbackCount} {t('control.participantsConnected', { count: fallbackCount })}
      </span>
    ) : null;
  }
  const { screens } = readiness;
  const projection =
    screens.total === 0
      ? // The lobby says nothing of a projection that loads nothing.
        readiness.lobby
        ? null
        : t('control.readinessNoProjection')
      : screens.ready === screens.total
        ? t('control.readinessProjectionReady')
        : t('control.readinessProjectionLoading');
  // Short of room in the bar, the projection goes under the count, a size smaller.
  return (
    <p
      className="text-muted-foreground flex min-w-0 flex-col text-xs leading-tight @[80rem]:block @[80rem]:text-sm"
      data-testid="readiness"
    >
      <span>
        {readiness.lobby
          ? // The lobby (#104): one count, the participants.
            t('control.readyCount', { ready: readiness.ready, count: readiness.total })
          : t('control.readiness', { ready: readiness.ready, total: readiness.total })}
      </span>
      {projection ? (
        <span>
          <span className="hidden @[80rem]:inline"> · </span>
          {projection}
        </span>
      ) : null}
    </p>
  );
}

type StandingsSort = { key: 'rank' | 'nickname' | 'quizScore' | 'roomScore'; desc: boolean };

/**
 * The participants as live standings (#198): rank, avatar and nickname, the indicators
 * each in its own fixed slot, the quiz's score and the room's. Ranked by the quiz once a
 * score exists, in arrival order before; a column's header sorts by it, again to reverse.
 */
function ParticipantsList({
  players,
  scores = null,
  readiness = null,
  onBan,
}: {
  players: RosterPlayer[];
  /** Every player's scores, from the server (#198); null until told. */
  scores?: HostScoreRow[] | null;
  /** Marks the participants whose device is waited for: loaded, or still loading. */
  readiness?: MediaReadinessPayload | null;
  onBan: (playerId: string, minutes: number) => void;
}) {
  const waited = new Map(readiness?.players.map((p) => [p.playerId, p.ready]));
  // The lobby (#104): who said they are ready; a spinner while their media still load.
  const said = new Map(
    readiness?.lobby ? readiness.players.map((p) => [p.playerId, p.pressed]) : [],
  );
  const { t } = useTranslation('live');
  const [sort, setSort] = useState<StandingsSort | null>(null);
  if (players.length === 0) {
    return <p className="text-muted-foreground text-sm">{t('control.noParticipants')}</p>;
  }
  const byId = new Map(scores?.map((row) => [row.playerId, row]));
  const quizScored = scores?.some((row) => row.quizScore > 0) ?? false;
  const roomScored = scores?.some((row) => row.roomScore > 0) ?? false;
  // Ranked by the quiz once it scored, else by the room (a lobby after a quiz), else arrival.
  const order: StandingsSort | null =
    sort ??
    (quizScored
      ? { key: 'rank', desc: false }
      : roomScored
        ? { key: 'roomScore', desc: true }
        : null);
  // The rank shown is the room's when the list follows it, else the quiz's.
  const byRoom = order?.key === 'roomScore' || (!quizScored && roomScored);
  const rankOf = (row: HostScoreRow | undefined) =>
    !row ? '' : byRoom ? (roomScored ? row.roomRank : '') : quizScored ? row.quizRank : '';
  const rows = players.map((player, arrival) => ({
    player,
    arrival,
    score: byId.get(player.playerId),
  }));
  if (order) {
    const value = (row: (typeof rows)[number]): number | string =>
      order.key === 'nickname'
        ? row.player.nickname.toLocaleLowerCase()
        : order.key === 'rank'
          ? ((byRoom ? row.score?.roomRank : row.score?.quizRank) ?? players.length + row.arrival)
          : (row.score?.[order.key] ?? 0);
    rows.sort((a, b) => {
      const [x, y] = [value(a), value(b)];
      const cmp = typeof x === 'string' ? x.localeCompare(String(y)) : x - (y as number);
      // Equal scores: the server's own order (its rank), then arrival.
      const tie =
        order.key === 'roomScore'
          ? (a.score?.roomRank ?? 0) - (b.score?.roomRank ?? 0)
          : order.key === 'quizScore'
            ? (a.score?.quizRank ?? 0) - (b.score?.quizRank ?? 0)
            : 0;
      return (order.desc ? -cmp : cmp) || tie || a.arrival - b.arrival;
    });
  }
  /** A header that sorts: ascending first for the rank and the name, descending for a score. */
  const header = (key: StandingsSort['key'], label: string, className: string, name?: string) => {
    const active = order?.key === key;
    const descFirst = key === 'quizScore' || key === 'roomScore';
    return (
      <th
        scope="col"
        aria-sort={active ? (order.desc ? 'descending' : 'ascending') : 'none'}
        className={cn('px-1 py-1 font-medium', className)}
      >
        <button
          type="button"
          aria-label={name}
          onClick={() => setSort(active ? { key, desc: !order.desc } : { key, desc: descFirst })}
          className={cn(
            'hover:text-foreground inline-flex cursor-pointer items-center gap-0.5',
            active && 'text-foreground',
          )}
        >
          {/* The order is said by the header's colour and aria-sort: no arrow to make room for. */}
          {label}
        </button>
      </th>
    );
  };
  return (
    <table className="w-full table-fixed border-collapse text-sm">
      <thead className="text-muted-foreground text-xs">
        <tr>
          {header('rank', '#', 'w-7 text-left', t('control.columnRank'))}
          {header('nickname', t('control.columnParticipant'), 'text-left')}
          {/* Two status columns, headed by their sign alone: the room is the scores'. */}
          <th scope="col" className="w-5" title={t('control.columnReady')}>
            <Check className="mx-auto size-3.5" aria-label={t('control.columnReady')} />
          </th>
          <th scope="col" className="w-5" title={t('control.remote')}>
            <Wifi className="mx-auto size-3.5" aria-label={t('control.remote')} />
          </th>
          {header('quizScore', t('control.columnQuiz'), 'w-14 text-right')}
          {header('roomScore', t('control.columnTotal'), 'w-14 text-right')}
          <th scope="col" className="w-7">
            <span className="sr-only">{t('control.columnActions')}</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ player: p, score }) => (
          <tr key={p.playerId} className="hover:bg-accent/50">
            <td className="text-muted-foreground px-1 py-1 tabular-nums">{rankOf(score)}</td>
            <td className="px-1 py-1">
              <span className="flex min-w-0 items-center gap-1.5">
                <Avatar
                  name={p.avatar || p.nickname}
                  size={24}
                  ready={!!readiness?.lobby && !!waited.get(p.playerId)}
                  remote={p.presence === 'remote' ? t('control.remote') : undefined}
                />
                <span className="truncate" title={p.nickname}>
                  {p.nickname}
                </span>
              </span>
            </td>
            <td className="py-1 text-center">
              <span className="inline-flex size-3.5 align-middle">
                {readiness?.lobby ? (
                  waited.get(p.playerId) ? (
                    <Check
                      className="size-3.5 text-success-text"
                      aria-label={t('control.participantReady')}
                    />
                  ) : said.get(p.playerId) ? (
                    <Loader2
                      className="text-muted-foreground size-3.5 animate-spin"
                      aria-label={t('control.participantLoading')}
                    />
                  ) : null
                ) : waited.has(p.playerId) ? (
                  waited.get(p.playerId) ? (
                    <Check
                      className="size-3.5 text-success-text"
                      aria-label={t('control.mediaReady')}
                    />
                  ) : (
                    <Loader2
                      className="text-muted-foreground size-3.5 animate-spin"
                      aria-label={t('control.mediaLoading')}
                    />
                  )
                ) : null}
              </span>
            </td>
            <td className="py-1 text-center">
              <span className="inline-flex size-3.5 align-middle">
                {p.presence === 'remote' ? (
                  <Tooltip label={t('control.remote')}>
                    <Wifi
                      className="text-muted-foreground size-3.5"
                      aria-label={t('control.remote')}
                    />
                  </Tooltip>
                ) : null}
              </span>
            </td>
            <td className="px-1 py-1 text-right tabular-nums">{score?.quizScore ?? 0}</td>
            <td className="px-1 py-1 text-right tabular-nums">{score?.roomScore ?? 0}</td>
            <td className="py-1 text-right">
              <BanButton nickname={p.nickname} onBan={(m) => onBan(p.playerId, m)} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Bouton + `<dialog>` de confirmation pour bannir un joueur (durée en minutes, RG-12). */
function BanButton({ nickname, onBan }: { nickname: string; onBan: (minutes: number) => void }) {
  const { t } = useTranslation(['live', 'common']);
  const [open, setOpen] = useState(false);
  const [minutes, setMinutes] = useState(5);
  return (
    <>
      <Tooltip label={t('control.banTooltip', { nickname })}>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t('control.banAria', { nickname })}
          onClick={() => setOpen(true)}
          className="size-6 rounded-full"
        >
          <Trash2 className="text-destructive size-3.5" />
        </Button>
      </Tooltip>
      <ConfirmDialog
        open={open}
        destructive
        title={t('control.banConfirmTitle', { nickname })}
        description={t('control.banConfirmDescription')}
        confirmLabel={t('control.banConfirm')}
        cancelLabel={t('common:cancel')}
        onConfirm={() => {
          setOpen(false);
          onBan(minutes);
        }}
        onCancel={() => setOpen(false)}
      >
        <label className="flex items-center gap-2 text-[1em]">
          <span className="font-medium">{t('control.banDuration')}</span>
          <input
            type="number"
            min={1}
            max={1440}
            value={minutes}
            onChange={(e) => setMinutes(Math.min(1440, Math.max(1, Number(e.target.value) || 1)))}
            className="border-input w-20 rounded-md border px-2 py-1 text-[1em]"
          />
          <span className="text-muted-foreground">{t('control.banMinutes')}</span>
        </label>
      </ConfirmDialog>
    </>
  );
}

function EndGameButton({
  label,
  offerArchive,
  onConfirm,
  open: shown,
  onClose,
}: {
  label: string;
  /** Propose d'archiver les résultats (pertinent dès qu'une partie a été jouée). */
  offerArchive?: boolean;
  onConfirm: (archive: boolean) => void;
  /** Opened from the console's Stop menu: its dialog alone, no button of its own. */
  open?: boolean;
  onClose?: () => void;
}) {
  const { t } = useTranslation(['live', 'common']);
  const [own, setOwn] = useState(false);
  const controlled = shown !== undefined;
  const open = controlled ? shown : own;
  const setOpen = (v: boolean) => (controlled ? !v && onClose?.() : setOwn(v));
  const [archive, setArchive] = useState(true);
  return (
    <>
      {controlled ? null : (
        <Tooltip label={t('control.endTooltip')}>
          <Button
            type="button"
            variant="destructive-outline"
            size="sm"
            onClick={() => setOpen(true)}
          >
            <Power className="size-4" />
            {label}
          </Button>
        </Tooltip>
      )}
      <ConfirmDialog
        open={open}
        destructive
        title={t('control.endConfirmTitle', { label })}
        description={t('control.endConfirmDescription')}
        confirmLabel={label}
        cancelLabel={t('common:cancel')}
        onConfirm={() => {
          setOpen(false);
          onConfirm(offerArchive ? archive : false);
        }}
        onCancel={() => setOpen(false)}
      >
        {offerArchive ? (
          <CheckboxField
            className="rounded-md border p-3"
            checked={archive}
            onChange={setArchive}
            label={t('control.archiveLabel')}
            hint={t('control.archiveHint')}
          />
        ) : null}
      </ConfirmDialog>
    </>
  );
}

/** Pause/reprise de l'auto-progression (must-have en mode auto, §8). */
function PauseButton({
  paused,
  disabled,
  onToggle,
}: {
  paused: boolean;
  /** Nothing to hold right now: the button stays, greyed with its reason (UI system §1.1). */
  disabled?: boolean;
  onToggle: (paused: boolean) => void;
}) {
  const { t } = useTranslation('live');
  return (
    <Button
      type="button"
      variant={paused ? 'main-action' : 'outline'}
      size="sm"
      aria-pressed={paused}
      disabled={disabled}
      title={disabled ? t('control.pauseNothing') : undefined}
      onClick={() => onToggle(!paused)}
    >
      {paused ? <Play className="size-4" /> : <Pause className="size-4" />}
      {/* On a phone its icon alone, its name kept for screen readers. */}
      <span className="max-md:sr-only">{paused ? t('control.resume') : t('control.pause')}</span>
      {/* Its key, said while the bar has room (the bar is its container). */}
      <kbd className="text-muted-foreground rounded border px-1 text-[0.65rem] font-normal max-md:hidden @max-[44rem]:hidden">
        {t('control.spaceKey')}
      </kbd>
    </Button>
  );
}

/** Closes the game to new participants, or reopens it — same switch as the lobby's. */
function LockButton({
  locked,
  onToggle,
  compact = false,
}: {
  locked: boolean;
  onToggle: (locked: boolean) => void;
  /** Beside the tabs, short of room: its padlock alone, said by its tooltip. */
  compact?: boolean;
}) {
  const { t } = useTranslation('live');
  return (
    <Tooltip label={locked ? t('control.unlockTooltip') : t('control.lockTooltip')}>
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-pressed={locked}
        aria-label={t('control.lockLabel')}
        className={cn(compact && 'px-2')}
        onClick={() => onToggle(!locked)}
      >
        {/* Green while newcomers get in, red once closed to them. */}
        {locked ? (
          <Lock className="text-destructive size-4" />
        ) : (
          <LockOpen className="text-success size-4" />
        )}
        {compact ? null : locked ? t('control.locked') : t('control.lock')}
      </Button>
    </Tooltip>
  );
}

/**
 * Whether the home page lists the lobby (`LOBBY_LISTING`), beside its PIN and its
 * participants: the host sees it with the lobby's own information, and switches
 * it at any time. Shown only when the instance lists lobbies.
 */
function ListedButton({ listed, onToggle }: { listed: boolean; onToggle: (on: boolean) => void }) {
  const { t } = useTranslation('live');
  return (
    <Tooltip label={listed ? t('control.listedOnTooltip') : t('control.listedOffTooltip')}>
      <button
        type="button"
        aria-pressed={listed}
        aria-label={t('control.listed')}
        onClick={() => onToggle(!listed)}
        className={cn(
          'hover:bg-accent flex items-center gap-1.5 rounded-full px-2.5 py-1 text-sm',
          listed ? 'bg-primary/15 text-primary' : 'bg-muted text-muted-foreground',
        )}
      >
        <House className="size-4" aria-hidden />
        {listed ? t('control.listedOn') : t('control.listedOff')}
      </button>
    </Tooltip>
  );
}

/**
 * Whether the room's screens move between steps (UI system §1.8): the host sees
 * what the projector copes with, and switches it for every screen at once — a
 * switch, like Autoplay, so on and off read apart.
 */
/** Ajustement du chrono en direct : [-5 -1 ⏱ +1 +5] (§8). */
function ChronoControls({
  clock,
  onAdjust,
}: {
  clock: QuestionClock | null;
  onAdjust: (deltaS: number) => void;
}) {
  const { t } = useTranslation('live');
  return (
    <div className="qd-chrono flex items-center gap-1.5">
      {CHRONO_STEPS.filter((s) => s < 0).map((s) => (
        <Button key={s} type="button" variant="outline" size="sm" onClick={() => onAdjust(s)}>
          {s}
        </Button>
      ))}
      <span
        className={cn(
          'min-w-14 text-center text-2xl font-bold tabular-nums',
          clock?.paused && 'opacity-60',
          clock?.reading && 'text-destructive',
        )}
        aria-label={clock?.listening ? t('screen.listening') : t('control.timeRemaining')}
      >
        {clock?.listening ? '🎧' : clock?.paused ? '⏸' : '⏱'} {clock?.remaining ?? '—'}
      </span>
      {CHRONO_STEPS.filter((s) => s > 0).map((s) => (
        <Button key={s} type="button" variant="outline" size="sm" onClick={() => onAdjust(s)}>
          +{s}
        </Button>
      ))}
    </div>
  );
}

/** How long a second Next is taken for the same click (ms). */
const NEXT_DEBOUNCE_MS = 800;

type HostTab = 'control' | 'screen' | 'player';

/** Where a key belongs to the element that has the focus, not to the console's shortcuts. */
const INTERACTIVE =
  'input, textarea, select, button, a, [role="tab"], [role="slider"], [role="switch"], [contenteditable="true"], dialog';
/** A key pressed on a control is the control's (Tab moves the focus, Space presses it). */
const onControl = (e: KeyboardEvent) =>
  e.target instanceof Element && !!e.target.closest(INTERACTIVE);

/** The three views of the session, a switch of the first row. */
function ViewSwitch({ tab, onTab }: { tab: HostTab; onTab: (t: HostTab) => void }) {
  const { t } = useTranslation('live');
  const tabs: { id: HostTab; label: string; icon: React.ReactNode }[] = [
    { id: 'control', label: t('control.tabs.control'), icon: <MonitorPlay className="size-4" /> },
    { id: 'screen', label: t('control.tabs.screen'), icon: <Eye className="size-4" /> },
    { id: 'player', label: t('control.tabs.player'), icon: <Smartphone className="size-4" /> },
  ];
  return (
    <div
      role="tablist"
      aria-label={t('control.viewSwitch')}
      className="bg-muted flex rounded-lg p-0.5 text-sm"
    >
      {tabs.map((x) => (
        <button
          key={x.id}
          type="button"
          role="tab"
          aria-selected={tab === x.id}
          // Its name, also when the label is hidden on a small screen (icon only).
          aria-label={x.label}
          onClick={() => onTab(x.id)}
          className={cn(
            'flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors',
            tab === x.id
              ? 'bg-background shadow-sm'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {x.icon}
          <span className="hidden sm:inline">{x.label}</span>
        </button>
      ))}
    </div>
  );
}

/**
 * What the room sees and hears, set once a session (the lobby's sounds, the screens' language
 * and animations):
 * behind a gear, in one dialog, one tab a kind. A muted room says so on its volume button.
 */
const ROOM_TABS = ['audio', 'music', 'effects', 'screens'] as const;
type RoomTab = (typeof ROOM_TABS)[number];
const isRoomTab = (v: unknown): v is RoomTab => ROOM_TABS.includes(v as RoomTab);

function RoomSettingsButton({
  sounds,
  roomAudio,
  musicSettings,
  musicActions,
  theme,
  onSounds,
  motion,
  onMotion,
  language,
  onLanguage,
}: {
  sounds: React.ComponentProps<typeof GameSoundsControls>['sounds'] | null | undefined;
  /** What the room hears, from its projection: the volume button's meter. */
  roomAudio: RoomAudioPayload | null;
  musicSettings: React.ComponentProps<typeof GameSoundsControls>['musicSettings'];
  musicActions: React.ComponentProps<typeof GameSoundsControls>['musicActions'];
  theme: React.ComponentProps<typeof GameSoundsControls>['theme'];
  onSounds: React.ComponentProps<typeof GameSoundsControls>['onChange'];
  /** Whether the screens move between steps; a slow projector wants them still. */
  motion: boolean;
  onMotion: (on: boolean) => void;
  /** The audience's language for the whole room (#209); '' = each quiz's. */
  language: string;
  onLanguage: (language: string) => void;
}) {
  const { t, i18n } = useTranslation('live');
  const [open, setOpen] = useState(false);
  // The tab open stays for the tab's visit; without sounds, only the screens are there.
  const [tab, setTab] = useSessionState('quizdock.console.roomSettingsTab', 'audio', isRoomTab);
  const shown = sounds ? tab : 'screens';
  return (
    <>
      {sounds ? (
        <RoomVolumeButton
          sounds={sounds}
          audio={roomAudio}
          onChange={onSounds}
          onMore={() => {
            setTab('audio');
            setOpen(true);
          }}
        />
      ) : null}
      <Tooltip label={t('control.roomSettings')}>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="px-2"
          aria-label={t('control.roomSettings')}
          onClick={() => setOpen(true)}
        >
          <Settings className="size-4" />
        </Button>
      </Tooltip>
      <SimpleDialog open={open} title={t('control.roomSettings')} onClose={() => setOpen(false)}>
        {/* One tab a kind of setting: what the projection plays, its music, its effects,
            its motion. A muted room, or its muted music, says so on its tab. */}
        <Tabs
          label={t('control.roomSettings')}
          items={[
            ...(sounds
              ? [
                  {
                    id: 'audio' as const,
                    label: (
                      <>
                        {t('control.roomTabs.audio')}
                        {sounds.muted ? (
                          <VolumeX
                            className="text-destructive size-3.5"
                            aria-label={t('control.sounds.roomMuted')}
                          />
                        ) : null}
                      </>
                    ),
                  },
                  {
                    id: 'music' as const,
                    label: (
                      <>
                        {t('control.roomTabs.music')}
                        {sounds.musicMuted ? (
                          <VolumeX
                            className="text-destructive size-3.5"
                            aria-label={t('control.sounds.musicMutedState')}
                          />
                        ) : null}
                      </>
                    ),
                  },
                  { id: 'effects' as const, label: t('control.roomTabs.effects') },
                ]
              : []),
            { id: 'screens' as const, label: t('control.roomTabs.screens') },
          ]}
          value={shown}
          onChange={setTab}
          // The tallest tab sets the height, capped: the tabs never move.
          panelClassName="max-h-[60dvh] overflow-y-auto"
          panel={(id) =>
            id === 'screens' ? (
              <div className="flex flex-col gap-3">
                {/* The audience's screens (#209): the quiz's language, or one for the whole
                    room. Not what the session records: it changes during a quiz too. */}
                <label className="flex flex-col gap-2 rounded-md border px-3 py-2 text-sm">
                  <span className="font-semibold">{t('control.audienceLanguageLabel')}</span>
                  <Select
                    className="h-8 w-auto max-w-full min-w-0"
                    value={language}
                    aria-label={t('control.audienceLanguageLabel')}
                    onChange={(e) => onLanguage(e.target.value)}
                  >
                    <option value="">{t('control.audienceLanguageQuiz')}</option>
                    {supportedLngs.map((lang) => (
                      <option key={lang} value={lang}>
                        {languageName(lang, i18n.language)}
                      </option>
                    ))}
                  </Select>
                  <span className="text-muted-foreground text-xs">
                    {t('control.audienceLanguageHint')}
                  </span>
                </label>
                <label className="flex items-center gap-3 rounded-md border px-3 py-2">
                  <Switch
                    checked={motion}
                    onCheckedChange={onMotion}
                    aria-label={t('control.motion')}
                  />
                  <span className="flex flex-col">
                    <span className="text-sm font-semibold">{t('control.motion')}</span>
                    <span className="text-muted-foreground text-xs">
                      {motion ? t('control.motionOnTooltip') : t('control.motionOffTooltip')}
                    </span>
                  </span>
                </label>
              </div>
            ) : sounds ? (
              <GameSoundsControls
                sounds={sounds}
                theme={theme}
                onChange={onSounds}
                part={id}
                musicSettings={musicSettings}
                musicActions={musicActions}
              />
            ) : null
          }
        />
      </SimpleDialog>
    </>
  );
}
