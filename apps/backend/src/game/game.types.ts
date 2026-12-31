import type {
  LiveInteraction,
  LiveValue,
  MediaPosition,
  MediaStyle,
  MusicPeriod,
  MusicPeriods,
  MusicPreset,
  QuestionHint,
  AnswerValue,
  AudioTarget,
  FiftySynth,
  HintSynth,
  LoudnessTarget,
  PlayerPresence,
  GameMode,
  LiveAudio,
  LiveQuestionMedia,
  OptionColor,
  OptionShape,
  ParticipantAccess,
  PointsMode,
  QuestionScoring,
  QuestionType,
  RoomMusicSetting,
  SessionNotice,
  SlideBackground,
  SlideVideo,
  SlideBlock,
  SlideTextTone,
  ThemeValues,
} from '@quiz-dock/contracts';
import {
  AUDIO_TARGET_DEFAULT,
  FIFTY_SYNTHS,
  HINT_SYNTHS,
  LOUDNESS_TARGET_LUFS,
  silentMusic,
} from '@quiz-dock/contracts';
import type { GameId } from './game.keys';

/**
 * Snapshot serveur du quiz (SPECIFICATIONS §8 / mémoire gameplay-v0-3).
 *
 * Construit une fois au `host:create` et stocké dans l'état Redis. La boucle live
 * tourne EXCLUSIVEMENT sur ce snapshot : immune aux édits/suppressions en cours de
 * partie, aucun hit DB par question, et c'est **ici seulement** que vivent les
 * bonnes réponses côté serveur (anti-triche §7 — jamais diffusées avant `reveal`).
 */
export interface SnapshotOption {
  id: string;
  text: string | null;
  color: OptionColor;
  shape: OptionShape;
  media: { url: string; kind: 'image'; alt?: string | null } | null;
  /** Secret serveur — JAMAIS envoyé au client avant `question:reveal`. */
  isCorrect: boolean;
  /** Position correcte (type `ordering`) — secret serveur. */
  correctOrderIndex: number | null;
}

export interface SnapshotQuestion {
  id: string;
  orderIndex: number;
  type: QuestionType;
  prompt: string;
  media: LiveQuestionMedia;
  timeLimitS: number;
  /** Auto-mode delay on this REVEAL in seconds (#6); null = engine default. */
  revealDelayS: number | null;
  /** Listen first: the answers open when the media ends (frozen with the substance). */
  /** Its hint (SPECIFICATIONS-HINTS); absent = none. Its text never leaves before it is revealed. */
  hint?: SnapshotHint;
  /** Its 50:50: the options it strikes, by id; absent = none. They never leave before it is revealed. */
  fifty?: SnapshotFifty;
  timerAfterMedia?: boolean;
  /** Markdown shown at REVEAL only (#5) — never part of `question:start`. */
  answerExplanation: string | null;
  /** Optional full-cover background (image or gradient) with its text contrast. */
  background: SlideBackground | null;
  textTone: SlideTextTone;
  textOutline: boolean;
  /** Points de base déjà résolus depuis `pointsMode` (1000 / 2000 / 0 — §5). */
  basePoints: number;
  /** `fixed`: full base points, no speed weighting. Absent = standard weighting. */
  pointsMode?: PointsMode;
  /** Per-type scoring rule (`standard` when absent — snapshots from before the field). */
  scoring?: QuestionScoring;
  /** Cible numérique (type `numeric`) — secret serveur. */
  numericValue: number | null;
  numericTolerance: number | null;
  /** Réponses acceptées **normalisées** (type `text_input`) — secret serveur. */
  acceptedAnswersNormalized: string[];
  /**
   * Its QTI item, what its answers are graded on — server secret, its key included. Absent
   * in a snapshot from before it: written from the fields here.
   */
  item?: string;
  /**
   * How it is answered, and its right values — server secret until the reveal — read from
   * its item when the game opens. Absent in a snapshot from before them (`liveOf`).
   */
  interaction?: LiveInteraction;
  correct?: LiveValue[];
  /** image_choice: several pictures may be right (absent = one, older snapshots). */
  multiSelect?: boolean;
  options: SnapshotOption[];
}

/**
 * Content slide (#7) in the live sequence. `beforeQuestionIndex` is the index of
 * the question it precedes (`questions.length` = after the last one).
 */
