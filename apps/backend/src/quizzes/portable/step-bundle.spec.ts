import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import Ajv2020 from 'ajv/dist/2020';
import addFormats from 'ajv-formats';
import { Prisma, type Quiz } from '@prisma/client';
import { questionMediaIds, questionStepCreate } from '../../questions/question-data';
import { slideStepCreate } from '../../slides/slide-data';
import { splitSteps, type StepRow } from '../../steps/step-rows';
import { questionStep, slideStep } from '../../steps/testing/step-fixtures';
import { BUNDLE_SCHEMA_FILE } from './bundle-json-schema';
import {
  BundleContentError,
  collectMediaIds,
  type ExportableQuiz,
  fromBundle,
  type ImportedQuiz,
  toBundle,
} from './quiz-bundle';
import { BUNDLE_VERSION, quizBundleSchema } from './quiz-bundle.schema';
import { beyondItems, bundleOf, itemsBundleOf, parseBundle, toStepBundle } from './step-bundle';
import { anyBundleSchema, type StepBundleItem, stepBundleSchema } from './step-bundle.schema';

const ROOT = join(__dirname, '..', '..', '..', '..', '..');

/** The files of the bundle below: the id each is stored under, by its path. */
const FILES: Record<string, string> = {
  'media/paris.webp': '01ARZ3NDEKTSV4RRFFQ69G5FA1',
  'media/clue.webp': '01ARZ3NDEKTSV4RRFFQ69G5FA2',
  'media/clue.mp4': '01ARZ3NDEKTSV4RRFFQ69G5FA3',
  'media/tune.mp3': '01ARZ3NDEKTSV4RRFFQ69G5FA4',
  'media/intro.mp4': '01ARZ3NDEKTSV4RRFFQ69G5FA5',
  'media/sky.webp': '01ARZ3NDEKTSV4RRFFQ69G5FA6',
  'media/inline.webp': '01ARZ3NDEKTSV4RRFFQ69G5FA7',
  'media/whisper.mp3': '01ARZ3NDEKTSV4RRFFQ69G5FA8',
  'media/spark.webp': '01ARZ3NDEKTSV4RRFFQ69G5FA9',
};
const kindOf = (path: string) =>
  path.endsWith('.mp4') ? 'video' : path.endsWith('.mp3') ? 'audio' : 'image';
const idFor = (path: string) => FILES[path];
const pathFor = (id: string) => Object.keys(FILES).find((path) => FILES[path] === id) ?? id;
const sound = { durationMs: 4000, peaks: Array<number>(200).fill(0.5) };

const option = (text: string, over: object = {}) => ({
  text,
  color: 'red',
  shape: 'triangle',
  isCorrect: false,
  ...over,
});

/** A quiz in the items format, using what a question and a slide can hold. */
const ITEMS = {
  format: 'quizdock/quiz',
  version: 10,
  quiz: { title: 'Capitals', language: 'en' },
  media: { 'media/tune.mp3': sound, 'media/whisper.mp3': sound },
  items: [
    {
      kind: 'slide',
      blocks: [{ type: 'text', id: 't', md: '# Welcome ![x](media/inline.webp)' }],
      video: 'media/intro.mp4',
      videoLoop: false,
      mediaPosition: 'right',
      displayDelayS: 12,
    },
    {
      kind: 'slide',
      blocks: [{ type: 'text', id: 'u', md: 'Listen' }],
      audio: 'media/tune.mp3',
      waveformSize: 'L',
      background: { image: 'media/sky.webp', mode: 'cover', blur: 4, textTone: 'dark' },
      backgroundFocus: 'top left',
    },
    {
      kind: 'question',
      type: 'single_choice',
      prompt: 'Capital of France? ![x](media/inline.webp)',
      media: 'media/paris.webp',
      mediaPosition: 'left',
      mediaStyle: { ratio: '16:9', fit: 'cover', focus: 'bottom', revealS: 10 },
      mediaFocus: 'bottom right',
      answerExplanation: 'On the Seine. ![x](media/inline.webp)',
      hint: {
        text: 'A tower',
        image: 'media/clue.webp',
        audio: 'media/whisper.mp3',
        afterS: 5,
        penaltyPct: 20,
      },
      fifty: { afterS: 8, penaltyPct: 50 },
      timeLimitS: 30,
      revealDelayS: 6,
      pointsMode: 'double',
      textTone: 'dark',
      textOutline: false,
      options: [
        option('Paris', { isCorrect: true }),
        option('Lyon', { struck: true }),
        option('Nice', { struck: true }),
        option('Lille'),
      ],
    },
    {
      kind: 'question',
      type: 'text_input',
      prompt: 'Name the tune',
      audio: 'media/tune.mp3',
      waveformSize: 'S',
      timerAfterMedia: true,
      hint: { text: '', video: 'media/clue.mp4', afterS: 3, penaltyPct: 10 },
      scoring: 'lenient',
      acceptedAnswers: ['Ode to Joy', 'Ode an die Freude'],
    },
    {
      kind: 'question',
      type: 'numeric',
      prompt: 'How many bridges?',
      numericValue: 37,
      numericTolerance: 2,
      scoring: 'closest',
    },
    { kind: 'slide', blocks: [{ type: 'text', id: 'v', md: 'Thanks' }] },
  ],
};

