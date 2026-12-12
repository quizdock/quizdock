import { Prisma } from '@prisma/client';
import { layoutBlocks } from '@quiz-dock/contracts';
import type { MediaService } from '../media/media.service';
import type { PrismaService } from '../prisma/prisma.service';
import { laidOut, splitSteps, type StepRow } from '../steps/step-rows';
import { copiedStep } from '../steps/step-writes';
import { questionStep, slideStep, transactionOf } from '../steps/testing/step-fixtures';
import { slideContentSchema } from './dto/slide-content.schema';
import { slideData, slideStepCreate } from './slide-data';
import { SlidesService, toSlideOutput } from './slides.service';

const ZONES = { title: 'Paris', text: 'The **city** of light' };
const BLOCKS = layoutBlocks('titleText', ZONES);
const HEADING = { type: 'heading', id: 'h', text: 'Paris', level: 1 };

/** A slide step as stored: its layout, its zones and the blocks written with them. */
const laid = (over: Partial<StepRow> = {}): StepRow => ({
  ...slideStep({ id: 's1', blocks: BLOCKS as unknown[] }),
  layout: 'titleText',
  zones: ZONES,
  ...over,
});
const slideOf = (row: StepRow) => splitSteps([row]).slides[0];

describe('a slide that takes a layout, as it is stored (SPECIFICATIONS-STEP-MODEL §5)', () => {
  it('writes its layout, its zones, and the blocks that layout lays out', () => {
    const create = slideStepCreate(
      slideContentSchema.parse({ layout: 'titleText', zones: ZONES }),
      3,
    );
    expect(create).toMatchObject({
      orderIndex: 3,
      type: 'slide',
      layout: 'titleText',
      zones: ZONES,
      blocks: BLOCKS,
    });
    expect(BLOCKS).toHaveLength(2);
  });

  it('a layout with nothing written in keeps empty zones, not none', () => {
    const create = slideStepCreate(slideContentSchema.parse({ layout: 'title' }), 0);
    expect(create).toMatchObject({ layout: 'title', zones: {}, blocks: [] });
  });

  it('a slide written with blocks says neither, and clears both when it is saved again', () => {
    const content = slideContentSchema.parse({ blocks: [HEADING] });
    const create = slideStepCreate(content, 0);
    expect(create).not.toHaveProperty('layout');
    expect(create).not.toHaveProperty('zones');
    expect(slideData(content)).toMatchObject({ layout: null, zones: Prisma.DbNull });
  });

  it('reads back with its layout and its zones, drawn by its blocks', () => {
    expect(laidOut(laid())).toEqual(ZONES);
    const slide = slideOf(laid());
    expect(slide).toMatchObject({ layout: 'titleText', zones: ZONES, blocks: BLOCKS });
    expect(toSlideOutput(slide)).toMatchObject({ layout: 'titleText', zones: ZONES });
    // Nothing written in yet: still its layout's.
    expect(slideOf(laid({ layout: 'title', zones: {}, blocks: [] }))).toMatchObject({
      layout: 'title',
      zones: {},
      blocks: [],
    });
  });

  it('a slide written with blocks reads without a layout', () => {
    const slide = slideOf(slideStep({ blocks: [HEADING] }));
    expect(slide).toMatchObject({ layout: null, zones: null, blocks: [HEADING] });
  });

  it('whose blocks were edited by a release before the zones is a slide of blocks', () => {
    const edited = [{ ...BLOCKS![0], text: 'Lyon' }, BLOCKS![1]];
    const row = laid({ blocks: edited as never });
    expect(laidOut(row)).toBeNull();
    // What that release wrote is what is shown: never the zones left behind.
    expect(slideOf(row)).toMatchObject({ layout: null, zones: null, blocks: edited });
  });

  it('whose layout or zones cannot be read is a slide of blocks', () => {
    expect(laidOut(laid({ layout: 'acme.hero' }))).toBeNull();
    expect(laidOut(laid({ layout: 'mediaLeft' }))).toBeNull();
    expect(laidOut(laid({ zones: { footer: 'x' } }))).toBeNull();
    expect(laidOut(laid({ zones: 'Paris' }))).toBeNull();
    expect(slideOf(laid({ zones: { footer: 'x' } }))).toMatchObject({
      layout: null,
      zones: null,
      blocks: BLOCKS,
    });
  });

  it('a question has no zones', () => {
    expect(laidOut({ ...questionStep(), layout: 'question' })).toBeNull();
  });

  it('a copy keeps its layout and its zones', () => {
    expect(copiedStep(laid(), 4)).toMatchObject({
      orderIndex: 4,
      layout: 'titleText',
      zones: ZONES,
      blocks: BLOCKS,
    });
    expect(copiedStep(slideStep({ blocks: [HEADING] }), 0)).toMatchObject({
      layout: null,
      zones: Prisma.DbNull,
    });
  });
});

