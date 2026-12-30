import type { SampleQuizzesService } from '../quizzes/samples/sample-quizzes.service';
import type { MediaService } from '../media/media.service';
import { PrismaService } from '../prisma/prisma.service';
import type { RedisService } from '../redis/redis.service';
import type { HostSeatService } from '../users/host-seat.service';
import { DemoResetService } from './demo-reset.service';

/** On a real database: what a visitor may leave is held by keys no mock knows. */
describe('DemoResetService (integration)', () => {
  let prisma: PrismaService;

  beforeAll(async () => {
    if (!process.env.DATABASE_URL?.includes('_test')) {
      throw new Error('DATABASE_URL must point at a test database (see test/jest.global-setup.ts)');
    }
    prisma = new PrismaService();
    await prisma.$connect();
  });
  afterAll(() => prisma.$disconnect());

  it('leaves nothing of a visitor: their quizzes, selections, themes, media and account', async () => {
    const service = new DemoResetService(
      prisma,
      { flushdb: jest.fn() } as unknown as RedisService,
      { removeAllFiles: jest.fn() } as unknown as MediaService,
      {} as HostSeatService,
      {} as SampleQuizzesService,
    );
    jest.spyOn(service, 'seatDemoHost').mockResolvedValue();
    const { id: ownerId } = await prisma.user.create({
      data: { oidcSubject: `local:demo-${Date.now()}`, displayName: 'Visitor', roles: ['host'] },
    });
    const { id: coverMediaId } = await prisma.mediaAsset.create({
      data: { ownerId, kind: 'image', mime: 'image/webp', sizeBytes: 1, url: '' },
    });
    const { id: themeId } = await prisma.theme.create({
      data: { ownerId, name: 'T', parent: 'classic', accessibility: {} },
    });
    const { id: quizId } = await prisma.quiz.create({ data: { ownerId, title: 'Q', themeId } });
    await prisma.selection.create({
      data: { ownerId, name: 'S', coverMediaId, items: { create: [{ quizId, orderIndex: 0 }] } },
    });

    await service.reset();

    const left = await Promise.all([
      prisma.user.count(),
      prisma.quiz.count(),
      prisma.selection.count(),
      prisma.theme.count(),
      prisma.mediaAsset.count(),
    ]);
    expect(left).toEqual([0, 0, 0, 0, 0]);
  });
});
