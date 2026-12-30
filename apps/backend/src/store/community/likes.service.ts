import { randomBytes } from 'node:crypto';
import { ForbiddenException, HttpException, Injectable, NotFoundException } from '@nestjs/common';
import type { StoreLike } from '@prisma/client';
import { isDemoMode } from '../../demo/demo.config';
import { PrismaService } from '../../prisma/prisma.service';
import { communityHosts, communityPrivateHosts } from './community-config';
import type { CommunityCatalogueDto, CommunityLikes, CommunityPreviewDto } from './community.dto';
import { CommunityService, type Counted, type LikesCounter } from './community.service';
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
        return at ? { ...entry, likes: likesOf(at.counter, totalOf(at), rowOf(mine, at)) } : entry;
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
    if (!isMine(known)) {
      const token = randomBytes(16).toString('base64url');
      await this.send('PUT', at.counter, token, {
        quiz: at.former,
        address: at.quizId,
      });
      // Taken back since the store counted: its total still holds the first one, which the date
      // it was withdrawn at goes on saying, until a later count.
      const withdrawnAt = known && isCounted(at.counter, known) ? known.withdrawnAt : null;
      const said = { token, likedAt: after(withdrawnAt), withdrawnAt };
      const id = { userId, registry: at.counter.registry, quizId: known?.quizId ?? at.quizId };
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
    if (known && isMine(known)) {
      await this.send('DELETE', at.counter, known.token);
      const { registry, quizId } = known;
      await this.prisma.storeLike.update({
        where: { userId_registry_quizId: { userId, registry, quizId } },
        // The second of two, neither counted yet: only the first is left to take off the total.
        data:
          known.withdrawnAt && at.counter.countedAt && at.counter.countedAt < known.withdrawnAt
            ? { likedAt: at.counter.countedAt }
            : { withdrawnAt: after(known.likedAt) },
      });
    }
    return (await this.read(userId, key))!;
  }

  private async read(userId: string, key: string): Promise<CommunityLikes | null> {
    const at = await this.store.counterFor(key);
    return at && likesOf(at.counter, totalOf(at), await this.row(userId, at));
  }

  private async row(userId: string, at: Counted) {
    const rows = await this.prisma.storeLike.findMany({
      where: { userId, registry: at.counter.registry, quizId: { in: [at.quizId, at.former] } },
    });
    return rowOf(rows, at);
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

/** A host's like of a quiz, one kept under its former address included. */
const rowOf = (rows: StoreLike[], { counter, quizId, former }: Counted) => {
  const at = (address: string) =>
    rows.find((row) => row.registry === counter.registry && row.quizId === address);
  return at(quizId) ?? at(former);
};

/** The likes counted of a quiz, those sent under its former address included. */
const totalOf = ({ counter: { totals }, quizId, former }: Counted) =>
  (totals[quizId] ?? 0) + (former === quizId ? 0 : (totals[former] ?? 0));

/**
 * Liked and withdrawn, as `store_like` keeps them. A like given again while the store's total still
 * holds the one before keeps the date that one was withdrawn at: `likedAt` is then the later.
 */
type LikeDates = Pick<StoreLike, 'likedAt' | 'withdrawnAt'> | null | undefined;

const isMine = (row: LikeDates): boolean =>
  !!row && (!row.withdrawnAt || row.likedAt > row.withdrawnAt);

/** Now, and later than `date`: which of the two came last must stay readable. */
const after = (date: Date | null) => new Date(Math.max(Date.now(), (date?.getTime() ?? 0) + 1));

/** Whether the store's total holds a like of this host's, given now or withdrawn since. */
function isCounted({ countedAt }: Pick<LikesCounter, 'countedAt'>, row: LikeDates): boolean {
  if (!row || !countedAt) return false;
  const liked = row.likedAt <= countedAt;
  const notYetWithdrawn = !!row.withdrawnAt && countedAt < row.withdrawnAt;
  return isMine(row) ? liked || notYetWithdrawn : liked && notYetWithdrawn;
}

/** The store's total, put right by what this host did since it was counted. */
export function likesOf(
  counter: Pick<LikesCounter, 'countedAt'>,
  total: number,
  row: LikeDates,
): CommunityLikes {
  const mine = isMine(row);
  const count = total + Number(mine) - Number(isCounted(counter, row));
  return { count: Math.max(count, Number(mine)), mine };
}