const quizRow = {
  id: 'quiz-1',
  title: 'Capitals',
  description: null,
  coverMediaId: null,
  language: 'en',
  feedbackEnabled: true,
  mediaTailS: 1,
  slug: 'capitals',
  namespace: null,
  revision: 0,
  domain: null,
  tags: [],
  license: null,
  updatedAt: new Date('2026-12-01T10:00:00Z'),
} as unknown as Quiz;

/** A step as the database gives it back, from what a write creates. */
function stored(
  create: ReturnType<typeof questionStepCreate> | ReturnType<typeof slideStepCreate>,
): StepRow {
  const id = `step-${create.orderIndex}`;
  const json = (value: unknown) =>
    value === Prisma.JsonNull || value === Prisma.DbNull || value === undefined ? null : value;
  const media = (mediaId: string | null | undefined) =>
    mediaId ? { id: mediaId, kind: kindOf(pathFor(mediaId)) } : null;
  return {
    id,
    quizId: 'quiz-1',
    layout: null,
    backgroundMedia: null,
    ...create,
    blocks: json(create.blocks),
    backgroundGradient: json(create.backgroundGradient),
    backgroundStyle: json(create.backgroundStyle),
    elements: create.elements.createMany.data.map((e) => ({
      anchor: null,
      offsetS: null,
      visualMediaId: null,
      audioMediaId: null,
      ...e,
      visualMedia: media(e.visualMediaId),
      audioMedia: media(e.audioMediaId),
    })),
    options: ('options' in create ? create.options.create : []).map((o) => ({ ...o, media: null })),
    acceptedAnswers: 'acceptedAnswers' in create ? create.acceptedAnswers.create : [],
  } as unknown as StepRow;
}

/** The steps an import of that content writes, as they are stored. */
function stepsOf(imported: ImportedQuiz): StepRow[] {
  const before = (question: number | null) =>
    imported.slides.filter((s) => s.beforeQuestion === question).map((s) => ({ slide: s.content }));
  const sequence = [
    ...imported.questions.flatMap((question, i) => [...before(i), { question }]),
    ...before(null),
  ];
  return sequence.map((item, orderIndex) =>
    stored(
      'question' in item
        ? questionStepCreate(item.question, orderIndex, questionMediaIds(item.question))
        : slideStepCreate(item.slide, orderIndex),
    ),
  );
}

const read = (manifest: unknown) => {
  const parsed = parseBundle(JSON.parse(JSON.stringify(manifest)));
  if (!parsed.success) throw new Error(JSON.stringify(parsed.error.issues[0]));
  return fromBundle(parsed.data, idFor, kindOf);
};

