import { Inject, Logger, UseFilters } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import {
  ConnectedSocket,
  MessageBody,
  type OnGatewayDisconnect,
  type OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
  WsException,
} from '@nestjs/websockets';
import type {
  AnswerValue,
  ClientToServerEvents,
  RoomSoundsSettings,
  GameMode,
  GameStep,
  HostMediaCommand,
  ParticipantAccess,
  PlayerPresence,
  RoomAudioPayload,
  ServerToClientEvents,
} from '@quiz-dock/contracts';
import { ROOM_AUDIO_STEPS } from '@quiz-dock/contracts';
import type { User } from '@prisma/client';
import type { Request } from 'express';
import type { Server, Socket } from 'socket.io';
import { AUTH_PROVIDER, type AuthProvider } from '../auth/auth-provider';
import { isHost } from '../auth/roles';
import { UsersService } from '../users/users.service';
import { GameEngine } from './game.engine';
import { screensRoom } from './game.keys';
import { GameService } from './game.service';
import { LISTING_WATCHERS } from './lobby-listing';
import { noticeOf } from './game.types';
import {
  isCrossOrigin,
  readOurCookie,
  SEAT_COOKIE,
  SESSION_COOKIE,
} from '../auth/oidc/session-cookie';
import { appVersion } from '../common/app-version';
import { clientIp } from '../common/trust-proxy';
import { PinAttempts } from './pin-attempts';
import { SoloStarts } from './solo-starts';
import { WsExceptionFilter } from './ws-exception.filter';
import { slideTitle } from './snapshot';
import { liveOf } from './live-question';
import { isAnswerValue } from './scoring';

/** Données attachées à chaque socket de jeu. */
export interface GameSocketData {
  user?: User; // hôte authentifié (host:* ), sinon invité
  playerId?: string;
  pin?: string;
  /** Vrai pour une fenêtre de **contrôle** hôte (host:create / host:attach) — §7. */
  isHostControl?: boolean;
  /**
   * The room's projection: the host's own window, or a screen the host paired.
   * Waited for ahead of a media step; the only one speaking for the sound. Any
   * other screen (a participant's copy, #104, or one not paired) only follows.
   */
  projection?: boolean;
  /** The code an unpaired screen shows, for the host to pair it from the console. */
  pairingCode?: string;
  /** What the projection last said of its sound (`screen:audio`). */
  audio?: { unlocked: boolean; level: number };
  /** A solo game's participant (SPECIFICATIONS-SOLO): this device stands for the host. */
  soloHost?: boolean;
}

type GameServer = Server<ClientToServerEvents, ServerToClientEvents>;
type GameSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  GameSocketData
>;

@UseFilters(WsExceptionFilter)
@WebSocketGateway({ namespace: '/game', allowRequest: sameOriginHandshake })
export class GameGateway implements OnGatewayInit, OnGatewayDisconnect {
  private readonly log = new Logger(GameGateway.name);

  @WebSocketServer()
  server!: GameServer;

  constructor(
    @Inject(AUTH_PROVIDER) private readonly auth: AuthProvider,
    private readonly users: UsersService,
    private readonly game: GameService,
    private readonly engine: GameEngine,
    private readonly pins: PinAttempts,
    private readonly soloStarts: SoloStarts,
  ) {}

  /**
   * Auth en **middleware** (et non `handleConnection`) : garantit que
   * `socket.data.user` est résolu AVANT tout message — sinon `host:create`
   * pourrait s'exécuter pendant que l'auth est encore en vol (race Socket.IO).
   * Un socket sans auth reste un invité (joueur) ; on ne bloque jamais la
   * connexion sur une auth absente.
   */
  afterInit(server: GameServer): void {
    this.engine.bindServer(server);
    // Each message of a socket, within a budget: far above what a page sends,
    // short of a script flooding the room (each message may reach every device).
    server.on('connection', (socket) => {
      socket.use(messageBudget());
      // A page left open across an upgrade reloads itself on another release's version.
      socket.emit('server:version', { version: appVersion() });
    });
    server.use((socket, next) => {
      const auth = socket.handshake.auth ?? {};
      if (!auth.token && !auth.localUser && !sessionCookieOf(socket as GameSocket)) {
        next();
        return;
      }
      this.auth
        .authenticate(handshakeAsRequest(socket as GameSocket))
        .then(async (principal) => {
          if (principal) {
            socket.data.user = await this.users.upsertFromPrincipal(principal);
          }
          next();
        })
        .catch((err: Error) => {
          this.log.warn(`Auth handshake échouée: ${err.message}`);
          next(); // invité (pas de blocage ; les events host:* refuseront)
        });
    });
  }

  /**
   * Hôte authentifié : crée une partie pour un de ses quiz `ready`. Le snapshot
   * est figé côté service ; le socket rejoint la room du PIN et reçoit le PIN
   * en accusé de réception (+ `notice` si capture intégrale).
   */
  @SubscribeMessage('host:create')
  async hostCreate(
    @ConnectedSocket() socket: GameSocket,
    @MessageBody()
    payload: {
      quizId?: string;
      selectionId?: string;
      fullCapture?: boolean;
      personalTracking?: boolean;
      pickOwnName?: boolean;
    },
  ): Promise<{ pin: string }> {
    const hostId = this.requireHostId(socket);
    const { pin } = await this.game.createSession(hostId, payload);
    socket.data.pin = pin;
    socket.data.isHostControl = true;
    await socket.join([pin, screensRoom(pin)]);
    socket.emit('room:audio', await this.roomAudio(pin));
    socket.emit('room:music-settings', { settings: await this.game.musicSettings(hostId) });
    const meta = await this.game.getMeta(pin);
    if (meta) socket.emit('notice', noticeOf(meta));
    await this.engine.announceListing(pin);
    return { pin };
  }

