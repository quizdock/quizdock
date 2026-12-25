import { strFromU8, unzipSync } from 'fflate';
import type { MediaService } from '../../media/media.service';
import type { PrismaService } from '../../prisma/prisma.service';
import { questionStep, slideStep } from '../../steps/testing/step-fixtures';
import { templateSteps } from '../../store/store-preview';
import { QuizPortableService } from './quiz-portable.service';

const OWNER = 'owner-1';

const answers = [
  { text: 'True', color: 'red', shape: 'triangle', isCorrect: true },
  { text: 'False', color: 'blue', shape: 'diamond' },
];
/** A quiz written as steps (version 11): a slide, then a question. */
const manifest = (over: Record<string, unknown> = {}) => ({
  format: 'quizdock/quiz',
  version: 11,
  quiz: { title: 'Ports', language: 'en' },
  steps: [
    { type: 'slide', layout: 'title', blocks: [{ type: 'text', id: 't', md: '# Ports' }] },
    {
      type: 'true_false',
      prompt: 'Sure?',
      config: { timeLimitS: 45 },
      elements: [{ kind: 'explanation', data: { text: 'Quite.' } }],
      options: answers,
    },
  ],
  ...over,
});
const fileOf = (json: unknown) => ({ buffer: Buffer.from(JSON.stringify(json)), mimetype: '' });

function makePrisma() {
  const tx = {
    quiz: { create: jest.fn(async () => ({ id: 'new' })) },
    step: { create: jest.fn() },
  };
  return {
    tx,
    quiz: { findMany: jest.fn(async (): Promise<unknown[]> => []), update: jest.fn() },
    step: { findMany: jest.fn(async (): Promise<unknown[]> => []) },
    $transaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
  };
}