const content = read(ITEMS);
const steps = stepsOf(content);
const exportable = (rows: StepRow[] = steps): ExportableQuiz => ({
  ...quizRow,
  ...splitSteps(rows),
  steps: rows,
});
const meta = ITEMS.media;
const eleven = (rows: StepRow[] = steps) =>
  toStepBundle({ ...quizRow, steps: rows }, pathFor, meta);

/** A version 11 manifest of one step. */
const manifestOf = (...list: StepBundleItem[]) => ({
  format: 'quizdock/quiz',
  version: 11,
  quiz: { title: 'Capitals', language: 'en' },
  steps: list,
});
const choice = (over: Partial<StepBundleItem> = {}): StepBundleItem => ({
  type: 'single_choice',
  prompt: 'Capital of France?',
  options: [option('Paris', { isCorrect: true }), option('Lyon'), option('Nice'), option('Lille')],
  ...over,
});

describe('the bundle written as steps (version 11)', () => {
  it('writes a question as it is stored: its settings, its elements, its answers', () => {
    const [, , question] = eleven().steps;
    expect(question).toEqual({
      type: 'single_choice',
      prompt: 'Capital of France? ![x](media/inline.webp)',
      mediaPosition: 'left',
      config: {
        timeLimitS: 30,
        revealDelayS: 6,
        timerAfterMedia: false,
        pointsMode: 'double',
        scoring: 'standard',
        multiSelect: false,
      },
      background: { textTone: 'dark' },
      mediaFocus: 'bottom right',
      textOutline: false,
      elements: [
        {
          kind: 'image',
          data: { ratio: '16:9', fit: 'cover', focus: 'bottom' },
          visual: 'media/paris.webp',
        },
        { kind: 'reveal', data: { revealS: 10 } },
        {
          kind: 'hint',
          offsetS: 5,
          data: { text: 'A tower', penaltyPct: 20 },
          visual: 'media/clue.webp',
          audio: 'media/whisper.mp3',
        },
        { kind: 'fifty', offsetS: 8, data: { penaltyPct: 50 } },
        { kind: 'explanation', data: { text: 'On the Seine. ![x](media/inline.webp)' } },
      ],
      options: [
        { text: 'Paris', color: 'red', shape: 'triangle', isCorrect: true },
        { text: 'Lyon', color: 'red', shape: 'triangle', isCorrect: false, struck: true },
        { text: 'Nice', color: 'red', shape: 'triangle', isCorrect: false, struck: true },
        { text: 'Lille', color: 'red', shape: 'triangle', isCorrect: false },
      ],
    });
  });

  it('writes a slide as a step: its blocks, its media as elements, its place in the order', () => {
    const bundle = eleven();
    expect(bundle.version).toBe(11);
    expect(bundle.steps.map((s) => s.type)).toEqual([
      'slide',
      'slide',
      'single_choice',
      'text_input',
      'numeric',
      'slide',
    ]);
    expect(bundle.steps[0]).toEqual({
      type: 'slide',
      mediaPosition: 'right',
      config: { displayDelayS: 12 },
      blocks: [{ type: 'text', id: 't', md: '# Welcome ![x](media/inline.webp)' }],
      background: { textTone: 'light' },
      textOutline: true,
      elements: [{ kind: 'video', data: { loop: false, sound: true }, visual: 'media/intro.mp4' }],
    });
    expect(bundle.steps[1].background).toEqual({
      image: 'media/sky.webp',
      mode: 'cover',
      blur: 4,
      textTone: 'dark',
    });
    expect(bundle.steps[1].elements).toEqual([
      { kind: 'audio', data: { waveformSize: 'L' }, audio: 'media/tune.mp3' },
    ]);
  });

  it('is read back as the questions and slides the items format gives', () => {
    const fromItems = read(toBundle(exportable(), pathFor, meta));
    expect(read(eleven())).toEqual(fromItems);
    // And both are what was written in the first place.
    expect(fromItems).toEqual({ ...content, slug: 'capitals' });
    expect(fromItems.questions).toHaveLength(3);
    expect(fromItems.slides.map((s) => s.beforeQuestion)).toEqual([0, 0, null]);
  });

  it('says where a media sits only when it is not where its type puts it', () => {
    const placed = (slide: string | undefined, question: string | undefined) => ({
      ...ITEMS,
      items: [
        { kind: 'slide', blocks: [], image: 'media/sky.webp', mediaPosition: slide },
        { ...ITEMS.items[2], mediaPosition: question, mediaStyle: undefined },
      ],
    });
    const written = (manifest: unknown) =>
      toStepBundle({ ...quizRow, steps: stepsOf(read(manifest)) }, pathFor, meta);
    // Behind a slide's blocks, below a question's text: not said.
    expect(written(placed('behind', 'bottom')).steps.map((s) => s.mediaPosition)).toEqual([
      undefined,
      undefined,
    ]);
    // The other's own place is said, and comes back.
    const swapped = written(placed('bottom', 'behind'));
    expect(swapped.steps.map((s) => s.mediaPosition)).toEqual(['bottom', 'behind']);
    const back = read(swapped);
    expect(back.slides[0].content.mediaPosition).toBe('bottom');
    expect(back.questions[0].mediaPosition).toBe('behind');
  });

  it('leaves the stored steps as they were', () => {
    const rows = stepsOf(content);
    const before = JSON.stringify(rows);
    toStepBundle({ ...quizRow, steps: rows }, (id) => `media/${id}.webp`, meta);
    expect(JSON.stringify(rows)).toBe(before);
  });

  it('says a hint’s video from its picture by the file', () => {
    const { questions } = read(eleven());
    expect(questions[0].hint).toMatchObject({ imageMediaId: FILES['media/clue.webp'] });
    expect(questions[1].hint).toMatchObject({ videoMediaId: FILES['media/clue.mp4'] });
  });

  it('leaves every background’s style out of an export without the theme', () => {
    const bundle = toStepBundle({ ...quizRow, steps }, pathFor, meta, { styles: false });
    expect(bundle.steps[1].background).toEqual({ image: 'media/sky.webp', textTone: 'dark' });
  });
});

