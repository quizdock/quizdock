import { ConflictException, ForbiddenException } from '@nestjs/common';
import type { User } from '@prisma/client';
import type { AuthPrincipal } from '../auth/auth-provider';
import type { PrismaService } from '../prisma/prisma.service';
import type { RedisService } from '../redis/redis.service';
import { fakeRedis } from '../admin/testing/fake-redis';
import { HostSeatService, SEAT_UNLOCK_FAILURES_MAX } from './host-seat.service';

const alice = {
  id: 'u-alice',
  oidcSubject: 'local:alice',
  displayName: 'Alice',
  roles: [],
  assignedRoles: [],
} as unknown as User;
const bob = {
  id: 'u-bob',
  oidcSubject: 'local:bob',
  displayName: 'Bob',
  roles: [],
  assignedRoles: [],
} as unknown as User;
const principal = (u: User): AuthPrincipal => ({
  sub: u.oidcSubject,
  displayName: u.displayName,
  email: null,
  roles: [],
});

interface Seat {
  id: number;
  userId: string;
  expiresAt: Date | null;
  user?: { displayName: string };
}

function makeService(seat: Seat | null, knownUsers: User[] = [alice, bob]) {
  const users = new Map(knownUsers.map((u) => [u.oidcSubject, u]));
  const byId = new Map(knownUsers.map((u) => [u.id, u]));
  const grantOf = (u: User | undefined) => ({ assignedRoles: u?.assignedRoles ?? [] });
  const tx = {
    $executeRaw: jest.fn().mockResolvedValue(0),
    hostSeat: {
      findUnique: jest.fn().mockResolvedValue(seat),
      upsert: jest.fn().mockResolvedValue(undefined),
    },
    user: {
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) =>
        grantOf(byId.get(where.id)),
      ),
      update: jest.fn().mockResolvedValue(undefined),
    },
  };
  const prisma = {
    $transaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
    hostSeat: {
      findUnique: jest.fn().mockResolvedValue(seat),
      updateMany: jest.fn().mockResolvedValue({ count: seat ? 1 : 0 }),
      deleteMany: jest.fn(async ({ where }: { where: { userId: string } }) => ({
        count: seat?.userId === where.userId ? 1 : 0,
      })),
    },
    user: {
      findUnique: jest.fn(async ({ where }: { where: { oidcSubject: string } }) => {
        const u = users.get(where.oidcSubject);
        return u ? { id: u.id, ...grantOf(u) } : null;
      }),
      upsert: jest.fn(async ({ create }: { create: Record<string, unknown> }) => ({
        id: users.get(String(create.oidcSubject))?.id ?? 'u-new',
        ...create,
      })),
      update: jest.fn().mockResolvedValue(undefined),
    },
  } as unknown as PrismaService;
  return {
    service: new HostSeatService(prisma, fakeRedis() as unknown as RedisService),
    tx,
    prisma,
  };
}

const future = new Date(Date.now() + 3_600_000);
const past = new Date(Date.now() - 1_000);

describe('HostSeatService.provision', () => {
  it('never claims: a new local user is a player even when the seat is free', async () => {
    const { service, tx } = makeService(null);
    const user = await service.provision(principal(alice));
    expect(user.roles).toEqual([]);
    expect(tx.$executeRaw).not.toHaveBeenCalled();
  });

  it('derives host for the live holder and player for everyone else', async () => {
    const { service } = makeService({ id: 1, userId: alice.id, expiresAt: future });
    expect((await service.provision(principal(alice))).roles).toEqual(['host']);
    expect((await service.provision(principal(bob))).roles).toEqual([]);
  });

  it('demotes the holder once the seat has expired', async () => {
    const { service } = makeService({ id: 1, userId: alice.id, expiresAt: past });
    expect((await service.provision(principal(alice))).roles).toEqual([]);
  });

  it('an operator grant outranks the seat and survives its expiry (RG-14)', async () => {
    const granted = { ...bob, assignedRoles: ['host'] } as unknown as User;
    const { service } = makeService({ id: 1, userId: alice.id, expiresAt: future }, [
      alice,
      granted,
    ]);
    // Alice holds the seat; Bob hosts all the same, without ever taking it.
    expect((await service.provision(principal(granted))).roles).toEqual(['host']);
    const expired = makeService({ id: 1, userId: granted.id, expiresAt: past }, [granted]);
    expect((await expired.service.provision(principal(granted))).roles).toEqual(['host']);
  });
});

