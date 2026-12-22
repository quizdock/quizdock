import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { SLIDE_TYPE, STEP_INCLUDE } from './step-rows';
import { itemOfRows } from './step-writes';

/** Questions written at a time: a short transaction, a bounded memory. */
const BATCH = 200;

/**
 * Writes the QTI items the database lacks (SPECIFICATIONS-ANSWER-MODEL §8 bis): the
 * questions from before the column, or those a rollback emptied. At every start, beside
 * the rest: nothing waits for it, and what a stop interrupts the next start resumes.
 */
@Injectable()
export class StepItemsService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly log = new Logger(StepItemsService.name);
  private stopping = false;
  private pass: Promise<unknown> = Promise.resolve();

  constructor(private readonly prisma: PrismaService) {}

  onApplicationBootstrap(): void {
    this.pass = this.writeMissing().catch((err: unknown) => {
      // The database may close first on a stop: the next start goes on.
      if (this.stopping) return;
      this.log.warn(
        `Question items not all written, tried again at the next start: ${String(err)}`,
      );
    });
  }

  async onModuleDestroy(): Promise<void> {
    this.stopping = true;
    await this.pass;
  }

  /** Writes every missing item; how many it wrote. */
  async writeMissing(): Promise<number> {
    let written = 0;
    // By id, so that one question which cannot be written never holds the others.
    let after = '';
    while (!this.stopping) {
      const steps = await this.prisma.step.findMany({
        where: { item: null, type: { not: SLIDE_TYPE }, id: { gt: after } },
        orderBy: { id: 'asc' },
        take: BATCH,
        include: STEP_INCLUDE,
      });
      if (steps.length === 0) break;
      after = steps[steps.length - 1].id;
      const ids: string[] = [];
      const items: string[] = [];
      for (const step of steps) {
        try {
          const item = itemOfRows(step);
          if (item === null) continue;
          ids.push(step.id);
          items.push(item);
        } catch (err) {
          this.log.warn(`Question ${step.id}: its item could not be written: ${String(err)}`);
        }
      }
      // Only where still missing: a question saved meanwhile wrote its own, newer. In SQL:
      // the question itself did not change, nor did its `updated_at`.
      written += await this.prisma.$executeRaw`
        UPDATE "step" s SET "item" = v."item"
        FROM unnest(${ids}::text[], ${items}::text[]) AS v("id", "item")
        WHERE s."id" = v."id"::bpchar AND s."item" IS NULL`;
    }
    if (written > 0) this.log.log(`${written} question item(s) written`);
    return written;
  }
}
