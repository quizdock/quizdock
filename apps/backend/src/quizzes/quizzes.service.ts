import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type Quiz, QuizStatus, SessionStatus } from '@prisma/client';
import { QUIZ_TAGS_TO_GIVE, SETTINGS, capabilitiesOf } from '@quiz-dock/contracts';
import { isManager, type RoleSet } from '../auth/roles';
import { livePinOf } from '../game/game.keys';
import { type ArchivedQuestion, readArchivedSnapshot } from '../game/snapshot-version';
import { MediaService } from '../media/media.service';
import { assertAssets, expectImage } from '../media/assert-assets';
import { PrismaService } from '../prisma/prisma.service';
import { questionMediaHeld } from '../questions/question-data';
import { toQuestionOutput } from '../questions/questions.service';
import { toSlideOutput } from '../slides/slides.service';
import { loadStepRows, quizSteps } from '../steps/step-rows';
import { copiedStep } from '../steps/step-writes';
import { RedisService } from '../redis/redis.service';
import { slideMediaIds } from '../slides/slide-media';
import type { CreateQuizDto } from './dto/create-quiz.dto';
import { sessionHintStatsSchema } from './dto/quiz-session.dto';
import type { QuizFeedbackQueryDto } from './dto/quiz-feedback.dto';
import type { TransitionQuizDto } from './dto/transition-quiz.dto';
import type { UpdateQuizDto } from './dto/update-quiz.dto';
import { roomStandings } from './room-standings';
import { instanceLanguage } from '../common/instance-language';
import { OF_A_HOST, readableBy, requireQuiz } from './quiz-access';
import { incompleteSteps } from './quiz-complete';
import { DURATION_STEP_SELECT, quizDurationS, timingsOf } from './quiz-duration';
import { settings } from '../admin/settings/settings.service';

type QuizFeedbackQuery = Pick<QuizFeedbackQueryDto, 'page' | 'pageSize' | 'rating'>;

/** Transitions de cycle de vie autorisées (RG-02). */
const ALLOWED_TRANSITIONS: Record<QuizStatus, QuizStatus[]> = {
  [QuizStatus.draft]: [QuizStatus.ready, QuizStatus.archived],
  [QuizStatus.ready]: [QuizStatus.draft, QuizStatus.archived],
  [QuizStatus.archived]: [QuizStatus.draft],
};