describe('HostSeatService.claim', () => {
  it("is local mode's: an account of the provider cannot take it", async () => {
    const { service, tx } = makeService(null);
    const fromProvider = { ...alice, oidcSubject: 'kc-sub-123' } as typeof alice;
    await expect(service.claim(fromProvider, 60)).rejects.toThrow(ForbiddenException);
    expect(tx.hostSeat.upsert).not.toHaveBeenCalled();
  });

  it('takes a free seat under the advisory lock, with expiry,', async () => {
    const { service, tx } = makeService(null);
    const { state } = await service.claim(alice, 60);
    expect(tx.$executeRaw).toHaveBeenCalled();
    expect(tx.hostSeat.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ create: expect.objectContaining({ userId: alice.id }) }),
    );
    expect(tx.user.update).toHaveBeenCalledWith({
      where: { id: alice.id },
      data: { roles: ['host'] },
    });
    expect(state.holder).toBe('Alice');
    expect(state.expiresAt!.getTime()).toBeGreaterThan(Date.now() + 59 * 60_000);
  });

  it('claims without expiry when expiresInMinutes is null', async () => {
    const { service } = makeService(null);
    expect((await service.claim(alice, null)).state.expiresAt).toBeNull();
  });

  it('on a demo instance the seat has no expiry, whatever was asked', async () => {
    const env = process.env;
    process.env = { ...env, DEMO_MODE: 'true' };
    try {
      const { service } = makeService(null);
      expect((await service.claim(alice, 30)).state.expiresAt).toBeNull();
    } finally {
      process.env = env;
    }
  });

  it('refuses (409 host_seat.taken) while another user holds a live seat', async () => {
    const { service, tx } = makeService({ id: 1, userId: alice.id, expiresAt: future });
    await expect(service.claim(bob, null)).rejects.toThrow(ConflictException);
    expect(tx.hostSeat.upsert).not.toHaveBeenCalled();
  });

  it('takes over an expired seat and demotes its previous holder', async () => {
    const { service, tx } = makeService({ id: 1, userId: alice.id, expiresAt: past });
    await service.claim(bob, 30);
    expect(tx.user.update).toHaveBeenCalledWith({
      where: { id: alice.id },
      data: { roles: [] },
    });
    expect(tx.user.update).toHaveBeenCalledWith({
      where: { id: bob.id },
      data: { roles: ['host'] },
    });
  });

  it('un gestionnaire repris garde son octroi ; et il ne prend pas le siège', async () => {
    const manager = { ...alice, assignedRoles: ['admin'], roles: ['admin'] } as unknown as User;
    const { service, tx } = makeService({ id: 1, userId: manager.id, expiresAt: past }, [
      manager,
      bob,
    ]);
    await service.claim(bob, 30);
    // Le siège expiré lui est repris, mais son octroi de gestionnaire reste.
    expect(tx.user.update).toHaveBeenCalledWith({
      where: { id: manager.id },
      data: { roles: ['admin'] },
    });

    // Et il ne peut pas le prendre lui-même : gérer n'est pas animer (RG-14).
    const own = makeService(null, [manager]);
    await expect(own.service.claim(manager, null)).rejects.toThrow(ForbiddenException);
  });

  it('lets the holder renew their own seat', async () => {
    const { service, tx } = makeService({ id: 1, userId: alice.id, expiresAt: future });
    await expect(service.claim(alice, 120)).resolves.toMatchObject({ state: { holder: 'Alice' } });
    expect(tx.hostSeat.upsert).toHaveBeenCalled();
  });
});

describe('HostSeatService.state / release', () => {
  it('reports the live holder, and a free seat once expired', async () => {
    const live = makeService({
      id: 1,
      userId: alice.id,
      expiresAt: future,
      user: { displayName: 'Alice' },
    });
    await expect(live.service.state()).resolves.toMatchObject({
      holder: 'Alice',
      expiresAt: future,
    });
    const expired = makeService({
      id: 1,
      userId: alice.id,
      expiresAt: past,
      user: { displayName: 'Alice' },
    });
    await expect(expired.service.state()).resolves.toEqual({
      holder: null,
      expiresAt: null,
      claimedAt: null,
      locked: false,
    });
  });

  it('release() frees the seat only for its holder, and only for local identities', async () => {
    const { service, prisma } = makeService({ id: 1, userId: alice.id, expiresAt: null });
    await expect(service.release(alice)).resolves.toBe(true);
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: alice.id },
      data: { roles: [] },
    });
    await expect(service.release(bob)).resolves.toBe(false);
    const granted = makeService({ id: 1, userId: alice.id, expiresAt: null });
    await granted.service.release({ ...alice, assignedRoles: ['host'] } as unknown as User);
    expect(granted.prisma.user.update).toHaveBeenCalledWith({
      where: { id: alice.id },
      data: { roles: ['host'] },
    });
    // The holder's own row, signed in through a provider: the seat is not theirs to free.
    const provider = makeService({ id: 1, userId: alice.id, expiresAt: null });
    await expect(
      provider.service.release({ ...alice, oidcSubject: 'oidc-123' } as User),
    ).resolves.toBe(false);
    expect(provider.prisma.hostSeat.deleteMany).not.toHaveBeenCalled();
  });
});

