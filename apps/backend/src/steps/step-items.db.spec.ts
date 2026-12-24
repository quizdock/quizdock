import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { questionContentSchema } from '@quiz-dock/contracts';
import { creditFor } from '../game/scoring';
import { buildSnapshot, loadQuizWithContent } from '../game/snapshot';
import { MediaService } from '../media/media.service';
import { PrismaService } from '../prisma/prisma.service';
import { readPreset } from '../qti/preset-item';
import { QuestionsService, toQuestionOutput } from '../questions/questions.service';
import { QuizPortableService } from '../quizzes/portable/quiz-portable.service';
import { QuizzesService } from '../quizzes/quizzes.service';
import type { RedisService } from '../redis/redis.service';
import { StepItemsService } from './step-items.service';
import { quizSteps, STEP_INCLUDE } from './step-rows';
import { itemOfRows } from './step-item';

/**
 * A question's item is written wherever its rows are, and says the same
 * (SPECIFICATIONS-ANSWER-MODEL §8 bis, step 2b), on the test database.
 */
describe('Questions stored with their items (integration)', () => {
  let prisma: PrismaService;
  let questions: QuestionsService;
  let quizzes: QuizzesService;
  let portable: QuizPortableService;
  let ownerId: string;
  let quizId: string;

  const options = (...right: number[]) =>
    ['A & B', '<C>', '  D'].map((text, i) => ({
      text,
      color: 'red',
      shape: 'triangle',
      isCorrect: right.includes(i),
    }));
  /** One question of each kind of answer, as the editor sends them. */
  const CONTENTS = [
    { type: 'single_choice', prompt: 'One?\n\n**two** lines', options: options(1) },
    { type: 'multiple_choice', prompt: 'Some?', scoring: 'partial', options: options(0, 2) },
    {
      type: 'ordering',
      prompt: 'Order?',
      options: options().map((o, i) => ({ ...o, correctOrderIndex: (i + 1) % 3 })),
    },
    {
      type: 'text_input',
      prompt: 'Where?',
      scoring: 'lenient',
      acceptedAnswers: [{ text: 'Ville Lumière' }, { text: 'Paris' }],
    },
    {
      type: 'numeric',
      prompt: 'How far?',
      scoring: 'closest',
      numericValue: 1.5,
      numericTolerance: 0.1,
    },
    { type: 'poll', prompt: 'Which?', options: options() },
    // A draft: no option, no key.
    { type: 'single_choice', prompt: '' },
    { type: 'numeric', prompt: 'Not set' },
  ].map((c) => questionContentSchema.parse(c));

  const stepsOf = (id: string) =>
    prisma.step.findMany({
      where: { quizId: id },
      orderBy: { orderIndex: 'asc' },
      include: STEP_INCLUDE,
    });

  /** The quiz's questions as the editor is sent them. */
  const listed = async () => (await quizSteps(prisma, quizId)).questions.map(toQuestionOutput);

  /** Each question of a quiz has an item, which its rows would write the same. */
  async function expectItems(id: string): Promise<void> {
    for (const step of await stepsOf(id)) {
      if (step.type === 'slide') {
        expect(step.item).toBeNull();
        continue;
      }
      expect(step.item).toBe(itemOfRows(step));
      const read = readPreset(step.item!, step.type)!;
      expect(read).toMatchObject({ id: step.id, prompt: step.prompt });
      expect(read.options.map((o) => o.id)).toEqual(step.options.map((o) => o.id));
    }
  }

  beforeAll(async () => {
    if (!process.env.DATABASE_URL?.includes('_test')) {
      throw new Error('DATABASE_URL must point at a test database (see test/jest.global-setup.ts)');
    }
    prisma = new PrismaService();
    await prisma.$connect();
    const redis = { scanKeys: jest.fn(async () => [] as string[]) } as unknown as RedisService;
    const media = new MediaService(prisma, redis);
    jest.spyOn(media, 'autoCleanup').mockResolvedValue(true);
    questions = new QuestionsService(prisma, media);
    quizzes = new QuizzesService(prisma, redis, media);
    portable = new QuizPortableService(prisma, media);
    ownerId = (
      await prisma.user.create({
        data: { oidcSubject: `local:items-${Date.now()}`, displayName: 'I', roles: ['host'] },
      })
    ).id;
  });
  beforeEach(async () => {
    quizId = (await prisma.quiz.create({ data: { ownerId, title: 'Items' } })).id;
    for (const c of CONTENTS) await questions.add(ownerId, quizId, c);
  });
  afterEach(() => prisma.quiz.deleteMany({ where: { ownerId } }));
  afterAll(async () => {
    await prisma.user.delete({ where: { id: ownerId } });
    await prisma.$disconnect();
  });

  it('writes one with a question created, whatever its type or its state', async () => {
    expect(await stepsOf(quizId)).toHaveLength(CONTENTS.length);
    await expectItems(quizId);
  });

  it('writes it again with an edit, its type changed included', async () => {
    const [first, second] = await stepsOf(quizId);
    await questions.update(ownerId, first.id, { ...CONTENTS[0], prompt: 'Edited?' });
    await questions.update(ownerId, second.id, CONTENTS[3]);
    await expectItems(quizId);
    const [edited, changed] = await stepsOf(quizId);
    expect(edited.item).toContain('Edited?');
    expect(changed.item).toContain('Ville Lumière');
  });

  it('writes a copy its own, naming the copy’s question and options', async () => {
    const copy = await quizzes.duplicate(ownerId, quizId);
    await expectItems(copy.id);
    const originals = new Set((await stepsOf(quizId)).map((s) => s.id));
    const copied = await stepsOf(copy.id);
    expect(copied).toHaveLength(CONTENTS.length);
    for (const step of copied) expect(originals.has(step.id)).toBe(false);
  });

  it('writes one with each question of an imported file, none for its slides', async () => {
    const quiz = await portable.importBundle(ownerId, {
      buffer: Buffer.from(
        zipSync({
          'quiz.json': strToU8(
            JSON.stringify({
              format: 'quizdock/quiz',
              quiz: { title: 'File', language: 'en', license: 'CC0-1.0' },
              items: [
                { kind: 'slide', blocks: [] },
                {
                  kind: 'question',
                  type: 'true_false',
                  prompt: 'True?',
                  options: options(0).slice(0, 2),
                },
              ],
            }),
          ),
        }),
      ),
      mimetype: 'application/zip',
    });
    expect((await stepsOf(quiz.id)).map((s) => s.type)).toEqual(['slide', 'true_false']);
    await expectItems(quiz.id);
  });

  it('is what the editor, a game, an export and a copy read, whatever the old columns say', async () => {
    const read = async () => {
      const list = await listed();
      const snapshot = buildSnapshot((await loadQuizWithContent(prisma, { id: quizId }))!);
      const { zip } = await portable.exportZip(quizId, ownerId);
      const manifest = JSON.parse(strFromU8(unzipSync(zip)['quiz.json'])) as { items: unknown };
      return { list, snapshot, items: manifest.items };
    };
    const before = await read();
    // The old columns made wrong: only the item still knows.
    await prisma.$executeRaw`
      UPDATE answer_option o SET text = 'wrong', is_correct = is_correct <> (s.type LIKE '%_choice'),
        correct_order_index = CASE WHEN correct_order_index IS NULL THEN NULL ELSE 2 - correct_order_index END
      FROM step s WHERE s.id = o.step_id AND s.quiz_id = ${quizId}`;
    await prisma.$executeRaw`
      UPDATE accepted_answer a SET text = 'wrong', normalized = 'wrong'
      FROM step s WHERE s.id = a.step_id AND s.quiz_id = ${quizId}`;
    await prisma.$executeRaw`
      UPDATE step SET prompt = 'wrong', config = config || CASE WHEN type = 'numeric'
        THEN '{"numericValue": 99, "numericTolerance": 7}'::jsonb ELSE '{"scoring": "standard"}'::jsonb END
      WHERE quiz_id = ${quizId}`;
    const after = await read();
    const plain = (x: unknown) => JSON.parse(JSON.stringify(x)) as unknown;
    // An accepted answer's own id was its row's, which no longer says it.
    const noIds = (l: typeof before.list) =>
      l.map((q) => ({ ...q, acceptedAnswers: q.acceptedAnswers.map((a) => a.text) }));
    expect(plain(noIds(after.list))).toEqual(plain(noIds(before.list)));
    expect(plain(after.snapshot)).toEqual(plain(before.snapshot));
    expect(plain(after.items)).toEqual(plain(before.items));

    // A copy takes the item's words, and writes the old columns right again.
    const copy = await quizzes.duplicate(ownerId, quizId);
    await expectItems(copy.id);
    expect((await stepsOf(copy.id)).map((s) => s.prompt)).toEqual(CONTENTS.map((c) => c.prompt));

    // And a game grades with it.
    const [single, , , text] = after.snapshot.questions;
    expect(creditFor(single, single.options[1].id)).toBe(1);
    expect(creditFor(single, single.options[0].id)).toBe(0);
    expect(creditFor(text, 'ville lumiere')).toBe(1);
    expect(creditFor(text, 'wrong')).toBe(0);
  });

  it('is the only home of a match’s second side: read, copied, exported and edited with it', async () => {
    const pairs = (id: string) =>
      quizSteps(prisma, id).then(({ questions: list }) =>
        list
          .map(toQuestionOutput)
          .filter((q) => q.type === 'matching')
          .map((q) => q.options.map((o) => [o.text, o.fields.match])),
      );
    const written = [
      ['A & B', 'Rome'],
      ['<C>', ' **Paris**'],
      ['D', ''],
    ];
    const match = questionContentSchema.parse({
      type: 'matching',
      prompt: 'Pairs?',
      options: written.map(([text, m]) => ({
        text,
        fields: { match: m },
        color: 'red',
        shape: 'circle',
      })),
    });
    const said = written.map(([text, m]) => [text, m.trim() || undefined]);
    const created = await questions.add(ownerId, quizId, match);
    expect(created.options.map((o) => [o.text, o.fields.match])).toEqual(said);
    expect(await pairs(quizId)).toEqual([said]);

    const copy = await quizzes.duplicate(ownerId, quizId);
    expect(await pairs(copy.id)).toEqual([said]);
    const [own, theirs] = [quizId, copy.id].map((id) =>
      stepsOf(id).then((list) => list.find((s) => s.type === 'matching')!),
    );
    expect((await theirs).item).not.toContain((await own).options[0].id);

    const { zip } = await portable.exportZip(quizId, ownerId);
    const back = await portable.importBundle(ownerId, { buffer: zip, mimetype: 'application/zip' });
    expect(await pairs(back.id)).toEqual([said]);

    const options = match.options.map((o) => ({
      ...o,
      fields: { match: o.fields?.match || 'Lima' },
    }));
    await questions.update(ownerId, created.id, { ...match, options });
    expect((await pairs(quizId))[0][2]).toEqual(['D', 'Lima']);
  });

  it('is never in what the editor is sent', async () => {
    const [first] = await listed();
    expect(first).not.toHaveProperty('item');
    expect(JSON.stringify(await listed())).not.toContain('qti-');
  });

  it('gives way to the rows when a release that keeps none has replaced the options', async () => {
    const [first] = await stepsOf(quizId);
    // What such a release does on a save: new options, the item left as it was.
    await prisma.answerOption.deleteMany({ where: { stepId: first.id } });
    await prisma.step.update({
      where: { id: first.id },
      data: {
        prompt: 'Edited there',
        options: {
          create: [0, 1, 2].map((orderIndex) => ({
            orderIndex,
            text: `New ${orderIndex}`,
            color: 'red' as const,
            shape: 'circle' as const,
            isCorrect: orderIndex === 0,
          })),
        },
      },
    });
    const [read] = await listed();
    expect(read.prompt).toBe('Edited there');
    expect(read.options.map((o) => [o.text, o.isCorrect])).toEqual([
      ['New 0', true],
      ['New 1', false],
      ['New 2', false],
    ]);
  });

  it('writes the missing ones at the start, and leaves everything else as it is', async () => {
    const before = await stepsOf(quizId);
    const [kept, ...emptied] = before;
    await prisma.$executeRaw`UPDATE step SET item = 'kept' WHERE id = ${kept.id}`;
    await prisma.$executeRaw`UPDATE step SET item = NULL WHERE quiz_id = ${quizId} AND id <> ${kept.id}`;
    const items = new StepItemsService(prisma);
    expect(await items.writeMissing()).toBeGreaterThanOrEqual(emptied.length);
    const after = await stepsOf(quizId);
    expect(after[0].item).toBe('kept');
    // The same items the writes had given, and no question looks edited.
    expect(after.slice(1)).toEqual(emptied);
    expect(await items.writeMissing()).toBe(0);
  });

  it('never writes over a question saved while it was read', async () => {
    const [first] = await stepsOf(quizId);
    await prisma.$executeRaw`UPDATE step SET item = NULL WHERE id = ${first.id}`;
    const read = prisma.step.findMany.bind(prisma.step);
    const spy = jest.spyOn(prisma.step, 'findMany').mockImplementationOnce((async (args: never) => {
      const rows = await read(args);
      await questions.update(ownerId, first.id, { ...CONTENTS[0], prompt: 'Saved meanwhile' });
      return rows;
    }) as never);
    await new StepItemsService(prisma).writeMissing();
    spy.mockRestore();
    expect((await stepsOf(quizId))[0].item).toContain('Saved meanwhile');
    await expectItems(quizId);
  });

  it('one question that cannot be written does not hold the others', async () => {
    const [first, second] = await stepsOf(quizId);
    await prisma.$executeRaw`UPDATE step SET item = NULL WHERE quiz_id = ${quizId}`;
    // A type this release does not know has no preset: it stays without an item.
    await prisma.step.update({ where: { id: first.id }, data: { type: 'acme.unknown' } });
    await new StepItemsService(prisma).writeMissing();
    const after = await stepsOf(quizId);
    expect(after[0].item).toBeNull();
    expect(after[1].item).toBe(second.item);
  });
});
