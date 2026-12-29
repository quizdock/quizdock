import {
  HttpException,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { SETTINGS } from '@quiz-dock/contracts';
import { settings } from '../../admin/settings/settings.service';
import { isDemoMode } from '../../demo/demo.config';
import { listsSamples, listsSoloQuizzes } from '../../game/lobby-listing';
import { PrismaService } from '../../prisma/prisma.service';
import { RedisService } from '../../redis/redis.service';
import { QuizPortableService } from '../portable/quiz-portable.service';
import { QuizzesService } from '../quizzes.service';
import { SAMPLES_OWNER, zipOf } from './sample-quizzes.service';
import { loadSamples } from './samples';

/** What such a quiz is installed from (`Quiz.storeSource`): `sample:<folder>`. */
const SOURCE = 'sample:';
/** One replica at a time brings them up to date; given up by itself if it stops halfway. */
const LOCK = 'samples:home';
const LOCK_S = 300;
/** How often a change of the settings is looked for. */
const CHECK_MS = 30_000;

/**
 * The shipped samples to play alone on the home page (`SOLO_SAMPLES`, SPECIFICATIONS-SOLO §1.1):
 * quizzes of QuizDock's own account, in no host's list, brought to each release's version.
 * Made in the background, the first time the home page may list them.
 */
@Injectable()
export class HomeSamplesService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly log = new Logger(HomeSamplesService.name);
  private timer?: NodeJS.Timeout;
  private done = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly portable: QuizPortableService,
    private readonly quizzes: QuizzesService,
    private readonly redis: RedisService,
  ) {}

  onApplicationBootstrap(): void {
    // A demo offers its own; the API's description is written without a database.
    if (isDemoMode() || settings.get(SETTINGS.PRISMA_SKIP_CONNECT)) return;
    void this.check();
    this.timer = setInterval(() => void this.check(), CHECK_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
  }

  private async check(): Promise<void> {
    if (this.done || !listsSoloQuizzes() || !listsSamples()) return;
    try {
      if ((await this.redis.set(LOCK, '1', 'EX', LOCK_S, 'NX')) !== 'OK') return;
      try {
        await this.sync();
        this.done = true;
        clearInterval(this.timer);
      } finally {
        await this.redis.del(LOCK);
      }
    } catch (err) {
      this.log.warn(`Samples not offered on the home page yet: ${String(err)}`);
    }
  }

  /**
   * Creates those that lack, replaces those of another version, deletes those no longer shipped.
   * One this server refuses (a picture over its limit) is left out until the next start.
   */
  async sync(): Promise<void> {
    const samples = loadSamples();
    if (samples.length === 0) return;
    const { id: ownerId } = await this.prisma.user.upsert({
      where: { oidcSubject: SAMPLES_OWNER.oidcSubject },
      create: { ...SAMPLES_OWNER, roles: [] },
      update: {},
    });
    const rows = await this.prisma.quiz.findMany({
      where: { ownerId, storeSource: { startsWith: SOURCE } },
      select: { id: true, storeSource: true, storeVersion: true },
      orderBy: { createdAt: 'asc' },
    });
    // One each: a stop between a new version and its place in the old one's leaves two.
    const there = rows.filter(
      (quiz, i) => rows.findIndex((r) => r.storeSource === quiz.storeSource) === i,
    );
    for (const quiz of rows) if (!there.includes(quiz)) await this.quizzes.remove(ownerId, quiz.id);
    let changed = 0;
    for (const sample of samples) {
      const store = {
        source: `${SOURCE}${sample.key}`,
        version: String(sample.manifest.quiz.revision ?? 1),
      };
      const known = there.find((quiz) => quiz.storeSource === store.source);
      if (known?.storeVersion === store.version) continue;
      const fresh = await this.portable
        .importBundle(
          ownerId,
          { buffer: Buffer.from(zipOf(sample)), mimetype: 'application/zip' },
          { seeding: true, ready: true, store },
        )
        .catch((err: unknown) => {
          // Refused as it is: asking again changes nothing. Anything else is tried again.
          if (!(err instanceof HttpException)) throw err;
          this.log.warn(`Sample "${sample.key}" not offered: ${JSON.stringify(err.getResponse())}`);
          return null;
        });
      if (!fresh) continue;
      if (known) await this.portable.replaceContent(ownerId, known.id, fresh.id);
      changed++;
    }
    // All on the list, those just made as those a rollback had taken off it.
    await this.prisma.quiz.updateMany({
      where: { ownerId, storeSource: { startsWith: SOURCE }, soloListed: false },
      data: { soloListed: true },
    });
    const shipped = new Set(samples.map((sample) => `${SOURCE}${sample.key}`));
    for (const quiz of there)
      if (!shipped.has(quiz.storeSource!)) await this.quizzes.remove(ownerId, quiz.id);
    if (changed)
      this.log.log(`Home page: ${changed} sample quiz(zes) to play alone brought up to date`);
  }
}
