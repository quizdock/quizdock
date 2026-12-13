import { strFromU8, unzipSync } from 'fflate';
import { layoutBlocks } from '@quiz-dock/contracts';
import { MediaService } from '../media/media.service';
import { mediaUrl } from '../media/media.config';
import { PrismaService } from '../prisma/prisma.service';
import { QuizPortableService } from '../quizzes/portable/quiz-portable.service';
import { QuizzesService } from '../quizzes/quizzes.service';
import type { RedisService } from '../redis/redis.service';
import { loadStepRows, splitSteps } from '../steps/step-rows';
import { slideContentSchema } from './dto/slide-content.schema';
import { SlidesService } from './slides.service';

/**
 * A slide that takes a layout, on the test database: what is written is what the
 * column holds, through the editor's save, a copy, an export and an import.
 */
describe('A slide’s layout and zones (integration)', () => {
  let prisma: PrismaService;
  let slides: SlidesService;
  let quizzes: QuizzesService;
  let portable: QuizPortableService;
  let ownerId: string;
  let quizId: string;
  const redis = { scanKeys: jest.fn(async () => [] as string[]) } as unknown as RedisService;

  const ZONES = { title: 'Paris', text: 'The **city** of light' };
  const content = (input: unknown) => slideContentSchema.parse(input);
  /** The quiz's slides as the code reads them, and their rows as the table holds them. */
  const read = async (id = quizId) => {
    const rows = (await loadStepRows(prisma, [id])).get(id) ?? [];
    const nulls = await prisma.$queryRaw<{ id: string; none: boolean }[]>`
      SELECT id, zones IS NULL AS none FROM step WHERE quiz_id = ${id} ORDER BY order_index`;
    return { rows, slides: splitSteps(rows).slides, nulls: nulls.map((n) => n.none) };
  };

  beforeAll(async () => {
    if (!process.env.DATABASE_URL?.includes('_test')) {
      throw new Error('DATABASE_URL must point at a test database (see test/jest.global-setup.ts)');
    }
    prisma = new PrismaService();
    await prisma.$connect();
    const media = new MediaService(prisma, redis);
    jest.spyOn(media, 'autoCleanup').mockResolvedValue(true);
    slides = new SlidesService(prisma, media);
    quizzes = new QuizzesService(prisma, redis, media);
    portable = new QuizPortableService(prisma, media);
    ownerId = (
      await prisma.user.upsert({
        where: { oidcSubject: 'local:slide-layout' },
        create: { oidcSubject: 'local:slide-layout', displayName: 'Layouts', roles: ['host'] },
        update: {},
      })
    ).id;
  });

  beforeEach(async () => {
    await prisma.quiz.deleteMany({ where: { ownerId } });
    quizId = (await prisma.quiz.create({ data: { ownerId, title: 'Layouts' } })).id;
  });

  afterAll(async () => {
    await prisma.quiz.deleteMany({ where: { ownerId } });
    await prisma.user.delete({ where: { id: ownerId } });
    await prisma.$disconnect();
  });

  it('stores its layout, its zones and the blocks they make, and reads them back', async () => {
    const added = await slides.add(ownerId, quizId, content({ layout: 'titleText', zones: ZONES }));
    const blocks = layoutBlocks('titleText', ZONES);
    expect(added).toMatchObject({ layout: 'titleText', zones: ZONES, blocks });
    const { rows, slides: views, nulls } = await read();
    expect(rows[0]).toMatchObject({ type: 'slide', layout: 'titleText', zones: ZONES, blocks });
    expect(views[0]).toMatchObject({ layout: 'titleText', zones: ZONES, blocks });
    expect(nulls).toEqual([false]);
  });

  it('a slide written with blocks leaves both columns empty', async () => {
    const heading = { type: 'heading', id: 'h', text: 'Paris', level: 1 };
    const added = await slides.add(ownerId, quizId, content({ blocks: [heading] }));
    expect(added).toMatchObject({ layout: null, zones: null, blocks: [heading] });
    const { rows, nulls } = await read();
    expect(rows[0]).toMatchObject({ layout: null, zones: null });
    expect(nulls).toEqual([true]);
  });

  it('saved with blocks it is a slide of blocks, saved with a layout it is laid out again', async () => {
    const { id } = await slides.add(ownerId, quizId, content({ layout: 'title', zones: {} }));
    expect((await read()).rows[0]).toMatchObject({ layout: 'title', zones: {}, blocks: [] });
    expect((await read()).nulls).toEqual([false]);

    const heading = { type: 'heading', id: 'h', text: 'Paris', level: 1 };
    const asBlocks = await slides.update(ownerId, id, content({ blocks: [heading] }));
    expect(asBlocks).toMatchObject({ layout: null, zones: null, blocks: [heading] });
    expect((await read()).nulls).toEqual([true]);
    expect((await read()).rows[0].layout).toBeNull();

    const quote = { text: 'Veni', source: 'Caesar' };
    const laid = await slides.update(ownerId, id, content({ layout: 'quote', zones: quote }));
    expect(laid).toMatchObject({
      layout: 'quote',
      zones: quote,
      blocks: layoutBlocks('quote', quote),
    });
  });

  it('its blocks edited alone, as a release before the zones does, it reads as those blocks', async () => {
    const { id } = await slides.add(
      ownerId,
      quizId,
      content({ layout: 'titleText', zones: ZONES }),
    );
    const edited = [{ type: 'heading', id: 'z-title', text: 'Lyon', level: 1 }];
    await prisma.step.update({ where: { id }, data: { blocks: edited } });
    const { rows, slides: views } = await read();
    // The columns are still there; the slide is what was last written.
    expect(rows[0]).toMatchObject({ layout: 'titleText', zones: ZONES });
    expect(views[0]).toMatchObject({ layout: null, zones: null, blocks: edited });
  });

  it('a copy of the quiz keeps it laid out', async () => {
    await slides.add(ownerId, quizId, content({ layout: 'titleText', zones: ZONES }));
    await slides.add(ownerId, quizId, content({ blocks: [] }));
    const copy = await quizzes.duplicate(ownerId, quizId);
    const { slides: views, nulls } = await read(copy.id);
    expect(views.map((s) => [s.layout, s.zones])).toEqual([
      ['titleText', ZONES],
      [null, null],
    ]);
    expect(views[0].blocks).toEqual(layoutBlocks('titleText', ZONES));
    expect(nulls).toEqual([false, true]);
  });

  it('exported then imported, it is the same slide', async () => {
    const picture = await prisma.mediaAsset.create({
      data: {
        ownerId,
        url: `/api/v1/media/layout-${Date.now()}`,
        mime: 'image/webp',
        sizeBytes: 1n,
        kind: 'image',
      },
    });
    const zones = { title: 'Paris', text: `Seen ![x](${mediaUrl(picture.id)})` };
    await slides.add(ownerId, quizId, content({ layout: 'titleText', zones }));
    await slides.add(
      ownerId,
      quizId,
      content({ layout: 'twoColumns', zones: { columns: [{ title: 'Left' }, { text: 'Right' }] } }),
    );
    await slides.add(
      ownerId,
      quizId,
      content({ blocks: [{ type: 'text', id: 't', md: zones.text }] }),
    );
    try {
      const { zip } = await portable.exportZip(quizId, ownerId);
      const files = unzipSync(new Uint8Array(zip));
      const manifest = JSON.parse(strFromU8(files['quiz.json']));
      expect(manifest.version).toBe(11);
      expect(manifest.steps.map((s: { layout?: string }) => s.layout)).toEqual([
        'titleText',
        'twoColumns',
        undefined,
      ]);
      expect(manifest.steps[0]).not.toHaveProperty('blocks');
      // Its inline picture is written as a text block's is.
      expect(manifest.steps[0].zones.text).toBe(manifest.steps[2].blocks[0].md);

      // The text slide apart: its picture has no file on this test's disk.
      const second = { ...manifest, media: undefined, steps: [manifest.steps[1]] };
      const imported = await portable.importBundle(ownerId, {
        buffer: Buffer.from(JSON.stringify(second)),
        mimetype: '',
      });
      const { slides: views, nulls } = await read(imported.id);
      expect(views).toHaveLength(1);
      expect(views[0]).toMatchObject({
        layout: 'twoColumns',
        zones: { columns: [{ title: 'Left' }, { text: 'Right' }] },
      });
      expect(views[0].blocks).toEqual(
        layoutBlocks('twoColumns', { columns: [{ title: 'Left' }, { text: 'Right' }] }),
      );
      expect(nulls).toEqual([false]);
    } finally {
      await prisma.quiz.deleteMany({ where: { ownerId } });
      await prisma.mediaAsset.delete({ where: { id: picture.id } });
    }
  });
});
