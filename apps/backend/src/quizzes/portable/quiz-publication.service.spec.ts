import { NotFoundException } from '@nestjs/common';
import { QuizStatus } from '@prisma/client';
import type { PrismaService } from '../../prisma/prisma.service';
import { slugSchema } from './quiz-bundle.schema';
import type { QuizPortableService } from './quiz-portable.service';
import { QuizPublicationService } from './quiz-publication.service';
import { questionStep } from '../../steps/testing/step-fixtures';

const OWNER = 'owner-1';
const MB = 1024 * 1024;

/** A quiz as stored; its one question shows a picture and plays a sound. */
const quiz = (over: Record<string, unknown> = {}) => ({
  id: 'q1',
  title: 'World Capitals',
  slug: null,
  status: QuizStatus.ready,
  language: 'en',
  license: 'CC-BY-4.0',
  tags: [],
  domain: 'geography',
  audience: 'everyone',
  difficulty: 'easy',
  communityAt: null,
  communitySha256: null,
  coverMediaId: null,
  description: null,
  ...over,
});

const steps = [
  questionStep({
    quizId: 'q1',
    prompt: 'Where?',
    visualMediaId: 'm-photo',
    audioMediaId: 'm-sound',
  }),
];

const assets = [
  {
    id: 'm-photo',
    kind: 'image',
    name: 'paris.webp',
    credit: 'Own work',
    sizeBytes: BigInt(2 * MB),
  },
  { id: 'm-sound', kind: 'audio', name: 'bell.m4a', credit: null, sizeBytes: BigInt(1 * MB) },
];

function setup(found: unknown = quiz(), rows = assets) {
  const prisma = {
    quiz: {
      findMany: jest.fn(async () => (found ? [found] : [])),
      update: jest.fn(async () => ({})),
      updateMany: jest.fn(async () => ({ count: found ? 1 : 0 })),
    },
    step: { findMany: jest.fn(async () => (found ? steps : [])) },
    mediaAsset: { findMany: jest.fn(async () => rows) },
  };
  const portable = {
    exportZip: jest.fn(async () => ({ filename: 'x.quizdock.zip', zip: Buffer.alloc(10) })),
    fingerprint: jest.fn(async () => 'now'),
  };
  const service = new QuizPublicationService(
    prisma as unknown as PrismaService,
    portable as unknown as QuizPortableService,
  );
  return { prisma, portable, service };
}

