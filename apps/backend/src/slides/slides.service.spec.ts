import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { MediaService } from '../media/media.service';
import type { PrismaService } from '../prisma/prisma.service';
import { SlidesService } from './slides.service';
import { questionStep, slideStep, transactionOf } from '../steps/testing/step-fixtures';

const OWNER = 'owner-1';
const id = (n: string) => n.padEnd(26, '0');

/** A double's method: what it is called with and gives back, as each test sets it. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Fn = jest.Mock<any, any[]>;

function makePrisma() {
  const db = {
    // The quiz's status: a draft unless a test says otherwise.
    quiz: { findFirst: jest.fn(), findUnique: jest.fn(async () => ({ status: 'draft' })) },
    mediaAsset: { findMany: jest.fn() },
    step: {
      findFirst: jest.fn() as Fn,
      findUniqueOrThrow: jest.fn(async () => ({ quizId: 'quiz-1' })) as Fn,
      // The quiz's steps, as read back after a save.
      findMany: jest.fn(async () => [slideStep({ id: 'new' }), slideStep({ id: 's1' })]) as Fn,
      aggregate: jest.fn() as Fn,
      create: jest.fn(async () => ({ id: 'new' })) as Fn,
      update: jest.fn() as Fn,
      delete: jest.fn() as Fn,
    },
    $executeRaw: jest.fn(async () => 0) as Fn,
    // The quiz's row, held while its sequence is written.
    $queryRaw: jest.fn(async () => []) as Fn,
    $transaction: jest.fn() as Fn,
  };
  db.$transaction.mockImplementation(transactionOf(db));
  return db;
}

describe('SlidesService', () => {
  let prisma: ReturnType<typeof makePrisma>;
  let service: SlidesService;
  const media = { releaseUnused: jest.fn(async () => undefined) };

  beforeEach(() => {
    prisma = makePrisma();
    media.releaseUnused.mockClear();
    service = new SlidesService(
      prisma as unknown as PrismaService,
      media as unknown as MediaService,
    );
    prisma.quiz.findFirst.mockResolvedValue({ id: 'quiz-1' });
  });

  describe('add', () => {
    it('appends after the last step, with the blocks and no background', async () => {
      prisma.step.aggregate.mockResolvedValue({ _max: { orderIndex: 1 } });
      await service.add(OWNER, 'quiz-1', {
        blocks: [{ type: 'heading', id: 'h', text: 'Intro', level: 1 }],
        textTone: 'light',
        textOutline: false,
        videoLoop: true,
        videoSound: true,
        waveformSize: 'hidden',
        mediaPosition: 'behind',
      });
      const data = (prisma.step.create.mock.calls[0][0] as { data: unknown }).data;
      expect(data).toMatchObject({
        quizId: 'quiz-1',
        type: 'slide',
        orderIndex: 2,
        blocks: [{ type: 'heading', id: 'h', text: 'Intro', level: 1 }],
        backgroundMediaId: null,
        config: { displayDelayS: null },
        elements: { createMany: { data: [] } },
      });
    });

    it('an empty slide waits in a draft, never in a published quiz (UI system §1.5)', async () => {
      prisma.step.aggregate.mockResolvedValue({ _max: { orderIndex: null } });
      const empty = {
        blocks: [],
        textTone: 'light' as const,
        textOutline: true,
        videoLoop: true,
        videoSound: true,
        waveformSize: 'hidden' as const,
        mediaPosition: 'behind' as const,
      };
      await service.add(OWNER, 'quiz-1', empty);
      expect(prisma.step.create).toHaveBeenCalled();
      prisma.step.create.mockClear();
      prisma.quiz.findUnique.mockResolvedValueOnce({ status: 'ready' });
      await expect(service.add(OWNER, 'quiz-1', empty)).rejects.toMatchObject({
        response: { message: 'slide.incomplete_in_ready_quiz' },
      });
      expect(prisma.step.create).not.toHaveBeenCalled();
    });

    it('404 when the quiz is not owned', async () => {
      prisma.quiz.findFirst.mockResolvedValue(null);
      await expect(
        service.add(OWNER, 'quiz-x', {
          blocks: [{ type: 'heading', id: 'h', text: 'x', level: 1 }],
          textTone: 'light',
          textOutline: false,
          videoLoop: true,
          videoSound: true,
          waveformSize: 'hidden',
          mediaPosition: 'behind',
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('media on slides (#125)', () => {
    const VID = id('vid');
    const SND = id('snd');
    const content = (over: Record<string, unknown> = {}) =>
      ({
        blocks: [{ type: 'heading', id: 'h', text: 'Listen', level: 1 }],
        textTone: 'light',
        textOutline: true,
        videoLoop: true,
        videoSound: true,
        waveformSize: 'hidden',
        mediaPosition: 'behind',
        ...over,
      }) as Parameters<SlidesService['add']>[2];

    beforeEach(() => {
      prisma.step.aggregate.mockResolvedValue({ _max: { orderIndex: null } });
      prisma.mediaAsset.findMany.mockResolvedValue([
        { id: VID, kind: 'video' },
        { id: SND, kind: 'audio' },
      ]);
    });

    it('keeps the video and its switches, and the sound, as elements', async () => {
      await service.add(
        OWNER,
        'quiz-1',
        content({
          videoMediaId: VID,
          videoLoop: false,
          videoSound: false,
          audioMediaId: SND,
          waveformSize: 'L',
        }),
      );
      const data = (prisma.step.create.mock.calls[0][0] as { data: unknown }).data;
      expect(data).toMatchObject({
        elements: {
          createMany: {
            data: [
              { kind: 'video', visualMediaId: VID, data: { loop: false, sound: false } },
              { kind: 'audio', audioMediaId: SND, data: { waveformSize: 'L' } },
            ],
          },
        },
      });
    });

    it("refuses a media of the wrong kind, or one that is not the author's", async () => {
      await expect(service.add(OWNER, 'quiz-1', content({ videoMediaId: SND }))).rejects.toThrow(
        'media.wrong_kind',
      );
      prisma.mediaAsset.findMany.mockResolvedValue([]);
      await expect(service.add(OWNER, 'quiz-1', content({ audioMediaId: SND }))).rejects.toThrow(
        'media.not_found',
      );
    });
  });

  describe('media left behind (audit B9)', () => {
    const IMG = id('img');
    const BG = id('bg');
    const VID = id('vid');
    const SND = id('snd');
    const held = slideStep({
      id: 's1',
      blocks: [
        { type: 'image', id: 'i', mediaId: IMG },
        { type: 'columns', id: 'c', columns: [[{ type: 'image', id: 'j', mediaId: BG }]] },
      ],
      mediaId: BG,
      videoMediaId: VID,
      audioMediaId: SND,
    });
    const owned = () => {
      prisma.step.findFirst.mockResolvedValue({ id: 's1' });
      prisma.step.findMany.mockResolvedValue([held]);
    };

    /** The media the element held, minus those it still holds. */
    const released = () => {
      const [before, kept = []] = media.releaseUnused.mock.calls[0] as unknown as [
        string[],
        string[]?,
      ];
      return [...new Set(before.filter((m) => !kept.includes(m)))].sort();
    };

    it('releases what a save took off the slide, not what it kept', async () => {
      owned();
      prisma.mediaAsset.findMany.mockResolvedValue([]);
      await service.update(OWNER, 's1', {
        blocks: [{ type: 'image', id: 'i', mediaId: IMG }],
        textTone: 'light',
        textOutline: true,
        videoLoop: true,
        videoSound: true,
        waveformSize: 'hidden',
        mediaPosition: 'behind',
      } as Parameters<SlidesService['update']>[2]);
      expect(released()).toEqual([BG, SND, VID].sort());
    });

    it('releases everything a deleted slide held', async () => {
      owned();
      await service.remove(OWNER, 's1');
      expect(released()).toEqual([BG, IMG, SND, VID].sort());
    });
  });

  describe('reorderItems', () => {
    beforeEach(() => {
      prisma.step.findMany.mockResolvedValue([
        { id: id('q1'), type: 'single_choice' },
        { id: id('q2'), type: 'single_choice' },
        { id: id('s1'), type: 'slide' },
        { id: id('s2'), type: 'slide' },
      ]);
    });

    it('rejects an incomplete sequence', async () => {
      await expect(
        service.reorderItems(OWNER, 'quiz-1', {
          items: [{ kind: 'question', id: id('q1') }],
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it.each([
      ['an item from another quiz', { kind: 'question' as const, id: id('other') }],
      ['a duplicate', { kind: 'question' as const, id: id('q1') }],
    ])('rejects %s', async (_label, wrong) => {
      await expect(
        service.reorderItems(OWNER, 'quiz-1', {
          items: [
            { kind: 'question', id: id('q1') },
            wrong,
            { kind: 'slide', id: id('s1') },
            { kind: 'slide', id: id('s2') },
          ],
        }),
      ).rejects.toMatchObject({ response: { message: 'quiz.item_not_in_quiz' } });
      expect(prisma.$executeRaw).not.toHaveBeenCalled();
    });

    it('puts the steps in the order given, each slide then before the question that follows it', async () => {
      // s1, q2, s2, q1: read back, s1 is before q2 and s2 before q1.
      const order = [id('s1'), id('q2'), id('s2'), id('q1')];
      prisma.step.findMany.mockResolvedValueOnce([
        { id: id('q1'), type: 'single_choice' },
        { id: id('q2'), type: 'single_choice' },
        { id: id('s1'), type: 'slide' },
        { id: id('s2'), type: 'slide' },
      ]);
      prisma.step.findMany.mockResolvedValueOnce([
        slideStep({ id: id('s1'), orderIndex: 0 }),
        questionStep({ id: id('q2'), orderIndex: 1 }),
        slideStep({ id: id('s2'), orderIndex: 2 }),
        questionStep({ id: id('q1'), orderIndex: 3 }),
      ]);
      const slides = await service.reorderItems(OWNER, 'quiz-1', {
        items: [
          { kind: 'slide', id: id('s1') },
          { kind: 'question', id: id('q2') },
          { kind: 'slide', id: id('s2') },
          { kind: 'question', id: id('q1') },
        ],
      });
      const placed = prisma.$executeRaw.mock.calls as unknown as [unknown, string[], number[]][];
      expect(placed.at(-1)?.[1]).toEqual(order);
      expect(placed.at(-1)?.[2]).toEqual([0, 1, 2, 3]);
      expect(slides.map((sl) => [sl.id, sl.beforeQuestionId, sl.orderIndex])).toEqual([
        [id('s1'), id('q2'), 0],
        [id('s2'), id('q1'), 0],
      ]);
    });
  });
});