  /**
   * `solo:start` (SPECIFICATIONS-SOLO): `quizId` played alone. A host plays any quiz
   * they may present; anyone who may join a lobby plays a quiz offered on the home
   * page, under `nickname` when no account names them. The room opens closed, the
   * caller joins it as its participant from this socket, and the first step starts at
   * once. Answers as `player:join` does, for the page to reconnect later. Starts are
   * counted per address.
   */
  @SubscribeMessage('solo:start')
  async soloStart(
    @ConnectedSocket() socket: GameSocket,
    @MessageBody() payload: { quizId: string; nickname?: string; selectionId?: string },
  ): Promise<{ pin: string; sessionToken: string; playerId: string; nickname: string }> {
    if (typeof payload?.quizId !== 'string') throw new WsException('validation');
    for (const text of [payload.nickname, payload.selectionId])
      if (text !== undefined && typeof text !== 'string') throw new WsException('validation');
    const user = socket.data.user ?? null;
    await this.soloStarts.take(ipOf(socket));
    const res = await this.game.createSoloSession(user, payload.quizId, {
      host: !!user && isHost(user.roles),
      nickname: payload.nickname,
      selectionId: payload.selectionId,
    });
    socket.data.pin = res.pin;
    socket.data.playerId = res.playerId;
    socket.data.soloHost = true;
    await socket.join(res.pin);
    const meta = await this.game.getMeta(res.pin);
    if (meta) await this.engine.start(res.pin, meta.hostUserId);
    return {
      pin: res.pin,
      sessionToken: res.sessionToken,
      playerId: res.playerId,
      nickname: res.nickname,
    };
  }

  /**
   * Before joining: whether the quiz plays sound, so the form offers "in the
   * room / remote", and whether an account is needed (#57), so the page sends
   * to the sign-in only when it is. Nothing else about the quiz leaks; the PIN
   * is enough, as for the projection.
   */
  @SubscribeMessage('player:peek')
  async playerPeek(
    @ConnectedSocket() socket: GameSocket,
    @MessageBody() payload: { pin: string },
  ): Promise<{ hasSound: boolean; participantAccess: ParticipantAccess }> {
    return this.pins.guard(ipOf(socket), () => this.game.peek(payload.pin));
  }

  /**
   * Joueur (invité ou participant authentifié) : rejoint le lobby d'une partie.
   * Renvoie son `playerId` + un `sessionToken` de reconnexion, et notifie les écrans.
   * Sous `AUTH_MODE=oidc`, le jeton est exigé (RG-15) sauf partie en accès libre
   * (#57) — le service en décide, il lit la partie. Les PIN faux sont comptés.
   */
  @SubscribeMessage('player:join')
  async playerJoin(
    @ConnectedSocket() socket: GameSocket,
    @MessageBody()
    payload: { pin: string; nickname: string; avatar?: string; presence?: PlayerPresence },
  ): Promise<{ sessionToken: string; playerId: string; nickname: string }> {
    const user = socket.data.user ?? null;
    // One player per socket: joining again would leave the first one connected
    // for good (a ghost in the counts).
    if (socket.data.playerId && socket.data.pin === payload.pin) {
      if (await this.game.getPlayer(payload.pin, socket.data.playerId)) {
        throw new WsException('session.already_joined');
      }
    }
    const res = await this.pins.guard(ipOf(socket), () =>
      this.game.joinSession(payload.pin, payload.nickname, user, payload.avatar, payload.presence),
    );
    socket.data.pin = res.pin;
    socket.data.playerId = res.playerId;
    await socket.join(res.pin);
    this.server.to(screensRoom(res.pin)).emit('player:joined', {
      playerId: res.playerId,
      nickname: res.nickname,
      playerCount: res.playerCount,
      avatar: res.avatar,
      presence: res.presence,
    });
    // Late join (§5) : positionne immédiatement le retardataire sur l'état courant.
    await this.engine.sendStateTo(socket, res.pin);
    await this.engine.broadcastReadiness(res.pin);
    return { sessionToken: res.sessionToken, playerId: res.playerId, nickname: res.nickname };
  }

  /**
   * `host:attach` : rebinde un hôte **propriétaire** à sa partie (reconnexion ou
   * 2ᵉ fenêtre de contrôle, cross-device §4.2). L'identité hôte est la clé — aucun
   * jeton dans l'URL. Renvoie l'état courant au socket.
   */
  @SubscribeMessage('host:attach')
  async hostAttach(
    @ConnectedSocket() socket: GameSocket,
    @MessageBody() payload: { pin: string },
  ): Promise<{ ok: boolean }> {
    await this.engine.requireHost(payload.pin, this.requireHostId(socket));
    socket.data.pin = payload.pin;
    socket.data.isHostControl = true;
    await socket.join([payload.pin, screensRoom(payload.pin)]);
    // L'hôte est de retour : annule la grâce/fenêtre de fin et reprend si la partie
    // était figée en HOST_DISCONNECTED (§7.3), avant de relire l'état pour ce socket.
    await this.engine.onHostAttached(payload.pin);
    await this.engine.sendStateTo(socket, payload.pin);
    // Sommaire des questions pour la console de contrôle (carrousel d'avancement).
    // Réservé à l'hôte propriétaire : pas de fuite anti-triche (c'est son quiz).
    await this.emitOutline(socket, payload.pin);
    socket.emit('room:audio', await this.roomAudio(payload.pin));
    socket.emit('room:music-settings', {
      settings: await this.game.musicSettings(this.requireHostId(socket)),
    });
    return { ok: true };
  }