describe('the version an export needs', () => {
  it('a quiz that questions and slides can say is written as them', () => {
    const bundle = bundleOf(exportable(), pathFor, meta);
    expect(bundle).toEqual(toBundle(exportable(), pathFor, meta));
    expect(bundle.version).toBe(10);
  });

  it('a step with a layout takes version 11, and its layout comes back', () => {
    const rows = steps.map((step, i) =>
      i === 0
        ? { ...step, layout: 'mediaRight' }
        : i === 3
          ? { ...step, layout: 'question' }
          : step,
    );
    const bundle = bundleOf(exportable(rows), pathFor, meta);
    expect(bundle.version).toBe(11);
    const imported = read(bundle);
    expect(imported.slides.map((s) => s.layout)).toEqual(['mediaRight', undefined, undefined]);
    expect(imported.questionLayouts).toEqual([null, 'question', null]);
    // Its layout apart, the quiz is the same.
    const { questionLayouts, slides, ...rest } = imported;
    const { slides: plain, ...same } = content;
    expect(questionLayouts).toBeDefined();
    expect(rest).toEqual({ ...same, slug: 'capitals' });
    expect(slides.map((s) => s.content)).toEqual(plain.map((s) => s.content));
  });

  it('a quiz without a layout says none', () => {
    expect(read(eleven()).questionLayouts).toBeUndefined();
    expect(read(ITEMS).questionLayouts).toBeUndefined();
  });

  it('an element no question holds takes version 11 too, its media with it', () => {
    const spark = {
      ...steps[2].elements[0],
      kind: 'acme.spark',
      data: { speed: 2 },
      visualMediaId: FILES['media/spark.webp'],
    };
    const rows = steps.map((step, i) =>
      i === 2 ? { ...step, elements: [...step.elements, spark] } : step,
    );
    const bundle = bundleOf(exportable(rows), pathFor, meta);
    expect(bundle.version).toBe(11);
    expect('steps' in bundle && bundle.steps[2].elements?.at(-1)).toEqual({
      kind: 'acme.spark',
      data: { speed: 2 },
      visual: 'media/spark.webp',
    });
    expect(collectMediaIds(exportable())).not.toContain(FILES['media/spark.webp']);
    expect(collectMediaIds(exportable(rows))).toContain(FILES['media/spark.webp']);
  });

  it('a match takes version 12, as an item or as a step, both its sides with it', () => {
    const pairs = [
      ['France', 'Paris'],
      ['Italy', 'Rome'],
    ];
    const rows = steps.map((step, i) =>
      i === 3
        ? {
            ...step,
            type: 'matching',
            config: { timeLimitS: 45, pointsMode: 'standard', scoring: 'partial' },
            elements: [],
            acceptedAnswers: [],
            options: pairs.map(([text, match], j) => ({
              ...steps.flatMap((s) => s.options)[j],
              orderIndex: j,
              text,
              fields: { match },
              place: j,
              mediaId: null,
              alt: null,
              isCorrect: false,
              correctOrderIndex: null,
              struck: false,
            })),
          }
        : step,
    );
    const laid = rows.map((step, i) => (i === 3 ? { ...step, layout: 'question' } : step));
    for (const [list, form] of [
      [rows, 'items'],
      [laid, 'steps'],
    ] as const) {
      const bundle = JSON.parse(JSON.stringify(bundleOf(exportable(list), pathFor, meta)));
      expect(bundle).toMatchObject({ version: 12, [form]: expect.any(Array) });
      const question = read(bundle).questions.find((q) => q.type === 'matching')!;
      expect(question.scoring).toBe('partial');
      expect(question.options.map((o) => [o.text, o.fields?.match])).toEqual(pairs);
    }
  });

  it('a quiz given without its stored steps is written as its questions and slides', () => {
    const views = { ...exportable(), steps: undefined };
    expect(bundleOf(views, pathFor, meta).version).toBe(10);
  });
});

