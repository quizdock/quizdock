import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import Ajv2020 from 'ajv/dist/2020';
import addFormats from 'ajv-formats';
import { Prisma } from '@prisma/client';
import {
  BundleContentError,
  collectMediaIds,
  collectMediaPaths,
  type ExportableQuiz,
  fromBundle,
  toBundle,
} from './quiz-bundle';
import { BUNDLE_VERSION, quizBundleSchema } from './quiz-bundle.schema';

const IMG = '01ARZ3NDEKTSV4RRFFQ69G5FAV';
const BG = '01ARZ3NDEKTSV4RRFFQ69G5FAW';
const INLINE = '01ARZ3NDEKTSV4RRFFQ69G5FAX';
const BLOCK_IMG = '01ARZ3NDEKTSV4RRFFQ69G5FAY';

/** A quiz using every media slot: cover, question media, background, option, image block, inline Markdown. */
function makeQuiz(): ExportableQuiz {
  const now = new Date();
  return {
    id: 'quiz-1',
    ownerId: 'owner',
    title: 'Géo & co',
    description: `Intro ![map](/api/v1/media/${INLINE})`,
    coverMediaId: IMG,
    status: 'ready',
    language: 'fr',
    questionCount: 2,
    feedbackEnabled: false,
    slug: 'geo-and-co',
    namespace: null,
    revision: 4,
    domain: 'geography',
    tags: ['capitals', 'europe'],
    license: 'CC-BY-4.0',
    createdAt: now,
    updatedAt: now,
    archivedAt: null,
    questions: [
      {
        id: 'q1',
        quizId: 'quiz-1',
        orderIndex: 0,
        type: 'single_choice',
        prompt: 'Capital of France?',
        visualMediaId: IMG,
        audioMediaId: null,
        answerExplanation: `Because. ![why](/api/v1/media/${INLINE})`,
        backgroundMediaId: null,
        backgroundGradient: { angle: 90, colors: ['#000000', '#ffffff'] },
        textTone: 'dark',
        textOutline: true,
        timeLimitS: 30,
        revealDelayS: 8,
        waveformSize: 'S',
        timerAfterMedia: true,
        pointsMode: 'double',
        scoring: 'standard',
        numericValue: null,
        numericTolerance: null,
        createdAt: now,
        updatedAt: now,
        options: [
          {
            id: 'o1',
            questionId: 'q1',
            orderIndex: 0,
            text: 'Paris',
            mediaId: null,
            color: 'red',
            shape: 'triangle',
            isCorrect: true,
            correctOrderIndex: null,
          },
          {
            id: 'o2',
            questionId: 'q1',
            orderIndex: 1,
            text: null,
            mediaId: IMG,
            color: 'blue',
            shape: 'diamond',
            isCorrect: false,
            correctOrderIndex: null,
          },
        ],
        acceptedAnswers: [],
      },
      {
        id: 'q2',
        quizId: 'quiz-1',
        orderIndex: 1,
        type: 'numeric',
        prompt: 'Pi?',
        mediaId: null,
        answerExplanation: null,
        backgroundMediaId: BG,
        backgroundGradient: null,
        textTone: 'light',
        textOutline: false,
        timeLimitS: 20,
        revealDelayS: null,
        pointsMode: 'standard',
        scoring: 'standard',
        numericValue: new Prisma.Decimal('3.14'),
        numericTolerance: new Prisma.Decimal('0.01'),
        createdAt: now,
        updatedAt: now,
        options: [],
        acceptedAnswers: [],
      },
    ],
    slides: [
      {
        id: 's-end',
        quizId: 'quiz-1',
        beforeQuestionId: null,
        orderIndex: 0,
        blocks: [{ type: 'heading', id: 'h', text: 'The end', level: 1 }],
        mediaId: null,
        gradient: { angle: 45, colors: ['#111111', '#222222'] },
        displayDelayS: 0,
        textTone: 'light',
        textOutline: false,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 's-intro',
        quizId: 'quiz-1',
        beforeQuestionId: 'q1',
        orderIndex: 0,
        blocks: [
          { type: 'image', id: 'i', mediaId: BLOCK_IMG, size: 'large', align: 'center' },
          {
            type: 'columns',
            id: 'c',
            columns: [[{ type: 'text', id: 't', md: `See ![x](/api/v1/media/${INLINE})` }], []],
          },
        ],
        mediaId: BG,
        gradient: null,
        displayDelayS: null,
        textTone: 'dark',
        textOutline: true,
        createdAt: now,
        updatedAt: now,
      },
    ],
  } as unknown as ExportableQuiz;
}