  /** Émet le sommaire des questions (sans secret) à une fenêtre de contrôle hôte. */
  private async emitOutline(socket: Pick<GameSocket, 'emit'>, pin: string): Promise<void> {
    const snapshot = await this.game.currentSnapshot(pin);
    if (!snapshot) {
      // A lobby with no quiz yet: the last quiz's outline goes.
      socket.emit('game:outline', {
        quizId: '',
        title: '',
        description: null,
        questions: [],
        slides: [],
      });
      return;
    }
    socket.emit('game:outline', {
      quizId: snapshot.quizId,
      title: snapshot.title,
      description: snapshot.description,
      questions: snapshot.questions.map((q, index) => ({
        index,
        type: q.type,
        prompt: q.prompt,
        timeLimitS: q.timeLimitS,
        // Clé de correction — n'est jamais envoyée qu'à la console hôte (ce socket).
        correct: liveOf(q).correct,
        media: [
          ...(q.media.visual ? [q.media.visual.kind] : []),
          ...(q.media.audio ? (['audio'] as const) : []),
        ],
      })),
      slides: snapshot.slides.map((s, slideIndex) => ({
        slideIndex,
        beforeQuestionIndex: s.beforeQuestionIndex,
        title: slideTitle(s.blocks),
        displayDelayS: s.displayDelayS,
        media: [
          ...(s.image ||
          s.blocks
            .flatMap((b) => (b.type === 'columns' ? b.columns.flat() : [b]))
            .some((b) => b.type === 'image')
            ? (['image'] as const)
            : []),
          ...(s.video ? (['video'] as const) : []),
          ...(s.audio ? (['audio'] as const) : []),
        ],
      })),
    });
  }

  /**
   * `spectator:join` : rejoint la room en **lecture seule** (fenêtre projetée §3).
   * Aucune auth ; le PIN suffit pour regarder. N'enregistre aucun joueur → n'affecte
   * ni les compteurs ni la convergence. Renvoie l'état courant (sans résultat personnel).
   * Only the room's host's own window, or a screen the host paired (its `screen`
   * token), is the projection: anyone holding the PIN could otherwise steer the
   * room's media and hold up every media step. Any other screen is a copy; one
   * meant as a projection gets a pairing code to show.
   */
  @SubscribeMessage('spectator:join')
  async spectatorJoin(
    @ConnectedSocket() socket: GameSocket,
    @MessageBody() payload: { pin: string; follow?: boolean; screen?: string },
  ): Promise<{ ok: boolean; pairingCode?: string }> {
    let hostUserId = '';
    await this.pins.guard(ipOf(socket), async () => {
      const meta = await this.game.getMeta(payload.pin);
      if (!meta) throw new WsException('session.not_found');
      hostUserId = meta.hostUserId;
    });
    const projection =
      payload.follow !== true &&
      (socket.data.user?.id === hostUserId ||
        (await this.game.isPairedScreen(payload.pin, payload.screen)));
    socket.data.pin = payload.pin;
    socket.data.projection = projection;
    if (!projection && payload.follow !== true) {
      socket.data.pairingCode = await this.freePairingCode(payload.pin);
    }
    await socket.join([payload.pin, screensRoom(payload.pin)]);
    await this.engine.sendStateTo(socket, payload.pin);
    // A projection counts among the devices waited for (a participant's copy does not).
    await this.engine.broadcastReadiness(payload.pin);
    if (projection) await this.audioToConsoles(payload.pin);
    return socket.data.pairingCode
      ? { ok: true, pairingCode: socket.data.pairingCode }
      : { ok: true };
  }

  /**
   * `host:pair-screen`: the host makes the screen showing `code` the room's
   * projection (one on another computer). The screen gets a token of its own,
   * over its socket, to stay the projection when it reconnects.
   */
  @SubscribeMessage('host:pair-screen')
  async hostPairScreen(
    @ConnectedSocket() socket: GameSocket,
    @MessageBody() payload: { pin: string; code: string },
  ): Promise<{ ok: boolean }> {
    await this.engine.requireHost(payload.pin, this.requireHostId(socket));
    const screen = (await this.server.in(payload.pin).fetchSockets()).find(
      (s) => typeof payload.code === 'string' && s.data.pairingCode === payload.code,
    );
    if (!screen) return { ok: false };
    const token = await this.game.pairScreen(payload.pin);
    screen.data.projection = true;
    delete screen.data.pairingCode;
    screen.emit('screen:paired', { token });
    await this.engine.broadcastReadiness(payload.pin);
    await this.audioToConsoles(payload.pin);
    return { ok: true };
  }

  /** A pairing code no other screen of the room shows. */
  private async freePairingCode(pin: string): Promise<string> {
    const taken = new Set(
      (await this.server.in(pin).fetchSockets()).map((s) => s.data.pairingCode),
    );
    let code: string;
    do code = String(randomInt(0, 10_000)).padStart(4, '0');
    while (taken.has(code));
    return code;
  }

