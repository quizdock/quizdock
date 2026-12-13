import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { RedisService } from '../redis/redis.service';
import { MediaService } from './media.service';

/** How often the media directory is cleaned. */
export const MEDIA_SWEEP_INTERVAL_MS = 60 * 60 * 1000;

/** One scheduled pass an hour across backend instances sharing the media volume. */
export const MEDIA_SWEEP_LOCK = 'media:sweep-lock';
/** Held while a pass runs, scheduled or asked for: never two at once. */
export const MEDIA_SWEEP_RUNNING = 'media:sweep-running';
/** The last pass, for the administration page. */
export const MEDIA_SWEEP_LAST = 'media:sweep-last';
const RUNNING_TTL_MS = 30 * 60 * 1000;

export interface SweepResult {
  adopted: number;
  media: number;
  blobs: number;
  files: number;
}

export interface LastSweep extends SweepResult {
  /** ISO time the pass ended. */
  at: string;
  /** The hourly pass with automatic clean-up on, or an administrator. */
  by: 'auto' | 'admin';
}

/** What an administrator confirmed from the clean-up list. */
export interface Review {
  /** The unused media ticked. */
  media: string[];
  /** Whether the files on disk nothing points to go too. */
  files: boolean;
}

/** `scheduled`: the hourly pass; `all`: everything unused, now; `review`: what was ticked. */
type Pass = { kind: 'scheduled' } | { kind: 'all' } | { kind: 'review'; picked: Review };

/**
 * The media housekeeping job: every hour, and once at start-up for whatever an
 * earlier run left behind, it moves the files of older media under their blob
 * name and reads the sizes not read yet. It deletes only when an administrator
 * asks — what they ticked in the clean-up list (`review`), or everything unused
 * (`run(true)`) — or, once they turned automatic clean-up on, at each hourly
 * pass: the media nothing uses any more, then the blobs no media holds and the
 * files on disk nothing points to. It deletes nothing while the database holds
 * a newer release's data (a rollback).
 */
@Injectable()
export class MediaJanitor implements OnModuleDestroy {
  private readonly log = new Logger(MediaJanitor.name);
  private timer: NodeJS.Timeout | null = null;
  private current: Promise<unknown> | null = null;

  constructor(
    private readonly media: MediaService,
    private readonly redis: RedisService,
  ) {}

  /**
   * Started by the server only (`main.ts`): a `qd` command, which loads this
   * module too, must not take the hour's pass and then cut it short.
   */
  start(): void {
    void this.run();
    this.timer = setInterval(() => void this.run(), MEDIA_SWEEP_INTERVAL_MS);
    this.timer.unref();
  }

  /** At shutdown, a pass under way is given a few seconds to end and free its lock. */
  async onModuleDestroy(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    if (this.current) {
      await Promise.race([this.current, new Promise((r) => setTimeout(r, 5_000).unref())]);
    }
  }

  /** Moving older files is a step of its own: it never keeps the sweeps from running. */
  private async adoptLegacyFiles(): Promise<number> {
    try {
      const { adopted, failed } = await this.media.adoptLegacyFiles();
      if (failed > 0) this.log.warn(`Media sweep: ${failed} older files could not be moved yet`);
      return adopted;
    } catch (err) {
      this.log.warn(`Moving older media files skipped: ${(err as Error).message}`);
      return 0;
    }
  }

  /**
   * One pass, unless another instance had this hour's or one is running. Asked
   * for by an administrator (`now`), it deletes everything unused and skips the
   * hourly turn, but still waits for no other pass to run. Never throws.
   */
  async run(now = false): Promise<SweepResult | null> {
    return this.track(this.pass(now ? { kind: 'all' } : { kind: 'scheduled' }));
  }

  /**
   * Deletes what an administrator ticked in the clean-up list, each media checked
   * again first. `null` when another pass is running. Never throws.
   */
  async review(picked: Review): Promise<(SweepResult & { deleted: string[] }) | null> {
    return this.track(this.pass({ kind: 'review', picked }));
  }

  private async track<T>(pass: Promise<T>): Promise<T> {
    this.current = pass;
    try {
      return await pass;
    } finally {
      if (this.current === pass) this.current = null;
    }
  }

  private async pass(mode: Pass): Promise<(SweepResult & { deleted: string[] }) | null> {
    let running = false;
    try {
      if (mode.kind === 'scheduled') {
        const turn = await this.redis.set(
          MEDIA_SWEEP_LOCK,
          '1',
          'PX',
          MEDIA_SWEEP_INTERVAL_MS - 60_000,
          'NX',
        );
        if (!turn) return null;
      }
      running =
        (await this.redis.set(MEDIA_SWEEP_RUNNING, '1', 'PX', RUNNING_TTL_MS, 'NX')) !== null;
      if (!running) return null;
      // The work that deletes nothing belongs to the passes that are not a review.
      const adopted = mode.kind === 'review' ? 0 : await this.adoptLegacyFiles();
      if (mode.kind !== 'review') {
        await this.media
          .fillDimensions()
          .catch((err: Error) => this.log.warn(`Reading media sizes skipped: ${err.message}`));
      }
      // Off by default: then the hourly pass deletes nothing, and leaves no last clean-up.
      if (mode.kind === 'scheduled' && !(await this.media.autoCleanup())) {
        if (adopted > 0)
          this.log.log(`Media sweep: ${adopted} older files moved to shared storage`);
        return { adopted, media: 0, blobs: 0, files: 0, deleted: [] };
      }
      // After a rollback, a newer release's data may hold media this one sees as unused.
      const newer = await this.media.newerData();
      if (newer.length > 0) {
        this.log.warn(
          `Media sweep paused: the database holds a newer release's data (${newer.join(', ')})`,
        );
      }
      const paused = newer.length > 0;
      const deleted = paused
        ? []
        : mode.kind === 'review'
          ? await this.media.deleteUnused(mode.picked.media)
          : await this.media.deleteUnused(await this.media.unusedMedia());
      const files = !paused && (mode.kind !== 'review' || mode.picked.files);
      const blobs = files ? await this.media.sweepUnusedBlobs() : 0;
      const stray = files ? await this.media.purgeStrayFiles() : 0;
      const media = deleted.length;
      if (adopted > 0) this.log.log(`Media sweep: ${adopted} older files moved to shared storage`);
      if (media + blobs + stray > 0) {
        this.log.log(
          `Media sweep: ${media} unused media, ${blobs} unused files, ${stray} stray files deleted`,
        );
      }
      const result = { adopted, media, blobs, files: stray };
      const last: LastSweep = {
        ...result,
        at: new Date().toISOString(),
        by: mode.kind === 'scheduled' ? 'auto' : 'admin',
      };
      await this.redis.set(MEDIA_SWEEP_LAST, JSON.stringify(last));
      return { ...result, deleted };
    } catch (err) {
      this.log.warn(`Media sweep skipped: ${(err as Error).message}`);
      return null;
    } finally {
      if (running) await this.redis.del(MEDIA_SWEEP_RUNNING).catch(() => undefined);
    }
  }

  /** The last pass that ran, if any. */
  async last(): Promise<LastSweep | null> {
    const raw = await this.redis.get(MEDIA_SWEEP_LAST).catch(() => null);
    return raw ? (JSON.parse(raw) as LastSweep) : null;
  }
}
