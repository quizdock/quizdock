import { randomBytes } from 'node:crypto';
import { ForbiddenException, HttpException, Injectable, NotFoundException } from '@nestjs/common';
import type { StoreLike } from '@prisma/client';
import { isDemoMode } from '../../demo/demo.config';
import { PrismaService } from '../../prisma/prisma.service';
import { communityHosts, communityPrivateHosts } from './community-config';
import type { CommunityCatalogueDto, CommunityLikes, CommunityPreviewDto } from './community.dto';
import { CommunityService, type LikesCounter } from './community.service';
import { sendToStore } from './safe-download';

/** What a counter says of a refusal, as the host reads it. */
const REFUSED: Record<number, [string, number]> = {
  404: ['community.like_unknown', 404],
  429: ['community.likes_limit', 429],
};

/**
 * The likes of the community store's quizzes (SPECIFICATIONS-STORE-LIKES): a host's heart, sent to
 * the counter their quiz's store names as the quiz's id and a random number. Who liked what stays here.
 */
@Injectable()
export class LikesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly store: CommunityService,
  ) {}

  /** The catalogue as `userId` sees it: each quiz's likes, theirs included. */
  async list(userId: string): Promise<CommunityCatalogueDto> {
    const catalogue = await this.store.list();
    const counters = this.store.counters();
    if (counters.size === 0) return catalogue;
    const mine = await this.prisma.storeLike.findMany({ where: { userId } });
    return {
      ...catalogue,
      entries: catalogue.entries.map((entry) => {
        const at = counters.get(entry.key);
        return at ? { ...entry, likes: likesOf(at.counter, at.quizId, rowOf(mine, at)) } : entry;
      }),
    };
  }

  async preview(userId: string, key: string): Promise<CommunityPreviewDto> {
    const preview = await this.store.preview(key);
    return { ...preview, likes: await this.read(userId, key) };
  }

  async like(userId: string, key: string): Promise<CommunityLikes> {
    const at = await this.countedOr404(key);
    const known = await this.row(userId, at);
    if (!known || known.withdrawnAt) {
      const token = randomBytes(16).toString('base64url');
      await this.send('PUT', at.counter, token, { quiz: at.quizId });
      // Taken back since the store counted: its total still holds the first one, so this one is not
      // another. The date of the first says so, until the store counts again.
      const likedAt = isCounted(at.counter, known) ? known!.likedAt : new Date();
      const said = { token, likedAt, withdrawnAt: null };
      const id = { userId, registry: at.counter.registry, quizId: at.quizId };
      await this.prisma.storeLike.upsert({
        where: { userId_registry_quizId: id },
        create: { ...id, ...said },
        update: said,
      });
    }
    return (await this.read(userId, key))!;
  }

  async withdraw(userId: string, key: string): Promise<CommunityLikes> {
    const at = await this.countedOr404(key);
    const known = await this.row(userId, at);
    if (known && !known.withdrawnAt) {
      await this.send('DELETE', at.counter, known.token);
      const { registry, quizId } = known;
      await this.prisma.storeLike.update({
        where: { userId_registry_quizId: { userId, registry, quizId } },
        data: { withdrawnAt: new Date() },
      });
    }
    return (await this.read(userId, key))!;
  }

  private async read(userId: string, key: string): Promise<CommunityLikes | null> {
    const at = await this.store.counterFor(key);
    return at && likesOf(at.counter, at.quizId, await this.row(userId, at));
  }

  private row(userId: string, { counter, quizId }: Counted) {
    return this.prisma.storeLike.findUnique({
      where: { userId_registry_quizId: { userId, registry: counter.registry, quizId } },
    });
  }

  private async countedOr404(key: string): Promise<Counted> {
    // A demo's account is every visitor's.
    if (isDemoMode()) throw new ForbiddenException('community.like_demo');
    const at = await this.store.counterFor(key);
    if (!at) throw new NotFoundException('community.like_unknown');
    return at;
  }

  private async send(
    method: 'PUT' | 'DELETE',
    counter: LikesCounter,
    token: string,
    body?: object,
  ) {
    const status = await sendToStore(
      method,
      `${counter.url}/likes/${token}`,
      body,
      communityHosts(),
      communityPrivateHosts(),
    ).catch(() => 0);
    if (status === 204) return;
    const [code, answer] = REFUSED[status] ?? ['community.like_failed', 502];
    throw new HttpException(code, answer);
  }
}

type Counted = { counter: LikesCounter; quizId: string };

const rowOf = (rows: StoreLike[], { counter, quizId }: Counted) =>
  rows.find((row) => row.registry === counter.registry && row.quizId === quizId);

type LikeDates = Pick<StoreLike, 'likedAt' | 'withdrawnAt'> | null | undefined;

/** Whether the store's total holds this host's like: given before the count, not withdrawn before it. */
function isCounted({ countedAt }: Pick<LikesCounter, 'countedAt'>, row: LikeDates): boolean {
  const since = (at: Date) => !countedAt || at > countedAt;
  return !!row && !since(row.likedAt) && (!row.withdrawnAt || since(row.withdrawnAt));
}

/** The store's total, put right by what this host did since it was counted. */
export function likesOf(
  counter: Pick<LikesCounter, 'totals' | 'countedAt'>,
  quizId: string,
  row: LikeDates,
): CommunityLikes {
  const mine = !!row && !row.withdrawnAt;
  const count = (counter.totals[quizId] ?? 0) + Number(mine) - Number(isCounted(counter, row));
  return { count: Math.max(count, Number(mine)), mine };
}