describe('HostSeatService — a seat locked by a passphrase', () => {
  const PASS = 'correct horse battery';

  /** A seat row that claims and releases really change, over a fake Redis. */
  function locked() {
    let row: Record<string, unknown> | null = null;
    const redis = fakeRedis();
    const seatRow = () => Promise.resolve(row ? { ...row, user: { displayName: 'Alice' } } : null);
    const tx = {
      $executeRaw: jest.fn().mockResolvedValue(0),
      hostSeat: {
        findUnique: jest.fn(seatRow),
        upsert: jest.fn(async ({ create }: { create: Record<string, unknown> }) => {
          row = { ...create };
        }),
      },
      user: {
        findUnique: jest.fn().mockResolvedValue({ assignedRoles: [] }),
        update: jest.fn().mockResolvedValue(undefined),
      },
    };
    const prisma = {
      $transaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
      hostSeat: {
        findUnique: jest.fn(seatRow),
        deleteMany: jest.fn(async ({ where }: { where: { userId: string } }) => {
          const hit = row?.userId === where.userId;
          if (hit) row = null;
          return { count: hit ? 1 : 0 };
        }),
      },
      user: {
        findUnique: jest.fn(async () => ({ id: alice.id, assignedRoles: [] })),
        upsert: jest.fn(async ({ create }: { create: Record<string, unknown> }) => ({
          id: alice.id,
          ...create,
        })),
        update: jest.fn().mockResolvedValue(undefined),
      },
    } as unknown as PrismaService;
    const service = new HostSeatService(prisma, redis as unknown as RedisService);
    const as = (seatSession: string | null) => ({ ...principal(alice), seatSession });
    return { service, redis, as, row: () => row };
  }

  it('the passphrase locks the seat and opens a session; the name alone is a participant', async () => {
    const { service, as, row } = locked();
    const { state, session } = await service.claim(alice, null, { passphrase: PASS });
    expect(state.locked).toBe(true);
    expect(String(row()?.passphraseHash)).not.toContain(PASS);
    expect(session).toMatch(/^[\w-]{20,}$/);
    expect((await service.provision(as(session))).roles).toContain('host');
    expect((await service.provision(as(null))).roles).not.toContain('host');
    expect((await service.provision(as('forged-forged-forged-forged'))).roles).not.toContain(
      'host',
    );
    expect((await service.state()).locked).toBe(true);
  });

  it('the passphrase opens a session on another browser; a wrong one is refused, then waits', async () => {
    const { service, as } = locked();
    await service.claim(alice, null, { passphrase: PASS });
    const other = await service.unlock(alice, PASS, '10.0.0.2');
    expect((await service.provision(as(other))).roles).toContain('host');
    await expect(service.unlock(bob, PASS, '10.0.0.2')).rejects.toThrow(ForbiddenException);
    for (let i = 0; i < SEAT_UNLOCK_FAILURES_MAX; i++) {
      await expect(service.unlock(alice, 'nope nope nope', '10.0.0.3')).rejects.toThrow(
        ForbiddenException,
      );
    }
    await expect(service.unlock(alice, PASS, '10.0.0.3')).rejects.toMatchObject({ status: 429 });
    await expect(service.unlock(alice, PASS, '10.0.0.4')).resolves.toMatch(/^[\w-]{20,}$/);
  });

  it('a renewal needs the session and keeps the lock; a new passphrase ends the old sessions', async () => {
    const { service, as } = locked();
    const { session } = await service.claim(alice, null, { passphrase: PASS });
    await expect(service.claim(alice, 60)).rejects.toThrow(ForbiddenException);
    await expect(service.claim(alice, 60, { passphrase: 'taken over, sorry' })).rejects.toThrow(
      ForbiddenException,
    );
    const renewed = await service.claim(alice, 60, { session });
    expect(renewed.state.locked).toBe(true);
    expect(renewed.session).toBeNull();
    const replaced = await service.claim(alice, 60, { session, passphrase: 'another passphrase' });
    expect((await service.provision(as(session))).roles).not.toContain('host');
    expect((await service.provision(as(replaced.session))).roles).toContain('host');
  });

  it('only a proven browser releases a locked seat; the lock ends with it', async () => {
    const { service, redis } = locked();
    const { session } = await service.claim(alice, null, { passphrase: PASS });
    await expect(service.release(alice, null)).resolves.toBe(false);
    await expect(service.release(alice, session)).resolves.toBe(true);
    expect([...redis.values.keys()].some((k) => k.startsWith('seat-session:'))).toBe(false);
    expect((await service.state()).locked).toBe(false);
  });

  it('without a passphrase, nothing changes: the name is enough', async () => {
    const { service, as } = locked();
    const { state, session } = await service.claim(alice, null);
    expect(state.locked).toBe(false);
    expect(session).toBeNull();
    expect((await service.provision(as(null))).roles).toContain('host');
  });
});