  /**
   * `player:reconnect` : restaure une place via le jeton de session (§6.1). Repasse
   * le joueur `connected=true`, le ré-attache à la room et lui renvoie l'état courant
   * (avec résultat personnel). Ack `{ ok:false }` si la partie est finie/expirée.
   */
  @SubscribeMessage('player:reconnect')
  async playerReconnect(
    @ConnectedSocket() socket: GameSocket,
    @MessageBody() payload: { sessionToken: string },
  ): Promise<{ ok: boolean }> {
    const session = await this.game.resolveSession(payload.sessionToken);
    if (!session) {
      return { ok: false };
    }
    const meta = await this.game.getMeta(session.pin);
    if (!meta || meta.state === 'ENDED') {
      return { ok: false };
    }
    const record = await this.game.setConnected(session.pin, session.playerId, true);
    if (!record) {
      return { ok: false };
    }
    socket.data.pin = session.pin;
    socket.data.playerId = session.playerId;
    await socket.join(session.pin);
    // A solo game's participant is its host too: back, the host's grace ends, and a
    // game frozen meanwhile resumes (SPECIFICATIONS-SOLO §2).
    if (meta.solo) {
      socket.data.soloHost = true;
      await this.engine.onHostAttached(session.pin);
    }
    this.server.to(screensRoom(session.pin)).emit('player:joined', {
      playerId: session.playerId,
      nickname: record.nickname,
      playerCount: await this.game.connectedCount(session.pin),
      avatar: record.avatar,
      presence: record.presence ?? 'room',
    });
    await this.engine.sendStateTo(socket, session.pin);
    await this.engine.broadcastReadiness(session.pin);
    return { ok: true };
  }

  /** `player:avatar` : change la graine d'avatar du joueur (cosmétique), avant le démarrage. */
  @SubscribeMessage('player:avatar')
  async playerAvatar(
    @ConnectedSocket() socket: GameSocket,
    @MessageBody() payload: { pin: string; avatar: string },
  ): Promise<void> {
    const me = playerOf(socket, payload.pin);
    if (!me) return;
    await this.engine.setAvatar(socket, me.pin, me.playerId, payload.avatar);
  }

  /** `player:screen`: the phone shows the big screen (#104), or the answers again. */
  @SubscribeMessage('player:screen')
  async playerScreen(
    @ConnectedSocket() socket: GameSocket,
    @MessageBody() payload: { pin: string; on: boolean },
  ): Promise<void> {
    const me = playerOf(socket, payload.pin);
    if (!me) return;
    await this.engine.setPlayerScreen(socket, me.pin, payload.on === true);
  }

  /** `host:start` : l'hôte propriétaire lance la 1re question (LOBBY → ANSWERING). */
  @SubscribeMessage('host:start')
  async hostStart(
    @ConnectedSocket() socket: GameSocket,
    @MessageBody() payload: { pin: string },
  ): Promise<void> {
    await this.engine.start(payload.pin, this.requireHostId(socket));
  }

  /** `host:lobby-countdown-stop`: the next quiz waits for **Start** (#198). */
  @SubscribeMessage('host:lobby-countdown-stop')
  async hostLobbyCountdownStop(
    @ConnectedSocket() socket: GameSocket,
    @MessageBody() payload: { pin: string },
  ): Promise<void> {
    await this.engine.stopLobbyCountdown(payload.pin, this.requireHostId(socket));
  }

  /**
   * `player:submit` : soumet une réponse. Le serveur réhorodate à la réception
   * (§6) ; l'accusé `answer:ack` est renvoyé au seul socket émetteur.
   */
  @SubscribeMessage('player:submit')
  async playerSubmit(
    @ConnectedSocket() socket: GameSocket,
    @MessageBody() payload: { pin: string; questionIndex: number; answer: AnswerValue },
  ): Promise<void> {
    const receivedAt = Date.now();
    const playerId = socket.data.playerId;
    if (!playerId) {
      throw new WsException('session.join_required');
    }
    // Only the game this socket joined, and an answer the scoring can take: refused
    // before anything is read, graded, logged or stored.
    const me = playerOf(socket, payload?.pin);
    const { questionIndex, answer } = payload ?? {};
    if (!me || !Number.isInteger(questionIndex) || questionIndex < 0 || !isAnswerValue(answer)) {
      socket.emit('answer:ack', { accepted: false, receivedAt, reason: 'unknown' });
      return;
    }
    const ack = await this.engine.submit(me.pin, playerId, questionIndex, answer, receivedAt);
    socket.emit('answer:ack', ack);
  }

  /** `host:reveal` : force le reveal de la question courante. */
  @SubscribeMessage('host:reveal')
  async hostReveal(
    @ConnectedSocket() socket: GameSocket,
    @MessageBody() payload: { pin: string },
  ): Promise<void> {
    await this.engine.reveal(payload.pin, this.requireHostId(socket));
  }

  /** `host:next` : question suivante ou podium. */
  @SubscribeMessage('host:next')
  async hostNext(
    @ConnectedSocket() socket: GameSocket,
    @MessageBody() payload: { pin: string },
  ): Promise<void> {
    await this.engine.next(payload.pin, this.requireHostId(socket));
  }

