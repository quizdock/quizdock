import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { MediaService } from '../media/media.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { QuestionContent } from './dto/question-content.schema';
import { QuestionsService } from './questions.service';
import { questionStep, transactionOf } from '../steps/testing/step-fixtures';

const OWNER = 'owner-1';

const content = (over: Partial<QuestionContent> = {}): QuestionContent =>
  ({
    type: 'single_choice',
    prompt: 'Q ?',
    timeLimitS: 20,
    pointsMode: 'standard',
    options: [
      { color: 'red', shape: 'triangle', isCorrect: true },
      { color: 'blue', shape: 'circle', isCorrect: false },
    ],
    acceptedAnswers: [],
    ...over,
  }) as QuestionContent;

/** A double's method: what it is called with and gives back, as each test sets it. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Fn = jest.Mock<any, any[]>;

function makePrisma() {
  return {
    quiz: {
      findFirst: jest.fn(),
      // The quiz's status: a draft unless a test says otherwise.
      findUnique: jest.fn(async () => ({ status: 'draft' })),
      update: jest.fn(),
    },
    step: {
      findFirst: jest.fn() as Fn,
      // Its quiz, then the quiz's steps: the question as read back after a save.
      findUniqueOrThrow: jest.fn(async () => ({ quizId: 'quiz-1' })) as Fn,
      findMany: jest.fn(async () => [
        questionStep({ id: 'new' }),
        questionStep({ id: 'q1' }),
      ]) as Fn,
      aggregate: jest.fn() as Fn,
      create: jest.fn(async () => ({ id: 'new' })) as Fn,
      update: jest.fn() as Fn,
      delete: jest.fn() as Fn,
    },
    mediaAsset: {
      findMany: jest.fn<Promise<{ id: string; kind: string }[]>, [unknown?]>(async () => []),
    },
    $executeRaw: jest.fn(async () => 0) as Fn,
    $transaction: jest.fn() as Fn,
  };
}

/** A double of the database: its transactions run their operations on it. */
function makeDb(): ReturnType<typeof makePrisma> {
  const db = makePrisma();
  db.$transaction.mockImplementation(transactionOf(db));
  return db;
}

/** The question `q1` of quiz-1, as owned and stored. */
const owned = (
  prisma: ReturnType<typeof makePrisma>,
  fixture: Parameters<typeof questionStep>[0],
) => {
  prisma.step.findFirst.mockResolvedValue({ id: 'q1', quizId: 'quiz-1', type: 'single_choice' });
  prisma.step.findMany.mockResolvedValue([questionStep({ id: 'q1', ...fixture })]);
};

