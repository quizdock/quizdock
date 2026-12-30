import { randomBytes, randomInt } from 'node:crypto';
import { liveMotionDefault } from './live-motion';
import { OF_A_HOST, SAMPLES_SUBJECT } from '../quizzes/quiz-access';
import { listsLobbies, listsSamples, listsSoloQuizzes } from './lobby-listing';
import { DURATION_STEP_SELECT, quizDurationS, timingsOf } from '../quizzes/quiz-duration';
import { settings } from '../admin/settings/settings.service';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  type GameMode,
  GameState,
  MUSIC_PERIODS,
  type MusicPeriods,
  type MusicSettingSummary,
  type MusicSettings,
  MUSIC_SETTING_NAME_MAX,
  AUDIO_TARGETS,
  type AudioTarget,
  LOUDNESS_TARGETS,
  LOUDNESS_TARGET_LUFS,
  type LoudnessTarget,
  FIFTY_SYNTHS,
  type FiftySynth,
  HINT_SYNTHS,
  type HintSynth,
  playbackGainDb,
  applyMusicPreset,
  isMusicPeriod,
  isMusicPreset,
  presetSound,
  settleMusicPointers,
  type LobbyPreferences,
  type ParticipantAccess,
  NICKNAME_MAX,
  NICKNAME_MIN,
  type PlayerPeek,
  type PlayerPresence,
  readPreferences,
  type RoomSoundsSettings,
  SETTINGS,
  themeWithUrls,
} from '@quiz-dock/contracts';
import { type MediaAsset, Prisma, QuizStatus } from '@prisma/client';
import { allowsAnonymousParticipants, isOidcMode } from '../auth/auth-mode';
import { MediaLibraryService } from '../media/media-library.service';
import { ThemesService } from '../themes/themes.service';
import { PrismaService } from '../prisma/prisma.service';
import { normalizeAnswer } from '../questions/dto/question-content.schema';
import { RedisService } from '../redis/redis.service';
import { deserializeGame, deserializeRoom, gameHash, roomHash } from './game-hash';
import { GAME_TTL_S, type GameId, gameKeys } from './game.keys';
import { type PlayerStats, type SeriesStats, answerStats, sumGames } from './player-stats';
import { type RankedPlayer, rankPlayers } from './results';
import { DEFAULT_ROOM_SOUNDS, type RoomSounds } from './game.types';
import { readSnapshot } from './snapshot-version';
import { isForeignKeyViolation, isUniqueViolation } from './prisma-errors';
import {
  type SelectionLine,
  languageOf,
  linesOf,
  nextOf,
  visibleSelection,
} from '../selections/selection-access';
import type {
  AnswerRecord,
  GameFields,
  GameMeta,
  ListedLobby,
  ListedSoloQuiz,
  ListedSoloSelection,
  PlayerRecord,
  PlayerScore,
  QuizSnapshot,
  RoomMeta,
} from './game.types';
import {
  loadQuizWithContent,
  type QuizWithContent,
  buildSnapshot,
  hintMediaIds,
  refreshSnapshotForm,
  snapshotHasSound,
} from './snapshot';

const PIN_ALLOC_ATTEMPTS = 10;
/** Games whose snapshot stays parsed in memory (a room plays one at a time). */
const SNAPSHOT_CACHE_MAX = 50;
/** Homonymes distingués par un suffixe avant de refuser (noms venus des comptes). */
const NICKNAME_HOMONYM_MAX = 20;
/** Borne de la graine d'avatar (client-fournie, stockée Redis + diffusée). */
const AVATAR_SEED_MAX = 64;

/** A player's score at the start of a game. */
const ZERO_SCORE = JSON.stringify({
  score: 0,
  streak: 0,
  answerTimeSavedMs: 0,
} satisfies PlayerScore);

/**
 * Upgrade an older score once, from its retained answers. Runs atomically with
 * submissions: never overwrites a newer score or recreates a banned player.
 * KEYS: scores, each question's answers. ARGV: player id, question limits (ms).
 */
const SCORE_TIME_SCRIPT = `
local raw = redis.call('HGET', KEYS[1], ARGV[1])
if not raw then return false end
local score = cjson.decode(raw)
if score.answerTimeSavedMs == nil then
  local limits = cjson.decode(ARGV[2])
  local saved = 0
  for i = 2, #KEYS do
    local answer = redis.call('HGET', KEYS[i], ARGV[1])
    if answer then
      local t = cjson.decode(answer).tMs
      local limit = limits[i - 1]
      saved = saved + limit - math.min(limit, math.max(0, t))
    end
  end
  score.answerTimeSavedMs = saved
  raw = cjson.encode(score)
  redis.call('HSET', KEYS[1], ARGV[1], raw)
end
return raw
`;

/*
 * The two moves that must see the same room: a player joining and a quiz
 * opening. Lua runs them whole. A game's keys are `game:<id>…` (see gameKeys).
 */

/**
 * Join. KEYS: players, room, session, tokens, nicknames. ARGV: playerId, record,
 * session value, token, zero score, TTL, the two states of a game that is over.
 * Returns 1 when the player is in the current game, 0 when they wait for the next.
 */
const JOIN_SCRIPT = `
redis.call('HSET', KEYS[1], ARGV[1], ARGV[2])
redis.call('SET', KEYS[3], ARGV[3], 'EX', ARGV[6])
redis.call('HSET', KEYS[4], ARGV[1], ARGV[4])
for _, key in ipairs({KEYS[1], KEYS[4], KEYS[5]}) do redis.call('EXPIRE', key, ARGV[6]) end
local game = redis.call('HGET', KEYS[2], 'gameId')
if not game then return 0 end
local state = redis.call('HGET', 'game:' .. game, 'state')
if state == ARGV[7] or state == ARGV[8] then return 0 end
local scores = 'game:' .. game .. ':scores'
redis.call('HSET', scores, ARGV[1], ARGV[5])
redis.call('EXPIRE', scores, ARGV[6])
return 1
`;

/**
 * Switch the room to a new game. KEYS: players, room, the new game's scores, the
 * previous game's hash. ARGV: game id, zero score, TTL, the ended state, the previous game's id. The
 * previous game ends there: nothing reads it as being played any more.
 * Returns the number of players carried over.
 */
/**
 * Sets one field of a player's record in one step (ARGV[1] the player, ARGV[2]
 * the field, ARGV[3] its JSON value; ARGV[4], when given, the field whose value
 * stands in for an empty string). A record that is gone (the player was banned)
 * stays gone. Returns the record written, or false.
 */
const PATCH_PLAYER_SCRIPT = `
local raw = redis.call('HGET', KEYS[1], ARGV[1])
if not raw then return false end
local rec = cjson.decode(raw)
local value = cjson.decode(ARGV[3])
if value == '' and ARGV[4] then value = rec[ARGV[4]] end
rec[ARGV[2]] = value
local out = cjson.encode(rec)
redis.call('HSET', KEYS[1], ARGV[1], out)
return out
`;

const SWITCH_GAME_SCRIPT = `
local ids = redis.call('HKEYS', KEYS[1])
for _, id in ipairs(ids) do redis.call('HSET', KEYS[3], id, ARGV[2]) end
if #ids > 0 then redis.call('EXPIRE', KEYS[3], ARGV[3]) end
redis.call('HSET', KEYS[2], 'gameId', ARGV[1], 'previousGameId', ARGV[5])
if redis.call('EXISTS', KEYS[4]) == 1 then redis.call('HSET', KEYS[4], 'state', ARGV[4]) end
return #ids
`;

/** A player of the room with their standing over its games. */
export type RoomStanding = PlayerRecord & SeriesStats & { id: string };

export interface CreateSessionResult {
  pin: string;
}

export interface JoinSessionResult {
  pin: string;
  playerId: string;
  sessionToken: string;
  nickname: string;
  avatar: string;
  presence: PlayerPresence;
  playerCount: number;
}

/**
 * A running game, as the interface lists it (§6.2). `host` is filled only for the
 * instance-wide view an `admin` gets: a host listing their own needs no name.
 */
type ActiveGame = {
  pin: string;
  quizId: string;
  title: string;
  state: string;
  playerCount: number;
  keepResults: boolean;
  host?: string;
  /** When its host opened it (ms epoch); the question on screen (from 0), out of how many. */
  createdAt: number;
  currentIndex: number;
  totalQuestions: number;
};

/**
 * Cycle de vie d'une partie sur l'état Redis (SPECIFICATIONS §8). Ce service ne
 * gère pas le transport : il est appelé par le gateway (`host:create`,
 * `player:join`) et renvoie des données ; la diffusion socket reste au gateway.
 */
/** The quizzes the home page offers to play alone: their host's choice, and the shipped samples while listed. */
const offeredSolo = (): Prisma.QuizWhereInput => ({
  soloListed: true,
  status: QuizStatus.ready,
  ...(listsSamples() ? {} : OF_A_HOST),
});

