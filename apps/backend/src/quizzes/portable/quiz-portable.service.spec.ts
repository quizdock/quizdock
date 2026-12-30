import { BadRequestException, NotFoundException } from '@nestjs/common';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import type { MediaService } from '../../media/media.service';
import type { PrismaService } from '../../prisma/prisma.service';
import { BUNDLE_VERSION } from './quiz-bundle.schema';
import { QuizPortableService, slugify } from './quiz-portable.service';
import { questionStep } from '../../steps/testing/step-fixtures';

const OWNER = 'owner-1';

const manifest = (over: Record<string, unknown> = {}) => ({
  format: 'quizdock/quiz',
  version: 1,
  quiz: { title: 'Ports', language: 'en' },
  items: [
    { kind: 'slide', blocks: [{ type: 'image', id: 'i', media: 'media/a.png' }] },
    {
      kind: 'question',
      type: 'true_false',
      prompt: 'Sure?',
      options: [
        { text: 'True', color: 'red', shape: 'triangle', isCorrect: true },
        { text: 'False', color: 'blue', shape: 'diamond' },
      ],
    },
  ],
  ...over,
});

const zipOf = (json: unknown, files: Record<string, Uint8Array> = {}) =>
  Buffer.from(zipSync({ 'quiz.json': strToU8(JSON.stringify(json)), ...files }));

function makePrisma() {
  const tx = {
    quiz: {
      create: jest.fn<Promise<{ id: string }>, [{ data: unknown }]>(async () => ({ id: 'new' })),
    },
    step: { create: jest.fn() },
  };
  return {
    tx,
    quiz: { findMany: jest.fn(async (): Promise<unknown[]> => []), update: jest.fn() },
    step: { findMany: jest.fn(async (): Promise<unknown[]> => []) },
    $transaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
  };
}

function makeMedia() {
  let n = 0;
  return {
    maxUploadBytes: 64 * 1024, // roomy enough for a manifest carrying a waveform
    upload: jest.fn(async (_owner: string, file: { mimetype: string }) => ({
      mediaId: `01ARZ3NDEKTSV4RRFFQ69G5FA${n++}`,
      url: '',
      kind: file.mimetype.split('/')[0] as 'image' | 'video' | 'audio',
    })),
    readAsset: jest.fn(),
    releaseUnused: jest.fn(async () => undefined),
    setAlt: jest.fn(async () => ({})),
    setCredit: jest.fn(async () => ({})),
  };
}