@Injectable()
export class QuizzesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly media: MediaService,
  ) {}

  /**
   * Banque de l'appelant, les plus récents d'abord, avec les quiz que les autres
   * hôtes partagent avec l'instance — en lecture seule, à copier — et **toute
   * l'instance** pour un gestionnaire (`admin`), avec le nom du propriétaire de
   * chaque quiz : il voit tout, il ne présente rien (RG-14).
   */
  async list(user: {
    id: string;
    roles: RoleSet;
  }): Promise<
    (Quiz & { ownerName?: string; editable: boolean; sessionCount: number; durationS: number })[]
  > {
    const manager = isManager(user.roles);
    const rows = await this.prisma.quiz.findMany({
      // Another host's draft waits for its owner to say it is ready; its link still opens it.
      where: manager
        ? OF_A_HOST
        : { OR: [{ ownerId: user.id }, { shared: true, status: QuizStatus.ready }] },
      orderBy: { createdAt: 'desc' },
      include: {
        owner: { select: { displayName: true } },
        // Its sessions kept: the library leads to their results.
        _count: { select: { sessionLogs: true } },
        // What its length in auto mode is read from (its estimate, below).
        steps: { select: DURATION_STEP_SELECT },
      },
    });
    const autoAdvanceMs = settings.get(SETTINGS.GAME_AUTO_ADVANCE_MS);
    // Le nom du propriétaire n'a de sens que pour le quiz d'un autre : un hôte qui
    // lit sa banque n'a pas besoin qu'on lui rappelle que tout est à lui.
    return rows.map(({ owner, _count, steps, ...row }) => {
      const { questions, slides } = timingsOf(steps);
      const quiz = {
        ...row,
        sessionCount: _count.sessionLogs,
        durationS: quizDurationS(questions, slides, {
          readMs: settings.get(SETTINGS.GAME_READ_DELAY_MS),
          tailS: row.mediaTailS,
          autoAdvanceS: autoAdvanceMs ? Math.round(autoAdvanceMs / 1000) : null,
        }),
      };
      const editable = quiz.ownerId === user.id;
      return manager || !editable
        ? { ...quiz, editable, ownerName: owner.displayName }
        : { ...quiz, editable };
    });
  }

  /**
   * Portée d'une lecture : la banque de l'appelant, ou l'instance entière pour un
   * gestionnaire. `undefined` laisse Prisma sans filtre de propriétaire.
   */
  private scopeOf(user: { id: string; roles: RoleSet }): string | undefined {
    return isManager(user.roles) ? undefined : user.id;
  }

  /** Crée un quiz appartenant à `ownerId` (statut `draft` par défaut). */
  async create(ownerId: string, dto: CreateQuizDto): Promise<Quiz> {
    await assertAssets(this.prisma, ownerId, expectImage(dto.coverMediaId));
    return this.prisma.quiz.create({
      data: {
        ownerId,
        title: dto.title,
        description: dto.description,
        language: dto.language ?? instanceLanguage(),
        coverMediaId: dto.coverMediaId,
        feedbackEnabled: dto.feedbackEnabled,
        mediaTailS: dto.mediaTailS,
      },
    });
  }

  /**
   * Détail d'un quiz, questions ordonnées incluses (404 hors portée, cf. `scopeOf`).
   * `editable` dit si l'appelant peut le modifier : son propriétaire seulement. Un
   * gestionnaire lit le quiz d'un autre sans le modifier (RG-14, #82), et voit
   * alors à qui il est.
   */
  async get(user: { id: string; roles: RoleSet }, id: string) {
    const quiz = await this.prisma.quiz.findFirst({
      // A quiz another host shares is read too, never edited.
      where: isManager(user.roles) ? { id } : { id, ...readableBy(user.id) },
      include: { owner: { select: { displayName: true } } },
    });
    if (!quiz) {
      throw new NotFoundException('quiz.not_found');
    }
    const { owner, ...rest } = quiz;
    const editable = quiz.ownerId === user.id;
    const { questions, slides } = await quizSteps(this.prisma, quiz.id);
    return {
      ...rest,
      questions: questions.map(toQuestionOutput),
      slides: slides.map(toSlideOutput),
      editable,
      ...(editable ? {} : { ownerName: owner.displayName }),
    };
  }

  /**
   * Avis des joueurs sur un quiz (§2.11) — son propriétaire, ou un gestionnaire
   * (`scopeOf`) ; 404 pour tout autre. Renvoie la moyenne, le nombre et la liste
   * (récente d'abord).
   */
  async feedback(user: { id: string; roles: RoleSet }, id: string, query: QuizFeedbackQuery) {
    await requireQuiz(this.prisma, id, this.scopeOf(user));
    // Summary over every review (not just the page), so the header never changes with the filter.
    const groups = await this.prisma.quizFeedback.groupBy({
      by: ['rating'],
      where: { quizId: id },
      _count: { _all: true },
    });
    const distribution = [0, 0, 0, 0, 0];
    for (const g of groups) distribution[g.rating - 1] = g._count._all;
    const count = distribution.reduce((a, b) => a + b, 0);
    const average = count ? distribution.reduce((sum, n, i) => sum + n * (i + 1), 0) / count : 0;

    const where = { quizId: id, ...(query.rating ? { rating: query.rating } : {}) };
    const [total, items] = await Promise.all([
      this.prisma.quizFeedback.count({ where }),
      this.prisma.quizFeedback.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        select: { id: true, rating: true, comment: true, nickname: true, createdAt: true },
      }),
    ]);
    return {
      count,
      average,
      distribution,
      items,
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }

  /**
   * Historique des parties archivées d'un quiz (§2.7), récentes d'abord : son
   * propriétaire, ou un gestionnaire (`scopeOf`) ; 404 pour tout autre.
   */
  async sessions(user: { id: string; roles: RoleSet }, id: string) {
    const ownerId = this.scopeOf(user);
    await requireQuiz(this.prisma, id, ownerId);
    const rows = await this.prisma.gameSessionLog.findMany({
      where: { quizId: id },
      orderBy: { startedAt: 'desc' },
      select: SESSION_SUMMARY_SELECT,
    });
    // How many archived sessions each room kept (#89): a room of one reads as a plain session.
    const roomIds = [...new Set(rows.flatMap((r) => (r.roomId ? [r.roomId] : [])))];
    const inRooms = roomIds.length
      ? await this.prisma.gameSessionLog.findMany({
          where: { roomId: { in: roomIds }, quiz: { ownerId } },
          select: { roomId: true },
        })
      : [];
    const sizes = new Map<string, number>();
    for (const { roomId } of inRooms) if (roomId) sizes.set(roomId, (sizes.get(roomId) ?? 0) + 1);
    return {
      sessions: rows.map((r) => {
        const size = r.roomId ? (sizes.get(r.roomId) ?? 1) : 1;
        return toSessionSummary(r, size > 1 ? size : null);
      }),
    };
  }

  /**
   * The room a session was played in, from its archived sessions (#89): the
   * quizzes kept, in order, and the standings summed over them — only when
   * every one of them tracked its participants (RG-16). Null for a session
   * played alone, or whose room kept only it.
   */
  /**
   * The history by gathering: the archived sessions grouped by the room they were
   * played in, the latest first; a session played alone is a gathering of its own.
   */
  async history(user: { id: string; roles: RoleSet }) {
    const rows = await this.prisma.gameSessionLog.findMany({
      where: { quiz: { ownerId: this.scopeOf(user) } },
      orderBy: { startedAt: 'asc' },
      select: {
        id: true,
        quizId: true,
        roomId: true,
        roomName: true,
        startedAt: true,
        endedAt: true,
        playerCount: true,
        quizSnapshot: true,
        host: { select: { displayName: true } },
      },
    });
    const groups = new Map<string, typeof rows>();
    for (const row of rows) {
      const key = row.roomId ?? `alone:${row.id}`;
      groups.set(key, [...(groups.get(key) ?? []), row]);
    }
    const rooms = [...groups.values()].map((sessions) => {
      const last = sessions[sessions.length - 1];
      return {
        roomId: sessions.length > 1 ? last.roomId : null,
        name: last.roomName,
        hostName: sessions[0].host.displayName,
        startedAt: sessions[0].startedAt.toISOString(),
        endedAt: new Date(Math.max(...sessions.map((s) => s.endedAt.getTime()))).toISOString(),
        playerCount: Math.max(...sessions.map((s) => s.playerCount)),
        sessions: sessions.map((s) => ({
          id: s.id,
          quizId: s.quizId,
          quizTitle: readArchivedSnapshot(s.quizSnapshot).title ?? '',
          startedAt: s.startedAt.toISOString(),
        })),
      };
    });
    return { rooms: rooms.sort((a, b) => b.startedAt.localeCompare(a.startedAt)) };
  }

  /** A room of the history: its quizzes and its standings (404 when not the caller's). */
  async historyRoom(user: { id: string; roles: RoleSet }, roomId: string) {
    const room = await this.roomOf(roomId, this.scopeOf(user), '');
    if (!room) throw new NotFoundException('session.not_found');
    return room;
  }

  private async roomOf(roomId: string | null, ownerId: string | undefined, current: string) {
    if (!roomId) return null;
    const sessions = await this.prisma.gameSessionLog.findMany({
      where: { roomId, quiz: { ownerId } },
      orderBy: { startedAt: 'asc' },
      select: {
        id: true,
        quizId: true,
        startedAt: true,
        personalTracking: true,
        quizSnapshot: true,
        roomName: true,
        host: { select: { displayName: true } },
        playerResults: {
          select: {
            nickname: true,
            finalScore: true,
            correctCount: true,
            answeredCount: true,
            avgResponseMs: true,
            maxStreak: true,
          },
        },
      },
    });
    if (sessions.length < 2) return null;
    return {
      roomId,
      // The name it had last (the host may rename the room between two quizzes).
      name: sessions[sessions.length - 1].roomName,
      hostName: sessions[0].host.displayName,
      sessions: sessions.map((s) => ({
        id: s.id,
        quizId: s.quizId,
        quizTitle: readArchivedSnapshot(s.quizSnapshot).title ?? '',
        startedAt: s.startedAt.toISOString(),
        current: s.id === current,
      })),
      standings: sessions.every((s) => s.personalTracking)
        ? roomStandings(sessions.map((s) => s.playerResults))
        : null,
    };
  }

  /**
   * Détail d'une session archivée (§2.8/2.9) : résumé + agrégats par question +
   * résultats par participant. L'appartenance passe par le quiz (`quiz: { ownerId }`) —
   * 404 si la session n'existe pas ou n'appartient pas à ce quiz possédé.
   */
  async sessionDetail(user: { id: string; roles: RoleSet }, id: string, sessionId: string) {
    const ownerId = this.scopeOf(user);
    const row = await this.prisma.gameSessionLog.findFirst({
      where: { id: sessionId, quizId: id, quiz: { ownerId } },
      include: {
        questionStats: { orderBy: { orderIndex: 'asc' } },
        playerResults: { orderBy: { finalRank: 'asc' } },
      },
    });
    if (!row) {
      throw new NotFoundException('session.not_found');
    }
    // Énoncés/types lus depuis le snapshot figé (les questions vivantes ont pu changer).
    const snap = readArchivedSnapshot(row.quizSnapshot);
    const byIndex = new Map((snap.questions ?? []).map((q) => [q.orderIndex, q]));
    const room = await this.roomOf(row.roomId, ownerId, row.id);
    const questions = playedQuestions(row, snap.questions ?? []).map(({ orderIndex, stat }) => ({
      orderIndex,
      prompt: byIndex.get(orderIndex)?.prompt ?? `Question ${orderIndex + 1}`,
      type: byIndex.get(orderIndex)?.type ?? 'unknown',
      played: stat !== null,
      answerCount: stat?.answerCount ?? 0,
      correctCount: stat?.correctCount ?? 0,
      successRate: stat ? Number(stat.successRate) : null,
      avgResponseMs: stat?.avgResponseMs ?? null,
      // What its hint and its 50:50 cost, when they came.
      ...sessionHintStats(stat?.hints),
    }));
    return {
      ...toSessionSummary(row, room?.sessions.length ?? null),
      room,
      quizTitle: snap.title ?? '',
      language: row.language,
      totalQuestions: questions.length,
      playedQuestions: questions.filter((q) => q.played).length,
      questions,
      players: row.playerResults.map((p) => ({
        id: p.id,
        nickname: p.nickname,
        finalRank: p.finalRank,
        finalScore: p.finalScore,
        correctCount: p.correctCount,
        answeredCount: p.answeredCount,
        avgResponseMs: p.avgResponseMs,
        maxStreak: p.maxStreak,
      })),
    };
  }

  /**
   * « Le quiz vu par un participant » (§2.10) : son résultat + ses réponses question
   * par question (capture intégrale uniquement — `answers` vide sinon). Appartenance
   * via le quiz ; 404 si la session ou le participant n'existe pas pour ce propriétaire.
   */
  async sessionPlayerDetail(
    user: { id: string; roles: RoleSet },
    id: string,
    sessionId: string,
    playerResultId: string,
  ) {
    const ownerId = this.scopeOf(user);
    const row = await this.prisma.gameSessionLog.findFirst({
      where: { id: sessionId, quizId: id, quiz: { ownerId } },
      select: {
        fullCapture: true,
        quizSnapshot: true,
        playerResults: { where: { id: playerResultId } },
        answerLogs: {
          where: { playerResultLogId: playerResultId },
          orderBy: { orderIndex: 'asc' },
        },
      },
    });
    if (!row || row.playerResults.length === 0) {
      throw new NotFoundException('participant.not_found');
    }
    const p = row.playerResults[0];
    const snap = readArchivedSnapshot(row.quizSnapshot);
    const byIndex = new Map((snap.questions ?? []).map((q) => [q.orderIndex, q]));
    return {
      id: p.id,
      nickname: p.nickname,
      finalRank: p.finalRank,
      finalScore: p.finalScore,
      correctCount: p.correctCount,
      answeredCount: p.answeredCount,
      avgResponseMs: p.avgResponseMs,
      maxStreak: p.maxStreak,
      fullCapture: row.fullCapture,
      answers: row.answerLogs.map((a) => {
        const q = byIndex.get(a.orderIndex);
        return {
          orderIndex: a.orderIndex,
          prompt: q?.prompt ?? `Question ${a.orderIndex + 1}`,
          type: q?.type ?? 'unknown',
          answer: renderAnswer(q, a.answerValue),
          isCorrect: a.isCorrect,
          pointsAwarded: a.pointsAwarded,
          responseMs: a.responseMs,
        };
      }),
    };
  }

  /**
   * Duplique un quiz possédé (copie profonde questions/options/réponses) en `draft` —
   * ou un quiz qu'un autre hôte partage (« Créer à partir de ce quiz ») : la copie
   * est à l'appelant, privée, sans lien avec l'original.
   */
  async duplicate(ownerId: string, id: string): Promise<Quiz> {
    const src = await this.prisma.quiz.findFirst({ where: { id, ...readableBy(ownerId) } });
    if (!src) {
      throw new NotFoundException('quiz.not_found');
    }
    const steps = (await loadStepRows(this.prisma, [id])).get(id)!;
    // The quiz and its steps in one go: a copy is whole, or not made.
    return this.prisma.$transaction(async (tx) => {
      const copy = await tx.quiz.create({
        data: {
          ownerId,
          title: `${src.title} ${copySuffix(src.language)}`,
          description: src.description,
          coverMediaId: src.coverMediaId,
          language: src.language,
          mediaTailS: src.mediaTailS,
          themeId: src.themeId,
          themeBuiltin: src.themeBuiltin,
          questionCount: src.questionCount,
        },
      });
      // One by one: a step's nested answers and elements are created with it.
      for (const [i, step] of steps.entries()) {
        await tx.step.create({ data: { quizId: copy.id, ...copiedStep(step, i) } });
      }
      return copy;
    });
  }

  async update(ownerId: string, id: string, dto: UpdateQuizDto): Promise<Quiz> {
    const current = await this.findOwnedOrThrow(ownerId, id);
    const given = dto.tags?.filter((tag) => !current.tags.includes(tag)) ?? [];
    if (given.length > 0 && dto.tags!.length > QUIZ_TAGS_TO_GIVE)
      throw new BadRequestException({
        code: 'quiz.too_many_tags',
        params: { max: QUIZ_TAGS_TO_GIVE },
      });
    await assertAssets(this.prisma, ownerId, expectImage(dto.coverMediaId), [current.coverMediaId]);
    const quiz = await this.prisma.quiz.update({
      where: { id },
      data: {
        title: dto.title,
        description: dto.description,
        language: dto.language,
        coverMediaId: dto.coverMediaId,
        feedbackEnabled: dto.feedbackEnabled,
        mediaTailS: dto.mediaTailS,
        ...(dto.theme !== undefined ? await this.themeColumns(dto.theme) : {}),
        license: dto.license,
        domain: dto.domain,
        audience: dto.audience,
        difficulty: dto.difficulty,
        tags: dto.tags,
        shared: dto.shared,
        soloListed: dto.soloListed,
      },
    });
    // A replaced or dropped cover leaves with its file, unless something else holds it.
    await this.media.releaseUnused([current.coverMediaId], [quiz.coverMediaId]);
    return quiz;
  }

  /** A quiz's theme (docs/themes.md): any theme of the library, a shipped one, or none (the default). */
  private async themeColumns(
    ref: { builtin?: string; id?: string } | null,
  ): Promise<{ themeId: string | null; themeBuiltin: string | null }> {
    if (ref?.id && !(await this.prisma.theme.count({ where: { id: ref.id } }))) {
      throw new NotFoundException('theme.not_found');
    }
    return { themeId: ref?.id ?? null, themeBuiltin: ref?.builtin ?? null };
  }

  async remove(ownerId: string, id: string): Promise<void> {
    const quiz = await this.findOwnedOrThrow(ownerId, id);
    // A quiz being played cannot go: its session would have nothing to archive.
    if (await this.hasLiveSession(ownerId, id)) {
      throw new ConflictException('quiz.in_use');
    }
    const { questions, slides } = await quizSteps(this.prisma, id);
    await this.prisma.quiz.delete({ where: { id } });
    // Its media go with it, unless another quiz (a copy) still uses them.
    await this.media.releaseUnused([
      quiz.coverMediaId,
      ...questions.flatMap(questionMediaHeld),
      ...slides.flatMap(slideMediaIds),
    ]);
  }

  /** Whether one of the owner's live sessions (Redis index) plays this quiz. */
  private async hasLiveSession(ownerId: string, quizId: string): Promise<boolean> {
    return (await livePinOf(this.redis, ownerId, quizId)) !== null;
  }

  /** Applique une transition d'état validée (RG-02). */
  async transition(ownerId: string, id: string, dto: TransitionQuizDto): Promise<Quiz> {
    const quiz = await this.findOwnedOrThrow(ownerId, id);
    const target = dto.status as QuizStatus;
    if (quiz.status === target) {
      return quiz;
    }
    if (!ALLOWED_TRANSITIONS[quiz.status].includes(target)) {
      throw new BadRequestException({
        code: 'quiz.transition_forbidden',
        params: { from: quiz.status, target },
      });
    }
    if (target === QuizStatus.ready && quiz.questionCount < 1) {
      throw new BadRequestException('quiz.requires_question');
    }
    // Every question complete (UI system §1.5, level 3): the editor lists what is missing.
    if (target === QuizStatus.ready) {
      const incomplete = await incompleteSteps(this.prisma, id);
      if (incomplete > 0) {
        throw new BadRequestException({ code: 'quiz.incomplete', params: { count: incomplete } });
      }
    }
    return this.prisma.quiz.update({
      where: { id },
      data: {
        status: target,
        archivedAt:
          target === QuizStatus.archived
            ? new Date()
            : quiz.status === QuizStatus.archived
              ? null
              : undefined,
      },
    });
  }

  /** Récupère un quiz en garantissant l'appartenance au animateur (sinon 404). */
  private async findOwnedOrThrow(ownerId: string, id: string): Promise<Quiz> {
    const quiz = await this.prisma.quiz.findFirst({ where: { id, ownerId } });
    if (!quiz) {
      throw new NotFoundException('quiz.not_found');
    }
    return quiz;
  }
}