describe('QuestionsService', () => {
  let prisma: ReturnType<typeof makePrisma>;
  let service: QuestionsService;
  const media = { releaseUnused: jest.fn(async () => undefined) };

  beforeEach(() => {
    prisma = makeDb();
    media.releaseUnused.mockClear();
    service = new QuestionsService(
      prisma as unknown as PrismaService,
      media as unknown as MediaService,
    );
  });

  describe('isolation par propriétaire', () => {
    it('add : 404 si le quiz n’appartient pas au animateur', async () => {
      prisma.quiz.findFirst.mockResolvedValue(null);
      await expect(service.add(OWNER, 'quiz-x', content())).rejects.toThrow(NotFoundException);
      expect(prisma.step.create).not.toHaveBeenCalled();
    });

    it('update/delete : isolation via le quiz (where quiz.ownerId)', async () => {
      prisma.step.findFirst.mockResolvedValue(null);
      await expect(service.update(OWNER, 'q1', content())).rejects.toThrow(NotFoundException);
      await expect(service.remove(OWNER, 'q1')).rejects.toThrow(NotFoundException);
      expect(prisma.step.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'q1', quiz: { ownerId: OWNER } },
        }),
      );
    });
  });

  describe('add', () => {
    it('calcule orderIndex et incrémente questionCount atomiquement', async () => {
      prisma.quiz.findFirst.mockResolvedValue({ id: 'quiz-1' });
      prisma.step.aggregate.mockResolvedValue({ _max: { orderIndex: 2 } });
      prisma.quiz.update.mockResolvedValue({});
      await service.add(OWNER, 'quiz-1', content());
      expect(prisma.step.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ quizId: 'quiz-1', orderIndex: 3 }),
        }),
      );
      expect(prisma.quiz.update).toHaveBeenCalledWith({
        where: { id: 'quiz-1' },
        data: { questionCount: { increment: 1 } },
      });
    });

    it('force pointsMode=none pour un sondage', async () => {
      prisma.quiz.findFirst.mockResolvedValue({ id: 'quiz-1' });
      prisma.step.aggregate.mockResolvedValue({ _max: { orderIndex: null } });
      prisma.quiz.update.mockResolvedValue({});
      await service.add(OWNER, 'quiz-1', content({ type: 'poll', pointsMode: 'standard' }));
      const data = prisma.step.create.mock.calls[0][0].data;
      expect(data.config.pointsMode).toBe('none');
      expect(data.orderIndex).toBe(0);
    });

    it('a draft takes an incomplete question, a ready quiz does not (UI system §1.5)', async () => {
      prisma.quiz.findFirst.mockResolvedValue({ id: 'quiz-1' });
      prisma.step.aggregate.mockResolvedValue({ _max: { orderIndex: null } });
      prisma.quiz.update.mockResolvedValue({});
      const noAnswer = content({
        options: [
          { color: 'red', shape: 'triangle', isCorrect: false },
          { color: 'blue', shape: 'circle', isCorrect: false },
        ],
      });
      await service.add(OWNER, 'quiz-1', noAnswer);
      expect(prisma.step.create).toHaveBeenCalled();

      prisma.step.create.mockClear();
      prisma.quiz.findUnique.mockResolvedValueOnce({ status: 'ready' });
      await expect(service.add(OWNER, 'quiz-1', noAnswer)).rejects.toMatchObject({
        response: { message: 'question.incomplete_in_ready_quiz' },
      });
      expect(prisma.step.create).not.toHaveBeenCalled();
    });
  });

  describe('reorder', () => {
    const ownedTwo = () =>
      prisma.step.findMany.mockResolvedValueOnce([
        questionStep({ id: 'a', orderIndex: 0 }),
        questionStep({ id: 'b', orderIndex: 1 }),
      ]);

    it('rejette une question hors du quiz', async () => {
      prisma.quiz.findFirst.mockResolvedValue({ id: 'quiz-1' });
      ownedTwo();
      await expect(
        service.reorder(OWNER, 'quiz-1', {
          items: [
            { questionId: 'a', orderIndex: 0 },
            { questionId: 'zzz', orderIndex: 1 },
          ],
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejette si toutes les questions ne sont pas listées', async () => {
      prisma.quiz.findFirst.mockResolvedValue({ id: 'quiz-1' });
      ownedTwo();
      await expect(
        service.reorder(OWNER, 'quiz-1', {
          items: [{ questionId: 'a', orderIndex: 0 }],
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejette des positions non permutées', async () => {
      prisma.quiz.findFirst.mockResolvedValue({ id: 'quiz-1' });
      ownedTwo();
      await expect(
        service.reorder(OWNER, 'quiz-1', {
          items: [
            { questionId: 'a', orderIndex: 0 },
            { questionId: 'b', orderIndex: 5 },
          ],
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('applique en deux phases (places libres, puis places finales)', async () => {
      prisma.quiz.findFirst.mockResolvedValue({ id: 'quiz-1' });
      ownedTwo();
      await service.reorder(OWNER, 'quiz-1', {
        items: [
          { questionId: 'a', orderIndex: 1 },
          { questionId: 'b', orderIndex: 0 },
        ],
      });
      // The steps parked on places none takes, then on their own.
      const calls = prisma.$executeRaw.mock.calls as unknown as [unknown, string[], number[]][];
      expect(calls).toHaveLength(2);
      expect(calls[0][1]).toEqual(['b', 'a']);
      expect(calls[0][2].every((pos) => pos < 0)).toBe(true);
      expect(calls[1][2]).toEqual([0, 1]);
    });
  });

  it('adds a question once more when another one took its place at the same time (audit B5)', async () => {
    prisma.quiz.findFirst.mockResolvedValue({ id: 'quiz-1' });
    prisma.step.aggregate
      .mockResolvedValueOnce({ _max: { orderIndex: 2 } })
      .mockResolvedValueOnce({ _max: { orderIndex: 3 } });
    prisma.$transaction.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('unique', { code: 'P2002', clientVersion: 't' }),
    );
    await service.add(OWNER, 'quiz-1', content());
    expect(prisma.step.create.mock.calls.at(-1)?.[0].data.orderIndex).toBe(4);
  });

  describe('the background picture (audit B3)', () => {
    const BG = 'b'.repeat(26);
    beforeEach(() => {
      prisma.quiz.findFirst.mockResolvedValue({ id: 'quiz-1' });
      prisma.step.aggregate.mockResolvedValue({ _max: { orderIndex: null } });
    });

    it("refuses a picture that is not the author's, or not a picture", async () => {
      prisma.mediaAsset.findMany.mockResolvedValueOnce([]); // someone else's: not found for this author
      await expect(
        service.add(OWNER, 'quiz-1', content({ backgroundMediaId: BG })),
      ).rejects.toThrow('media.not_found');
      prisma.mediaAsset.findMany.mockResolvedValueOnce([{ id: BG, kind: 'audio' }]);
      await expect(
        service.add(OWNER, 'quiz-1', content({ backgroundMediaId: BG })),
      ).rejects.toThrow('media.wrong_kind');
      expect(prisma.step.create).not.toHaveBeenCalled();
    });

    it("keeps the picture a question already has, whoever's it is", async () => {
      owned(prisma, { backgroundMediaId: BG });
      prisma.mediaAsset.findMany.mockImplementation(async (args: unknown) => {
        const where = (args as { where: { OR: { id?: { in: string[] } }[] } }).where;
        return where.OR.some((c) => c.id?.in.includes(BG)) ? [{ id: BG, kind: 'image' }] : [];
      });
      await expect(
        service.update(OWNER, 'q1', content({ backgroundMediaId: BG })),
      ).resolves.toBeDefined();
    });
  });
});

describe('QuestionsService — media left behind', () => {
  const id = (c: string) => c.repeat(26);
  const media = { releaseUnused: jest.fn(async () => undefined) };

  /** What a call gave back: the media the element held, minus those it still holds. */
  const released = () => {
    const [held, kept = []] = media.releaseUnused.mock.calls[0] as unknown as [string[], string[]?];
    return held.filter((m) => m && !kept.includes(m)).sort();
  };

  function setup() {
    media.releaseUnused.mockClear();
    const prisma = makeDb();
    prisma.mediaAsset.findMany.mockImplementation(async (args) => {
      const ids = (args as { where: { id: { in: string[] } } }).where.id.in;
      return ids.map((m) => ({ id: m, kind: 'image' }));
    });
    const service = new QuestionsService(
      prisma as unknown as PrismaService,
      media as unknown as MediaService,
    );
    return { prisma, service };
  }

  it('releases the media a save replaced, not the one it kept', async () => {
    const { prisma, service } = setup();
    owned(prisma, { visualMediaId: id('I'), audioMediaId: id('A') });
    await service.update('o1', 'q1', {
      ...content(),
      media: { visual: { kind: 'image', assetId: id('I') }, audio: null },
    } as never);
    expect(released()).toEqual([id('A')]);
  });

  it('releases the answer pictures and the background a save took away (audit B9)', async () => {
    const { prisma, service } = setup();
    owned(prisma, {
      backgroundMediaId: id('B'),
      options: [{ mediaId: id('P') }, { mediaId: id('Q') }],
    });
    await service.update('o1', 'q1', {
      ...content({
        type: 'image_choice',
        options: [
          { color: 'red', shape: 'triangle', isCorrect: true, mediaId: id('P'), alt: 'A cat' },
          { color: 'blue', shape: 'diamond', isCorrect: false, mediaId: id('R'), alt: 'A dog' },
        ],
      } as Partial<QuestionContent>),
      backgroundMediaId: null,
    } as never);
    expect(released()).toEqual([id('B'), id('Q')]);
  });

  it('releases everything a deleted question held (audit B9)', async () => {
    const { prisma, service } = setup();
    owned(prisma, {
      visualMediaId: id('I'),
      audioMediaId: id('A'),
      backgroundMediaId: id('B'),
      options: [{ mediaId: id('P') }, { mediaId: null }],
    });
    await service.remove('o1', 'q1');
    expect(released()).toEqual([id('A'), id('B'), id('I'), id('P')]);
  });
});

describe('QuestionsService — answer pictures', () => {
  const id = (c: string) => c.repeat(26);
  const pictures = content({
    type: 'image_choice',
    options: [
      { color: 'red', shape: 'triangle', isCorrect: true, mediaId: id('P'), alt: 'A cat' },
      { color: 'blue', shape: 'diamond', isCorrect: false, mediaId: id('Q'), alt: 'A dog' },
    ],
  } as Partial<QuestionContent>);

  function setup(assets: { id: string; kind: string }[]) {
    const prisma = makeDb() as ReturnType<typeof makePrisma> & Record<string, unknown>;
    const findMany = jest.fn(async () => assets);
    (prisma as unknown as { mediaAsset: unknown }).mediaAsset = { findMany };
    prisma.quiz.findFirst.mockResolvedValue({ id: 'z' });
    prisma.step.aggregate.mockResolvedValue({ _max: { orderIndex: null } });
    const service = new QuestionsService(
      prisma as unknown as PrismaService,
      {
        releaseUnused: jest.fn(),
      } as unknown as MediaService,
    );
    return { prisma, service, findMany };
  }

  it('saves pictures the author owns, with their alt', async () => {
    const { prisma, service, findMany } = setup([
      { id: id('P'), kind: 'image' },
      { id: id('Q'), kind: 'image' },
    ]);
    await service.add(OWNER, 'z', pictures);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ OR: [{ ownerId: OWNER }, { id: { in: [] } }] }),
      }),
    );
    const data = prisma.step.create.mock.calls[0][0].data;
    expect(data.options.create.map((o: { alt: string }) => o.alt)).toEqual(['A cat', 'A dog']);
  });

  it("refuses a picture that is not the author's", async () => {
    const { prisma, service } = setup([{ id: id('P'), kind: 'image' }]);
    await expect(service.add(OWNER, 'z', pictures)).rejects.toThrow('media.not_found');
    expect(prisma.step.create).not.toHaveBeenCalled();
  });

  it('refuses a sound or a video as an answer', async () => {
    const { service } = setup([
      { id: id('P'), kind: 'image' },
      { id: id('Q'), kind: 'audio' },
    ]);
    await expect(service.add(OWNER, 'z', pictures)).rejects.toThrow('media.wrong_kind');
  });

  it('keeps the pictures the question already holds on an update', async () => {
    const { prisma, service, findMany } = setup([
      { id: id('P'), kind: 'image' },
      { id: id('Q'), kind: 'image' },
    ]);
    owned(prisma, { options: [{ mediaId: id('P') }, { mediaId: null }] });
    await service.update(OWNER, 'q1', pictures);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ OR: [{ ownerId: OWNER }, { id: { in: [id('P')] } }] }),
      }),
    );
  });
});