  /** `host:review` : shows a played step again (question reveal or slide); `host:next` resumes. */
  @SubscribeMessage('host:review')
  async hostReview(
    @ConnectedSocket() socket: GameSocket,
    @MessageBody() payload: { pin: string } & GameStep,
  ): Promise<void> {
    const step: GameStep =
      'slideIndex' in payload
        ? { slideIndex: Number(payload.slideIndex) }
        : { questionIndex: Number(payload.questionIndex) };
    await this.engine.review(payload.pin, this.requireHostId(socket), step);
  }

  /** `host:join-url` : adresse des invitations (QR, lien), au lobby seulement. */
  @SubscribeMessage('host:join-url')
  async hostJoinUrl(
    @ConnectedSocket() socket: GameSocket,
    @MessageBody() payload: { pin: string; baseUrl: string },
  ): Promise<void> {
    await this.engine.setJoinUrl(
      payload.pin,
      this.requireHostId(socket),
      String(payload.baseUrl ?? ''),
    );
  }

  /** `host:end` : termine la partie. */
  @SubscribeMessage('host:end')
  async hostEnd(
    @ConnectedSocket() socket: GameSocket,
    @MessageBody() payload: { pin: string; archive?: boolean },
  ): Promise<void> {
    await this.engine.end(payload.pin, this.requireHostId(socket), payload.archive === true);
  }

  /** `host:sounds` (#93): the room's game sounds. */
  @SubscribeMessage('host:sounds')
  async hostSounds(
    @ConnectedSocket() socket: GameSocket,
    @MessageBody() payload: { pin: string } & RoomSoundsSettings,
  ): Promise<void> {
    const { pin, ...patch } = payload;
    await this.engine.setSounds(pin, this.requireHostId(socket), patch);
  }

  /** `host:music:save`: the room's music saved under a name (SPECIFICATIONS-MEDIA §9.3). */
  @SubscribeMessage('host:music:save')
  async hostMusicSave(
    @ConnectedSocket() socket: GameSocket,
    @MessageBody() payload: { pin: string; name: string; replace?: boolean },
  ): Promise<void> {
    const hostId = this.requireHostId(socket);
    await this.engine.requireHost(payload.pin, hostId);
    const sounds = await this.game.saveMusicSetting(
      payload.pin,
      hostId,
      payload.name,
      payload.replace === true,
    );
    await this.engine.emitSounds(payload.pin, sounds);
    await this.musicSettingsToConsoles(payload.pin, hostId);
  }

  @SubscribeMessage('host:music:rename')
  async hostMusicRename(
    @ConnectedSocket() socket: GameSocket,
    @MessageBody() payload: { pin: string; id: string; name: string },
  ): Promise<void> {
    const hostId = this.requireHostId(socket);
    await this.engine.requireHost(payload.pin, hostId);
    const sounds = await this.game.renameMusicSetting(
      payload.pin,
      hostId,
      String(payload.id),
      payload.name,
    );
    if (sounds) await this.engine.emitSounds(payload.pin, sounds);
    await this.musicSettingsToConsoles(payload.pin, hostId);
  }

  @SubscribeMessage('host:music:delete')
  async hostMusicDelete(
    @ConnectedSocket() socket: GameSocket,
    @MessageBody() payload: { pin: string; id: string },
  ): Promise<void> {
    const hostId = this.requireHostId(socket);
    await this.engine.requireHost(payload.pin, hostId);
    const sounds = await this.game.deleteMusicSetting(payload.pin, hostId, String(payload.id));
    if (sounds) await this.engine.emitSounds(payload.pin, sounds);
    await this.musicSettingsToConsoles(payload.pin, hostId);
  }

  /** The host's saved music settings to the room's consoles. */
  private async musicSettingsToConsoles(pin: string, hostId: string): Promise<void> {
    const settings = await this.game.musicSettings(hostId);
    for (const control of await this.server.in(pin).fetchSockets()) {
      if (control.data.isHostControl) control.emit('room:music-settings', { settings });
    }
  }

  /** `host:motion`: whether the room's screens move between steps (UI system §1.8). */
  @SubscribeMessage('host:motion')
  async hostMotion(
    @ConnectedSocket() socket: GameSocket,
    @MessageBody() payload: { pin: string; on: boolean },
  ): Promise<void> {
    await this.engine.setMotion(payload.pin, this.requireHostId(socket), payload.on);
  }

  /** `host:listed`: the room on the home page's list, or off it (`LOBBY_LISTING`). */
  @SubscribeMessage('host:listed')
  async hostListed(
    @ConnectedSocket() socket: GameSocket,
    @MessageBody() payload: { pin: string; on: boolean },
  ): Promise<void> {
    await this.engine.setListed(payload.pin, this.requireHostId(socket), payload.on);
  }

  /**
   * `listing:watch`: a home page follows the list of lobbies (`LOBBY_LISTING`), told
   * by `lobbies:changed` when to read it again; `listing:unwatch` when it leaves.
   */
  @SubscribeMessage('listing:watch')
  async listingWatch(@ConnectedSocket() socket: GameSocket): Promise<void> {
    await socket.join(LISTING_WATCHERS);
  }

  @SubscribeMessage('listing:unwatch')
  async listingUnwatch(@ConnectedSocket() socket: GameSocket): Promise<void> {
    await socket.leave(LISTING_WATCHERS);
  }

