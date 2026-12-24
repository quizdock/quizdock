import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { MediaService } from '../../media/media.service';
import { PrismaService } from '../../prisma/prisma.service';
import type { RedisService } from '../../redis/redis.service';
import { qtiRuntime } from '../../qti/qti-runtime';
import type { QtiImportReport } from './qti-package';
import { QuizPortableService } from './quiz-portable.service';
import { QuizQtiExportService } from './quiz-qti-export.service';

/** A quiz exported as a QTI package on the test database, then imported again. */
describe('Exporting a QTI package (integration)', () => {
  let prisma: PrismaService;
  let portable: QuizPortableService;
  let qti: QuizQtiExportService;
  let ownerId: string;
  const redis = { scanKeys: jest.fn(async () => [] as string[]) } as unknown as RedisService;
  // One transparent pixel.
  const PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
    'base64',
  );
  const options = (...texts: string[]) =>
    texts.map((text, i) => ({
      text,
      isCorrect: i === 0,
      color: ['red', 'blue', 'yellow'][i],
      shape: ['triangle', 'diamond', 'circle'][i],
    }));
  const importQuiz = (items: unknown[], quiz: Record<string, unknown> = {}) =>
    portable.importBundle(ownerId, {
      buffer: Buffer.from(
        zipSync({
          'quiz.json': strToU8(
            JSON.stringify({
              format: 'quizdock/quiz',
              quiz: { title: 'Étangs & ports', language: 'fr', ...quiz },
              items,
            }),
          ),
          'media/map.png': new Uint8Array(PNG),
        }),
      ),
      mimetype: 'application/zip',
    });

  beforeAll(async () => {
    if (!process.env.DATABASE_URL?.includes('_test')) {
      throw new Error('DATABASE_URL must point at a test database (see test/jest.global-setup.ts)');
    }
    prisma = new PrismaService();
    await prisma.$connect();
    const media = new MediaService(prisma, redis);
    jest.spyOn(media, 'autoCleanup').mockResolvedValue(true);
    portable = new QuizPortableService(prisma, media);
    qti = new QuizQtiExportService(prisma, media);
    ownerId = (
      await prisma.user.upsert({
        where: { oidcSubject: 'local:qti-export' },
        create: { oidcSubject: 'local:qti-export', displayName: 'QTI', roles: ['host'] },
        update: {},
      })
    ).id;
  });
  afterAll(async () => {
    await prisma.quiz.deleteMany({ where: { ownerId } });
    await prisma.mediaAsset.deleteMany({ where: { ownerId } });
    await prisma.user.deleteMany({ where: { id: ownerId } });
    await prisma.$disconnect();
  });

  const ITEMS = [
    { kind: 'slide', blocks: [] },
    {
      kind: 'question',
      type: 'single_choice',
      prompt: 'Which **port** of {title}?',
      media: 'media/map.png',
      answerExplanation: 'It is.',
      hint: { text: 'Look', afterS: 5, penaltyPct: 10 },
      options: options('Brest', 'Lyon'),
    },
    // No right answer yet: it cannot go.
    { kind: 'question', type: 'numeric', prompt: 'How many?' },
    {
      kind: 'question',
      type: 'text_input',
      scoring: 'lenient',
      prompt: 'Name it',
      acceptedAnswers: ['Évian'],
    },
    {
      kind: 'question',
      type: 'numeric',
      scoring: 'closest',
      prompt: 'How deep?',
      numericValue: 12,
      numericTolerance: 1,
    },
  ];

  it('says what goes, what is graded otherwise elsewhere, and what stays', async () => {
    const { id } = await importQuiz(ITEMS);
    expect(await qti.report(id, ownerId)).toEqual({
      questions: 3,
      pictures: true,
      sounds: false,
      videos: false,
      explanations: true,
      incomplete: [
        {
          question: 2,
          issues: ['question.numeric.value_required', 'question.numeric.tolerance_required'],
        },
      ],
      stricter: [
        { question: 3, reasons: ['typos'] },
        { question: 4, reasons: ['closest'] },
      ],
      slides: 1,
      hints: 1,
      fifties: 0,
      theme: false,
    });
    await expect(qti.report(id, 'someone-else')).rejects.toThrow('quiz.not_found');
  });

  it('is a package of valid items with their files, which comes back as the same questions', async () => {
    const { id } = await importQuiz(ITEMS);
    const { filename, zip } = await qti.export(id, ownerId);
    expect(filename).toBe('etangs-ports.qti.zip');
    const files = unzipSync(new Uint8Array(zip));
    const picture = Object.keys(files).find((name) => name.startsWith('media/'))!;
    expect(Object.keys(files).sort()).toEqual([
      'imsmanifest.xml',
      'items/question-001.xml',
      'items/question-002.xml',
      'items/question-003.xml',
      picture,
      'test.xml',
    ]);
    expect(Buffer.from(files[picture]).equals(PNG)).toBe(true);
    const manifest = strFromU8(files['imsmanifest.xml']);
    for (const name of Object.keys(files).filter((n) => n !== 'imsmanifest.xml')) {
      expect(manifest).toContain(`<file href="${name}"/>`);
    }
    const first = strFromU8(files['items/question-001.xml']);
    expect(qtiRuntime.validate(first)).toEqual({ ok: true, issues: [] });
    expect(first).toContain('Which <strong>port</strong> of Étangs &amp; ports?');
    expect(first).toContain(`src="../${picture}"`);

    const again = await portable.importBundle(ownerId, {
      buffer: zip,
      mimetype: 'application/zip',
      originalname: filename,
    });
    expect(again).toMatchObject({ title: 'Étangs & ports', questionCount: 3 });
    expect(again.importReport as QtiImportReport).toMatchObject({ simplified: [], left: [] });
    const steps = await prisma.step.findMany({
      where: { quizId: again.id },
      orderBy: { orderIndex: 'asc' },
      select: { type: true, prompt: true },
    });
    expect(steps).toEqual([
      { type: 'single_choice', prompt: 'Which **port** of Étangs & ports?' },
      { type: 'text_input', prompt: 'Name it' },
      { type: 'numeric', prompt: 'How deep?' },
    ]);
  });

  it('refuses a quiz none of whose questions is complete', async () => {
    const { id } = await importQuiz([ITEMS[2]], { title: 'Unfinished' });
    await expect(qti.export(id, ownerId)).rejects.toThrow('export.qti_empty');
  });
});
