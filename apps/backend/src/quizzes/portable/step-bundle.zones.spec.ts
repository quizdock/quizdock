import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import Ajv2020 from 'ajv/dist/2020';
import addFormats from 'ajv-formats';
import { Prisma, type Quiz } from '@prisma/client';
import { layoutBlocks } from '@quiz-dock/contracts';
import { slideStepCreate } from '../../slides/slide-data';
import { slideContentSchema } from '../../slides/dto/slide-content.schema';
import { splitSteps, type StepRow } from '../../steps/step-rows';
import { questionStep, slideStep } from '../../steps/testing/step-fixtures';
import { templateSteps } from '../../store/store-preview';
import { BUNDLE_SCHEMA_FILE } from './bundle-json-schema';
import { BundleContentError, collectMediaIds, fromBundle } from './quiz-bundle';
import { beyondItems, bundleOf, parseBundle, toStepBundle } from './step-bundle';
import type { StepZones } from '@quiz-dock/contracts';
import { type StepBundleItem, stepBundleSchema } from './step-bundle.schema';

const ROOT = join(__dirname, '..', '..', '..', '..', '..');
const PICTURE = '01ARZ3NDEKTSV4RRFFQ69G5FA7';
const FILES: Record<string, string> = { 'media/inline.webp': PICTURE };
const idFor = (path: string) => FILES[path];
const pathFor = (id: string) => Object.keys(FILES).find((path) => FILES[path] === id) ?? id;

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

/** A version 11 manifest of these steps. */
const manifestOf = (...steps: StepBundleItem[]) => ({
  format: 'quizdock/quiz',
  version: 11,
  quiz: { title: 'Capitals', language: 'en' },
  steps,
});
const read = (manifest: unknown) => {
  const parsed = parseBundle(JSON.parse(JSON.stringify(manifest)));
  if (!parsed.success) throw new Error(JSON.stringify(parsed.error.issues[0]));
  return fromBundle(parsed.data, idFor);
};
/** What refuses a manifest: the step's place and the fields at fault. */
const refusal = (manifest: unknown) => {
  try {
    read(manifest);
  } catch (err) {
    if (err instanceof BundleContentError) return [err.item, ...err.issues.map((i) => i.field)];
    throw err;
  }
  return null;
};
/** A slide as an import stores it. */
const storedSlide = (content: unknown, orderIndex = 0): StepRow => {
  // No media in these slides: the fixture's own (empty) elements stand.
  const { elements, ...columns } = slideStepCreate(slideContentSchema.parse(content), orderIndex);
  expect(elements.createMany.data).toEqual([]);
  // As the database gives it back: a null column is a null.
  const read = Object.fromEntries(
    Object.entries(columns).map(([column, value]) => [
      column,
      value === Prisma.JsonNull || value === Prisma.DbNull ? null : value,
    ]),
  );
  return { ...slideStep({ id: `s${orderIndex}`, orderIndex }), ...read } as unknown as StepRow;
};
const exported = (...rows: StepRow[]) =>
  bundleOf({ ...quizRow, ...splitSteps(rows), steps: rows }, pathFor);

const ZONES = { title: 'Paris', text: `The city ![x](/api/v1/media/${PICTURE})` };
const TITLE = { type: 'slide', layout: 'title', zones: { title: 'Paris' } };
/** A zone no layout has. */
const FOOTER = { type: 'slide', layout: 'title', zones: { footer: 'x' } } as StepBundleItem;