/**
 * The quizzes an offered selection lets anyone play: its owner's, whether they offer them by
 * themselves or not. Another host's stays its host's to offer.
 */
const offeredInSelection = (selectionId: string): Prisma.QuizWhereInput => ({
  status: QuizStatus.ready,
  owner: { selections: { some: { id: selectionId, soloListed: true } } },
  selectionItems: { some: { selectionId } },
});

/** What the home page says of a quiz to play alone. */
const SOLO_QUIZ_SELECT = {
  id: true,
  title: true,
  description: true,
  coverMediaId: true,
  language: true,
  questionCount: true,
  mediaTailS: true,
  owner: { select: { displayName: true, oidcSubject: true } },
  steps: { select: DURATION_STEP_SELECT },
} satisfies Prisma.QuizSelect;

function listedSoloQuiz({
  owner,
  steps,
  mediaTailS,
  ...quiz
}: Prisma.QuizGetPayload<{ select: typeof SOLO_QUIZ_SELECT }>): ListedSoloQuiz {
  const { questions, slides } = timingsOf(steps);
  const autoAdvanceMs = settings.get(SETTINGS.GAME_AUTO_ADVANCE_MS);
  return {
    ...quiz,
    ownerName: owner.displayName,
    durationS: quizDurationS(questions, slides, {
      readMs: settings.get(SETTINGS.GAME_READ_DELAY_MS),
      tailS: mediaTailS,
      autoAdvanceS: autoAdvanceMs ? Math.round(autoAdvanceMs / 1000) : null,
    }),
  };
}