describe('a step this instance cannot read', () => {
  const image = { kind: 'image', visual: 'media/paris.webp' };
  const hint = { kind: 'hint', offsetS: 5, data: { text: 'A tower', penaltyPct: 20 } };
  const REFUSED: [string, StepBundleItem, string][] = [
    ['a type it does not know', choice({ type: 'acme.hotspot' }), 'type'],
    [
      'a kind of element it does not know',
      choice({ elements: [{ kind: 'acme.spark' }] }),
      'elements',
    ],
    ['two elements of one kind', choice({ elements: [hint, hint] }), 'elements'],
    [
      'a picture and a video',
      choice({ elements: [image, { kind: 'video', visual: 'media/intro.mp4' }] }),
      'elements',
    ],
    [
      'an element starting where its kind does not',
      choice({ elements: [{ ...hint, anchor: { phase: 'start' } }] }),
      'elements',
    ],
    [
      'a start on a kind that has none',
      choice({ elements: [{ ...image, offsetS: 3 }] }),
      'elements',
    ],
    [
      'a media its kind does not take',
      choice({ elements: [{ kind: 'fifty', offsetS: 3, audio: 'media/tune.mp3' }] }),
      'elements',
    ],
    [
      'a setting its kind does not have',
      choice({ elements: [{ ...hint, data: { ...hint.data, vote: true } }] }),
      'elements',
    ],
    ['a setting its type does not have', choice({ config: { rounds: 3 } }), 'config'],
    ['a question with blocks', choice({ blocks: [{ type: 'text', id: 't', md: 'x' }] }), 'blocks'],
    ['a slide with a prompt', { type: 'slide', prompt: 'Hi' }, 'prompt'],
    ['a slide with answers', { type: 'slide', options: [option('A')] }, 'options'],
    ['a slide with a hint', { type: 'slide', elements: [hint] }, 'elements'],
  ];

  it.each(REFUSED)('%s: refused by name, never dropped', (_name, step, field) => {
    expect(beyondItems(step)).toBe(field);
    // The schema itself takes it: the format is open where the model is.
    expect(stepBundleSchema.safeParse(manifestOf(choice(), step)).success).toBe(true);
    let thrown: unknown;
    try {
      parseBundle(manifestOf(choice(), step));
    } catch (err) {
      thrown = err;
    }
    expect(thrown).toBeInstanceOf(BundleContentError);
    expect(thrown).toMatchObject({ item: 1, issues: [{ field, code: 'step.unsupported' }] });
  });

  it('a setting that is not what its field takes is refused on its step', () => {
    expect(() =>
      parseBundle(manifestOf(choice(), choice({ config: { timeLimitS: 'long' } }))),
    ).toThrow(BundleContentError);
    try {
      parseBundle(manifestOf(choice(), choice({ config: { timeLimitS: 'long' } })));
    } catch (err) {
      expect(err).toMatchObject({ item: 1, issues: [{ field: 'timeLimitS' }] });
    }
  });

  it('a layout is no reason to refuse: it is kept beside', () => {
    expect(beyondItems(choice({ layout: 'question' }))).toBeNull();
    const parsed = stepBundleSchema.parse(manifestOf(choice({ layout: 'question' })));
    expect(itemsBundleOf(parsed).layouts).toEqual(['question']);
  });

  it('what every dev step holds today is within the items', () => {
    for (const step of eleven().steps) expect(beyondItems(step)).toBeNull();
    for (const row of [questionStep(), slideStep()]) {
      const [step] = toStepBundle({ ...quizRow, steps: [row] }, pathFor).steps;
      expect(beyondItems(step)).toBeNull();
    }
  });
});