const pathFor = (id: string) => `media/${id}.png`;
const idFor = (path: string) => path.slice('media/'.length, -'.png'.length);

describe('quiz bundle', () => {
  it('collects every media id, inline Markdown images included', () => {
    expect([...collectMediaIds(makeQuiz())].sort()).toEqual([IMG, BG, INLINE, BLOCK_IMG].sort());
  });

  it('exports items in sequence order with media as relative paths', () => {
    const src = makeQuiz();
    const bundle = toBundle(src, pathFor);
    expect(quizBundleSchema.safeParse(bundle).success).toBe(true);
    expect(bundle.items.map((i) => i.kind)).toEqual(['slide', 'question', 'question', 'slide']);
    expect(bundle.quiz).toMatchObject({
      title: 'Géo & co',
      cover: pathFor(IMG),
      feedbackEnabled: false,
      slug: 'geo-and-co',
      namespace: null,
      revision: 4,
      updatedAt: src.updatedAt.toISOString(),
      domain: 'geography',
      tags: ['capitals', 'europe'],
      license: 'CC-BY-4.0',
    });
    expect(bundle.quiz.description).toBe(`Intro ![map](${pathFor(INLINE)})`);
    expect(JSON.stringify(bundle)).not.toContain('/api/v1/media/');
    // No internal identity travels: the slug is the only one.
    expect(JSON.stringify(bundle)).not.toMatch(/quiz-1|ownerId/);
    expect([...collectMediaPaths(bundle)].sort()).toEqual(
      [IMG, BG, INLINE, BLOCK_IMG].map(pathFor).sort(),
    );
  });

  it('stamps the lowest version a bundle needs: 3, or 4 once a waveform is hidden', () => {
    const src = makeQuiz();
    const plain = toBundle(src, pathFor);
    expect(plain.version).toBe(3);
    // What makes it true: the published v3 schema, the one a 0.8 instance's importer matches, takes it.
    const v3 = JSON.parse(
      readFileSync(
        join(__dirname, '..', '..', '..', '..', '..', 'schema', 'quiz-bundle.v3.json'),
        'utf8',
      ),
    ) as object;
    const ajv = new Ajv2020({ strict: false, allErrors: true });
    addFormats(ajv);
    const validate = ajv.compile(v3);
    expect(validate(JSON.parse(JSON.stringify(plain)))).toBe(true);
    src.questions[0].waveformSize = 'hidden';
    const bundle = toBundle(src, pathFor);
    expect(bundle.version).toBe(4);
    expect(quizBundleSchema.safeParse(bundle).success).toBe(true);
    // A hidden waveform comes back hidden: the screens draw nothing, the console still does.
    expect(fromBundle(bundle, idFor).questions[0]).toMatchObject({ waveformSize: 'hidden' });
  });

  it('stamps version 5 once a slide carries media, and brings them back (#125)', () => {
    const VID = '01ARZ3NDEKTSV4RRFFQ69G5FB0';
    const SND = '01ARZ3NDEKTSV4RRFFQ69G5FB1';
    const src = makeQuiz();
    Object.assign(src.slides[1], {
      videoMediaId: VID,
      videoLoop: false,
      videoSound: false,
      audioMediaId: SND,
      waveformSize: 'L',
    });
    const kinds: Record<string, 'image' | 'video' | 'audio'> = { [VID]: 'video', [SND]: 'audio' };
    const kindFor = (path: string) => kinds[idFor(path)] ?? 'image';
    const bundle = toBundle(src, pathFor);
    expect(bundle.version).toBe(5);
    expect(quizBundleSchema.safeParse(bundle).success).toBe(true);
    const slide = bundle.items[0];
    if (slide.kind !== 'slide') throw new Error('expected a slide');
    expect(slide).toMatchObject({
      backgroundImage: pathFor(BG),
      video: pathFor(VID),
      videoLoop: false,
      videoSound: false,
      audio: pathFor(SND),
      waveformSize: 'L',
    });
    // Who hears is the room's now (SPECIFICATIONS-MEDIA §11): never written.
    expect(slide).not.toHaveProperty('audioTarget');
    expect([...collectMediaPaths(bundle)]).toEqual(
      expect.arrayContaining([pathFor(VID), pathFor(SND)]),
    );

    const back = fromBundle(bundle, idFor, kindFor).slides[0].content;
    expect(back).toMatchObject({
      mediaId: BG,
      videoMediaId: VID,
      videoLoop: false,
      videoSound: false,
      audioMediaId: SND,
      waveformSize: 'L',
    });

    // One sound at a time: the video's own sound next to the slide's is refused.
    slide.videoSound = true;
    expect(() => fromBundle(bundle, idFor, kindFor)).toThrow(BundleContentError);
    slide.videoSound = false;
    // A video holds a video: a sound in its place is refused.
    expect(() =>
      fromBundle(bundle, idFor, (p) => (idFor(p) === VID ? 'audio' : kindFor(p))),
    ).toThrow(BundleContentError);
  });

  it('stamps version 6 for an image choice, pictures and their alt coming back', () => {
    const CAT = '01ARZ3NDEKTSV4RRFFQ69G5FB2';
    const DOG = '01ARZ3NDEKTSV4RRFFQ69G5FB3';
    const src = makeQuiz();
    Object.assign(src.questions[0], {
      type: 'image_choice',
      visualMediaId: null,
      multiSelect: true,
      scoring: 'partial',
    });
    src.questions[0].options = src.questions[0].options.map((o, i) => ({
      ...o,
      text: null,
      mediaId: [CAT, DOG][i],
      alt: ['A cat', 'Un chien'][i],
      isCorrect: true,
    }));
    const bundle = toBundle(src, pathFor);
    expect(bundle.version).toBe(6);
    expect(quizBundleSchema.safeParse(bundle).success).toBe(true);
    const item = bundle.items.find((it) => it.kind === 'question');
    expect(item).toMatchObject({
      type: 'image_choice',
      multiSelect: true,
      options: [
        { media: pathFor(CAT), alt: 'A cat' },
        { media: pathFor(DOG), alt: 'Un chien' },
      ],
    });

    const back = fromBundle(bundle, idFor).questions[0];
    expect(back).toMatchObject({
      type: 'image_choice',
      multiSelect: true,
      scoring: 'partial',
      options: [
        { mediaId: CAT, alt: 'A cat', isCorrect: true },
        { mediaId: DOG, alt: 'Un chien', isCorrect: true },
      ],
    });
    // An answer's media is a picture: a sound in its place is refused.
    expect(() => fromBundle(bundle, idFor, (p) => (idFor(p) === DOG ? 'audio' : 'image'))).toThrow(
      BundleContentError,
    );
    // A bundle from a newer schema is refused, as an older importer refuses this one.
    expect(quizBundleSchema.safeParse({ ...bundle, version: BUNDLE_VERSION + 1 }).success).toBe(
      false,
    );
    // What makes it true: the published v5 schema, the one a 0.8 / 0.9 importer matches, refuses it.
    const v5 = JSON.parse(
      readFileSync(
        join(__dirname, '..', '..', '..', '..', '..', 'schema', 'quiz-bundle.v5.json'),
        'utf8',
      ),
    ) as object;
    const ajv = new Ajv2020({ strict: false, allErrors: true });
    addFormats(ajv);
    expect(ajv.compile(v5)(JSON.parse(JSON.stringify(bundle)))).toBe(false);
  });

  it('carries a slide’s picture, where it sits and how it is framed, in version 9', () => {
    const src = makeQuiz();
    const IMG = '01ARZ3NDEKTSV4RRFFQ69G5FAX';
    Object.assign(src.slides[0], {
      imageMediaId: IMG,
      mediaPosition: 'left',
      mediaStyle: { fit: 'cover', focus: 'top' },
    });
    const bundle = toBundle(src, pathFor);
    expect(bundle.version).toBe(9);
    const slide = bundle.items.find((it) => it.kind === 'slide' && it.image);
    expect(slide).toMatchObject({
      image: pathFor(IMG),
      mediaPosition: 'left',
      mediaStyle: { fit: 'cover', focus: 'top' },
    });
    const back = fromBundle(bundle, idFor).slides.find((s) => s.content.imageMediaId)?.content;
    expect(back).toMatchObject({
      imageMediaId: IMG,
      mediaPosition: 'left',
      mediaStyle: { fit: 'cover', focus: 'top' },
    });
  });

  it('carries a hint’s picture and a slide’s as files of the bundle, out and back in', () => {
    const src = makeQuiz();
    const HINT_IMG = '01ARZ3NDEKTSV4RRFFQ69G5FAY';
    const SLIDE_IMG = '01ARZ3NDEKTSV4RRFFQ69G5FAZ';
    src.questions[0].hint = { text: '', imageMediaId: HINT_IMG, afterS: 5, penaltyPct: 20 };
    Object.assign(src.slides[0], { imageMediaId: SLIDE_IMG, mediaPosition: 'behind' });
    expect([...collectMediaIds(src)]).toEqual(expect.arrayContaining([HINT_IMG, SLIDE_IMG]));
    const bundle = toBundle(src, pathFor);
    expect([...collectMediaPaths(bundle)]).toEqual(
      expect.arrayContaining([pathFor(HINT_IMG), pathFor(SLIDE_IMG)]),
    );
    expect(fromBundle(bundle, idFor).questions[0].hint).toMatchObject({
      imageMediaId: HINT_IMG,
      afterS: 5,
      penaltyPct: 20,
    });
  });

  it('carries a question’s hint, in version 9', () => {
    const src = makeQuiz();
    const hint = { text: 'Choisie en 1923', afterS: 10, penaltyPct: 25 };
    src.questions[0].hint = hint;
    const bundle = toBundle(src, pathFor);
    expect(bundle.version).toBe(9);
    expect(fromBundle(bundle, idFor).questions[0]).toMatchObject({ hint });
  });

  it('carries a question’s 50:50 and the answers it strikes, in version 10', () => {
    const src = makeQuiz();
    src.questions[0].fifty = { afterS: 12, penaltyPct: 25 };
    Object.assign(src.questions[0].options[1], { struck: true });
    const bundle = toBundle(src, pathFor);
    expect(bundle.version).toBe(10);
    const back = fromBundle(bundle, idFor).questions[0];
    expect(back.fifty).toEqual({ afterS: 12, penaltyPct: 25 });
    expect(back.options.map((o) => o.struck)).toEqual([false, true]);
  });

  it('carries how a picture is framed and revealed, in version 9', () => {
    const src = makeQuiz();
    const style = { ratio: '3:4', fit: 'cover' as const, focus: 'top' as const, revealS: 10 };
    src.questions[0].mediaStyle = style;
    const bundle = toBundle(src, pathFor);
    expect(bundle.version).toBe(9);
    expect(fromBundle(bundle, idFor).questions[0]).toMatchObject({ mediaStyle: style });
  });

  it('says a corner beside the styles, which an older reader takes as they were', () => {
    const src = makeQuiz();
    src.questions[0].mediaStyle = { fit: 'cover', focus: 'top right' };
    src.questions[0].backgroundStyle = { mode: 'cover', blur: 4, focus: 'bottom left' };
    // Its crop alone: no style for the older fields to give way to.
    Object.assign(src.slides[0], {
      mediaId: '01ARZ3NDEKTSV4RRFFQ69G5FAV',
      gradient: null,
      backgroundStyle: { focus: 'left' },
    });
    const bundle = toBundle(src, pathFor);
    expect(bundle.version).toBe(9);
    const question = bundle.items.find((it) => it.kind === 'question');
    expect(question).toMatchObject({
      mediaStyle: { fit: 'cover', focus: 'top' },
      mediaFocus: 'top right',
      backgroundFocus: 'bottom left',
    });
    expect(question?.background).not.toHaveProperty('focus');
    const slide = bundle.items.find((it) => it.kind === 'slide' && it.backgroundFocus);
    expect(slide?.background).toBeUndefined();
    expect(slide).toMatchObject({ backgroundFocus: 'left', backgroundImage: expect.any(String) });

    const parsed = quizBundleSchema.parse(JSON.parse(JSON.stringify(bundle)));
    const back = fromBundle(parsed, idFor);
    expect(back.questions[0]).toMatchObject({
      mediaStyle: { fit: 'cover', focus: 'top right' },
      backgroundStyle: { mode: 'cover', blur: 4, focus: 'bottom left' },
    });
    expect(back.slides.map((s) => s.content.backgroundStyle)).toContainEqual({ focus: 'left' });
  });

  it.each(['behind', 'alone'] as const)(
    'stamps version 9 once a picture sits %s, and brings the place back',
    (position) => {
      const src = makeQuiz();
      src.questions[0].mediaPosition = position;
      const bundle = toBundle(src, pathFor);
      expect(bundle.version).toBe(9);
      expect(fromBundle(bundle, idFor).questions[0]).toMatchObject({ mediaPosition: position });
    },
  );

  it('stamps version 7 once a picture sits above or beside its text, and brings the place back', () => {
    const src = makeQuiz();
    expect(toBundle(src, pathFor).items.some((it) => 'mediaPosition' in it)).toBe(false);
    src.questions[0].mediaPosition = 'left';
    const bundle = toBundle(src, pathFor);
    expect(bundle.version).toBe(7);
    expect(fromBundle(bundle, idFor).questions[0]).toMatchObject({ mediaPosition: 'left' });
    // Absent, the picture is under the text, as before version 7.
    const older = {
      ...bundle,
      items: bundle.items.map((it) => {
        if (it.kind !== 'question') return it;
        const rest = { ...it };
        delete rest.mediaPosition;
        return rest;
      }),
    } as typeof bundle;
    expect(fromBundle(older, idFor).questions[0]).toMatchObject({ mediaPosition: 'bottom' });
  });

  it('round-trips through import with the API content rules applied', () => {
    const src = makeQuiz();
    const imported = fromBundle(toBundle(src, pathFor), idFor);
    expect(imported).toMatchObject({
      title: 'Géo & co',
      language: 'fr',
      feedbackEnabled: false,
      coverMediaId: IMG,
      slug: 'geo-and-co',
      namespace: null,
      revision: 4,
      domain: 'geography',
      tags: ['capitals', 'europe'],
      license: 'CC-BY-4.0',
    });
    expect(imported.description).toBe(src.description);
    expect(imported.questions).toHaveLength(2);
    const [q1, q2] = imported.questions;
    expect(q1).toMatchObject({
      type: 'single_choice',
      media: { visual: { kind: 'image', assetId: IMG }, audio: null },
      answerExplanation: src.questions[0].answerExplanation,
      backgroundGradient: { angle: 90, colors: ['#000000', '#ffffff'] },
      textTone: 'dark',
      textOutline: true,
      timeLimitS: 30,
      revealDelayS: 8,
      waveformSize: 'S',
      timerAfterMedia: true,
      pointsMode: 'double',
    });
    expect(q1.options.map((o) => [o.text, o.mediaId, o.isCorrect])).toEqual([
      ['Paris', undefined, true],
      [undefined, IMG, false],
    ]);
    expect(q2).toMatchObject({
      type: 'numeric',
      numericValue: 3.14,
      numericTolerance: 0.01,
      backgroundMediaId: BG,
      waveformSize: 'M', // absent from the bundle: the default
      timerAfterMedia: false,
    });
    expect(imported.slides.map((s) => [s.beforeQuestion, s.orderIndex])).toEqual([
      [0, 0],
      [null, 0],
    ]);
    const intro = imported.slides[0].content;
    expect(intro).toMatchObject({
      mediaId: BG,
      textTone: 'dark',
      textOutline: true,
      displayDelayS: undefined,
    });
    expect(JSON.stringify(intro.blocks)).toContain(`"mediaId":"${BLOCK_IMG}"`);
    expect(JSON.stringify(intro.blocks)).toContain(`/api/v1/media/${INLINE}`);
    expect(imported.slides[1].content.displayDelayS).toBe(0);
  });

  it('rejects an item breaking the per-type rules, naming it', () => {
    const bundle = toBundle(makeQuiz(), pathFor);
    // A numeric question with options is invalid for the API too.
    const numeric = bundle.items[2];
    if (numeric.kind !== 'question') throw new Error('expected a question');
    numeric.options = [{ color: 'red', shape: 'circle', text: 'x' }];
    expect(() => fromBundle(bundle, idFor)).toThrow(BundleContentError);
    try {
      fromBundle(bundle, idFor);
    } catch (err) {
      expect((err as BundleContentError).item).toBe(2);
      expect((err as BundleContentError).issues[0].field).toBe('options');
    }
  });

  it('reads, and ignores, the sound settings the room took over (SPECIFICATIONS-MEDIA §11)', () => {
    const bundle = toBundle(makeQuiz(), pathFor);
    expect(bundle.quiz).not.toHaveProperty('audioTarget');
    expect(bundle.quiz).not.toHaveProperty('loudnessTargetLufs');
    const old = {
      ...bundle,
      quiz: { ...bundle.quiz, loudnessTargetLufs: -23, audioTarget: 'everyone' },
      items: bundle.items.map((it) => ({ ...it, audioTarget: 'projection' })),
    };
    const parsed = quizBundleSchema.safeParse(old);
    expect(parsed.success).toBe(true);
    const imported = fromBundle(parsed.data!, idFor);
    expect(imported).not.toHaveProperty('audioTarget');
    expect(imported).not.toHaveProperty('loudnessTargetLufs');
    expect(imported.questions[0]).not.toHaveProperty('audioTarget');
  });

  it('defaults the Store fields of a bundle that predates them (version 0)', () => {
    const bundle: Record<string, unknown> = { ...toBundle(makeQuiz(), pathFor) };
    const old: Record<string, unknown> = { ...(bundle.quiz as object) };
    delete bundle.version;
    for (const k of ['slug', 'namespace', 'revision', 'updatedAt', 'domain', 'tags', 'license']) {
      delete old[k];
    }
    const rest = { ...bundle, quiz: old };
    const parsed = quizBundleSchema.safeParse(rest);
    expect(parsed.success).toBe(true);
    const imported = fromBundle(parsed.data!, idFor);
    expect(imported).toMatchObject({
      slug: 'geo-co', // derived from the title
      namespace: null,
      revision: 0,
      domain: null,
      tags: [],
      license: null,
    });
    // But never a bundle from a schema newer than this build.
    expect(quizBundleSchema.safeParse({ ...rest, version: BUNDLE_VERSION + 1 }).success).toBe(
      false,
    );
  });

  it('the category, the audience and the difficulty travel without a new version; an unknown value is never a refusal', () => {
    const plain = toBundle(makeQuiz(), pathFor);
    const told = toBundle({ ...makeQuiz(), audience: 'adults', difficulty: 'hard' }, pathFor);
    expect(told.version).toBe(plain.version);
    // Not said, not written: the same manifest as before the fields existed.
    expect(plain.quiz).not.toHaveProperty('audience');
    const read = (quiz: Record<string, unknown>) => {
      const parsed = quizBundleSchema.parse({
        ...told,
        quiz: { ...told.quiz, ...quiz },
        items: [],
      });
      const { domain, audience, difficulty } = fromBundle(
        parsed,
        () => 'x',
        () => 'image',
      );
      return { domain, audience, difficulty };
    };
    expect(read({})).toEqual({ domain: 'geography', audience: 'adults', difficulty: 'hard' });
    expect(read({ domain: 'harbours', audience: 'sailors', difficulty: 'impossible' })).toEqual({
      domain: 'harbours',
      audience: null,
      difficulty: null,
    });
    // How they could be added: a reader drops the quiz fields it does not know.
    expect(
      quizBundleSchema.parse({ ...plain, quiz: { ...plain.quiz, mood: 'sunny' } }).quiz,
    ).not.toHaveProperty('mood');
  });
});
