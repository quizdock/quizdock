import { randomBytes } from 'node:crypto';
import {
  ConflictException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { type EnteredSince, type RestorePointsStatus, SETTINGS } from '@quiz-dock/contracts';
import { z } from 'zod';
import { PrismaService } from '../../prisma/prisma.service';
import { NOT_SAMPLES_ACCOUNT, OF_A_HOST } from '../../quizzes/quiz-access';
import { RedisService } from '../../redis/redis.service';
import {
  deletePoint,
  diskOf,
  listPoints,
  POINT_NAME,
  receiveArchive,
  RestorePointError,
} from '../restore-points/restore-points';
import { RecordingOutput } from '../../cli/output';
import { settings } from '../settings/settings.service';
import { type AdminOperation, defineOperation, done, OperationError } from './operation';

/** A download is fetched by its ticket within this time, once. */
export const TICKET_TTL_S = 60;
export const ticketKey = (ticket: string) => `restore-points:ticket:${ticket}`;
/** The largest archive the browser sends; a larger one is copied on the server. */
export const UPLOAD_MAX_BYTES = 256 * 1024 * 1024;
/** What an upload leaves free on the disk, at least. */
const FREE_MARGIN = 0.1;

const name = z.string().regex(POINT_NAME);

/** The folder of the restore points, when the Compose files mount it. */
export const restorePointsDir = (): string | null =>
  settings.get(SETTINGS.RESTORE_POINTS_DIR) || null;

/** A refusal of the library, as the API answers it (its code for the page's message). */
function refusal(err: unknown): never {
  if (!(err instanceof RestorePointError)) throw err;
  const body = { code: err.code };
  switch (err.code) {
    case 'restore_points.not_found':
      throw new NotFoundException(body);
    case 'restore_points.exists':
      throw new ConflictException(body);
    case 'restore_points.no_room':
      throw new PayloadTooLargeException(body);
    default:
      throw new UnprocessableEntityException(body);
  }
}

const counted = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * What `qd rollback` prints. The container can neither stop the application nor
 * change its image: going back is `./quizdock rollback`, run on the server.
 */
export function rollbackGuide(status: RestorePointsStatus, release?: string): RecordingOutput {
  const out = new RecordingOutput();
  const points = status.points.filter(
    (p) => !release || p.release === release || p.tag === release,
  );
  if (release && !points.length)
    throw new OperationError('not_found', `No restore point goes back to ${release}.`);
  if (!points.length) {
    out.warn(
      status.state === 'standalone'
        ? 'The one-container image keeps no restore points.'
        : status.state === 'off'
          ? 'No restore points are kept: set QUIZDOCK_RESTORE_POINTS=2 in .env for the next upgrades.'
          : 'No restore point yet: the next upgrade that changes the release keeps one.',
    );
    out.line('A backup taken before the upgrade is put back with: ./quizdock restore <folder>');
    return out;
  }
  for (const p of points) {
    const s = p.since;
    out.line(`${p.release}, as it was on ${p.takenAt.slice(0, 16).replace('T', ' ')} UTC`);
    out.line(
      `  Lost since: ${[
        `${counted(s.quizzesChanged, 'quiz', 'quizzes')} changed`,
        `${counted(s.sessions, 'session')} played`,
        `${counted(s.accounts, 'account')} created`,
        `${s.media} media uploaded`,
      ].join(', ')}`,
    );
    out.line(`  ./quizdock rollback ${p.tag}`);
  }
  out.line('Run the command on the server, in the folder QuizDock was installed in.');
  out.line('It takes a backup, then puts back the database, media and store, and that release.');
  return out;
}

/**
 * The restore points in the administration (SPECIFICATIONS-ROLLBACK §7, lots 2
 * and 3): listed with what going back through each loses, deleted, downloaded
 * as a signed archive, received back. The rollback itself stays a terminal
 * command: nothing here starts one.
 */
@Injectable()
export class RestorePointsOperations {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  /**
   * What was entered since a date: what a rollback through a point taken then loses. Not the
   * samples of the home page, which each release makes itself.
   */
  private async since(at: Date): Promise<EnteredSince> {
    const after = { gt: at };
    const [quizzesChanged, quizzesCreated, sessions, accounts, media] = await Promise.all([
      this.prisma.quiz.count({ where: { updatedAt: after, ...OF_A_HOST } }),
      this.prisma.quiz.count({ where: { createdAt: after, ...OF_A_HOST } }),
      this.prisma.gameSessionLog.count({ where: { startedAt: after } }),
      this.prisma.user.count({ where: { createdAt: after, ...NOT_SAMPLES_ACCOUNT } }),
      this.prisma.mediaAsset.count({ where: { createdAt: after, owner: NOT_SAMPLES_ACCOUNT } }),
    ]);
    return { quizzesChanged, quizzesCreated, sessions, accounts, media };
  }

  async status(): Promise<RestorePointsStatus> {
    const keep = settings.get(SETTINGS.QUIZDOCK_RESTORE_POINTS);
    if (settings.get(SETTINGS.QUIZDOCK_FLAVOR) === 'standalone') {
      return { state: 'standalone', keep: 0, points: [], disk: null };
    }
    const root = restorePointsDir();
    if (!root) return { state: 'off', keep, points: [], disk: null };
    const points = await Promise.all(
      (await listPoints(root)).map(async (p) => ({
        name: p.name,
        release: p.release,
        tag: p.tag,
        takenAt: p.takenAt.toISOString(),
        bytes: p.bytes,
        ownBytes: p.ownBytes,
        since: await this.since(p.takenAt),
      })),
    );
    return { state: keep > 0 ? 'on' : 'off', keep, points, disk: await diskOf(root) };
  }

  private root(): string {
    const root = restorePointsDir();
    if (!root) throw new OperationError('not_found', 'No restore points on this instance.');
    return root;
  }

  list(): AdminOperation[] {
    return [
      defineOperation({
        id: 'restore-points.list',
        domain: 'instance',
        category: 'health',
        effect: 'read',
        summary:
          'The restore points upgrades kept, with what going back through each loses, and the disk they are on.',
        params: z.object({}),
        run: async () => done(await this.status()),
      }),
      defineOperation({
        id: 'restore-points.guide',
        domain: 'instance',
        category: 'health',
        effect: 'read',
        summary:
          'How to go back to an earlier release: what is lost through each restore point, and the command to run on the server. Changes nothing.',
        params: z.object({ release: z.string().optional() }),
        run: async (_ctx, { release }) =>
          done({ output: rollbackGuide(await this.status(), release).entries }),
      }),
      defineOperation({
        id: 'restore-points.delete',
        domain: 'instance',
        category: 'health',
        effect: 'destructive',
        summary:
          'Deletes a restore point: going back to its release through it is no longer possible.',
        describe: ({ name }) =>
          `Delete the restore point ${name}: going back to ${POINT_NAME.exec(name)?.[3] ?? 'its release'} through it is no longer possible.`,
        params: z.object({ name }),
        run: async (_ctx, { name }) => {
          await deletePoint(this.root(), name).catch(refusal);
          return done();
        },
      }),
      defineOperation({
        id: 'restore-points.download',
        domain: 'instance',
        category: 'health',
        // It hands the whole database out: audited as a change is.
        effect: 'write',
        summary:
          'A one-time link to download a restore point as an archive signed by this instance (the environment left out).',
        params: z.object({ name }),
        run: async (_ctx, { name }) => {
          const points = await listPoints(this.root());
          if (!points.some((p) => p.name === name))
            refusal(new RestorePointError('restore_points.not_found'));
          const ticket = randomBytes(24).toString('base64url');
          await this.redis.set(ticketKey(ticket), name, 'EX', TICKET_TTL_S);
          return done({ ticket, expiresInS: TICKET_TTL_S });
        },
      }),
      defineOperation({
        id: 'restore-points.upload',
        domain: 'instance',
        category: 'health',
        effect: 'write',
        summary:
          'Takes back a restore point this instance downloaded, if its signature checks out and the disk has the room.',
        params: z.object({ archive: z.string().optional() }),
        upload: {
          param: 'archive',
          maxBytes: () => UPLOAD_MAX_BYTES,
          tooLarge: 'restore_points.too_large',
        },
        timeoutMs: 10 * 60_000,
        run: async (ctx) => {
          const file = ctx.attachments.file as { buffer: Buffer } | undefined;
          if (!file) throw new OperationError('invalid_params', 'An archive is needed.');
          const root = this.root();
          const disk = await diskOf(root);
          const room = disk ? Math.max(0, disk.freeBytes - disk.totalBytes * FREE_MARGIN) : 0;
          const got = await receiveArchive(root, file.buffer, room).catch(refusal);
          return done(got);
        },
      }),
    ];
  }
}