export interface SnapshotSlide {
  id: string;
  beforeQuestionIndex: number;
  /** Blocks with image URLs resolved (the client never needs a media id). */
  blocks: SlideBlock[];
  background: SlideBackground | null;
  /** A video filling the slide behind its content (#125), over its background. */
  video?: SlideVideo | null;
  /** Its picture, and where it or the video sits (SPECIFICATIONS-STEP-EDITOR). */
  image?: { url: string; alt: string | null } | null;
  position?: MediaPosition;
  style?: MediaStyle;
  /** The slide's sound (#125); never with a video that plays its own. */
  audio?: LiveAudio | null;
  /**
   * How long the slide stays at least in auto mode from its media's start: its
   * timed media, then the quiz's pause after it (#125); null when nothing is timed.
   */
  mediaHoldMs?: number | null;
  textTone: SlideTextTone;
  textOutline: boolean;
  displayDelayS: number | null;
}

export interface QuizSnapshot {
  /** Its shape's version (`SNAPSHOT_VERSION`); absent on a snapshot written before it: 1. */
  version?: number;
  quizId: string;
  title: string;
  description: string | null;
  language: string;
  /** End-of-session rating allowed (§2.11). */
  feedbackEnabled: boolean;
  questions: SnapshotQuestion[];
  /** Sorted by (beforeQuestionIndex, orderIndex). */
  slides: SnapshotSlide[];
  /** The credits of the media it plays, shown at the podium (#53; absent before it). */
  credits?: string[];
  /** Its look on the live screens, resolved when the game opens (docs/themes.md; absent before it). */
  theme?: ThemeValues;
  /** Another host's shared quiz, presented as it is: the game keeps nothing (`keepResults`). */
  borrowed?: true;
}

/**
 * Who a player is in the room (Redis hash `room:{pin}:players`). What they score
 * belongs to each game (`PlayerScore`), never to the room.
 */
export interface PlayerRecord {
  nickname: string;
  /** Graine d'avatar (multiavatar) — cosmétique ; défaut = pseudo. */
  avatar: string;
  /** Compte lié si participant authentifié, sinon `null` (invité). */
  userId: string | null;
  connected: boolean;
  /** ms epoch d'arrivée (départage des égalités §5). */
  joinedAt: number;
  /** RTT/2 mesuré au join (compensation latence §6). */
  latencyMs: number;
  /** Where they follow the game from; `room` when absent (records made before it existed). */
  presence?: PlayerPresence;
}

/** A player's score in one game (Redis hash `game:{id}:scores`). */
export interface PlayerScore {
  score: number;
  streak: number;
  /** Sum of time saved against each answered question's limit (ms); absent before #259. */
  answerTimeSavedMs?: number;
}

/**
 * The room (Redis hash `room:{pin}`): who hosts it, the game it plays, and what
 * the players were told when they came in.
 */
export interface RoomMeta {
  roomId: string;
  hostUserId: string;
  /** The game the room plays (the last one, once it is over). */
  gameId: GameId;
  /** The game before it, when the host moved on: its podium's ratings may still arrive. */
  previousGameId?: GameId;
  fullCapture: boolean;
  personalTracking: boolean;
  pickOwnName: boolean;
  participantAccess: ParticipantAccess;
  joinLocked: boolean;
  /** The presence ticked ahead on the join form; each participant may pick the other. */
  defaultPresence: PlayerPresence;
  /** Base URL of the invitations (QR, link) chosen by the host; '' = each screen's own origin. */
  joinBaseUrl: string;
  /** When the room opened (ms epoch); each game keeps its own `createdAt`. */
  openedAt: number;
  /** The room's own name, chosen by the host; '' = the default ("<host>'s room", shown by the screens). */
  name: string;
  /** The host's display name when the room opened, for that default. */
  hostName: string;
  /** The room's game sounds (#93): what the host set, and what the screens are sent. */
  sounds: RoomSounds;
  /** Whether the room's screens move between steps (UI system §1.8); the host switches it. */
  motion: boolean;
  /** The language of the audience's screens chosen by the host (#209); '' = each quiz's. */
  audienceLanguage: string;
  /** The selection the room was opened from (SPECIFICATIONS-SELECTION); absent or '' = none. */
  selectionId?: string;
  /** Listed on the home page (`LOBBY_LISTING`); the host takes it off, or back, at any time. */
  listed: boolean;
  /**
   * A solo game (SPECIFICATIONS-SOLO): the host is its one participant, with no console;
   * that participant's device stands for the host. Absent on older rooms: false.
   */
  solo?: boolean;
}