@Injectable()
export class GameService {
  /**
   * The snapshots already parsed, by game. A game's is frozen, but for its form,
   * which `refreshSnapshot` changes here too; the room's next game has a new id.
   * Every answer used to read the whole quiz again (44 KB for 30 questions: at
   * 400 players, 17 MB and 50 ms of parsing per question). Shared: never change
   * what `getSnapshot` returns.
   */
  private readonly snapshots = new Map<GameId, QuizSnapshot>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly mediaLibrary?: MediaLibraryService,
    private readonly themes?: ThemesService,
  ) {}

  /**
   * Crée une partie pour un quiz `ready` possédé par l'hôte : fige le snapshot,
   * alloue un PIN unique atomiquement et initialise l'état en `LOBBY`.
   */
  async createSession(
    hostUserId: string,
    dto: {
      quizId?: string;
      /** A selection: the room opens on its first playable quiz (SPECIFICATIONS-SELECTION). */
      selectionId?: string;
      fullCapture?: boolean;
      personalTracking?: boolean;
      pickOwnName?: boolean;
      participantAccess?: ParticipantAccess;
      /** A solo game (SPECIFICATIONS-SOLO): auto pace, unlisted, nothing kept; see `createSoloSession`. */
      solo?: boolean;
    },
  ): Promise<CreateSessionResult> {
    // Open access is the admin's to allow (#57): a client asking for it anyway is refused.
    const open = dto.participantAccess === 'open';
    if (open && !allowsAnonymousParticipants()) {
      throw new ForbiddenException('session.open_access_forbidden');
    }
    const first = dto.selectionId ? await this.firstOfSelection(hostUserId, dto.selectionId) : null;
    const quizId = first?.quizId ?? dto.quizId;
    if (!quizId) throw new BadRequestException('validation');
    const snapshot = await this.playableSnapshot(hostUserId, quizId);
    const roomId = randomBytes(16).toString('hex');
    const pin = await this.allocatePin(roomId);
    const gameId = newGameId();
    const host = await this.prisma.user.findUnique({
      where: { id: hostUserId },
      select: { displayName: true, preferences: true },
    });
    // What the host keeps for their lobbies; a solo game has no lobby to set.
    const kept: LobbyPreferences = dto.solo ? {} : (readPreferences(host?.preferences).lobby ?? {});

    const room: RoomMeta = {
      roomId,
      hostUserId,
      gameId,
      fullCapture: dto.fullCapture === true,
      // Suivi individuel : par défaut oui (RG-16). Nom choisi : par défaut oui, sauf
      // sous OIDC où le nom vient du compte tant que l'hôte n'ouvre pas le choix.
      // Open access: guests only, so nothing personal to track and no account to
      // take a name from.
      personalTracking: !open && dto.personalTracking !== false,
      pickOwnName: open || (dto.pickOwnName ?? (!isOidcMode() || kept.pickOwnName === true)),
      participantAccess: open ? 'open' : 'account',
      joinLocked: false,
      defaultPresence: kept.defaultPresence ?? 'room',
      joinBaseUrl: '',
      openedAt: Date.now(),
      name: '',
      sounds: DEFAULT_ROOM_SOUNDS,
      motion: kept.motion ?? liveMotionDefault(),
      audienceLanguage: kept.audienceLanguage ?? '',
      selectionId: first ? dto.selectionId : '',
      // A solo game is nobody else's to find.
      listed: !dto.solo && listsLobbies(),
      // Written for a solo room only: any other room's hash stays as it was.
      ...(dto.solo ? { solo: true } : {}),
      hostName: host?.displayName ?? '',
    };

    const pipe = this.redis.multi();
    pipe.hset(gameKeys.room(pin), roomHash(room));
    pipe.expire(gameKeys.room(pin), GAME_TTL_S);
    // Solo: the game runs on its own and keeps nothing (no archive, no rating).
    this.writeGame(
      pipe,
      gameId,
      snapshot,
      dto.solo ? { mode: 'auto', keepResults: false } : { mode: first?.mode ?? 'manual' },
    );
    // Index des parties en cours de l'hôte (reprise depuis le dashboard §6.2). Not a
    // solo game: it has no console to resume, its participant's device is its host.
    if (!dto.solo) {
      pipe.sadd(gameKeys.hostGames(hostUserId), pin);
      pipe.expire(gameKeys.hostGames(hostUserId), GAME_TTL_S);
    }
    if (room.listed) pipe.sadd(gameKeys.listedRooms(), pin);
    await pipe.exec();

    return { pin };
  }

  /**
   * A solo game (SPECIFICATIONS-SOLO): a room of `quizId` with `player` as its one
   * participant, following from their device (`remote`: the whole question there),
   * then closed to anyone else. The caller starts it.
   *
   * A quiz offered on the home page (`soloListed`, while `SOLO_LISTING=listed`) is
   * anyone's to play who may join a lobby: the room is its owner's, and a visitor
   * without an account gets in under OIDC only where open games are allowed. Any
   * other quiz is a host's own, or shared with them, as for `host:create`.
   */
  async createSoloSession(
    player: { id: string; displayName: string } | null,
    quizId: string,
    opts: { host: boolean; nickname?: string; selectionId?: string },
  ): Promise<JoinSessionResult> {
    const offered = listsSoloQuizzes()
      ? await this.prisma.quiz.findFirst({
          where: {
            id: quizId,
            OR: [
              offeredSolo(),
              ...(opts.selectionId ? [offeredInSelection(opts.selectionId)] : []),
            ],
          },
          select: { ownerId: true },
        })
      : null;
    const hostUserId = offered?.ownerId ?? (opts.host && player ? player.id : null);
    if (!hostUserId) throw new NotFoundException('quiz.not_found');
    // A visitor without an account where accounts are the rule: open games only.
    let participantAccess: ParticipantAccess = 'account';
    if (isOidcMode() && !player) {
      if (!allowsAnonymousParticipants()) throw new UnauthorizedException('auth.required');
      participantAccess = 'open';
    }
    const { pin } = await this.createSession(hostUserId, {
      quizId,
      solo: true,
      participantAccess,
    });
    const name = opts.nickname ?? player?.displayName ?? '';
    const joined = await this.joinSession(pin, name, player, undefined, 'remote');
    await this.redis.hset(gameKeys.room(pin), roomHash({ joinLocked: true }));
    return joined;
  }

  /**
   * The quizzes the home page offers to play alone (`SOLO_LISTING`, SPECIFICATIONS-SOLO):
   * ready, with a question, their host's choice. Nothing while the instance lists none.
   */
  async listedSoloQuizzes(): Promise<ListedSoloQuiz[]> {
    if (!listsSoloQuizzes()) return [];
    const rows = await this.prisma.quiz.findMany({
      where: { ...offeredSolo(), questionCount: { gt: 0 } },
      orderBy: { updatedAt: 'desc' },
      select: SOLO_QUIZ_SELECT,
    });
    // The hosts' own first, the shipped samples after them, by title.
    const shipped = (row: (typeof rows)[number]) => row.owner.oidcSubject === SAMPLES_SUBJECT;
    rows.sort(
      (a, b) =>
        Number(shipped(a)) - Number(shipped(b)) ||
        (shipped(a) ? a.title.localeCompare(b.title) : 0),
    );
    return rows.map(listedSoloQuiz);
  }

  /**
   * The selections the home page offers to play alone, their owner's choice, the latest first:
   * of each, the quizzes a visitor may play (`offeredInSelection`, or offered by themselves).
   * One with none left does not show.
   */
  async listedSoloSelections(): Promise<ListedSoloSelection[]> {
    if (!listsSoloQuizzes()) return [];
    const selections = await this.prisma.selection.findMany({
      where: { soloListed: true },
      orderBy: { updatedAt: 'desc' },
      select: {
        id: true,
        name: true,
        description: true,
        language: true,
        coverMediaId: true,
        owner: { select: { displayName: true } },
      },
    });
    const listed = await Promise.all(
      selections.map(async ({ owner, ...selection }) => {
        const items = await this.prisma.selectionItem.findMany({
          where: {
            selectionId: selection.id,
            quiz: {
              questionCount: { gt: 0 },
              OR: [offeredSolo(), offeredInSelection(selection.id)],
            },
          },
          orderBy: { orderIndex: 'asc' },
          select: { quiz: { select: SOLO_QUIZ_SELECT } },
        });
        const quizzes = items.map(({ quiz }) => listedSoloQuiz(quiz));
        return {
          ...selection,
          language: languageOf(selection, quizzes),
          ownerName: owner.displayName,
          quizzes,
        };
      }),
    );
    return listed.filter((selection) => selection.quizzes.length > 0);
  }

  /**
   * Opens a new game of `quizId` in the room: its own snapshot and state, in the
   * lobby, every player of the room at 0. The room points at it from then on;
   * the previous game's state stays under its own id until it expires, so
   * nothing it left behind (locks, answers, scores) reaches the new one. The
   * host's pace carries over from the previous game (the room's sounds are the room's).
   */
  async openGame(pin: string, quizId: string): Promise<GameId> {
    return this.openGameWith(pin, await this.snapshotFor(pin, quizId));
  }

  /** The snapshot of a quiz the room's host may play next (throws like `host:create`). */
  async snapshotFor(pin: string, quizId: string): Promise<QuizSnapshot> {
    const room = await this.getRoom(pin);
    if (!room) throw new NotFoundException('session.not_found');
    return this.playableSnapshot(room.hostUserId, quizId, room.sounds.loudnessTargetLufs);
  }

  /** `openGame` with the snapshot already frozen. */
  /**
   * The room's next game, its players at 0: on `snapshot`, or with no quiz yet when
   * null — the lobby a room goes back to after a quiz, where the host picks the next.
   */
  async openGameWith(
    pin: string,
    snapshot: QuizSnapshot | null,
    /** The pace a selection gives this quiz; otherwise the previous game's. */
    mode?: GameMode,
  ): Promise<GameId> {
    const previous = await this.getMeta(pin);
    if (!previous) throw new NotFoundException('session.not_found');
    const gameId = newGameId();
    const pipe = this.redis.multi();
    this.writeGame(pipe, gameId, snapshot, { mode: mode ?? previous.mode });
    await pipe.exec();
    // Every player of the room at 0, and the room on the new game, in one step: a
    // player joining meanwhile lands in one game or the other, never in neither.
    await this.redis.eval(
      SWITCH_GAME_SCRIPT,
      4,
      gameKeys.players(pin),
      gameKeys.room(pin),
      gameKeys.scores(gameId),
      gameKeys.game(previous.id),
      gameId,
      ZERO_SCORE,
      GAME_TTL_S,
      GameState.Ended,
      // The game a late rating goes to: the last one played.
      // A game never started (a lobby, with a quiz or without) keeps the one before it.
      previous.currentIndex >= 0
        ? previous.id
        : ((await this.getRoom(pin))?.previousGameId ?? previous.id),
    );
    await this.touchRoom(pin);
    return gameId;
  }

  /**
   * Keeps a room alive while it is used: its keys, its players' session tokens
   * and its current game start their TTL again. An idle room still expires.
   */
  async touchRoom(pin: string): Promise<void> {
    const room = await this.getRoom(pin);
    if (!room) return;
    const tokens = Object.values(await this.redis.hgetall(gameKeys.tokens(pin)));
    const pipe = this.redis.multi();
    for (const key of [
      gameKeys.pin(pin),
      gameKeys.room(pin),
      gameKeys.players(pin),
      gameKeys.nicknames(pin),
      gameKeys.tokens(pin),
      gameKeys.played(pin),
      gameKeys.playedQuizzes(pin),
      gameKeys.playedOrder(pin),
      gameKeys.hostGames(room.hostUserId),
      gameKeys.game(room.gameId),
      gameKeys.snapshot(room.gameId),
      gameKeys.scores(room.gameId),
      ...tokens.map((token) => gameKeys.session(token)),
    ]) {
      pipe.expire(key, GAME_TTL_S);
    }
    await pipe.exec();
  }

  /**
   * The first playable quiz of a selection the host may see (SPECIFICATIONS-SELECTION):
   * a selection they cannot see is not found; one with nothing to play is refused.
   */
  private async firstOfSelection(hostUserId: string, selectionId: string): Promise<SelectionLine> {
    const selection = await this.prisma.selection.findFirst({
      where: { id: selectionId, ...visibleSelection(hostUserId) },
      select: { id: true },
    });
    if (!selection) throw new NotFoundException('selection.not_found');
    const first = nextOf(await linesOf(this.prisma, selection.id, hostUserId), new Set());
    if (!first) throw new BadRequestException('selection.nothing_playable');
    return first;
  }

  /**
   * The snapshot of a quiz the host may play: `ready`, with at least one question,
   * theirs or shared by another host — then `borrowed`, and the game keeps nothing
   * (SPECIFICATIONS-SHARED-PLAY).
   */
  private async playableSnapshot(
    hostUserId: string,
    quizId: string,
    /** The room's loudness target (SPECIFICATIONS-MEDIA §11); a new room's by default. */
    targetLufs: number = LOUDNESS_TARGET_LUFS,
  ): Promise<QuizSnapshot> {
    const quiz = await loadQuizWithContent(this.prisma, {
      id: quizId,
      OR: [{ ownerId: hostUserId }, { shared: true }],
    });
    if (!quiz) {
      throw new NotFoundException('quiz.not_found');
    }
    if (quiz.status !== QuizStatus.ready) {
      throw new BadRequestException('quiz.not_ready');
    }
    if (quiz.questions.length < 1) {
      throw new BadRequestException('quiz.empty');
    }
    const snapshot = buildSnapshot(quiz, await this.hintMediaOf(quiz), targetLufs);
    if (quiz.ownerId !== hostUserId) snapshot.borrowed = true;
    // Frozen with the rest: a licence's attribution is owed for what was played.
    const credits = (await this.mediaLibrary?.creditsOf(quiz.id)) ?? [];
    if (credits.length > 0) snapshot.credits = credits;
    // Frozen too: editing the theme changes the next game, never this one (docs/themes.md).
    if (this.themes) {
      const theme = await this.themes.resolve(ThemesService.refOf(quiz));
      snapshot.theme = themeWithUrls(theme.values, theme.media);
    }
    return snapshot;
  }

  /** Queues a new game's state, in the lobby (its players come with the room's switch). */
  private writeGame(
    pipe: ReturnType<RedisService['multi']>,
    gameId: GameId,
    snapshot: QuizSnapshot | null,
    carried: Pick<GameFields, 'mode'> & { keepResults?: boolean } = { mode: 'manual' },
  ): void {
    const game: GameFields = {
      // No quiz yet: '' (the host picks one in the lobby).
      quizId: snapshot?.quizId ?? '',
      state: GameState.Lobby,
      currentIndex: -1,
      totalQuestions: snapshot?.questions.length ?? 0,
      title: snapshot?.title ?? '',
      language: snapshot?.language ?? '',
      createdAt: Date.now(),
      questionStartedAt: 0,
      questionEndsAt: 0,
      // Rythme par défaut : l'hôte enchaîne les questions (§8) ; ensuite, celui du quiz précédent.
      mode: carried.mode,
      paused: false,
      clockFrozen: false,
      mediaWaitUntil: 0,
      mediaLeadMs: null,
      autoNextAt: 0,
      autoNextMs: 0,
      slideIndex: -1,
      slideMediaStartAt: 0,
      slidePausedAt: 0,
      keepResults: carried.keepResults !== false && snapshot?.borrowed !== true,
    };
    pipe.hset(gameKeys.game(gameId), gameHash(game));
    pipe.expire(gameKeys.game(gameId), GAME_TTL_S);
    if (snapshot) {
      pipe.set(gameKeys.snapshot(gameId), JSON.stringify(snapshot));
      pipe.expire(gameKeys.snapshot(gameId), GAME_TTL_S);
    }
  }

  /**
   * Inscrit un joueur dans le lobby : pseudo unique (atomique), création du
   * joueur (score 0) et d'un jeton de session pour la reconnexion.
   */
  async joinSession(
    pin: string,
    rawNickname: string,
    user: { id: string; displayName: string } | null,
    rawAvatar?: string,
    wantedPresence?: PlayerPresence,
  ): Promise<JoinSessionResult> {
    const meta = await this.getMeta(pin);
    if (!meta) {
      throw new NotFoundException('session.not_found');
    }
    // Late join (§5) : autorisé tant que la partie n'est pas terminée. Le gateway
    // renvoie l'état courant au socket pour qu'il se positionne immédiatement.
    if (meta.state === GameState.Ended) {
      throw new BadRequestException('session.ended');
    }
    // Under `AUTH_MODE=oidc` the account opens the application and the PIN one
    // game (RG-15) — unless the host opened this one to all (#57). There everyone
    // is a guest, signed in or not: no account attached, no name taken from one.
    const open = meta.participantAccess === 'open';
    if (isOidcMode() && !open && !user) {
      throw new UnauthorizedException('auth.required');
    }
    const account = open ? null : user;
    const userId = account?.id ?? null;
    // Closed by the host: those already in come back through `player:reconnect`.
    if (meta.joinLocked) {
      throw new ForbiddenException('session.locked');
    }

    // Nom affiché (RG-15) : celui du compte tant que l'hôte n'ouvre pas le choix,
    // celui saisi sinon (et toujours, faute de compte).
    const fromAccount = !meta.pickOwnName && account ? accountNickname(account.displayName) : null;
    const wanted = fromAccount ?? sanitizeNickname(rawNickname);
    const normalized = normalizeAnswer(wanted);
    // Exclusion (RG-12) : pseudo banni tant que la clé court (durée fixée par l'hôte).
    if (await this.redis.exists(gameKeys.ban(pin, normalized))) {
      throw new ForbiddenException('session.banned');
    }
    // Deux comptes peuvent porter le même nom : on les distingue plutôt que de
    // refuser quelqu'un pour un homonyme qu'il n'a pas choisi.
    const nickname = fromAccount
      ? await this.claimAccountNickname(pin, fromAccount)
      : await this.claimNickname(pin, wanted);

    const playerId = randomBytes(16).toString('hex');
    const sessionToken = randomBytes(24).toString('base64url');
    // Graine d'avatar : bornée (client-fournie, stockée + diffusée), défaut = pseudo.
    const avatar = (rawAvatar ?? '').trim().slice(0, AVATAR_SEED_MAX) || nickname;
    // Remote: no projection in sight, so the answers' text (and any sound) comes to this device.
    const presence: PlayerPresence = wantedPresence === 'remote' ? 'remote' : 'room';
    const record: PlayerRecord = {
      nickname,
      avatar,
      userId,
      connected: true,
      joinedAt: Date.now(),
      latencyMs: 0,
      presence,
    };

    // In the room, and in the game it plays unless that one is over (the player
    // then waits for the next quiz) — read in the same step, so a quiz opening
    // meanwhile cannot leave them out of both.
    await this.redis.eval(
      JOIN_SCRIPT,
      5,
      gameKeys.players(pin),
      gameKeys.room(pin),
      gameKeys.session(sessionToken),
      gameKeys.tokens(pin),
      gameKeys.nicknames(pin),
      playerId,
      JSON.stringify(record),
      JSON.stringify({ pin, playerId }),
      sessionToken,
      ZERO_SCORE,
      GAME_TTL_S,
      GameState.Podium,
      GameState.Ended,
    );
    // Compteur = joueurs **connectés** (§8), pas le total jamais joint.
    const playerCount = await this.connectedCount(pin);

    return { pin, playerId, sessionToken, nickname, avatar, presence, playerCount };
  }

  /**
   * What a player is told before joining: whether the quiz plays sound, and
   * whether an account is needed to get in (#57). Throws for a game that does not
   * exist or is over.
   */
  async peek(pin: string): Promise<PlayerPeek> {
    const meta = await this.getMeta(pin);
    if (!meta) throw new NotFoundException('session.not_found');
    if (meta.state === GameState.Ended) throw new BadRequestException('session.ended');
    // Whether the quiz plays any sound or video: what a player is told before joining.
    const snapshot = await this.getSnapshot(meta.id);
    return {
      hasSound: !!snapshot && snapshotHasSound(snapshot),
      participantAccess: meta.participantAccess,
      // Whose room it is and what it plays: the join form says it as the PIN is typed.
      roomName: meta.roomName || null,
      hostName: meta.hostName || null,
      quizTitle: snapshot?.title ?? null,
      joinLocked: meta.joinLocked,
      defaultPresence: meta.defaultPresence,
    };
  }

  /**
   * Change la graine d'avatar d'un joueur (cosmétique) — uniquement en LOBBY.
   * Renvoie l'enregistrement mis à jour (avec le nouvel avatar), ou `null` si la
   * partie a démarré / le joueur n'existe plus. La valeur est bornée.
   */
  async setAvatar(pin: string, playerId: string, rawAvatar: string): Promise<PlayerRecord | null> {
    const meta = await this.getMeta(pin);
    if (!meta || meta.state !== GameState.Lobby) return null;
    const seed = (rawAvatar ?? '').trim().slice(0, AVATAR_SEED_MAX);
    // No seed: the nickname, as at the join.
    return this.patchPlayer(pin, playerId, 'avatar', seed, 'nickname');
  }

  /**
   * Pairs a screen to the room as its projection: a token of its own, kept in the
   * room's hash (gone with the room), for the screen to send when it reconnects.
   */
  async pairScreen(pin: string): Promise<string> {
    const token = randomBytes(16).toString('base64url');
    await this.redis.hset(gameKeys.room(pin), `screen:${token}`, '1');
    return token;
  }

  /** Whether `token` is a screen the room's host paired as its projection. */
  async isPairedScreen(pin: string, token: unknown): Promise<boolean> {
    if (typeof token !== 'string' || !/^[\w-]{22}$/.test(token)) return false;
    return (await this.redis.hexists(gameKeys.room(pin), `screen:${token}`)) === 1;
  }

  /** The room behind a PIN (null when gone or expired). */
  async getRoom(pin: string): Promise<RoomMeta | null> {
    const raw = await this.redis.hgetall(gameKeys.room(pin));
    if (!raw || !raw.gameId) return null;
    return deserializeRoom(raw);
  }

  /** The game the room plays, merged with the room (null when either is gone or expired). */
  async getMeta(pin: string): Promise<GameMeta | null> {
    const room = await this.getRoom(pin);
    if (!room) return null;
    const raw = await this.redis.hgetall(gameKeys.game(room.gameId));
    if (!raw || Object.keys(raw).length === 0) {
      return null;
    }
    return {
      ...deserializeGame(raw),
      id: room.gameId,
      roomId: room.roomId,
      roomName: room.name,
      hostName: room.hostName,
      hostUserId: room.hostUserId,
      fullCapture: room.fullCapture,
      personalTracking: room.personalTracking,
      pickOwnName: room.pickOwnName,
      participantAccess: room.participantAccess,
      joinLocked: room.joinLocked,
      defaultPresence: room.defaultPresence,
      joinBaseUrl: room.joinBaseUrl,
      ...(room.selectionId ? { selectionId: room.selectionId } : {}),
      ...(room.solo ? { solo: true } : {}),
    };
  }

  /** The frozen snapshot of a game (null when gone or expired). */
  async getSnapshot(gameId: GameId): Promise<QuizSnapshot | null> {
    const cached = this.snapshots.get(gameId);
    if (cached) return cached;
    const raw = await this.redis.get(gameKeys.snapshot(gameId));
    const snapshot = raw ? readSnapshot(JSON.parse(raw)) : null;
    return snapshot ? this.remember(gameId, snapshot) : null;
  }

  /** Keeps a game's snapshot parsed, the least recently kept going first. */
  private remember(gameId: GameId, snapshot: QuizSnapshot): QuizSnapshot {
    this.snapshots.delete(gameId);
    this.snapshots.set(gameId, snapshot);
    if (this.snapshots.size > SNAPSHOT_CACHE_MAX) {
      this.snapshots.delete(this.snapshots.keys().next().value as GameId);
    }
    return snapshot;
  }

  /** The room's players (playerId → record), whether they play the current game or wait. */
  async players(pin: string): Promise<Map<string, PlayerRecord>> {
    const raw = await this.redis.hgetall(gameKeys.players(pin));
    return new Map(Object.entries(raw).map(([id, json]) => [id, JSON.parse(json) as PlayerRecord]));
  }

  /** One of the room's players (null when not, or no longer, in the room). */
  async getPlayer(pin: string, playerId: string): Promise<PlayerRecord | null> {
    const raw = await this.redis.hget(gameKeys.players(pin), playerId);
    return raw ? (JSON.parse(raw) as PlayerRecord) : null;
  }

  /** Who plays the game (a score in it), ranked, with who they are in the room. */
  async rankedPlayers(pin: string, gameId: GameId): Promise<RankedPlayer[]> {
    const [players, scores] = await Promise.all([
      this.redis.hgetall(gameKeys.players(pin)),
      this.redis.hgetall(gameKeys.scores(gameId)),
    ]);
    // Old games are upgraded once; ordinary ranking reads only players and scores.
    for (const [id, raw] of Object.entries(scores)) {
      if ((JSON.parse(raw) as PlayerScore).answerTimeSavedMs !== undefined) continue;
      const upgraded = await this.upgradeScoreTime(gameId, id);
      if (upgraded) scores[id] = JSON.stringify(upgraded);
      else delete scores[id];
    }
    return rankPlayers(players, scores);
  }

  /** The graded answers to a question of a game (playerId → record). */
  async answers(gameId: GameId, index: number): Promise<Map<string, AnswerRecord>> {
    const raw = await this.redis.hgetall(gameKeys.answers(gameId, index));
    return new Map(Object.entries(raw).map(([id, json]) => [id, JSON.parse(json) as AnswerRecord]));
  }

  /** When each question's hint (`h<index>`) and 50:50 (`f<index>`) came, in ms after its answers opened. */
  async hintsAt(gameId: GameId): Promise<Map<string, number>> {
    const raw = await this.redis.hgetall(gameKeys.hintsAt(gameId));
    return new Map(Object.entries(raw).map(([field, ms]) => [field, Number(ms)]));
  }

  /** The snapshot of the game a room plays. */
  async currentSnapshot(pin: string): Promise<QuizSnapshot | null> {
    const room = await this.getRoom(pin);
    return room ? this.getSnapshot(room.gameId) : null;
  }

  /**
   * Records what each player did in a game that is over, for the room's
   * standings. Keyed by the game: recording it again changes nothing.
   */
  async foldGame(pin: string, gameId: GameId): Promise<void> {
    const snapshot = await this.getSnapshot(gameId);
    if (!snapshot) return;
    const scores = await this.redis.hgetall(gameKeys.scores(gameId));
    const answersByIndex = new Map<number, Map<string, AnswerRecord>>();
    for (const { orderIndex } of snapshot.questions) {
      answersByIndex.set(orderIndex, await this.answers(gameId, orderIndex));
    }
    const played: Record<string, PlayerStats> = {};
    for (const [playerId, json] of Object.entries(scores)) {
      const { score } = JSON.parse(json) as PlayerScore;
      played[playerId] = { score, ...answerStats(snapshot, answersByIndex, playerId) };
    }
    const first = !(await this.isFolded(pin, gameId));
    const pipe = this.redis
      .multi()
      .hset(gameKeys.played(pin), gameId, JSON.stringify(played))
      .expire(gameKeys.played(pin), GAME_TTL_S)
      .sadd(gameKeys.playedQuizzes(pin), snapshot.quizId)
      .expire(gameKeys.playedQuizzes(pin), GAME_TTL_S);
    if (first) {
      // In the order played, with its pace: what saving the room as a selection keeps.
      const mode =
        (await this.redis.hget(gameKeys.game(gameId), 'mode')) === 'auto' ? 'auto' : 'manual';
      pipe
        .rpush(gameKeys.playedOrder(pin), JSON.stringify({ quizId: snapshot.quizId, mode }))
        .expire(gameKeys.playedOrder(pin), GAME_TTL_S);
    }
    await pipe.exec();
  }

  /** The games the room played to their end, in order, each quiz once (its first time). */
  async playedOrder(pin: string): Promise<{ quizId: string; mode: GameMode }[]> {
    const seen = new Set<string>();
    const out: { quizId: string; mode: GameMode }[] = [];
    for (const raw of await this.redis.lrange(gameKeys.playedOrder(pin), 0, -1)) {
      const entry = JSON.parse(raw) as { quizId: string; mode: GameMode };
      if (seen.has(entry.quizId)) continue;
      seen.add(entry.quizId);
      out.push(entry);
    }
    return out;
  }

  /**
   * The room's selection as its host sees it (SPECIFICATIONS-SELECTION): its lines they
   * may read, those played, and the next one to pick. Null for a room of no selection,
   * or one whose selection is gone.
   */
  async selectionQueue(pin: string): Promise<{
    id: string;
    name: string;
    lines: SelectionLine[];
    played: Set<string>;
    next: SelectionLine | null;
  } | null> {
    const room = await this.getRoom(pin);
    if (!room?.selectionId) return null;
    const selection = await this.prisma.selection.findUnique({
      where: { id: room.selectionId },
      select: { id: true, name: true },
    });
    if (!selection) return null;
    const [lines, played] = await Promise.all([
      linesOf(this.prisma, selection.id, room.hostUserId),
      this.redis.smembers(gameKeys.playedQuizzes(pin)),
    ]);
    const playedSet = new Set(played);
    return { ...selection, lines, played: playedSet, next: nextOf(lines, playedSet) };
  }

  /** Whether a game is recorded in its room's standings already (from its podium on). */
  async isFolded(pin: string, gameId: GameId): Promise<boolean> {
    return (await this.redis.hexists(gameKeys.played(pin), gameId)) === 1;
  }

  /**
   * The room's standings over the games recorded so far: the players still in
   * the room (one who left stays, one banned does not), by total score, then
   * arrival in the room.
   */
  async standings(
    pin: string,
  ): Promise<{ quizzesPlayed: number; playedQuizIds: string[]; ranked: RoomStanding[] }> {
    const [played, players, playedQuizIds] = await Promise.all([
      this.redis.hgetall(gameKeys.played(pin)),
      this.players(pin),
      this.redis.smembers(gameKeys.playedQuizzes(pin)),
    ]);
    const games = Object.values(played).map(
      (json) => JSON.parse(json) as Record<string, PlayerStats>,
    );
    const ranked: RoomStanding[] = [];
    for (const [id, stats] of sumGames(games)) {
      const player = players.get(id);
      if (!player) continue;
      ranked.push({ id, ...player, ...stats });
    }
    ranked.sort((a, b) => b.score - a.score || a.joinedAt - b.joinedAt);
    return { quizzesPlayed: games.length, playedQuizIds, ranked };
  }

  /**
   * The room's game sounds (#93) changed by its host: a sample or a track must
   * be a sound of theirs or of the instance. Returns what the screens are sent.
   */
  async setSounds(pin: string, hostUserId: string, patch: RoomSoundsSettings): Promise<RoomSounds> {
    const room = await this.getRoom(pin);
    if (!room) throw new NotFoundException('session.not_found');
    const next: RoomSounds = { ...room.sounds };
    if (typeof patch.tick === 'boolean') next.tick = patch.tick;
    if (typeof patch.gong === 'boolean') next.gong = patch.gong;
    if (typeof patch.countdown === 'boolean') next.countdown = patch.countdown;
    if (typeof patch.ding === 'boolean') next.ding = patch.ding;
    if (typeof patch.hint === 'boolean') next.hint = patch.hint;
    if (typeof patch.fifty === 'boolean') next.fifty = patch.fifty;
    if ((HINT_SYNTHS as readonly unknown[]).includes(patch.hintSynth)) {
      next.hintSynth = patch.hintSynth as HintSynth;
    }
    if ((FIFTY_SYNTHS as readonly unknown[]).includes(patch.fiftySynth)) {
      next.fiftySynth = patch.fiftySynth as FiftySynth;
    }
    if (typeof patch.musicMuted === 'boolean') next.musicMuted = patch.musicMuted;
    if (typeof patch.sfxMuted === 'boolean') next.sfxMuted = patch.sfxMuted;
    if (typeof patch.mediaMuted === 'boolean') next.mediaMuted = patch.mediaMuted;
    if (typeof patch.muted === 'boolean') next.muted = patch.muted;
    const level = (v: unknown, fallback: number) =>
      typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback;
    next.musicUnderStep = level(patch.musicUnderStep, next.musicUnderStep);
    // The level under a step's sound is part of a saved setting: changed, it is no longer it.
    if (next.musicSetting && next.musicUnderStep !== room.sounds.musicUnderStep) {
      next.musicSetting = { ...next.musicSetting, modified: true };
    }
    next.sfxLevel = level(patch.sfxLevel, next.sfxLevel);
    next.musicLevel = level(patch.musicLevel, next.musicLevel);
    next.mediaLevel = level(patch.mediaLevel, next.mediaLevel);
    next.masterLevel = level(patch.masterLevel, next.masterLevel);
    // The room's own choices (SPECIFICATIONS-MEDIA §11): one of ours, else unchanged.
    if ((AUDIO_TARGETS as readonly unknown[]).includes(patch.audioTarget)) {
      next.audioTarget = patch.audioTarget as AudioTarget;
    }
    if ((LOUDNESS_TARGETS as readonly unknown[]).includes(patch.loudnessTargetLufs)) {
      next.loudnessTargetLufs = patch.loudnessTargetLufs as LoudnessTarget;
    }
    for (const [idKey, urlKey] of [
      ['tickId', 'tickUrl'],
      ['gongId', 'gongUrl'],
      ['dingId', 'dingUrl'],
      ['countdownId', 'countdownUrl'],
      ['hintId', 'hintUrl'],
      ['fiftyId', 'fiftyUrl'],
    ] as const) {
      const id = patch[idKey];
      if (id === undefined) continue;
      if (id === '') {
        next[idKey] = '';
        next[urlKey] = null;
        continue;
      }
      next[idKey] = id;
      next[urlKey] = await this.soundUrl(id, hostUserId);
    }
    if (patch.music?.saved !== undefined) {
      Object.assign(next, await this.pickMusicSetting(String(patch.music.saved), hostUserId));
    } else if (patch.music) {
      const music = await this.applyMusic(next, patch.music, hostUserId);
      next.music = music.periods;
      next.musicPreset = music.preset;
      // A preset leaves the saved setting; rows changed by hand change it.
      if (patch.music.preset && music.preset !== 'custom') next.musicSetting = null;
      else if (next.musicSetting && music.preset === 'custom' && patch.music.periods) {
        next.musicSetting = { ...next.musicSetting, modified: true };
      }
    }
    await this.redis.hset(gameKeys.room(pin), roomHash({ sounds: next }));
    return next;
  }

  /** The host's saved music settings, by name. */
  async musicSettings(ownerId: string): Promise<MusicSettingSummary[]> {
    return this.prisma.musicSetting.findMany({
      where: { ownerId },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });
  }

  /**
   * The room's music saved under a name for the host's other rooms: its periods, their
   * sounds by media id, and the level under a step's sound. `replace` overwrites the
   * setting of that name, else a name taken is refused. The room now comes from it.
   */
  async saveMusicSetting(
    pin: string,
    ownerId: string,
    rawName: string,
    replace: boolean,
  ): Promise<RoomSounds> {
    const name = musicSettingName(rawName);
    const room = await this.getRoom(pin);
    if (!room) throw new NotFoundException('session.not_found');
    const data = {
      periods: storedPeriods(room.sounds.music) as unknown as Prisma.InputJsonObject,
      underStep: room.sounds.musicUnderStep,
    };
    let id: string;
    try {
      id = replace
        ? (
            await this.prisma.musicSetting.upsert({
              where: { ownerId_name: { ownerId, name } },
              create: { ownerId, name, ...data },
              update: data,
              select: { id: true },
            })
          ).id
        : (
            await this.prisma.musicSetting.create({
              data: { ownerId, name, ...data },
              select: { id: true },
            })
          ).id;
    } catch (err) {
      if (isUniqueViolation(err)) throw new ConflictException('music.name_taken');
      throw err;
    }
    return this.setRoomMusicSetting(pin, room.sounds, { id, name, modified: false });
  }

  /** A saved setting renamed; the room that came from it says the new name. */
  async renameMusicSetting(
    pin: string,
    ownerId: string,
    id: string,
    rawName: string,
  ): Promise<RoomSounds | null> {
    const name = musicSettingName(rawName);
    try {
      const { count } = await this.prisma.musicSetting.updateMany({
        where: { id, ownerId },
        data: { name },
      });
      if (count === 0) throw new NotFoundException('music.not_found');
    } catch (err) {
      if (isUniqueViolation(err)) throw new ConflictException('music.name_taken');
      throw err;
    }
    const room = await this.getRoom(pin);
    const current = room?.sounds.musicSetting;
    if (!room || current?.id !== id) return null;
    return this.setRoomMusicSetting(pin, room.sounds, { ...current, name });
  }

  /** A saved setting deleted: the room keeps the music it plays, no longer from it. */
  async deleteMusicSetting(pin: string, ownerId: string, id: string): Promise<RoomSounds | null> {
    await this.prisma.musicSetting.deleteMany({ where: { id, ownerId } });
    const room = await this.getRoom(pin);
    if (!room || room.sounds.musicSetting?.id !== id) return null;
    return this.setRoomMusicSetting(pin, room.sounds, null);
  }

  private async setRoomMusicSetting(
    pin: string,
    sounds: RoomSounds,
    musicSetting: RoomSounds['musicSetting'],
  ): Promise<RoomSounds> {
    const next = { ...sounds, musicSetting };
    await this.redis.hset(gameKeys.room(pin), roomHash({ sounds: next }));
    return next;
  }

  /**
   * A saved setting picked: every period from it, each sound's URL read again; a sound
   * gone from the library leaves its period, and those following it, silent.
   */
  private async pickMusicSetting(
    id: string,
    ownerId: string,
  ): Promise<Pick<RoomSounds, 'music' | 'musicPreset' | 'musicUnderStep' | 'musicSetting'>> {
    const saved = await this.prisma.musicSetting.findFirst({ where: { id, ownerId } });
    if (!saved) throw new NotFoundException('music.not_found');
    const stored = saved.periods as Partial<Record<string, StoredPeriod>>;
    const periods = {} as MusicPeriods;
    for (const p of MUSIC_PERIODS) {
      const row = stored[p];
      const source = row?.source;
      let next: MusicPeriods[typeof p]['source'] = { kind: 'none' };
      if (source?.kind === 'sound' && source.id) {
        const url = await this.soundUrl(source.id, ownerId).catch(() => null);
        if (url) next = { kind: 'sound', id: source.id, url };
      } else if (source?.kind === 'like' && isMusicPeriod(source.period)) {
        next = { kind: 'like', period: source.period };
      }
      periods[p] = {
        source: next,
        volume: unit(row?.volume, DEFAULT_ROOM_SOUNDS.music[p].volume),
        restart: row?.restart === true,
        fadeOut: row?.fadeOut !== false,
      };
    }
    return {
      music: settleMusicPointers(periods).periods,
      musicPreset: 'custom',
      musicUnderStep: unit(saved.underStep, 0),
      musicSetting: { id: saved.id, name: saved.name, modified: false },
    };
  }

  /**
   * The loudness correction of each library sound the room plays (music and effects),
   * by URL, toward the room's target, as a quiz's media get it: read at each send, so
   * a room set before it, or a saved setting, needs nothing redone. Zero is left out.
   */
  async soundGains(sounds: RoomSounds): Promise<Record<string, number>> {
    const urls = new Set<string>();
    for (const url of [
      sounds.tickUrl,
      sounds.gongUrl,
      sounds.dingUrl,
      sounds.countdownUrl,
      sounds.hintUrl,
      sounds.fiftyUrl,
    ]) {
      if (url) urls.add(url);
    }
    for (const p of MUSIC_PERIODS) {
      const source = sounds.music[p].source;
      if (source.kind === 'sound') urls.add(source.url);
    }
    if (urls.size === 0) return {};
    const assets = await this.prisma.mediaAsset.findMany({
      where: { url: { in: [...urls] } },
      select: { url: true, loudnessLufs: true, peakDbfs: true },
    });
    const gains: Record<string, number> = {};
    for (const a of assets) {
      const db = playbackGainDb(a.loudnessLufs, a.peakDbfs, sounds.loudnessTargetLufs);
      if (db !== 0) gains[a.url] = db;
    }
    return gains;
  }

  /** A sound of the host's or of the instance: its URL, or `media.not_found`. */
  private async soundUrl(id: string, hostUserId: string): Promise<string> {
    const asset = await this.prisma.mediaAsset.findFirst({
      where: { id, kind: 'audio', OR: [{ ownerId: hostUserId }, { instance: true }] },
      select: { url: true },
    });
    if (!asset) throw new BadRequestException('media.not_found');
    return asset.url;
  }

  /**
   * The music by period changed by the host (SPECIFICATIONS-MEDIA §9.3): a preset and
   * its sound fill every period; a row changed by hand turns the preset into `custom`.
   * A *like* may only point to a period with a sound of its own, or the row keeps its
   * source; a period that lost its own sound takes those pointing to it to none.
   */
  private async applyMusic(
    sounds: RoomSounds,
    patch: MusicSettings,
    hostUserId: string,
  ): Promise<{ periods: MusicPeriods; preset: RoomSounds['musicPreset'] }> {
    let periods: MusicPeriods = sounds.music;
    let preset = sounds.musicPreset;
    if (patch.preset && isMusicPreset(patch.preset) && (patch.preset as string) !== 'custom') {
      const sound =
        patch.soundId === undefined
          ? presetSound(periods)
          : patch.soundId === ''
            ? null
            : { id: patch.soundId, url: await this.soundUrl(patch.soundId, hostUserId) };
      periods = applyMusicPreset(patch.preset, sound, periods);
      preset = patch.preset;
    }
    const rows = patch.periods ?? {};
    const level = (v: unknown, fallback: number) =>
      typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback;
    const next = { ...periods };
    let changed = false;
    // Own sounds first: a *like* is checked against them.
    for (const p of MUSIC_PERIODS) {
      const row = rows[p];
      if (!row) continue;
      const cur = next[p];
      let source = cur.source;
      if (row.kind === 'none') source = { kind: 'none' };
      else if (row.kind === 'sound' && row.soundId) {
        source = {
          kind: 'sound',
          id: row.soundId,
          url: await this.soundUrl(row.soundId, hostUserId),
        };
      }
      next[p] = {
        source,
        volume: level(row.volume, cur.volume),
        restart: typeof row.restart === 'boolean' ? row.restart : cur.restart,
        fadeOut: typeof row.fadeOut === 'boolean' ? row.fadeOut : cur.fadeOut,
      };
      changed = true;
    }
    for (const p of MUSIC_PERIODS) {
      const row = rows[p];
      if (row?.kind !== 'like' || !isMusicPeriod(row.like) || row.like === p) continue;
      if (next[row.like].source.kind !== 'sound') continue; // refused: the row keeps its source
      next[p] = { ...next[p], source: { kind: 'like', period: row.like } };
    }
    if (changed) preset = 'custom';
    return { periods: settleMusicPointers(next).periods, preset };
  }

  /** A player's score in a game (null when they do not play it). */
  async getScore(gameId: GameId, playerId: string): Promise<PlayerScore | null> {
    const raw = await this.redis.hget(gameKeys.scores(gameId), playerId);
    if (!raw) return null;
    const score = JSON.parse(raw) as PlayerScore;
    return score.answerTimeSavedMs === undefined ? this.upgradeScoreTime(gameId, playerId) : score;
  }

  private async upgradeScoreTime(gameId: GameId, playerId: string): Promise<PlayerScore | null> {
    const snapshot = await this.getSnapshot(gameId);
    const questions = snapshot?.questions ?? [];
    const keys = [
      gameKeys.scores(gameId),
      ...questions.map((q) => gameKeys.answers(gameId, q.orderIndex)),
    ];
    const raw = (await this.redis.eval(
      SCORE_TIME_SCRIPT,
      keys.length,
      ...keys,
      playerId,
      JSON.stringify(questions.map((q) => q.timeLimitS * 1000)),
    )) as string | null;
    return raw ? (JSON.parse(raw) as PlayerScore) : null;
  }

  /**
   * Re-reads the quiz and refreshes the **form** of the frozen snapshot (see
   * `refreshSnapshotForm`) — called by the engine at each step change so the
   * host's edits reach a running session without touching its substance.
   * Returns the snapshot in use (unchanged when the quiz is gone).
   */
  async refreshSnapshot(gameId: GameId, pin: string): Promise<QuizSnapshot | null> {
    const frozen = await this.getSnapshot(gameId);
    if (!frozen) return null;
    const targetLufs = (await this.getRoom(pin))?.sounds.loudnessTargetLufs;
    const quiz = await loadQuizWithContent(this.prisma, { id: frozen.quizId });
    if (!quiz) return frozen;
    const refreshed = refreshSnapshotForm(frozen, quiz, targetLufs, await this.hintMediaOf(quiz));
    await this.redis.set(gameKeys.snapshot(gameId), JSON.stringify(refreshed), 'KEEPTTL');
    return this.remember(gameId, refreshed);
  }

  /** The media a quiz's hints hold (in the hints, not a relation), by id. */
  private async hintMediaOf(quiz: QuizWithContent): Promise<Map<string, MediaAsset>> {
    const hintIds = quiz.questions.flatMap((q) => hintMediaIds(q.hint));
    if (hintIds.length === 0) return new Map();
    const media = await this.prisma.mediaAsset.findMany({ where: { id: { in: hintIds } } });
    return new Map(media.map((m) => [m.id, m]));
  }

  /** Nombre de joueurs **connectés** (§8 : base de la convergence et des compteurs). */
  async connectedCount(pin: string): Promise<number> {
    let n = 0;
    for (const player of (await this.players(pin)).values()) if (player.connected) n++;
    return n;
  }

  /**
   * Bascule le drapeau `connected` d'un joueur (déconnexion / reconnexion §8).
   * Renvoie l'enregistrement mis à jour, ou `null` si le joueur n'existe plus.
   */
  async setConnected(
    pin: string,
    playerId: string,
    connected: boolean,
  ): Promise<PlayerRecord | null> {
    return this.patchPlayer(pin, playerId, 'connected', connected);
  }

  /**
   * One field of a player's record, set atomically: a disconnect and an avatar
   * change at the same time both stick, and a banned player is never written
   * back. Null when the player is gone.
   */
  private async patchPlayer<K extends keyof PlayerRecord>(
    pin: string,
    playerId: string,
    field: K,
    value: PlayerRecord[K],
    emptyFallback?: keyof PlayerRecord,
  ): Promise<PlayerRecord | null> {
    const written = (await this.redis.eval(
      PATCH_PLAYER_SCRIPT,
      1,
      gameKeys.players(pin),
      playerId,
      field,
      JSON.stringify(value),
      ...(emptyFallback ? [emptyFallback] : []),
    )) as string | null;
    return written ? (JSON.parse(written) as PlayerRecord) : null;
  }

  /**
   * Bannit un joueur (RG-12) : pose une clé ban auto-expirante sur son pseudo
   * normalisé (durée = `minutes`), puis le retire du hash joueurs, du set des
   * pseudos et du classement. Renvoie son pseudo (ou `null` s'il n'est plus là).
   * La reconnexion échoue ensuite d'elle-même (record absent → `setConnected` null),
   * et le re-join est refusé par la clé ban.
   */
  async banPlayer(
    pin: string,
    gameId: GameId,
    playerId: string,
    minutes: number,
  ): Promise<string | null> {
    const record = await this.getPlayer(pin, playerId);
    if (!record) return null;
    const normalized = normalizeAnswer(record.nickname);
    const ttlS = Math.max(1, Math.round(minutes * 60));
    const pipe = this.redis.multi();
    pipe.set(gameKeys.ban(pin, normalized), '1', 'EX', ttlS);
    pipe.hdel(gameKeys.players(pin), playerId);
    pipe.srem(gameKeys.nicknames(pin), normalized);
    pipe.hdel(gameKeys.scores(gameId), playerId);
    pipe.hdel(gameKeys.tokens(pin), playerId);
    await pipe.exec();
    return record.nickname;
  }

  /** Résout un jeton de session → { pin, playerId } (reconnexion §6.1). */
  async resolveSession(token: string): Promise<{ pin: string; playerId: string } | null> {
    const raw = await this.redis.get(gameKeys.session(token));
    return raw ? (JSON.parse(raw) as { pin: string; playerId: string }) : null;
  }

  /** Retire un PIN de l'index des parties en cours de l'hôte (fin de partie §6.2). */
  async removeHostGame(hostUserId: string, pin: string): Promise<void> {
    await this.redis.srem(gameKeys.hostGames(hostUserId), pin);
  }

  /**
   * Enregistre l'avis d'un joueur en fin de partie (§2.11). N'accepte qu'une partie
   * **terminée** (PODIUM/ENDED) et une note Likert 1..5. `upsert` sur `[pin,playerId]`
   * → une seule note par joueur et par partie (re-noter révise, pas d'erreur d'unicité).
   * Le commentaire est borné/élagué. Le quiz est résolu depuis l'état live (Redis).
   */
  async recordFeedback(
    pin: string,
    playerId: string,
    rating: number,
    comment?: string,
  ): Promise<{ ok: boolean }> {
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return { ok: false };
    }
    const rated = await this.ratedGame(pin, playerId);
    if (!rated) return { ok: false };
    const snapshot = await this.getSnapshot(rated.id);
    if (snapshot && !snapshot.feedbackEnabled) {
      return { ok: false }; // rating switched off on this quiz
    }
    const player = await this.getPlayer(pin, playerId);
    if (!player) {
      return { ok: false };
    }
    // Lines kept; other control characters (NUL included, which the database refuses) dropped.
    const text = typeof comment === 'string' ? comment.replace(/(?!\n)\p{Cc}/gu, '').trim() : '';
    const cleanComment = text ? text.slice(0, 2000) : null;
    try {
      await this.prisma.quizFeedback.upsert({
        where: { pin_playerId_quizId: { pin, playerId, quizId: rated.quizId } },
        create: {
          quizId: rated.quizId,
          pin,
          playerId,
          // Another host's audience stays unnamed to the quiz's owner.
          nickname: snapshot?.borrowed ? null : player.nickname,
          rating,
          comment: cleanComment,
        },
        update: { rating, comment: cleanComment },
      });
    } catch (err) {
      // The quiz was deleted meanwhile (a shared one, by its owner): nothing to rate.
      if (isForeignKeyViolation(err)) return { ok: false };
      throw err;
    }
    return { ok: true };
  }

  /**
   * The quiz a rating is for: the room's game at its podium or over, else the
   * one before it (the host moved on while the player was still rating). Only a
   * game that started, and that this player played — never a quiz they only saw
   * the podium of, nor one closed in its lobby.
   */
  private async ratedGame(
    pin: string,
    playerId: string,
  ): Promise<{ id: GameId; quizId: string } | null> {
    const room = await this.getRoom(pin);
    if (!room) return null;
    for (const id of [room.gameId, room.previousGameId]) {
      if (!id) continue;
      const [state, currentIndex, quizId] = await this.redis.hmget(
        gameKeys.game(id),
        'state',
        'currentIndex',
        'quizId',
      );
      if (!state || !quizId || Number(currentIndex) < 0) continue; // gone, or never started
      if (id === room.gameId && state !== GameState.Podium && state !== GameState.Ended) continue;
      return (await this.getScore(id, playerId)) ? { id, quizId } : null;
    }
    return null;
  }

  /**
   * Liste les parties **encore vivantes** d'un hôte (dashboard §6.2). Purge au
   * passage les PINs dont l'état a expiré ou est terminé (index auto-nettoyant).
   */
  async listActiveHostGames(hostUserId: string): Promise<ActiveGame[]> {
    const pins = await this.redis.smembers(gameKeys.hostGames(hostUserId));
    const games: ActiveGame[] = [];
    for (const pin of pins) {
      const meta = await this.getMeta(pin);
      if (!meta || meta.state === GameState.Ended) {
        await this.redis.srem(gameKeys.hostGames(hostUserId), pin);
        continue;
      }
      games.push({
        pin,
        quizId: meta.quizId,
        title: meta.title,
        state: meta.state,
        playerCount: await this.connectedCount(pin),
        keepResults: meta.keepResults !== false,
        createdAt: meta.createdAt,
        currentIndex: meta.currentIndex,
        totalQuestions: meta.totalQuestions,
      });
    }
    return games;
  }

  /**
   * Toutes les parties vivantes de l'instance, avec le nom de leur hôte — vue
   * d'ensemble réservée à l'`admin` (RG-14). Parcourt les index par hôte
   * (`host:{id}:games`) : un hôte voit les siennes, l'administrateur voit tout.
   */
  async listAllActiveGames(): Promise<ActiveGame[]> {
    const hostIds = (await this.redis.scanKeys(gameKeys.hostGames('*'))).map(
      (k) => k.split(':')[1],
    );
    // Their names in one query, not one per host.
    const names = new Map(
      (
        await this.prisma.user.findMany({
          where: { id: { in: hostIds } },
          select: { id: true, displayName: true },
        })
      ).map((u) => [u.id, u.displayName]),
    );
    const games: ActiveGame[] = [];
    for (const hostUserId of hostIds) {
      for (const game of await this.listActiveHostGames(hostUserId)) {
        games.push({ ...game, host: names.get(hostUserId) ?? hostUserId });
      }
    }
    return games;
  }

  /** Puts the room on the home page's list, or takes it off (`LOBBY_LISTING`). */
  async setListed(pin: string, listed: boolean): Promise<void> {
    await this.redis.hset(gameKeys.room(pin), roomHash({ listed }));
    if (listed) await this.redis.sadd(gameKeys.listedRooms(), pin);
    else await this.redis.srem(gameKeys.listedRooms(), pin);
  }

  /**
   * The lobbies the home page lists (`LOBBY_LISTING`): those listed and still
   * open to newcomers, the oldest first. Nothing while the instance lists none.
   * Drops from the index, as it goes, the rooms gone, over or taken off.
   */
  async listedLobbies(): Promise<ListedLobby[]> {
    if (!listsLobbies()) return [];
    const lobbies: { openedAt: number; lobby: ListedLobby }[] = [];
    for (const pin of await this.redis.smembers(gameKeys.listedRooms())) {
      const room = await this.getRoom(pin);
      const meta = room?.listed ? await this.getMeta(pin) : null;
      if (!room || !meta || meta.state === GameState.Ended) {
        await this.redis.srem(gameKeys.listedRooms(), pin);
        continue;
      }
      if (meta.joinLocked) continue;
      lobbies.push({
        openedAt: room.openedAt,
        lobby: {
          pin,
          roomName: room.name || null,
          hostName: room.hostName,
          quizTitle: meta.title,
          playing: meta.state !== GameState.Lobby,
          playerCount: await this.connectedCount(pin),
          participantAccess: room.participantAccess,
        },
      });
    }
    return lobbies.sort((a, b) => a.openedAt - b.openedAt).map((l) => l.lobby);
  }

  /**
   * Réserve un pseudo saisi dans la partie (ensemble Redis, atomique). Refus net
   * si un autre joueur l'a déjà : il en choisira un autre.
   */
  private async claimNickname(pin: string, nickname: string): Promise<string> {
    const claimed = await this.redis.sadd(gameKeys.nicknames(pin), normalizeAnswer(nickname));
    if (claimed === 0) {
      throw new ConflictException('nickname.taken');
    }
    return nickname;
  }

  /**
   * Même chose pour un nom venu du compte : l'homonyme n'est pas un choix, donc on
   * le suffixe (« Alice (2) ») au lieu de refuser la participation.
   */
  private async claimAccountNickname(pin: string, base: string): Promise<string> {
    for (let n = 1; n <= NICKNAME_HOMONYM_MAX; n++) {
      const candidate = n === 1 ? base : suffixNickname(base, n);
      const claimed = await this.redis.sadd(gameKeys.nicknames(pin), normalizeAnswer(candidate));
      if (claimed === 1) return candidate;
    }
    throw new ConflictException('nickname.taken');
  }

  /** Alloue un PIN à 6 chiffres unique (claim atomique auto-expirant). */
  private async allocatePin(roomId: string): Promise<string> {
    for (let i = 0; i < PIN_ALLOC_ATTEMPTS; i++) {
      const pin = randomInt(0, 1_000_000).toString().padStart(6, '0');
      const ok = await this.redis.set(gameKeys.pin(pin), roomId, 'EX', GAME_TTL_S, 'NX');
      if (ok === 'OK') {
        return pin;
      }
    }
    throw new ServiceUnavailableException('pin.unavailable');
  }
}