  /** `player:ready` (#104): the participant is ready, or not yet, in the lobby. */
  @SubscribeMessage('player:ready')
  async playerReady(
    @ConnectedSocket() socket: GameSocket,
    @MessageBody() payload: { pin: string; ready: boolean },
  ): Promise<{ ok: boolean }> {
    const me = playerOf(socket, payload.pin);
    if (!me) return { ok: false };
    return { ok: await this.engine.setReady(me.pin, me.playerId, payload.ready === true) };
  }

  /** `host:room-name`: the room's own name, from its lobby. */
  @SubscribeMessage('host:room-name')
  async hostRoomName(
    @ConnectedSocket() socket: GameSocket,
    @MessageBody() payload: { pin: string; name: string },
  ): Promise<void> {
    await this.engine.setRoomName(payload.pin, this.requireHostId(socket), payload.name);
  }

  /** `host:next-quiz`: the room's next quiz, in its lobby; the consoles get its outline. */
  @SubscribeMessage('host:next-quiz')
  async hostNextQuiz(
    @ConnectedSocket() socket: GameSocket,
    @MessageBody() payload: { pin: string; quizId: string },
  ): Promise<{ ok: boolean }> {
    const { pin } = payload;
    await this.engine.nextQuiz(pin, this.requireHostId(socket), String(payload.quizId ?? ''));
    await this.outlineToConsoles(pin);
    return { ok: true };
  }

  /** `host:back-to-lobby`: the quiz over or stopped, the room picks the next in its lobby. */
  @SubscribeMessage('host:back-to-lobby')
  async hostBackToLobby(
    @ConnectedSocket() socket: GameSocket,
    @MessageBody() payload: { pin: string; archive?: boolean },
  ): Promise<{ ok: boolean }> {
    const { pin } = payload;
    await this.engine.backToLobby(pin, this.requireHostId(socket), payload.archive === true);
    await this.outlineToConsoles(pin);
    return { ok: true };
  }

  private async outlineToConsoles(pin: string): Promise<void> {
    for (const control of await this.server.in(pin).fetchSockets()) {
      if (control.data.isHostControl) await this.emitOutline(control, pin);
    }
  }

  /** `host:lock` : ferme la partie aux nouveaux participants (ou la rouvre), jusqu'à la fin. */
  @SubscribeMessage('host:lock')
  async hostLock(
    @ConnectedSocket() socket: GameSocket,
    @MessageBody() payload: { pin: string; locked: boolean },
  ): Promise<void> {
    await this.engine.setJoinLocked(
      payload.pin,
      this.requireHostId(socket),
      payload.locked === true,
    );
  }

  /** `host:capture` : (dé)active la capture intégrale depuis le lobby, avant le démarrage. */
  @SubscribeMessage('host:capture')
  async hostCapture(
    @ConnectedSocket() socket: GameSocket,
    @MessageBody() payload: { pin: string; fullCapture: boolean },
  ): Promise<void> {
    await this.engine.setCapture(payload.pin, this.requireHostId(socket), payload.fullCapture);
  }

  /**
   * `host:options` : règle le suivi individuel et le nom affiché choisi depuis le
   * lobby, avant le démarrage (RG-15, RG-16). Les participants voient l'avis suivre.
   */
  @SubscribeMessage('host:options')
  async hostOptions(
    @ConnectedSocket() socket: GameSocket,
    @MessageBody()
    payload: {
      pin: string;
      personalTracking?: boolean;
      pickOwnName?: boolean;
      audienceLanguage?: string;
      defaultPresence?: PlayerPresence;
    },
  ): Promise<void> {
    await this.engine.setOptions(payload.pin, this.requireHostId(socket), payload);
  }

  /** `host:ban` : exclut un joueur pour une durée donnée (minutes). */
  @SubscribeMessage('host:ban')
  async hostBan(
    @ConnectedSocket() socket: GameSocket,
    @MessageBody() payload: { pin: string; playerId: string; minutes: number },
  ): Promise<void> {
    await this.engine.banPlayer(
      payload.pin,
      this.requireHostId(socket),
      payload.playerId,
      payload.minutes,
    );
  }

  /** `host:mode` : bascule le rythme manuel/auto en cours de partie (§8). */
  @SubscribeMessage('host:mode')
  async hostMode(
    @ConnectedSocket() socket: GameSocket,
    @MessageBody() payload: { pin: string; mode: GameMode },
  ): Promise<void> {
    await this.engine.setMode(payload.pin, this.requireHostId(socket), payload.mode);
  }

  /** `host:media` : the host steers the current question's media on every device that plays it. */
  @SubscribeMessage('host:media')
  async hostMedia(
    @ConnectedSocket() socket: GameSocket,
    @MessageBody() payload: HostMediaCommand,
  ): Promise<void> {
    if (!payload || !MEDIA_ACTIONS.includes(payload.action)) return;
    await this.engine.mediaControl(payload.pin, this.requireHostId(socket), payload);
  }

  /** `host:pause` : suspend/reprend l'auto-progression (gèle le chrono en ANSWERING). */
  @SubscribeMessage('host:pause')
  async hostPause(
    @ConnectedSocket() socket: GameSocket,
    @MessageBody() payload: { pin: string; paused: boolean },
  ): Promise<void> {
    await this.engine.setPaused(payload.pin, this.requireHostId(socket), payload.paused);
  }