/** The room's game sounds as kept: the host's choices (media ids) and their URLs. */
export interface RoomSounds {
  tick: boolean;
  gong: boolean;
  countdown: boolean;
  ding: boolean;
  hint: boolean;
  fifty: boolean;
  hintSynth: HintSynth;
  fiftySynth: FiftySynth;
  tickId: string;
  gongId: string;
  dingId: string;
  countdownId: string;
  hintId: string;
  fiftyId: string;
  tickUrl: string | null;
  gongUrl: string | null;
  dingUrl: string | null;
  countdownUrl: string | null;
  hintUrl: string | null;
  fiftyUrl: string | null;
  /** The music of each period (SPECIFICATIONS-MEDIA §9.3), its sounds with their media ids. */
  music: MusicPeriods;
  musicPreset: MusicPreset;
  musicUnderStep: number;
  sfxLevel: number;
  musicLevel: number;
  musicMuted: boolean;
  sfxMuted: boolean;
  mediaLevel: number;
  mediaMuted: boolean;
  muted: boolean;
  /** The room's master over every bus, 0..1 (the console's volume button). */
  masterLevel: number;
  /** The host's saved setting the music came from (picked, then maybe changed). */
  musicSetting: RoomMusicSetting | null;
  /** Which devices play the room's sound (SPECIFICATIONS-MEDIA §11). */
  audioTarget: AudioTarget;
  /** The level every sound of the room is brought to, LUFS (§11). */
  loudnessTargetLufs: LoudnessTarget;
}

/**
 * A new room's sounds: none. The host turns on the ones they want (in a large room a
 * tick per answer is noise, and a silent room asks the projection for no sound unlock).
 */
export const DEFAULT_ROOM_SOUNDS: RoomSounds = {
  tick: false,
  gong: false,
  countdown: false,
  ding: false,
  hint: false,
  fifty: false,
  hintSynth: HINT_SYNTHS[0],
  fiftySynth: FIFTY_SYNTHS[0],
  tickId: '',
  gongId: '',
  dingId: '',
  countdownId: '',
  hintId: '',
  fiftyId: '',
  tickUrl: null,
  gongUrl: null,
  dingUrl: null,
  countdownUrl: null,
  hintUrl: null,
  fiftyUrl: null,
  // No music until the host picks a sound: then it plays while players answer (#93).
  music: silentMusic(),
  musicPreset: 'answers',
  // Under a step's own sound the music makes way (§9: never two sounds laid over each other).
  musicUnderStep: 0,
  sfxLevel: 0.8,
  musicLevel: 1,
  musicMuted: false,
  sfxMuted: false,
  // The quiz's own sound at full level: the loudness target already evens it out.
  mediaLevel: 1,
  mediaMuted: false,
  muted: false,
  masterLevel: 1,
  musicSetting: null,
  audioTarget: AUDIO_TARGET_DEFAULT,
  loudnessTargetLufs: LOUDNESS_TARGET_LUFS,
};

/** A lobby as the home page lists it (`LOBBY_LISTING`): what a passer-by needs to pick it. */
export interface ListedLobby {
  pin: string;
  /** The room's own name, null for the default ("<host>'s lobby", said by the page). */
  roomName: string | null;
  hostName: string;
  /** The quiz it plays, or played last. */
  quizTitle: string;
  /** A quiz under way; false while the lobby waits. */
  playing: boolean;
  playerCount: number;
  participantAccess: ParticipantAccess;
}

/** A quiz the home page offers to play alone (`SOLO_LISTING`, SPECIFICATIONS-SOLO). */
export interface ListedSoloQuiz {
  id: string;
  title: string;
  description: string | null;
  coverMediaId: string | null;
  language: string;
  questionCount: number;
  /** Its length at the auto pace, estimated (s), as the library says it. */
  durationS: number;
  ownerName: string;
}

/** A selection the home page offers to play alone: the quizzes of it anyone may play. */
export interface ListedSoloSelection {
  id: string;
  name: string;
  description: string | null;
  /** Its own picture; null = the fan of its quizzes. */
  coverMediaId: string | null;
  ownerName: string;
  quizzes: ListedSoloQuiz[];
}

/** The room fields, as the game view (`GameMeta`) carries them. */
export const ROOM_FIELDS = [
  'roomId',
  'hostUserId',
  'gameId',
  'previousGameId',
  'fullCapture',
  'personalTracking',
  'pickOwnName',
  'participantAccess',
  'joinLocked',
  'defaultPresence',
  'joinBaseUrl',
  'openedAt',
  'name',
  'hostName',
  'sounds',
  'motion',
  'audienceLanguage',
  'selectionId',
  'listed',
  'solo',
] as const;