/** Colonnes du résumé de session (liste + base du détail). */
const SESSION_SUMMARY_SELECT = {
  id: true,
  pin: true,
  status: true,
  playerCount: true,
  successRate: true,
  personalTracking: true,
  fullCapture: true,
  startedAt: true,
  endedAt: true,
  roomId: true,
} satisfies Prisma.GameSessionLogSelect;

/**
 * Rend une réponse stockée (`AnswerLog.answerValue`) lisible : texte d'option pour les
 * QCM/ordre, valeur brute pour le libre (texte/numérique). Tombe sur l'id ou la valeur
 * brute si le snapshot ne porte pas l'option (robustesse).
 *
 * A picture answer is named by its alt; a known option is never shown by its id.
 */
function renderAnswer(question: ArchivedQuestion | undefined, value: unknown): string {
  const options = question?.options ?? [];
  const label = (i: number) => {
    const o = options[i];
    return o.text || o.media?.alt || `#${i + 1}`;
  };
  // A pair names two choices, one of which is no option: both are read from the interaction.
  const named = new Map((question?.interaction?.choices ?? []).map((c) => [c.id, c.text]));
  const pairText = (value: string) => {
    const pair = value.split(' ').map((id) => named.get(id));
    return pair.length === 2 && pair.every(Boolean) ? pair.join(' → ') : null;
  };
  const optText = (id: string) => {
    const i = options.findIndex((o) => o.id === id);
    return i >= 0 ? label(i) : (pairText(id) ?? id);
  };
  if (Array.isArray(value)) {
    const sep = capabilitiesOf(question?.type ?? '').fields.has('correctOrderIndex') ? ' → ' : ', ';
    return value.map((v) => (typeof v === 'string' ? optText(v) : String(v))).join(sep);
  }
  if (typeof value === 'string') {
    return optText(value); // id d'option connu → son libellé ; sinon saisie libre
  }
  return String(value);
}