  /** `host:hints`: the game's hints on or off (SPECIFICATIONS-HINTS). */
  @SubscribeMessage('host:hints')
  async hostHints(
    @ConnectedSocket() socket: GameSocket,
    @MessageBody() payload: { pin: string; enabled: boolean },
  ): Promise<void> {
    await this.engine.setHints(payload.pin, this.requireHostId(socket), payload.enabled === true);
  }

  /** `host:hint-shown`: the revealed hint shown or hidden on the projection. */
  @SubscribeMessage('host:hint-shown')
  async hostHintShown(
    @ConnectedSocket() socket: GameSocket,
    @MessageBody() payload: { pin: string; shown: boolean },
  ): Promise<void> {
    await this.engine.setHintShown(payload.pin, this.requireHostId(socket), payload.shown === true);
  }

  /** `host:hint-replay`: the revealed hint's video or sound again from its beginning. */
  @SubscribeMessage('host:hint-replay')
  async hostHintReplay(
    @ConnectedSocket() socket: GameSocket,
    @MessageBody() payload: { pin: string },
  ): Promise<void> {
    await this.engine.replayHint(payload.pin, this.requireHostId(socket));
  }

  /** `host:adjust-time` : ajoute/retire du temps au chrono de la question courante. */
  @SubscribeMessage('host:adjust-time')
  async hostAdjustTime(
    @ConnectedSocket() socket: GameSocket,
    @MessageBody() payload: { pin: string; deltaS: number },
  ): Promise<void> {
    await this.engine.adjustTime(payload.pin, this.requireHostId(socket), payload.deltaS);
  }

  /**
   * `player:rate` : avis de fin de partie (note Likert + commentaire). Le joueur est
   * identifié par son socket (comme `player:submit`) ; le service refuse hors PODIUM/ENDED.
   */
  @SubscribeMessage('player:rate')
  async playerRate(
    @ConnectedSocket() socket: GameSocket,
    @MessageBody() payload: { pin: string; rating: number; comment?: string },
  ): Promise<{ ok: boolean }> {
    const me = playerOf(socket, payload.pin);
    if (!me) return { ok: false };
    return this.game.recordFeedback(me.pin, me.playerId, payload.rating, payload.comment);
  }

  /** A device has loaded what it fetched ahead of a step, a question or a slide (its own room only). */
  @SubscribeMessage('media:ready')
  async mediaReady(
    @ConnectedSocket() socket: GameSocket,
    @MessageBody() payload: { pin: string; questionIndex: number; slideIndex?: number },
  ): Promise<void> {
    if (!socket.data.pin || socket.data.pin !== payload.pin) return;
    await this.engine.markMediaReady(
      payload.pin,
      socket,
      payload.questionIndex,
      payload.slideIndex,
    );
  }

  /**
   * The projection's position in the current sound, relayed to everyone else in
   * the room. Only the room's projection speaks for it: not a participant, not a
   * console, not a screen without the projection key.
   */
  @SubscribeMessage('media:position')
  mediaPosition(
    @ConnectedSocket() socket: GameSocket,
    @MessageBody()
    payload: {
      pin: string;
      questionIndex: number;
      slideIndex?: number;
      t: number;
      playing: boolean;
    },
  ): void {
    const { pin, projection } = socket.data;
    if (!pin || pin !== payload.pin || !projection) return;
    const { questionIndex, slideIndex, t, playing } = payload;
    if (!Number.isInteger(questionIndex) || !Number.isFinite(t) || t < 0) return;
    // A slide's sound (#125) is told apart from the question it precedes.
    const slide = Number.isInteger(slideIndex) && slideIndex! >= 0 ? { slideIndex } : {};
    socket
      .to(pin)
      .emit('media:position', { questionIndex, ...slide, t, playing: playing === true });
  }

  /**
   * `screen:audio`: the projection says whether its sound is unlocked and how loud it
   * plays (0..ROOM_AUDIO_STEPS), on change only. Relayed to the consoles for their volume button.
   */
  @SubscribeMessage('screen:audio')
  async screenAudio(
    @ConnectedSocket() socket: GameSocket,
    @MessageBody() payload: { pin: string; unlocked: boolean; level: number },
  ): Promise<void> {
    const { pin, projection } = socket.data;
    if (!pin || pin !== payload.pin || !projection) return;
    const level = Number.isInteger(payload.level)
      ? Math.min(ROOM_AUDIO_STEPS, Math.max(0, payload.level))
      : 0;
    socket.data.audio = { unlocked: payload.unlocked === true, level };
    await this.audioToConsoles(pin);
  }

  /**
   * What the room hears, from its projections: none open, one waiting for its unlocking
   * click, silent, or playing at the loudest one's level.
   */
  private async roomAudio(pin: string): Promise<RoomAudioPayload> {
    const screens = (await this.server.in(pin).fetchSockets()).filter((s) => s.data.projection);
    if (screens.length === 0) return { state: 'none', level: 0 };
    const heard = screens.map((s) => s.data.audio).filter((a) => a?.unlocked);
    if (heard.length === 0) return { state: 'locked', level: 0 };
    const level = Math.max(...heard.map((a) => a!.level));
    return { state: level > 0 ? 'playing' : 'silent', level };
  }

  private async audioToConsoles(pin: string): Promise<void> {
    const audio = await this.roomAudio(pin);
    for (const control of await this.server.in(pin).fetchSockets()) {
      if (control.data.isHostControl) control.emit('room:audio', audio);
    }
  }

