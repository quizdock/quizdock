import {
  isQuizLicense,
  storeDetailsMissing,
  isSlideArrangement,
  LANGUAGE_RE,
  questionIssues,
  slideIssues,
  UI_LANGUAGES,
} from '@quiz-dock/contracts';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { publicationMaxBytes } from '../portable/quiz-publication.service';
import { slugSchema, tagSchema } from '../portable/quiz-bundle.schema';
import { collectMediaPaths, fromBundle } from '../portable/quiz-bundle';
import { parseBundle } from '../portable/step-bundle';
import { ulid } from 'ulid';
import { textsOf, type Texts } from './localize';
import { loadSamples, samplesIn } from './samples';

const kindOf = (path: string) => (path.endsWith('.mp3') ? 'audio' : 'image');

interface Step {
  type: string;
  layout?: string;
  zones?: Record<string, unknown>;
  background?: { image?: string };
  elements?: { kind: string; visual?: string; audio?: string }[];
}
const stepsOf = (manifest: unknown) => (manifest as { steps: Step[] }).steps;
/** What helps a participant on a question: its hint or its 50:50. */
const AIDS = ['hint', 'fifty'];

describe('the shipped samples', () => {
  const samples = loadSamples();

  it('the originals are in English', () => {
    const originals = samples.filter((s) => !s.translationOf);
    expect(originals.map((s) => [s.key, s.manifest.quiz.language])).toEqual([
      ['discover-brazil', 'en'],
      ['discover-china', 'en'],
      ['discover-czechia', 'en'],
      ['discover-estonia', 'en'],
      ['discover-france', 'en'],
      ['discover-germany', 'en'],
      ['discover-india', 'en'],
      ['discover-italy', 'en'],
      ['discover-japan', 'en'],
      ['discover-poland', 'en'],
      ['discover-portugal', 'en'],
      ['discover-russia', 'en'],
      ['discover-spain', 'en'],
      ['discover-taiwan', 'en'],
      ['discover-turkiye', 'en'],
      ['discover-united-kingdom', 'en'],
      ['solar-system', 'en'],
    ]);
  });

  it('an instance offers the English ones, and those in its own language', () => {
    const keys = (language: string) =>
      samplesIn(language)
        .filter((s) => s.translationOf)
        .map((s) => s.key);
    expect(keys('en')).toEqual([]);
    expect(keys('fr')).toEqual(['solar-system-fr']);
    expect(keys('pt-BR')).toEqual(['solar-system-pt-br']);
    expect(samplesIn('fr').length).toBe(samplesIn('en').length + 1);
  });

  describe.each([...new Set(samples.flatMap((s) => s.translationOf ?? []))])(
    '%s, in every language',
    (key) => {
      const dir = join(__dirname, '../../../samples', key);
      const json = <T>(path: string) => JSON.parse(readFileSync(path, 'utf8')) as T;
      const original = samples.find((s) => s.key === key)!;
      const translations = samples.filter((s) => s.translationOf === key);
      const keysOf = (texts: Texts, at = ''): string[] =>
        Object.entries(texts).flatMap(([k, v]) =>
          typeof v === 'string' ? [at + k] : keysOf(v, `${at}${k}.`),
        );
      /** What no translation touches. */
      const shape = (manifest: unknown) =>
        stepsOf(manifest).map((step) => {
          const { config, options = [] } = step as unknown as {
            config?: unknown;
            options?: Record<string, unknown>[];
          };
          return {
            type: step.type,
            layout: step.layout,
            config,
            elements: (step.elements ?? []).map((e) => [e.kind, e.visual]),
            options: options.map((o) => [o.isCorrect, o.struck, o.correctOrderIndex, o.media]),
          };
        });

      it('is in every language of the interface', () => {
        expect(translations.map((s) => s.manifest.quiz.language).sort()).toEqual(
          UI_LANGUAGES.filter((l) => l !== 'en').sort(),
        );
      });

      it('locales/en.json holds the texts of its quiz.json', () => {
        const names = json<string[]>(join(dir, 'steps.json'));
        expect(json(join(dir, 'locales/en.json'))).toEqual(textsOf(original.manifest, names));
      });

      it.each(translations.map((s) => [s.manifest.quiz.language!, s] as const))(
        '%s: every text, the same quiz, the same files',
        (language, sample) => {
          const texts = json<Texts>(join(dir, `locales/${language}.json`));
          expect(keysOf(texts)).toEqual(keysOf(json<Texts>(join(dir, 'locales/en.json'))));
          expect(shape(sample.manifest)).toEqual(shape(original.manifest));
          expect(sample.files).toBe(original.files);
          // True and false as the application writes them.
          const app = join(
            __dirname,
            `../../../../frontend/src/i18n/locales/${language}/editor.json`,
          );
          if (!existsSync(app)) return;
          const { questionForm } = json<{ questionForm: Record<string, string> }>(app);
          for (const step of stepsOf(sample.manifest).filter((q) => q.type === 'true_false'))
            expect(
              (step as unknown as { options: { text: string }[] }).options.map((o) => o.text),
            ).toEqual([questionForm.trueOption, questionForm.falseOption]);
        },
      );
    },
  );

  it('each has a cover, the picture its first slide opens on', () => {
    for (const { key, manifest } of samples) {
      const { cover } = manifest.quiz as { cover?: string | null };
      expect([key, cover]).toEqual([key, stepsOf(manifest)[0].background?.image]);
      expect(cover).toBeTruthy();
    }
  });

  describe.each(samples.map((s) => [s.key, s] as const))('%s', (_key, sample) => {
    const parsed = parseBundle(sample.manifest);
    const read = parsed.success ? parsed.data : undefined;

    it('passes the checks of the community store, which takes it as it is', () => {
      const quiz = sample.manifest.quiz as typeof sample.manifest.quiz & {
        slug?: string;
        tags?: string[];
        license: string;
        domain: string;
        audience: string;
        difficulty: string;
      };
      // What a store sorts it by, all said.
      expect(storeDetailsMissing(quiz)).toEqual([]);
      expect(quiz.domain).toBe(sample.key.startsWith('discover-') ? 'geography' : 'science');
      // Its slug is its folder's name: its identity in the store, from one release to the next.
      expect(quiz.slug).toBe(sample.key);
      expect(slugSchema.safeParse(quiz.slug).success).toBe(true);
      expect(isQuizLicense(quiz.license)).toBe(true);
      expect(quiz.language).toMatch(LANGUAGE_RE);
      // One broad tag: enough for a release that filters by tags, no pile of them in the store.
      expect(quiz.tags).toEqual([sample.key.startsWith('discover-') ? 'geography' : 'astronomy']);
      for (const tag of quiz.tags ?? []) expect(tagSchema.safeParse(tag).success).toBe(true);
      const dir = join(__dirname, '../../../samples', sample.translationOf ?? sample.key);
      const size = (path: string): number =>
        statSync(path).isDirectory()
          ? readdirSync(path).reduce((n, name) => n + size(join(path, name)), 0)
          : statSync(path).size;
      expect(size(dir)).toBeLessThanOrEqual(publicationMaxBytes());
      for (const [path, meta] of Object.entries(sample.manifest.media ?? {}))
        expect({ path, credit: Boolean(meta.credit?.trim()) }).toEqual({ path, credit: true });
    });

    it('is a bundle the importer takes, every step complete (a ready quiz)', () => {
      expect(parsed.success ? null : parsed.error.issues).toBeNull();
      const bundle = read!;
      // The lowest version it needs: 12 brings the matching question.
      const matches = stepsOf(sample.manifest).some((step) => step.type === 'matching');
      expect(sample.manifest.version).toBe(matches ? 12 : 11);
      const ids = new Map<string, string>();
      const idFor = (path: string) => ids.get(path) ?? ids.set(path, ulid()).get(path)!;
      let imported;
      try {
        imported = fromBundle(bundle, idFor, kindOf);
      } catch (err) {
        throw new Error(JSON.stringify(err), { cause: err });
      }
      for (const q of imported.questions) {
        expect({ prompt: q.prompt, issues: questionIssues(q) }).toEqual({
          prompt: q.prompt,
          issues: [],
        });
      }
      for (const { content } of imported.slides) {
        expect(slideIssues({ ...content, blocks: content.blocks as unknown[] })).toEqual([]);
      }
    });

    it('shows every question type, a picture and a slide with media', () => {
      const types = new Set(
        stepsOf(sample.manifest).flatMap((step) => (step.type === 'slide' ? [] : [step.type])),
      );
      // Matching came later: the samples by country do without it.
      types.delete('matching');
      expect([...types].sort()).toEqual([
        'image_choice',
        'multiple_choice',
        'numeric',
        'ordering',
        'poll',
        'single_choice',
        'text_input',
        'true_false',
      ]);
    });

    it('opens on its title and its welcome over its picture, as every sample does', () => {
      const [first] = stepsOf(sample.manifest);
      expect(first).toMatchObject({
        type: 'slide',
        layout: 'welcome',
        zones: { title: '{title}', text: expect.any(String) },
        background: { image: expect.stringMatching(/^media\//) },
      });
      expect(first.elements ?? []).toEqual([]);
    });

    it('lays every slide out by a layout', () => {
      const slides = stepsOf(sample.manifest).filter((step) => step.type === 'slide');
      expect(slides.filter((step) => !step.layout || !isSlideArrangement(step.layout))).toEqual([]);
    });

    it('helps on a few questions, one aid at most each, a hint by its text alone', () => {
      const questions = stepsOf(sample.manifest).filter((step) => step.type !== 'slide');
      const aids = questions.map((q) => (q.elements ?? []).filter((e) => AIDS.includes(e.kind)));
      expect(aids.filter((a) => a.length > 1)).toEqual([]);
      const helped = aids.filter((a) => a.length === 1).length;
      expect(helped).toBeGreaterThanOrEqual(2);
      expect(helped).toBeLessThanOrEqual(questions.length / 3);
      const hints = aids.flat().filter((e) => e.kind === 'hint');
      expect(hints.filter((h) => h.visual || h.audio)).toEqual([]);
    });

    it('ships exactly the media it uses, each credited, the pictures described', () => {
      const used = collectMediaPaths(read!);
      expect([...used].sort()).toEqual(Object.keys(sample.files).sort());
      for (const path of used) {
        const meta = sample.manifest.media?.[path];
        expect({ path, credit: meta?.credit }).toEqual({
          path,
          credit: expect.stringContaining('Wikimedia Commons'),
        });
        if (kindOf(path) === 'image') expect(meta?.alt).toBeTruthy();
        else
          expect(meta).toMatchObject({ durationMs: expect.any(Number), peaks: expect.any(Array) });
      }
    });
  });
});