describe('a bundle written as steps (version 11), through the service', () => {
  let prisma: ReturnType<typeof makePrisma>;
  let service: QuizPortableService;

  beforeEach(() => {
    prisma = makePrisma();
    service = new QuizPortableService(
      prisma as unknown as PrismaService,
      { maxUploadBytes: 64 * 1024, readAsset: jest.fn() } as unknown as MediaService,
    );
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const createdSteps = (): any[] =>
    (prisma.tx.step.create.mock.calls as unknown as [{ data: unknown }][]).map((c) => c[0].data);

  describe('import', () => {
    it('creates its steps in their order, each with what it holds and its layout', async () => {
      await service.importBundle(OWNER, fileOf(manifest()));
      const [slide, question] = createdSteps();
      expect(createdSteps()).toHaveLength(2);
      expect(slide).toMatchObject({ orderIndex: 0, type: 'slide', layout: 'title' });
      expect(question).toMatchObject({ orderIndex: 1, type: 'true_false', prompt: 'Sure?' });
      expect(question.config).toMatchObject({ timeLimitS: 45 });
      expect(question.elements.createMany.data).toEqual([
        expect.objectContaining({ kind: 'explanation', data: { text: 'Quite.' } }),
      ]);
      expect(question.options.create).toHaveLength(2);
      // A step that says no layout is written without one.
      expect(question).not.toHaveProperty('layout');
    });

    it('keeps the layout of every step: a question’s, a closing slide’s', async () => {
      const [slide, question] = manifest().steps;
      const steps = [
        slide,
        { ...slide, layout: undefined },
        { ...question, layout: 'question' },
        { ...slide, layout: 'quote' },
      ];
      await service.importBundle(OWNER, fileOf(manifest({ steps })));
      expect(createdSteps().map((s) => [s.orderIndex, s.type, s.layout])).toEqual([
        [0, 'slide', 'title'],
        [1, 'slide', undefined],
        [2, 'true_false', 'question'],
        [3, 'slide', 'quote'],
      ]);
    });

    it('writes the same steps as the items format does, the layout apart', async () => {
      await service.importBundle(OWNER, fileOf(manifest()));
      const fromSteps = createdSteps();
      prisma.tx.step.create.mockClear();
      await service.importBundle(
        OWNER,
        fileOf({
          format: 'quizdock/quiz',
          version: 10,
          quiz: { title: 'Ports', language: 'en' },
          items: [
            { kind: 'slide', blocks: [{ type: 'text', id: 't', md: '# Ports' }] },
            {
              kind: 'question',
              type: 'true_false',
              prompt: 'Sure?',
              timeLimitS: 45,
              answerExplanation: 'Quite.',
              options: answers,
            },
          ],
        }),
      );
      const [slide, question] = fromSteps;
      const { layout, ...plain } = slide;
      expect(layout).toBe('title');
      // Each import names its own steps and options; what they say is the same.
      const unnamed = (steps: unknown) =>
        JSON.parse(JSON.stringify(steps).replace(/[0-9A-HJKMNP-TV-Z]{26}/g, 'ID')) as unknown;
      expect(unnamed([plain, question])).toEqual(unnamed(createdSteps()));
    });

    it('refuses a step it cannot read, by its place and its field, and creates nothing', async () => {
      const [slide, question] = manifest().steps;
      const steps = [slide, { ...question, elements: [{ kind: 'acme.spark' }] }];
      await expect(service.importBundle(OWNER, fileOf(manifest({ steps })))).rejects.toMatchObject({
        response: { code: 'import.invalid_item', params: { item: 2, field: 'elements' } },
      });
      expect(prisma.tx.quiz.create).not.toHaveBeenCalled();
    });

    it('refuses a step its type’s rules refuse, as an item of before', async () => {
      const [slide, question] = manifest().steps;
      // A draft may be incomplete, never broken: a poll has no right answer.
      const steps = [slide, { ...question, type: 'poll' }];
      await expect(service.importBundle(OWNER, fileOf(manifest({ steps })))).rejects.toMatchObject({
        response: { code: 'import.invalid_item', params: { item: 2, field: 'options' } },
      });
    });

    it('refuses a manifest of version 11 without steps', async () => {
      await expect(
        service.importBundle(OWNER, fileOf(manifest({ steps: undefined, items: [] }))),
      ).rejects.toMatchObject({
        response: { code: 'import.invalid_bundle', params: { field: 'steps' } },
      });
    });
  });

  describe('export', () => {
    const quiz = {
      id: 'q',
      title: 'Ports',
      description: null,
      coverMediaId: null,
      language: 'en',
      feedbackEnabled: true,
      slug: 'ports',
      namespace: null,
      revision: 0,
      domain: null,
      tags: [],
      license: null,
      updatedAt: new Date('2026-12-01T10:00:00Z'),
    };
    const steps = () => [
      slideStep({ id: 's1', quizId: 'q', orderIndex: 0, blocks: [] }),
      questionStep({ id: 'q1', quizId: 'q', orderIndex: 1, options: [{ text: 'A' }] }),
    ];
    const exported = async () => {
      prisma.quiz.findMany.mockResolvedValue([quiz]);
      prisma.quiz.update.mockResolvedValue({
        slug: 'ports',
        revision: 0,
        updatedAt: quiz.updatedAt,
      });
      const { zip } = await service.exportZip('q', OWNER);
      return JSON.parse(strFromU8(unzipSync(new Uint8Array(zip))['quiz.json']));
    };

    it('writes a quiz as its questions and slides while they can say it', async () => {
      prisma.step.findMany.mockResolvedValue(steps());
      const json = await exported();
      expect(json.version).toBeLessThanOrEqual(10);
      expect(json.items.map((it: { kind: string }) => it.kind)).toEqual(['slide', 'question']);
      expect(json).not.toHaveProperty('steps');
    });

    it('writes it as its steps when one has a layout', async () => {
      const [slide, question] = steps();
      prisma.step.findMany.mockResolvedValue([{ ...slide, layout: 'title' }, question]);
      const json = await exported();
      expect(json.version).toBe(11);
      expect(json).not.toHaveProperty('items');
      expect(json.steps.map((s: { type: string }) => s.type)).toEqual(['slide', 'single_choice']);
      expect(json.steps[0].layout).toBe('title');
      expect(json.steps[1]).not.toHaveProperty('layout');
    });
  });
});

describe('a template written as steps, previewed in the store', () => {
  it('shows the questions and slides its copy would create', () => {
    const preview = templateSteps(manifest(), 'tpl', () => null);
    expect(preview.invalid).toBeNull();
    expect(preview.questions.map((q) => q.prompt)).toEqual(['Sure?']);
    expect(preview.slides).toHaveLength(1);
  });

  it('says which step a copy would refuse', () => {
    const [slide, question] = manifest().steps;
    const unreadable = manifest({ steps: [slide, { ...question, type: 'acme.hotspot' }] });
    expect(templateSteps(unreadable, 'tpl', () => null).invalid).toEqual({ item: 2 });
    const shapeless = manifest({ steps: [slide, { prompt: 'No type' }] });
    expect(templateSteps(shapeless, 'tpl', () => null).invalid).toEqual({ item: 2 });
  });
});