/** Projette une ligne `GameSessionLog` en résumé sérialisable (Decimal→number, Date→ISO). */
function toSessionSummary(
  row: {
    id: string;
    pin: string;
    status: string;
    playerCount: number;
    successRate: Prisma.Decimal | null;
    personalTracking: boolean;
    fullCapture: boolean;
    startedAt: Date;
    endedAt: Date;
  },
  roomSize: number | null,
) {
  return {
    id: row.id,
    pin: row.pin,
    status: row.status,
    playerCount: row.playerCount,
    successRate: row.successRate === null ? null : Number(row.successRate),
    personalTracking: row.personalTracking,
    fullCapture: row.fullCapture,
    startedAt: row.startedAt.toISOString(),
    endedAt: row.endedAt.toISOString(),
    roomSize,
  };
}

/** A copy's title mark, in the quiz's language (the interface's; English otherwise). */
function copySuffix(language: string): string {
  const base = language.split('-')[0];
  if (language === 'zh-TW' || base === 'zh') return '（副本）';
  const marks: Record<string, string> = {
    fr: '(copie)',
    es: '(copia)',
    tr: '(kopya)',
    de: '(Kopie)',
    hi: '(कॉपी)',
    it: '(copia)',
    ja: '（コピー）',
    pl: '(kopia)',
    ru: '(копия)',
  };
  return marks[base] ?? '(copy)';
}