describe('a slide’s layout, through the service', () => {
  const OWNER = 'owner-1';
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  type Fn = jest.Mock<any, any[]>;
  const makePrisma = () => {
    const db = {
      quiz: { findFirst: jest.fn(), findUnique: jest.fn(async () => ({ status: 'draft' })) as Fn },
      mediaAsset: { findMany: jest.fn() },
      step: {
        findFirst: jest.fn() as Fn,
        findUniqueOrThrow: jest.fn(async () => ({ quizId: 'quiz-1' })) as Fn,
        findMany: jest.fn(async () => [laid({ id: 'new' }), laid({ id: 's1' })]) as Fn,
        aggregate: jest.fn(async () => ({ _max: { orderIndex: 1 } })) as Fn,
        create: jest.fn(async () => ({ id: 'new' })) as Fn,
        update: jest.fn() as Fn,
      },
      $executeRaw: jest.fn(async () => 0) as Fn,
      $queryRaw: jest.fn(async () => []) as Fn,
      $transaction: jest.fn() as Fn,
    };
    db.$transaction.mockImplementation(transactionOf(db));
    return db;
  };
  let prisma: ReturnType<typeof makePrisma>;
  let service: SlidesService;
  const dataOf = (call: Fn) => (call.mock.calls[0][0] as { data: Record<string, unknown> }).data;

  beforeEach(() => {
    prisma = makePrisma();
    service = new SlidesService(
      prisma as unknown as PrismaService,
      { releaseUnused: jest.fn(async () => undefined) } as unknown as MediaService,
    );
    prisma.quiz.findFirst.mockResolvedValue({ id: 'quiz-1' });
    prisma.step.findFirst.mockResolvedValue(laid());
  });

  it('adds it with its zones, and gives it back as written', async () => {
    const added = await service.add(
      OWNER,
      'quiz-1',
      slideContentSchema.parse({ layout: 'titleText', zones: ZONES }),
    );
    expect(dataOf(prisma.step.create)).toMatchObject({
      layout: 'titleText',
      zones: ZONES,
      blocks: BLOCKS,
    });
    expect(added).toMatchObject({ layout: 'titleText', zones: ZONES, blocks: BLOCKS });
  });

  it('saved with blocks, as the editor does, it is a slide of blocks again', async () => {
    await service.update(OWNER, 's1', slideContentSchema.parse({ blocks: [HEADING] }));
    expect(dataOf(prisma.step.update)).toMatchObject({
      blocks: [HEADING],
      layout: null,
      zones: Prisma.DbNull,
    });
  });

  it('saved with another layout, its zones and its blocks follow', async () => {
    await service.update(
      OWNER,
      's1',
      slideContentSchema.parse({ layout: 'quote', zones: { text: 'Veni', source: 'Caesar' } }),
    );
    expect(dataOf(prisma.step.update)).toMatchObject({
      layout: 'quote',
      zones: { text: 'Veni', source: 'Caesar' },
      blocks: layoutBlocks('quote', { text: 'Veni', source: 'Caesar' }),
    });
  });

  it('an empty layout waits in a draft, never in a published quiz', async () => {
    prisma.quiz.findUnique.mockResolvedValue({ status: 'ready' });
    await expect(
      service.update(OWNER, 's1', slideContentSchema.parse({ layout: 'title', zones: {} })),
    ).rejects.toMatchObject({ response: { message: 'slide.incomplete_in_ready_quiz' } });
    await service.update(
      OWNER,
      's1',
      slideContentSchema.parse({ layout: 'title', zones: { title: 'Paris' } }),
    );
    expect(prisma.step.update).toHaveBeenCalledTimes(1);
  });
});