/**
 * The game a room is playing, as the engine reads it: its own hash
 * (`game:{id}`) merged with the room's (`room:{pin}`).
 */
export interface GameMeta {
  /** The game's id, the key of its state. */
  id: GameId;
  /** The room it is played in. */
  roomId: string;
  /** The room's name ('' = the default) and its host's name. */
  roomName: string;
  hostName: string;
  quizId: string;
  hostUserId: string;
  state: string;
  currentIndex: number;
  totalQuestions: number;
  fullCapture: boolean;
  /** Suivi individuel (RG-16) : `false` = aucun résultat par participant archivé. */
  personalTracking: boolean;
  /** Les participants choisissent leur nom affiché ; sinon il vient du compte (RG-15). */
  pickOwnName: boolean;
  /**
   * How participants get in, fixed at creation (#57): `open` = the PIN and a
   * nickname alone, every player a guest even when signed in.
   */
  participantAccess: ParticipantAccess;
  /** Closed to new participants by the host (reconnections still get in). */
  joinLocked: boolean;
  /** The presence ticked ahead on the join form, from the room. */
  defaultPresence: PlayerPresence;
  /** A solo game (SPECIFICATIONS-SOLO), from the room. */
  solo?: boolean;
  /**
   * `questionStartedAt − mediaStartAt` for the current question, null when it plays
   * nothing: kept as a distance so a pause, which moves `questionStartedAt`, moves
   * the media's start with it.
   */
  mediaLeadMs?: number | null;
  /** End of the media wait (ms epoch) while in `MEDIA_LOADING`, 0 otherwise. */
  mediaWaitUntil?: number;
  /** When the next quiz's lobby starts on its own (ms epoch, #198); 0 = no countdown. */
  lobbyStartAt?: number;
  title: string;
  language: string;
  createdAt: number;
  /** Timings serveur autoritatifs de la question courante (§6), 0 hors ANSWERING. */
  questionStartedAt: number;
  questionEndsAt: number;
  /** Rythme de progression (§8). `manual` par défaut (l'hôte enchaîne). */
  mode: GameMode;
  /** Auto-progression suspendue par l'hôte (et chrono gelé en ANSWERING). */
  paused: boolean;
  /**
   * Chrono de la question gelé : ms restantes figées dans `pausedRemainingMs`.
   * Primitive partagée par la pause hôte (§8) et le `HOST_DISCONNECTED` (§7.1) —
   * idempotente pour que les deux puissent s'imbriquer sans s'écraser.
   */
  clockFrozen: boolean;
  /** Deadline (ms epoch) de l'enchaînement auto en cours sur un reveal (§8), 0 sinon. */
  autoNextAt?: number;
  /**
   * Index of the slide on screen while `state === SLIDE_SHOW` (#7), or waited for
   * while `MEDIA_LOADING` precedes a slide (#125); -1 otherwise.
   */
  slideIndex?: number;
  /** When the slide's videos and sound start (server ms epoch; #125), 0 when it plays none. */
  slideMediaStartAt?: number;
  /** When the game was paused on a slide that plays (#125), 0 otherwise: the start moves by the pause. */
  slidePausedAt?: number;
  /** Duration (ms) of the auto-next countdown armed at `autoNextAt` (#6). */
  autoNextMs?: number;
  /** The music period the armed auto-next leads to (SPECIFICATIONS-MEDIA §9.3), '' when none is armed. */
  autoNextPeriod?: MusicPeriod | '';
  /** The host turned the game's hints off (SPECIFICATIONS-HINTS); on by default. */
  hintsOff?: boolean;
  /** When the current question's hint was revealed (ms epoch), 0 while it is not. */
  hintRevealedAt?: number;
  /** The revealed hint is hidden by the host: its sound paused meanwhile. */
  hintHidden?: boolean;
  /** When the host hid it (ms epoch), 0 while shown: its sound waits from then. */
  hintHiddenAt?: number;
  /**
   * How much later than its reveal its sound starts (ms): the time it was hidden, or a
   * replay. Apart from `hintRevealedAt`, which the points are reckoned from.
   */
  hintMediaShiftMs?: number;
  /** When the current question's 50:50 was revealed (ms epoch), 0 while it is not. */
  fiftyRevealedAt?: number;
  /** État figé avant `HOST_DISCONNECTED` (pour la reprise §7.3). */
  prevState?: string;
  /** ms de question restantes, figées quand `clockFrozen` (pause ou §7.1). */
  pausedRemainingMs?: number;
  /** Step shown again by the host (`q<i>` / `s<i>`), '' when the screens follow the live position. */
  reviewStep?: string;
  /** Base URL of the invitations (QR, link) chosen by the host; '' = each screen's own origin. */
  joinBaseUrl?: string;
  /** The selection the room was opened from (SPECIFICATIONS-SELECTION), if any. */
  selectionId?: string;
  /**
   * False when the game plays another host's shared quiz as it is
   * (SPECIFICATIONS-SHARED-PLAY): nothing of it reaches PostgreSQL but its ratings,
   * without nicknames. Absent = true.
   */
  keepResults?: boolean;
}