describe('a manifest of any version', () => {
  it('one of version 11 must say its steps', () => {
    const parsed = parseBundle({ ...ITEMS, version: 11 });
    expect(parsed.success).toBe(false);
    expect(!parsed.success && parsed.error.issues[0].path).toEqual(['steps']);
  });

  it('one written as items is read as it always was', () => {
    expect(parseBundle(ITEMS)).toEqual(quizBundleSchema.safeParse(ITEMS));
    expect(parseBundle({ ...ITEMS, version: undefined }).success).toBe(true);
    expect(parseBundle({ ...ITEMS, version: 12 })).toMatchObject({ success: true });
    expect(parseBundle({ ...ITEMS, version: BUNDLE_VERSION + 1 }).success).toBe(false);
    expect(parseBundle(null).success).toBe(false);
  });

  it('the items format skips version 11, the steps’ own', () => {
    expect(quizBundleSchema.safeParse({ ...ITEMS, version: 11 }).success).toBe(false);
  });

  it('the published schema gives the importer’s verdict on steps too', () => {
    const ajv = new Ajv2020({ strict: false, allErrors: true });
    addFormats(ajv);
    const validate = ajv.compile(JSON.parse(readFileSync(join(ROOT, BUNDLE_SCHEMA_FILE), 'utf8')));
    const CASES: [string, unknown][] = [
      ['a quiz written as steps', JSON.parse(JSON.stringify(eleven()))],
      ['one step', manifestOf(choice())],
      ['a type of later', manifestOf(choice({ type: 'acme.hotspot' }))],
      ['no steps', { ...manifestOf(), steps: undefined }],
      ['items under version 11', { ...ITEMS, version: 11 }],
      ['steps under version 12', { ...manifestOf(choice()), version: 12 }],
      ['steps under version 10', { ...manifestOf(choice()), version: 10 }],
      ['a step without a type', manifestOf({ prompt: 'Hi' } as StepBundleItem)],
      [
        'a media path outside media/',
        manifestOf(choice({ elements: [{ kind: 'image', visual: '../x' }] })),
      ],
      ['an element without a kind', manifestOf(choice({ elements: [{} as never] }))],
      ['a blank title', { ...manifestOf(choice()), quiz: { title: ' ' } }],
    ];
    const verdicts = CASES.map(([name, value]) => [name, anyBundleSchema.safeParse(value).success]);
    expect(CASES.map(([name, value]) => [name, validate(value)])).toEqual(verdicts);
    expect(verdicts.map(([, ok]) => ok)).toEqual([
      true,
      true,
      true,
      false,
      false,
      true,
      false,
      false,
      false,
      false,
      false,
    ]);
  });
});