type QuestionStatRow = {
  orderIndex: number;
  answerCount: number;
  correctCount: number;
  successRate: Prisma.Decimal;
  avgResponseMs: number | null;
  hints?: Prisma.JsonValue;
};

/**
 * Every question of the session's quiz, with its statistics when it was shown. A quiz
 * stopped mid-way archives only the questions shown; an archive made before that kept
 * one row per question, so in a stopped session the rows with no answer past the last
 * answered question are the questions never shown.
 */
export function playedQuestions(
  row: { status: SessionStatus; questionStats: QuestionStatRow[] },
  snapshot: Array<{ orderIndex: number }>,
): { orderIndex: number; stat: QuestionStatRow | null }[] {
  const byIndex = new Map(row.questionStats.map((s) => [s.orderIndex, s]));
  const lastAnswered = Math.max(
    -1,
    ...row.questionStats.filter((s) => s.answerCount > 0).map((s) => s.orderIndex),
  );
  const indexes = snapshot.length
    ? snapshot.map((q) => q.orderIndex)
    : row.questionStats.map((s) => s.orderIndex);
  return [...indexes]
    .sort((a, b) => a - b)
    .map((orderIndex) => {
      const stat = byIndex.get(orderIndex) ?? null;
      const neverShown =
        row.status === SessionStatus.interrupted &&
        stat !== null &&
        stat.answerCount === 0 &&
        orderIndex > lastAnswered;
      return { orderIndex, stat: neverShown ? null : stat };
    });
}

/** A question's hint and 50:50 costs as the session detail gives them; null when one did not come. */
function sessionHintStats(stored: Prisma.JsonValue | undefined) {
  const parsed = sessionHintStatsSchema.safeParse(stored ?? {});
  const stats = parsed.success ? parsed.data : {};
  return { hint: stats.hint ?? null, fifty: stats.fifty ?? null };
}