describe('a slide’s layout and zones in a bundle (version 11)', () => {
  const row = storedSlide({ layout: 'titleText', zones: ZONES });

  it('writes its layout and its zones, in place of the blocks they make', () => {
    const bundle = exported(row);
    expect(bundle.version).toBe(11);
    const [step] = (bundle as ReturnType<typeof toStepBundle>).steps;
    expect(step).toMatchObject({
      type: 'slide',
      layout: 'titleText',
      zones: { title: 'Paris', text: 'The city ![x](media/inline.webp)' },
    });
    expect(step).not.toHaveProperty('blocks');
    // Its inline picture is one of the quiz's files.
    expect([...collectMediaIds({ ...quizRow, ...splitSteps([row]), steps: [row] })]).toContain(
      PICTURE,
    );
  });

  it('is valid against the published schema', () => {
    const ajv = new Ajv2020({ strict: false });
    addFormats(ajv);
    const validate = ajv.compile(JSON.parse(readFileSync(join(ROOT, BUNDLE_SCHEMA_FILE), 'utf8')));
    expect(validate(JSON.parse(JSON.stringify(exported(row))))).toBe(true);
    const twoColumns = { columns: [{ title: 'Left', text: 'One' }, { text: 'Two' }] };
    expect(validate(manifestOf({ type: 'slide', layout: 'twoColumns', zones: twoColumns }))).toBe(
      true,
    );
    expect(validate(manifestOf(FOOTER))).toBe(false);
  });

  it('comes back as the slide it was: its layout, its zones, its files', () => {
    const imported = read(exported(row));
    expect(imported.slides).toHaveLength(1);
    const [{ content, layout }] = imported.slides;
    expect(content).toMatchObject({ layout: 'titleText', zones: ZONES, blocks: [] });
    // Its layout is its content's: nothing kept beside.
    expect(layout).toBeUndefined();
    const again = storedSlide(content);
    expect(again).toMatchObject({ layout: 'titleText', zones: ZONES, blocks: row.blocks });
    expect(exported(again)).toEqual(exported(row));
  });

  it('every Markdown zone carries its inline pictures: text, source, a column’s text', () => {
    const seen = `Seen ![x](/api/v1/media/${PICTURE})`;
    const file = 'Seen ![x](media/inline.webp)';
    const quote = storedSlide({ layout: 'quote', zones: { text: seen, source: seen } }, 0);
    const columns = storedSlide(
      { layout: 'twoColumns', zones: { columns: [{ title: 'Left' }, { text: seen }] } },
      1,
    );
    const bundle = exported(quote, columns) as ReturnType<typeof toStepBundle>;
    expect(bundle.steps.map((s) => s.zones)).toEqual([
      { text: file, source: file },
      { columns: [{ title: 'Left' }, { text: file }] },
    ]);
    expect(read(bundle).slides.map((s) => s.content.zones)).toEqual([
      { text: seen, source: seen },
      { columns: [{ title: 'Left' }, { text: seen }] },
    ]);
  });

  it('every layout that arranges content travels with what it holds', () => {
    const all: [string, StepZones][] = [
      ['title', { title: 'A' }],
      ['section', { title: 'A', subtitle: 'B' }],
      ['quote', { text: 'A', source: 'B' }],
      ['mediaText', { columns: [{}, { title: 'A', text: 'B' }] }],
      ['threeColumns', { columns: [{ title: 'A' }, { text: 'B' }, { title: 'C', text: 'D' }] }],
      ['mediaAlone', {}],
    ];
    const rows = all.map(([layout, zones], i) => storedSlide({ layout, zones }, i));
    const back = read(exported(...rows)).slides.map((s) => s.content);
    expect(back.map((c) => [c.layout, c.zones])).toEqual(all);
    back.forEach((content, i) => {
      expect(storedSlide(content, i).blocks).toEqual(layoutBlocks(all[i][0], all[i][1]));
    });
  });

  it('a layout alone, nothing written in yet, is a slide laid out by it', () => {
    const [{ content }] = read(manifestOf({ type: 'slide', layout: 'titleText' })).slides;
    expect(content).toMatchObject({ layout: 'titleText', zones: {} });
  });

  it('with blocks of its own, its layout is only kept beside them', () => {
    const blocks = [{ type: 'text', id: 't', md: 'Hello' }];
    const [slide] = read(manifestOf({ type: 'slide', layout: 'title', blocks })).slides;
    expect(slide.layout).toBe('title');
    expect(slide.content.blocks).toEqual(blocks);
    expect(slide.content.layout ?? null).toBeNull();
    // And so does one under a name that arranges nothing.
    const [other] = read(manifestOf({ type: 'slide', layout: 'mediaRight' })).slides;
    expect(other.layout).toBe('mediaRight');
    expect(other.content.layout ?? null).toBeNull();
  });

  it('a slide whose blocks are no longer its layout’s is written with its blocks', () => {
    const edited = { ...row, blocks: [{ type: 'text', id: 'b', md: 'Edited' }] } as StepRow;
    const [step] = (exported(edited) as ReturnType<typeof toStepBundle>).steps;
    expect(step.blocks).toEqual([{ type: 'text', id: 'b', md: 'Edited' }]);
    expect(step).not.toHaveProperty('zones');
    const [slide] = read(exported(edited)).slides;
    expect(slide.content.blocks).toEqual([{ type: 'text', id: 'b', md: 'Edited' }]);
    expect(slide.content.layout ?? null).toBeNull();
  });

  it('refuses zones that do not hold together, by their step and their field', () => {
    const question = toStepBundle({ ...quizRow, steps: [questionStep()] }, pathFor).steps[0];
    const REFUSED: [StepBundleItem, string][] = [
      [{ type: 'slide', zones: { title: 'A' } }, 'zones'],
      [{ type: 'slide', layout: 'acme.hero', zones: { title: 'A' } }, 'layout'],
      [{ type: 'slide', layout: 'mediaLeft', zones: { title: 'A' } }, 'layout'],
      [{ ...TITLE, blocks: [{ type: 'text', id: 't', md: 'Hello' }] }, 'blocks'],
      [{ ...question, zones: { title: 'A' } }, 'zones'],
    ];
    for (const [step, field] of REFUSED) {
      expect(beyondItems(step)).toBe(field);
      expect(stepBundleSchema.safeParse(manifestOf(TITLE, step)).success).toBe(true);
      expect(refusal(manifestOf(TITLE, step))).toEqual([1, field]);
    }
    // A zone its layout has no place for: the slide's own rule.
    expect(beyondItems({ type: 'slide', layout: 'title', zones: { text: 'More' } })).toBeNull();
    expect(
      refusal(manifestOf(TITLE, { type: 'slide', layout: 'title', zones: { text: 'More' } })),
    ).toEqual([1, 'zones']);
    // A zone of no layout at all: the manifest's shape.
    expect(parseBundle(JSON.parse(JSON.stringify(manifestOf(FOOTER)))).success).toBe(false);
  });

  it('a quiz without a layout is still written as its questions and slides', () => {
    const plain = storedSlide({ blocks: [{ type: 'text', id: 't', md: 'Hello' }] });
    expect(exported(plain).version).toBeLessThanOrEqual(10);
  });

  it('the store previews it as its copy would be', () => {
    const preview = templateSteps(JSON.parse(JSON.stringify(exported(row))), 'tpl', () => null);
    expect(preview.invalid).toBeNull();
    expect(preview.slides[0]).toMatchObject({ layout: 'titleText', zones: { title: 'Paris' } });
    expect(preview.slides[0].blocks.map((b) => b.type)).toEqual(['heading', 'text']);
  });
});
