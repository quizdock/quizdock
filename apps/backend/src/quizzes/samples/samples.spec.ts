import {
  isQuizLicense,
  storeDetailsMissing,
  isSlideArrangement,
  LANGUAGE_RE,
  questionIssues,
  slideIssues,
} from '@quiz-dock/contracts';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { publicationMaxBytes } from '../portable/quiz-publication.service';
import { slugSchema, tagSchema } from '../portable/quiz-bundle.schema';
import { collectMediaPaths, fromBundle } from '../portable/quiz-bundle';
import { parseBundle } from '../portable/step-bundle';
import { ulid } from 'ulid';
import { loadSamples } from './samples';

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

  it('all in English', () => {
    expect(samples).not.toHaveLength(0);
    expect(samples.filter((s) => s.manifest.quiz.language !== 'en').map((s) => s.key)).toEqual([]);
  });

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
      expect(quiz.domain).toBe('geography');
      // Its slug is its folder's name: its identity in the store, from one release to the next.
      expect(quiz.slug).toBe(sample.key);
      expect(slugSchema.safeParse(quiz.slug).success).toBe(true);
      expect(isQuizLicense(quiz.license)).toBe(true);
      expect(quiz.language).toMatch(LANGUAGE_RE);
      // One broad tag: enough for a release that filters by tags, no pile of them in the store.
      expect(quiz.tags).toEqual(['geography']);
      for (const tag of quiz.tags ?? []) expect(tagSchema.safeParse(tag).success).toBe(true);
      const dir = join(__dirname, '../../../samples', sample.key);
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
      expect(sample.manifest.version).toBe(11);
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

    it('shows eight question types, a question with a picture and a slide with media', () => {
      const steps = stepsOf(sample.manifest);
      const questions = steps.filter((step) => step.type !== 'slide');
      const types = new Set(questions.map((step) => step.type));
      const pictured = questions.filter((q) => q.elements?.some((e) => e.kind === 'image'));
      expect(pictured).not.toHaveLength(0);
      // Beyond the picture the first slide opens on, laid behind it.
      const slides = steps.filter((step) => step.type === 'slide');
      const withMedia = slides.filter((s) =>
        JSON.stringify({ ...s, background: undefined }).includes('media/'),
      );
      expect(withMedia).not.toHaveLength(0);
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
