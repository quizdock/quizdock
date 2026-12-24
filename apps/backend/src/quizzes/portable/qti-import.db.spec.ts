import { BadRequestException } from '@nestjs/common';
import { strToU8, zipSync } from 'fflate';
import { MediaService } from '../../media/media.service';
import { PrismaService } from '../../prisma/prisma.service';
import type { RedisService } from '../../redis/redis.service';
import { readPreset } from '../../qti/preset-item';
import type { QtiImportReport } from './qti-package';
import { QuizPortableService } from './quiz-portable.service';

/** A QTI package imported on the test database: ordinary questions, and its report. */
describe('Importing a QTI package (integration)', () => {
  let prisma: PrismaService;
  let portable: QuizPortableService;
  let ownerId: string;
  const redis = { scanKeys: jest.fn(async () => [] as string[]) } as unknown as RedisService;

  const item = (title: string, values: [string, number][], body = '') =>
    `<qti-assessment-item xmlns="http://www.imsglobal.org/xsd/imsqtiasi_v3p0" identifier="i" title="${title}" adaptive="false" time-dependent="false"><qti-response-declaration identifier="RESPONSE" cardinality="single" base-type="identifier"><qti-correct-response><qti-value>A</qti-value></qti-correct-response><qti-mapping default-value="0">${values.map(([k, v]) => `<qti-map-entry map-key="${k}" mapped-value="${v}"/>`).join('')}</qti-mapping></qti-response-declaration><qti-outcome-declaration identifier="SCORE" cardinality="single" base-type="float"/><qti-item-body>${body}<qti-choice-interaction response-identifier="RESPONSE" max-choices="1"><qti-prompt>${title}</qti-prompt><qti-simple-choice identifier="A">a</qti-simple-choice><qti-simple-choice identifier="B">b</qti-simple-choice></qti-choice-interaction></qti-item-body><qti-response-processing template="https://purl.imsglobal.org/spec/qti/v3p0/rptemplates/map_response.xml"/></qti-assessment-item>`;
  const file = (items: Record<string, string>, media: Record<string, Uint8Array> = {}) => ({
    buffer: Buffer.from(
      zipSync({
        'imsmanifest.xml': strToU8(
          `<manifest identifier="m"><resources>${Object.keys(items)
            .map((href) => `<resource type="imsqti_item_xmlv3p0" href="${href}"/>`)
            .join('')}</resources></manifest>`,
        ),
        ...Object.fromEntries(Object.entries(items).map(([k, v]) => [k, strToU8(v)])),
        ...media,
      }),
    ),
    mimetype: 'application/zip',
    originalname: 'geography.zip',
  });
  const picture = '<p><img src="map.png" alt="A map"/></p>';

  beforeAll(async () => {
    if (!process.env.DATABASE_URL?.includes('_test')) {
      throw new Error('DATABASE_URL must point at a test database (see test/jest.global-setup.ts)');
    }
    prisma = new PrismaService();
    await prisma.$connect();
    const media = new MediaService(prisma, redis);
    jest.spyOn(media, 'autoCleanup').mockResolvedValue(true);
    portable = new QuizPortableService(prisma, media);
    ownerId = (
      await prisma.user.upsert({
        where: { oidcSubject: 'local:qti-import' },
        create: { oidcSubject: 'local:qti-import', displayName: 'QTI', roles: ['host'] },
        update: {},
      })
    ).id;
  });
  afterAll(async () => {
    await prisma.quiz.deleteMany({ where: { ownerId } });
    await prisma.user.deleteMany({ where: { id: ownerId } });
    await prisma.$disconnect();
  });

  it('makes a draft of ordinary questions, and reports each by its id', async () => {
    const quiz = await portable.importBundle(
      ownerId,
      file(
        {
          'a.xml': item('Plain', [['A', 1]]),
          'b.xml': item('Weighted', [
            ['A', 1],
            ['B', 0.5],
          ]),
          // Its file is no picture, whatever it says: refused as any upload.
          'c.xml': item('Fake', [['A', 1]], picture),
        },
        { 'map.png': strToU8('not a picture') },
      ),
    );
    expect(quiz).toMatchObject({ title: 'geography', status: 'draft', questionCount: 2 });
    const steps = await prisma.step.findMany({
      where: { quizId: quiz.id },
      orderBy: { orderIndex: 'asc' },
    });
    expect(steps.map((s) => s.prompt)).toEqual(['Plain', 'Weighted']);
    // Stored as any question of QuizDock's: read back from its item.
    for (const step of steps) expect(readPreset(step.item!, step.type)).not.toBeNull();
    expect(quiz.importReport as QtiImportReport).toEqual({
      source: 'qti',
      converted: 2,
      incomplete: [],
      simplified: [
        { id: steps[1].id, question: 2, prompt: 'Weighted', changes: [{ code: 'weights' }] },
      ],
      left: [{ title: 'Fake', reason: 'picture' }],
    });
  });

  it('makes no quiz of a file none of whose questions can come in', async () => {
    const before = await prisma.quiz.count({ where: { ownerId } });
    await expect(
      portable.importBundle(ownerId, file({ 'a.xml': item('Gone', [['A', 1]], picture) })),
    ).rejects.toThrow(BadRequestException);
    expect(await prisma.quiz.count({ where: { ownerId } })).toBe(before);
  });
});
