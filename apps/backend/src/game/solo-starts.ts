import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { RedisService } from '../redis/redis.service';
import { clientNetwork } from './pin-attempts';

/**
 * Solo games one address may start in a window (SPECIFICATIONS-SOLO): a visitor
 * opens a room without any host, so each start costs the instance a game. Enough
 * for a class playing from one public address; a script waits.
 */
export const SOLO_STARTS_MAX = 20;
export const SOLO_STARTS_WINDOW_S = 60;

const key = (ip: string) => `solo-starts:${clientNetwork(ip)}`;

/** Counts every solo start an address makes; past the limit, it waits for the window's end. */
@Injectable()
export class SoloStarts {
  constructor(private readonly redis: RedisService) {}

  async take(ip: string): Promise<void> {
    // The first start opens the window (SET … NX with its expiry); INCR keeps that expiry.
    const [, counted] =
      (await this.redis
        .multi()
        .set(key(ip), '0', 'EX', SOLO_STARTS_WINDOW_S, 'NX')
        .incr(key(ip))
        .exec()) ?? [];
    if (Number(counted?.[1] ?? 0) > SOLO_STARTS_MAX) {
      throw new HttpException('solo.too_many_starts', HttpStatus.TOO_MANY_REQUESTS);
    }
  }
}