describe('QuizPublicationService', () => {
  const saved = process.env.PUBLICATION_MAX_MB;
  afterEach(() => {
    if (saved === undefined) delete process.env.PUBLICATION_MAX_MB;
    else process.env.PUBLICATION_MAX_MB = saved;
  });

  it('reports a ready quiz: slug from the title, size, heaviest media, uncredited ones', async () => {
    const { service } = setup();
    const report = await service.report('q1', OWNER);
    expect(report).toMatchObject({
      slug: 'world-capitals',
      slugSet: false,
      maxBytes: 20 * MB,
      heaviest: [
        { id: 'm-photo', sizeBytes: 2 * MB },
        { id: 'm-sound', sizeBytes: 1 * MB },
      ],
      uncredited: [{ id: 'm-sound', name: 'bell.m4a' }],
    });
    expect(report.estimatedBytes).toBeGreaterThan(3 * MB);
    // A missing credit is the contributor's responsibility: a reminder, never a block.
    expect(report.issues).toEqual([{ code: 'credit_missing', level: 'warn', count: 1 }]);
  });

  it('never proposes the name of another quiz: it would replace it in the collection', async () => {
    const { prisma, service } = setup();
    prisma.quiz.findMany
      .mockResolvedValueOnce([quiz()])
      .mockResolvedValueOnce([{ slug: 'world-capitals' }, { slug: 'world-capitals-2' }] as never);
    expect((await service.report('q1', OWNER)).slug).toBe('world-capitals-3');
  });

  it('shortens a long name to number it: one the export takes', async () => {
    const { prisma, service } = setup();
    const long = `${'a'.repeat(57)}-bc`;
    prisma.quiz.findMany
      .mockResolvedValueOnce([quiz({ title: long })])
      .mockResolvedValueOnce([{ slug: long }, { slug: `${'a'.repeat(57)}-2` }] as never);
    const { slug } = await service.report('q1', OWNER);
    expect(slug).toBe(`${'a'.repeat(57)}-3`);
    expect(slugSchema.safeParse(slug).success).toBe(true);
  });

  it('keeps the slug the quiz already has', async () => {
    const { service } = setup(quiz({ slug: 'capitals' }));
    expect(await service.report('q1', OWNER)).toMatchObject({ slug: 'capitals', slugSet: true });
  });

  it('blocks a draft, a licence outside its list, what is not said, and a bundle over the limit; never for a lack of tags', async () => {
    process.env.PUBLICATION_MAX_MB = '2';
    const { service } = setup(
      quiz({
        status: QuizStatus.draft,
        license: 'MIT',
        domain: null,
        audience: null,
        difficulty: null,
      }),
    );
    const codes = (await service.report('q1', OWNER)).issues.map((i) => `${i.level}:${i.code}`);
    expect(codes).toEqual([
      'block:not_ready',
      'block:license',
      'block:domain',
      'block:audience',
      'block:difficulty',
      'block:too_large',
      'warn:credit_missing',
    ]);
  });

  it('says whether the quiz changed since its last file for the community store', async () => {
    const at = new Date('2026-12-29T10:00:00Z');
    const place = async (communitySha256: string) =>
      (await setup(quiz({ communityAt: at, communitySha256 })).service.report('q1', OWNER))
        .community;
    expect(await place('now')).toEqual({ at: at.toISOString(), changed: false });
    expect(await place('before')).toEqual({ at: at.toISOString(), changed: true });
    expect((await setup().service.report('q1', OWNER)).community).toBeNull();
  });

  it('remembers the file it prepared, and forgets it once withdrawn', async () => {
    const { service, prisma } = setup();
    await service.export('q1', OWNER, 'capitals');
    expect(prisma.quiz.update).toHaveBeenLastCalledWith({
      where: { id: 'q1' },
      data: { communityAt: expect.any(Date), communitySha256: 'now' },
    });
    await service.withdraw('q1', OWNER);
    expect(prisma.quiz.updateMany).toHaveBeenCalledWith({
      where: { id: 'q1', ownerId: OWNER },
      data: { communityAt: null, communitySha256: null },
    });
    await expect(setup(null).service.withdraw('q1', OWNER)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('404s on a quiz the caller does not own', async () => {
    const { service } = setup(null);
    await expect(service.report('q1', OWNER)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('exports under the confirmed slug, which becomes the quiz slug', async () => {
    const { service, prisma, portable } = setup();
    await service.export('q1', OWNER, 'capitals-of-the-world');
    expect(prisma.quiz.update).toHaveBeenCalledWith({
      where: { id: 'q1' },
      data: { slug: 'capitals-of-the-world' },
    });
    expect(portable.exportZip).toHaveBeenCalledWith('q1', OWNER);
  });

  it('refuses an invalid slug, and anything that blocks, before touching the quiz', async () => {
    const bad = setup();
    await expect(bad.service.export('q1', OWNER, 'Not A Slug')).rejects.toThrow(
      'publication.slug_invalid',
    );
    const draft = setup(quiz({ status: QuizStatus.draft }));
    await expect(draft.service.export('q1', OWNER, 'capitals')).rejects.toThrow(
      'publication.not_ready',
    );
    expect(bad.prisma.quiz.update).not.toHaveBeenCalled();
    expect(draft.prisma.quiz.update).not.toHaveBeenCalled();
  });

  it('refuses a zip over the limit even when the estimate passed', async () => {
    process.env.PUBLICATION_MAX_MB = '4';
    const { service, portable } = setup();
    portable.exportZip.mockResolvedValue({ filename: 'x', zip: Buffer.alloc(4 * MB + 1) });
    await expect(service.export('q1', OWNER, 'capitals')).rejects.toThrow('publication.too_large');
  });
});
