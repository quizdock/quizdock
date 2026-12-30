import { PrismaService } from '../../prisma/prisma.service';
import type { CommunityService, LikesCounter } from './community.service';
import { LikesService } from './likes.service';
import { sendToStore } from './safe-download';

jest.mock('./safe-download', () => ({
  ...jest.requireActual('./safe-download'),
  sendToStore: jest.fn(),
}));
const sent = sendToStore as jest.MockedFunction<typeof sendToStore>;

/** A host's likes, on the test database; the counter is played by `sendToStore`. */
describe('LikesService (integration)', () => {
  let prisma: PrismaService;
  let service: LikesService;
  let alice: string;
  let bob: string;
  const QUIZ = 'github.com/ada/quizzes/ports';
  const FORMER = 'github.com/ada/ports';
  let counter: LikesCounter | null;
  const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000);
  const store = {
    counterFor: async () => counter && { counter, quizId: QUIZ, former: FORMER },
    counters: () => new Map(counter ? [['k', { counter, quizId: QUIZ, former: FORMER }]] : []),
    list: async () => ({
      enabled: true,
      unavailable: [],
      entries: [
        { key: 'k', likes: null },
        { key: 'other', likes: null },
      ],
    }),
  } as unknown as CommunityService;
  const user = async (name: string) =>
    (
      await prisma.user.upsert({
        where: { oidcSubject: `local:likes-${name}` },
        create: { oidcSubject: `local:likes-${name}`, displayName: name, roles: ['host'] },
        update: {},
      })
    ).id;
  const seen = async (id: string) => (await service.list(id)).entries.map((entry) => entry.likes);

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    service = new LikesService(prisma, store);
    alice = await user('alice');
    bob = await user('bob');
  });
  beforeEach(async () => {
    counter = {
      url: 'https://count.example',
      registry: 'https://store.example/registry.json',
      totals: { [QUIZ]: 12 },
      countedAt: minutesAgo(60),
    };
    sent.mockReset().mockResolvedValue(204);
    await prisma.storeLike.deleteMany({ where: { userId: { in: [alice, bob] } } });
  });
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: [alice, bob] } } });
    await prisma.$disconnect();
  });

  it('counts one’s own at once, once, and gives it back when withdrawn', async () => {
    expect(await seen(alice)).toEqual([{ count: 12, mine: false }, null]);
    expect(await service.like(alice, 'k')).toEqual({ count: 13, mine: true });
    expect(await service.like(alice, 'k')).toEqual({ count: 13, mine: true });
    expect(sent).toHaveBeenCalledTimes(1);
    expect(await seen(alice)).toEqual([{ count: 13, mine: true }, null]);
    // Another host of the server sees the store's number, and never whose like it is.
    expect(await seen(bob)).toEqual([{ count: 12, mine: false }, null]);

    expect(await service.withdraw(alice, 'k')).toEqual({ count: 12, mine: false });
    const [liked, withdrawn] = sent.mock.calls;
    expect(liked[0]).toBe('PUT');
    expect(liked[1]).toMatch(/^https:\/\/count\.example\/likes\/[\w-]{22}$/);
    // The quiz's id and a random number: nothing about the host.
    expect(liked[2]).toEqual({ quiz: FORMER, address: QUIZ });
    expect(withdrawn.slice(0, 3)).toEqual(['DELETE', liked[1], undefined]);
  });

  it('is not added twice once the store has counted it, and is taken off until it recounts', async () => {
    await service.like(alice, 'k');
    await prisma.storeLike.updateMany({
      where: { userId: alice },
      data: { likedAt: minutesAgo(90) },
    });
    expect(await seen(alice)).toEqual([{ count: 12, mine: true }, null]);
    expect(await service.withdraw(alice, 'k')).toEqual({ count: 11, mine: false });
    counter!.totals = { [QUIZ]: 11 };
    counter!.countedAt = new Date(Date.now() + 1000);
    expect(await seen(alice)).toEqual([{ count: 11, mine: false }, null]);
  });

  it('a like taken back then given again counts once, before and after the store recounts', async () => {
    await service.like(alice, 'k');
    await prisma.storeLike.updateMany({
      where: { userId: alice },
      data: { likedAt: minutesAgo(90) },
    });
    // In the store's 12 already.
    expect(await service.withdraw(alice, 'k')).toEqual({ count: 11, mine: false });
    expect(await service.like(alice, 'k')).toEqual({ count: 12, mine: true });
    expect(await service.withdraw(alice, 'k')).toEqual({ count: 11, mine: false });
    // Recounted while withdrawn: the next like is a new one.
    counter!.totals = { [QUIZ]: 11 };
    counter!.countedAt = new Date();
    await new Promise((done) => setTimeout(done, 5));
    expect(await service.like(alice, 'k')).toEqual({ count: 12, mine: true });
  });

  it('a like given again is still there when the store had recounted without it', async () => {
    const totals = (count: number, countedAt: Date) => {
      counter!.totals = { [QUIZ]: count };
      counter!.countedAt = countedAt;
    };
    await service.like(alice, 'k');
    await prisma.storeLike.updateMany({
      where: { userId: alice },
      data: { likedAt: minutesAgo(90) },
    });
    await service.withdraw(alice, 'k');
    const pause = () => new Promise((done) => setTimeout(done, 5));
    await pause();
    // Counted while withdrawn, which this server reads only later.
    const recount = new Date();
    await pause();
    expect(await service.like(alice, 'k')).toEqual({ count: 12, mine: true });
    totals(11, recount);
    expect((await seen(alice))[0]).toEqual({ count: 12, mine: true });
    // Then counted with it.
    totals(12, new Date(Date.now() + 1000));
    expect((await seen(alice))[0]).toEqual({ count: 12, mine: true });
    // The same, taken back before the new count is read.
    totals(12, minutesAgo(60));
    expect(await service.withdraw(alice, 'k')).toEqual({ count: 11, mine: false });
    totals(11, recount);
    expect((await seen(alice))[0]).toEqual({ count: 11, mine: false });
  });

  it('a like and a total kept under the former address are still that quiz’s', async () => {
    counter!.totals = { [QUIZ]: 3, [FORMER]: 9 };
    const { registry } = counter!;
    const token = 'x'.repeat(22);
    await prisma.storeLike.create({
      data: { userId: alice, registry, quizId: FORMER, token, likedAt: minutesAgo(90) },
    });
    expect((await seen(alice))[0]).toEqual({ count: 12, mine: true });
    expect(await service.withdraw(alice, 'k')).toEqual({ count: 11, mine: false });
    expect(await service.like(alice, 'k')).toEqual({ count: 12, mine: true });
    expect(await prisma.storeLike.count({ where: { userId: alice } })).toBe(1);
  });

  it('keeps nothing when the counter does not take it, and says why', async () => {
    for (const [status, code] of [
      [503, 'community.like_failed'],
      [429, 'community.likes_limit'],
      [404, 'community.like_unknown'],
    ] as const) {
      sent.mockResolvedValueOnce(status);
      await expect(service.like(alice, 'k')).rejects.toThrow(code);
    }
    sent.mockRejectedValueOnce(new Error('timeout'));
    await expect(service.like(alice, 'k')).rejects.toThrow('community.like_failed');
    expect(await seen(alice)).toEqual([{ count: 12, mine: false }, null]);
    // Nor forgets one it could not withdraw.
    await service.like(alice, 'k');
    sent.mockResolvedValueOnce(503);
    await expect(service.withdraw(alice, 'k')).rejects.toThrow('community.like_failed');
    expect((await seen(alice))[0]?.mine).toBe(true);
  });

  it('a store without a counter has no likes; a demo shows them and takes none', async () => {
    process.env.DEMO_MODE = 'true';
    try {
      await expect(service.like(alice, 'k')).rejects.toThrow('community.like_demo');
      expect(await seen(alice)).toEqual([{ count: 12, mine: false }, null]);
    } finally {
      delete process.env.DEMO_MODE;
    }
    counter = null;
    expect(await seen(alice)).toEqual([null, null]);
    await expect(service.like(alice, 'k')).rejects.toThrow('community.like_unknown');
    expect(sent).not.toHaveBeenCalled();
  });
});