  @SubscribeMessage('ping')
  ping(@ConnectedSocket() socket: GameSocket, @MessageBody() payload: { t0: number }): void {
    socket.emit('pong', { t0: payload.t0, t1: Date.now() });
  }

  /**
   * Déconnexion d'un socket. Joueur (§8) : `connected=false`, `player:left` +
   * re-vérification de la convergence. Contrôle hôte (§7) : si plus aucune autre
   * fenêtre de contrôle, délai de grâce puis `HOST_DISCONNECTED`.
   */
  async handleDisconnect(socket: GameSocket): Promise<void> {
    const { pin, playerId, user, isHostControl, soloHost } = socket.data;
    if (pin && playerId) {
      await this.engine.handlePlayerDisconnect(pin, playerId).catch((err: Error) => {
        this.log.warn(`handlePlayerDisconnect ${pin}/${playerId}: ${err.message}`);
      });
      if (soloHost) {
        await this.engine.handleSoloDisconnect(pin).catch((err: Error) => {
          this.log.warn(`handleSoloDisconnect ${pin}: ${err.message}`);
        });
      }
      return;
    }
    if (pin && isHostControl && user) {
      await this.engine.handleHostDisconnect(pin, user.id).catch((err: Error) => {
        this.log.warn(`handleHostDisconnect ${pin}/${user.id}: ${err.message}`);
      });
      return;
    }
    // A projection gone: one device fewer to wait for, and maybe no sound in the room.
    if (pin) await this.engine.broadcastReadiness(pin).catch(() => undefined);
    if (pin && socket.data.projection) await this.audioToConsoles(pin).catch(() => undefined);
  }

  /** Exige un socket authentifié avec le rôle `host` (un administrateur sans lui est refusé). */
  private requireHost(socket: GameSocket): User {
    const host = socket.data.user;
    if (!host) {
      throw new WsException('host.auth_required');
    }
    if (!isHost(host.roles)) {
      throw new WsException('auth.host_required');
    }
    return host;
  }

  private requireHostId(socket: GameSocket): string {
    return this.requireHost(socket).id;
  }
}

/**
 * The player a socket is, in the room it names — its own room only: a PIN sent
 * by the client is never trusted over the one the socket joined. Null otherwise.
 */
/** Messages a socket may send at once, and per second after that. */
export const MESSAGE_BURST = 60;
export const MESSAGES_PER_S = 20;

/**
 * A token bucket per socket: a message over the budget is dropped (a request
 * waiting for its answer then times out on its side). Logged once per socket.
 */
export function messageBudget(now: () => number = Date.now) {
  let tokens = MESSAGE_BURST;
  let at = now();
  let told = false;
  return (_packet: unknown[], next: (err?: Error) => void): void => {
    const t = now();
    tokens = Math.min(MESSAGE_BURST, tokens + ((t - at) / 1000) * MESSAGES_PER_S);
    at = t;
    if (tokens < 1) {
      if (!told)
        Logger.warn('A socket sends faster than its budget: messages dropped', 'GameGateway');
      told = true;
      return;
    }
    tokens -= 1;
    next();
  };
}

function playerOf(socket: GameSocket, pin: string): { pin: string; playerId: string } | null {
  const { pin: joined, playerId } = socket.data;
  return joined && joined === pin && playerId ? { pin: joined, playerId } : null;
}

/** What the console may do to the question's media. */
const MEDIA_ACTIONS: readonly HostMediaCommand['action'][] = ['restart', 'play', 'pause', 'seek'];

/**
 * The game's sockets come from the application's own pages: a browser's
 * handshake from another site is turned away (a WebSocket is not bound by
 * CORS, so the server checks it). A client that is not a browser acting for a
 * page sends no such header and is let through, as on the API.
 */
export function sameOriginHandshake(
  req: IncomingMessage,
  callback: (err: string | null | undefined, success: boolean) => void,
): void {
  const crossOrigin = isCrossOrigin(req.headers, req.headers.host);
  callback(crossOrigin ? 'cross-origin' : null, !crossOrigin);
}

/** Adapte le handshake Socket.IO en pseudo-`Request` pour `AuthProvider`. */
function handshakeAsRequest(socket: GameSocket): Request {
  const auth = (socket.handshake.auth ?? {}) as {
    token?: string;
    localUser?: string;
  };
  return {
    headers: {
      authorization: auth.token ? `Bearer ${auth.token}` : undefined,
      'x-local-user': auth.localUser,
      cookie: sessionCookieOf(socket),
    },
  } as unknown as Request;
}

/**
 * The browser's session cookie (`AUTH_MODE=oidc`; local mode, the locked host
 * seat's), when the handshake comes from the application's own pages: another
 * origin's page opening a socket here (cross-site WebSocket hijacking) stays a guest.
 */
function sessionCookieOf(socket: GameSocket): string | undefined {
  const { headers } = socket.handshake;
  if (
    !readOurCookie(headers.cookie, SESSION_COOKIE) &&
    !readOurCookie(headers.cookie, SEAT_COOKIE)
  ) {
    return undefined;
  }
  return isCrossOrigin(headers, headers.host) ? undefined : headers.cookie;
}

/** The address a socket connected from, through our reverse proxy if any. */
function ipOf(socket: GameSocket): string {
  return clientIp(socket.handshake.address, socket.handshake.headers['x-forwarded-for']);
}