/**
 * A name typed by a client, on one line: control characters (NUL included, which
 * the database refuses) become spaces, spaces are collapsed. Not a string: empty.
 */
export function oneLine(raw: unknown): string {
  return typeof raw === 'string'
    ? raw
        .replace(/\p{Cc}/gu, ' ')
        .trim()
        .replace(/\s+/g, ' ')
    : '';
}

/** Valide et nettoie un pseudo (longueur, espaces) — anti-abus §7. */
export function sanitizeNickname(raw: string): string {
  const nickname = oneLine(raw);
  if (nickname.length < NICKNAME_MIN || nickname.length > NICKNAME_MAX) {
    throw new BadRequestException({
      code: 'nickname.invalid_length',
      params: { min: NICKNAME_MIN, max: NICKNAME_MAX },
    });
  }
  return nickname;
}

/**
 * Nom affiché tiré du compte : mêmes bornes qu'un pseudo saisi, tronqué au besoin.
 * Un nom trop court pour la règle (ou vide) n'est pas utilisable — l'appelant
 * retombe alors sur le pseudo saisi.
 */
export function accountNickname(displayName: string): string | null {
  const name = oneLine(displayName).slice(0, NICKNAME_MAX);
  return name.length >= NICKNAME_MIN ? name : null;
}