/** The fields of the game hash (`game:{id}`): everything in `GameMeta` the room does not hold. */
export type GameFields = Omit<GameMeta, 'id' | 'roomName' | (typeof ROOM_FIELDS)[number]>;

/** A hint as the game plays it: its media resolved, and how long its sound holds the question. */
export type SnapshotHint = QuestionHint & {
  imageUrl?: string;
  video?: { url: string; gainDb: number; durationMs?: number };
  audio?: LiveAudio;
  /** Its sound's length, then the quiz's pause (ms): the question lasts at least that from it. */
  holdMs?: number;
};

/** What a question's hint and 50:50 cost in a session (`question_result_stat.hints`). */
export interface QuestionHintStats {
  hint?: { atMs: number; after: number; lost: number };
  fifty?: { atMs: number; after: number; lost: number; struck: number };
}

/** A 50:50 as the game plays it: when it comes, what it costs, the options it strikes. */
export interface SnapshotFifty {
  afterS: number;
  penaltyPct: number;
  struck: string[];
}

/** Réponse gradée stockée au submit (Redis hash `:answers:{idx}`) — REVEAL la relit. */
export interface AnswerRecord {
  answer: AnswerValue;
  isCorrect: boolean;
  pointsAwarded: number;
  /** Share of the credit earned (0..1), when the scoring is not all-or-nothing. */
  credit?: number;
  /** Numeric `closest`: proximity rank and distance, settled at reveal. */
  closestRank?: number;
  distance?: number;
  /** Temps de réponse serveur compensé, en ms (§6). */
  tMs: number;
  receivedAt: number;
  /** Given after the question's hint was revealed: its points lost the hint's share. */
  hinted?: boolean;
  /** The points the hint took from it (0 when it earned none). */
  hintLost?: number;
  /** Given after the question's 50:50 was revealed: its points lost the 50:50's share too. */
  fiftied?: boolean;
  /** The points the 50:50 took from it (0 when it earned none). */
  fiftyLost?: number;
  /** The right answers in a row it ended, and the bonus they earned; absent without one. */
  streak?: { length: number; bonus: number };
  /** The question's points, and what the time left of them, before the credit and the helps. */
  sum?: { base: number; timed: number };
}

/** Résultat de notation d'une soumission (sortie de la fonction pure §5). */
export interface ScoreResult {
  correct: boolean;
  points: number;
  /** The points the hint took (SPECIFICATIONS-HINTS); absent without one. */
  hintLost?: number;
  /** The points the 50:50 took; absent without one. */
  fiftyLost?: number;
  newStreak: number;
  /** The streak's part of the points; absent when it adds none. */
  streakBonus?: number;
  /** The question's points once the time is counted; absent when it earned none. */
  timed?: number;
  /** Share of the credit earned, 0..1. */
  credit: number;
  /** Points settled later (numeric `closest`, at reveal). */
  deferred?: boolean;
  /** The answer does not fit the question: nothing to grade, to be refused. */
  refused?: boolean;
}

export type { AnswerValue };

/**
 * Avis de transparence (§2.10, RG-16) : ce que la session enregistre, tel qu'il est
 * envoyé aux participants (et reflété par la console).
 */
export function noticeOf(
  meta: Pick<
    GameMeta,
    | 'fullCapture'
    | 'personalTracking'
    | 'pickOwnName'
    | 'participantAccess'
    | 'joinLocked'
    | 'defaultPresence'
    | 'keepResults'
    | 'solo'
  >,
): SessionNotice {
  // A game that keeps nothing captures and tracks nothing, whatever the room chose.
  const keepResults = meta.keepResults !== false;
  return {
    fullCapture: keepResults && meta.fullCapture,
    personalTracking: keepResults && meta.personalTracking,
    pickOwnName: meta.pickOwnName,
    participantAccess: meta.participantAccess,
    joinLocked: meta.joinLocked,
    defaultPresence: meta.defaultPresence,
    keepResults,
    ...(meta.solo ? { solo: true } : {}),
  };
}