describe('QuizPortableService', () => {
  let prisma: ReturnType<typeof makePrisma>;
  let media: ReturnType<typeof makeMedia>;
  let service: QuizPortableService;

  beforeEach(() => {
    prisma = makePrisma();
    media = makeMedia();
    service = new QuizPortableService(
      prisma as unknown as PrismaService,
      media as unknown as MediaService,
    );
  });

  /** The steps an import created, in their order. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const createdSteps = (): any[] =>
    (prisma.tx.step.create.mock.calls as unknown as [{ data: unknown }][]).map((c) => c[0].data);
  /** The media a created step's element of this kind holds. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const elementOf = (step: any, kind: string) =>
    step.elements.createMany.data.find((e: { kind: string }) => e.kind === kind);

  describe('import', () => {
    it("brings back a media's credit and name with its file (#53)", async () => {
      const options = [
        { text: 'A', color: 'red', shape: 'triangle' },
        { text: 'B', color: 'blue', shape: 'diamond' },
      ];
      const buffer = zipOf(
        {
          format: 'quizdock/quiz',
          version: 3,
          quiz: { title: 'Credits' },
          media: {
            'media/lake.webp': {
              alt: 'Sun Moon Lake',
              credit: 'Photo: Lin, CC BY 4.0',
              name: 'lake.webp',
            },
          },
          items: [
            { kind: 'question', type: 'poll', prompt: 'Where?', media: 'media/lake.webp', options },
          ],
        },
        { 'media/lake.webp': new Uint8Array([1]) },
      );
      await service.importBundle(OWNER, { buffer, mimetype: 'application/zip' });
      expect(media.upload).toHaveBeenCalledWith(
        OWNER,
        expect.objectContaining({ originalname: 'lake.webp' }),
        expect.anything(),
        expect.anything(),
      );
      expect(media.setCredit).toHaveBeenCalledWith(
        OWNER,
        expect.any(String),
        'Photo: Lin, CC BY 4.0',
      );
    });

    it('brings back a video and a sound with its measures (version 3)', async () => {
      const peaks = new Array(200).fill(0.25);
      const options = [
        { text: 'A', color: 'red', shape: 'triangle' },
        { text: 'B', color: 'blue', shape: 'diamond' },
      ];
      const buffer = zipOf(
        {
          format: 'quizdock/quiz',
          version: 3,
          quiz: { title: 'Media' },
          media: {
            'media/tone.mp3': { durationMs: 8000, peaks, loudnessLufs: -18, peakDbfs: -3 },
          },
          items: [
            { kind: 'question', type: 'poll', prompt: 'Film', media: 'media/clip.mp4', options },
            { kind: 'question', type: 'poll', prompt: 'Song', audio: 'media/tone.mp3', options },
          ],
        },
        { 'media/clip.mp4': new Uint8Array([1]), 'media/tone.mp3': new Uint8Array([2]) },
      );
      await service.importBundle(OWNER, { buffer, mimetype: 'application/zip' });
      expect(media.upload).toHaveBeenCalledWith(
        OWNER,
        expect.objectContaining({ mimetype: 'audio/mpeg' }),
        expect.objectContaining({
          durationMs: 8000,
          peaks: JSON.stringify(peaks),
          loudnessLufs: -18,
          peakDbfs: -3,
        }),
        expect.anything(),
      );
      const [film, song] = createdSteps();
      expect(elementOf(film, 'video').visualMediaId).toMatch(/^01ARZ/);
      expect(elementOf(film, 'audio')).toBeUndefined();
      expect(elementOf(song, 'video')).toBeUndefined();
      expect(elementOf(song, 'audio').audioMediaId).toMatch(/^01ARZ/);
    });

    it('refuses a sound that comes without its measures', async () => {
      const options = [
        { text: 'A', color: 'red', shape: 'triangle' },
        { text: 'B', color: 'blue', shape: 'diamond' },
      ];
      const buffer = zipOf(
        {
          format: 'quizdock/quiz',
          version: 3,
          quiz: { title: 'Media' },
          items: [
            { kind: 'question', type: 'poll', prompt: 'Song', audio: 'media/t.mp3', options },
          ],
        },
        { 'media/t.mp3': new Uint8Array([2]) },
      );
      await expect(
        service.importBundle(OWNER, { buffer, mimetype: 'application/zip' }),
      ).rejects.toMatchObject({ response: { code: 'import.invalid_item' } });
    });

    it('uploads the media, creates a draft and puts the slide before its question', async () => {
      const buffer = zipOf(manifest(), { 'media/a.png': new Uint8Array([1, 2, 3]) });
      const quiz = await service.importBundle(OWNER, { buffer, mimetype: 'application/zip' });

      expect(quiz.id).toBe('new');
      expect(media.upload).toHaveBeenCalledWith(
        OWNER,
        expect.objectContaining({ mimetype: 'image/png', size: 3 }),
        expect.anything(),
        expect.anything(),
      );
      const data = prisma.tx.quiz.create.mock.calls[0][0].data;
      expect(data).toMatchObject({
        ownerId: OWNER,
        title: 'Ports',
        status: 'draft',
        questionCount: 1,
        // Store fields absent from the bundle: defaults; the slug waits for the first export.
        slug: null,
        namespace: null,
        revision: 0,
        domain: null,
        tags: [],
        license: null,
      });
      const [slide, question] = createdSteps();
      expect(slide).toMatchObject({ quizId: 'new', type: 'slide', orderIndex: 0 });
      expect(JSON.stringify(slide.blocks)).toContain('"mediaId":"01ARZ3NDEKTSV4RRFFQ69G5FA0"');
      expect(question).toMatchObject({ quizId: 'new', type: 'true_false', orderIndex: 1 });
      expect(question.options.create).toHaveLength(2);
    });

    it('accepts a bare quiz.json when it needs no media', async () => {
      const json = manifest({ items: [manifest().items[1]] });
      const buffer = Buffer.from(JSON.stringify(json));
      await service.importBundle(OWNER, { buffer, mimetype: 'application/json' });
      expect(media.upload).not.toHaveBeenCalled();
      expect(createdSteps().map((st) => st.type)).toEqual(['true_false']);
    });

    it('keeps the Store fields of a bundle, but not its identity', async () => {
      const json = manifest({
        items: [manifest().items[1]],
        quiz: {
          title: 'Ports',
          slug: 'harbours-101',
          namespace: 'alice/harbours-101',
          revision: 3,
          updatedAt: '2026-09-01T10:00:00.000Z',
          domain: 'geography',
          tags: ['sea', 'europe'],
          license: 'CC-BY-4.0',
        },
      });
      await service.importBundle(OWNER, {
        buffer: Buffer.from(JSON.stringify(json)),
        mimetype: '',
      });
      expect(prisma.tx.quiz.create.mock.calls[0][0].data).toMatchObject({
        // A copy carries nothing of its origin (#39): its own export fixes a slug.
        slug: null,
        namespace: null,
        // The copy has never been shared: the origin's revision is not its own (#39).
        revision: 0,
        domain: 'geography',
        tags: ['sea', 'europe'],
        license: 'CC-BY-4.0',
      });
    });

    it('reads a bundle written before the schema was versioned', async () => {
      const json = manifest({ items: [manifest().items[1]], version: undefined });
      await service.importBundle(OWNER, {
        buffer: Buffer.from(JSON.stringify(json)),
        mimetype: '',
      });
      expect(prisma.tx.quiz.create).toHaveBeenCalled();
    });

    it('refuses a bundle from a newer schema, a bad slug, too many tags', async () => {
      const only = [manifest().items[1]];
      for (const json of [
        manifest({ items: only, version: BUNDLE_VERSION + 1 }),
        manifest({ items: only, quiz: { title: 'X', slug: 'Not A Slug' } }),
        manifest({ items: only, quiz: { title: 'X', tags: ['a', 'b', 'c', 'd', 'e', 'f'] } }),
      ]) {
        await expect(
          service.importBundle(OWNER, { buffer: Buffer.from(JSON.stringify(json)), mimetype: '' }),
        ).rejects.toMatchObject({ response: { code: 'import.invalid_bundle' } });
      }
      expect(prisma.tx.quiz.create).not.toHaveBeenCalled();
    });

    it('rejects a referenced media absent from the zip, before touching the database', async () => {
      const buffer = zipOf(manifest());
      await expect(
        service.importBundle(OWNER, { buffer, mimetype: 'application/zip' }),
      ).rejects.toMatchObject({
        response: { code: 'import.media_missing', params: { path: 'media/a.png' } },
      });
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('rejects an unknown media type and an oversize entry', async () => {
      const svg = manifest({
        items: [{ kind: 'slide', blocks: [{ type: 'image', id: 'i', media: 'media/a.svg' }] }],
      });
      await expect(
        service.importBundle(OWNER, {
          buffer: zipOf(svg, { 'media/a.svg': new Uint8Array(1) }),
          mimetype: '',
        }),
      ).rejects.toMatchObject({ response: { code: 'import.media_unsupported' } });
      // Larger than the upload limit: inflating stops, the whole bundle is refused.
      const big = new Uint8Array(media.maxUploadBytes + 1);
      await expect(
        service.importBundle(OWNER, {
          buffer: zipOf(manifest(), { 'media/a.png': big }),
          mimetype: '',
        }),
      ).rejects.toThrow('import.bundle_too_large');
    });

    it('rejects a broken manifest and an item failing the content rules', async () => {
      await expect(
        service.importBundle(OWNER, { buffer: Buffer.from('nope'), mimetype: '' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        service.importBundle(OWNER, { buffer: zipOf({ format: 'x' }), mimetype: '' }),
      ).rejects.toMatchObject({ response: { code: 'import.invalid_bundle' } });
      const bad = manifest({
        // A draft may be incomplete, never broken: a poll has no right answer.
        items: [
          {
            kind: 'question',
            type: 'poll',
            prompt: 'Right answer?',
            options: [
              { text: 'A', color: 'red', shape: 'triangle', isCorrect: true },
              { text: 'B', color: 'blue', shape: 'diamond' },
            ],
          },
        ],
      });
      await expect(
        service.importBundle(OWNER, { buffer: zipOf(bad), mimetype: '' }),
      ).rejects.toMatchObject({
        response: { code: 'import.invalid_item', params: { item: 1, field: 'options' } },
      });
      await expect(service.importBundle(OWNER, undefined)).rejects.toMatchObject({
        response: { message: 'import.file_missing' },
      });
    });
  });

  describe('export', () => {
    it('zips quiz.json with the media it can read, and stamps the slug', async () => {
      prisma.quiz.findMany.mockResolvedValue([
        {
          id: 'q',
          title: 'Été à Paris !',
          description: null,
          coverMediaId: null,
          language: 'fr',
          feedbackEnabled: true,
          slug: null,
          namespace: null,
          revision: 2,
          domain: 'travel',
          tags: ['paris'],
          license: null,
          updatedAt: new Date('2026-09-01T10:00:00Z'),
        },
      ]);
      prisma.step.findMany.mockResolvedValue([
        questionStep({
          id: 'q1',
          quizId: 'q',
          type: 'poll',
          prompt: 'Hi',
          visualMediaId: '01ARZ3NDEKTSV4RRFFQ69G5FAV',
          config: { timeLimitS: 20, pointsMode: 'none' },
          options: [{ text: 'A' }],
        }),
      ]);
      media.readAsset.mockResolvedValue({
        buffer: Buffer.from([9]),
        mime: 'image/jpeg',
        asset: { kind: 'image', alt: null, peaks: [] },
      });
      const exportedAt = new Date('2026-09-20T12:00:00Z');
      prisma.quiz.update.mockResolvedValue({
        slug: 'ete-a-paris',
        revision: 3,
        updatedAt: exportedAt,
      });

      const { filename, zip } = await service.exportZip('q', OWNER);
      expect(prisma.quiz.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'q', ownerId: OWNER } }),
      );
      // First export: the slug is derived from the title and written back. The
      // revision belongs to sharing (#39) — a backup export must not move it.
      expect(prisma.quiz.update).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'q' }, data: { slug: 'ete-a-paris' } }),
      );
      expect(filename).toBe('ete-a-paris.quizdock.zip');
      const method: Record<string, number> = {};
      const files = unzipSync(new Uint8Array(zip), {
        filter: (f) => ((method[f.name] = f.compression), true),
      });
      expect(Object.keys(files).sort()).toEqual([
        'media/01ARZ3NDEKTSV4RRFFQ69G5FAV.jpg',
        'quiz.json',
      ]);
      // Media stored as they are (compressed already), the quiz deflated.
      expect(method).toEqual({ 'media/01ARZ3NDEKTSV4RRFFQ69G5FAV.jpg': 0, 'quiz.json': 8 });
      const json = JSON.parse(Buffer.from(files['quiz.json']).toString());
      expect(json.version).toBe(3);
      expect(json.quiz).toMatchObject({
        slug: 'ete-a-paris',
        namespace: null,
        revision: 3,
        updatedAt: exportedAt.toISOString(),
        domain: 'travel',
        tags: ['paris'],
        license: null,
      });
      expect(json.quiz).not.toHaveProperty('id');
      expect(json.items[0].media).toBe('media/01ARZ3NDEKTSV4RRFFQ69G5FAV.jpg');
    });

    it('for a collection, says itself in a README beside; for anyone else, not', async () => {
      const picture = '01ARZ3NDEKTSV4RRFFQ69G5FAV';
      prisma.quiz.findMany.mockResolvedValue([
        {
          id: 'q',
          title: 'Paris',
          description: `By night.\n\n![](/api/v1/media/${picture})`,
          tags: [],
        },
      ]);
      prisma.step.findMany.mockResolvedValue([]);
      prisma.quiz.update.mockResolvedValue({ slug: 'paris', revision: 1, updatedAt: new Date() });
      media.readAsset.mockResolvedValue({
        buffer: Buffer.from([9]),
        mime: 'image/jpeg',
        asset: { kind: 'image', alt: null, peaks: [] },
      });
      const files = async (forCollection: boolean) =>
        unzipSync(new Uint8Array((await service.exportZip('q', OWNER, 'full', forCollection)).zip));
      expect(Object.keys(await files(false))).not.toContain('README.md');
      // Its pictures as the folder holds them, for the forge to show.
      expect(strFromU8((await files(true))['README.md'])).toBe(
        `# Paris\n\nBy night.\n\n![](media/${picture}.jpg)\n`,
      );
    });

    it('404s on a quiz the caller does not own', async () => {
      await expect(service.exportZip('x', OWNER)).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.quiz.update).not.toHaveBeenCalled();
    });

    it('exports any quiz when no owner is given (operator CLI)', async () => {
      await expect(service.exportZip('x')).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.quiz.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'x', ownerId: undefined } }),
      );
    });
  });

  it('slugify folds accents and punctuation', () => {
    expect(slugify('  Ça — c\'est "génial" ! ')).toBe('ca-c-est-genial');
  });
});