/** « Alice » → « Alice (2) », en restant dans la longueur maximale d'un pseudo. */
function suffixNickname(base: string, n: number): string {
  const suffix = ` (${n})`;
  return base.slice(0, NICKNAME_MAX - suffix.length) + suffix;
}

/** A new game's id: 32 hex characters (see `GAME_HASH_KEY`). */
function newGameId(): GameId {
  return randomBytes(16).toString('hex') as GameId;
}

/** A period as a saved music setting keeps it: its sound by media id only. */
interface StoredPeriod {
  source: { kind: 'none' } | { kind: 'sound'; id: string } | { kind: 'like'; period: string };
  volume: number;
  restart: boolean;
  fadeOut: boolean;
}

function storedPeriods(music: MusicPeriods): Record<string, StoredPeriod> {
  return Object.fromEntries(
    MUSIC_PERIODS.map((p) => {
      const row = music[p];
      const source: StoredPeriod['source'] =
        row.source.kind === 'sound'
          ? { kind: 'sound', id: row.source.id ?? '' }
          : row.source.kind === 'like'
            ? { kind: 'like', period: row.source.period }
            : { kind: 'none' };
      return [p, { source, volume: row.volume, restart: row.restart, fadeOut: row.fadeOut }];
    }),
  );
}

/** A saved setting's name as typed, trimmed: 1 to MUSIC_SETTING_NAME_MAX characters. */
function musicSettingName(raw: unknown): string {
  const name = typeof raw === 'string' ? raw.trim() : '';
  if (!name || name.length > MUSIC_SETTING_NAME_MAX) {
    throw new BadRequestException('music.name_invalid');
  }
  return name;
}

const unit = (v: unknown, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback;
