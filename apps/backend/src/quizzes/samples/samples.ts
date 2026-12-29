import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SETTINGS } from '@quiz-dock/contracts';
import { settings } from '../../admin/settings/settings.service';
import { localize, localizedKey, type Texts } from './localize';

/**
 * The sample quizzes ship with the application as bundles (docs/quiz-bundle.md):
 * one folder each under `samples/`, a `quiz.json` next to its `media/`. Their
 * media come from Wikimedia Commons, under licences a CC BY 4.0 quiz can carry,
 * credited in the manifest; `sources.json` says where each came from, and
 * `tools/sample-media` fetches them again.
 *
 * A folder with `locales/` gives one sample per language more (`localize.ts`), on the
 * same media: `solar-system`, then `solar-system-fr`…
 */
export interface SampleBundle {
  /**
   * The folder's name, its language after it but for English: what identifies a sample
   * from one release to the next.
   */
  key: string;
  /** The key of the English sample it is a translation of. */
  translationOf?: string;
  manifest: {
    version?: number;
    quiz: {
      title: string;
      description?: string | null;
      language?: string | null;
      license?: string | null;
      tags?: string[];
      domain?: string | null;
      audience?: string | null;
      difficulty?: string | null;
      revision?: number;
    };
    media?: Record<
      string,
      { alt?: string | null; credit?: string | null } & Record<string, unknown>
    >;
    /** Up to version 10: its questions and slides. */
    items?: { kind: string; type?: string }[];
    /** Version 11: its steps, a slide's type `slide`. */
    steps?: { type: string }[];
  };
  /** The manifest as shipped, byte for byte. */
  manifestText: string;
  /** `media/<name>` → bytes. */
  files: Record<string, Buffer>;
}

/** `SAMPLES_DIR`, else `samples/` in the working directory (the image's `/app`, the dev `apps/backend`). */
export function samplesDir(): string {
  return settings.path(SETTINGS.SAMPLES_DIR);
}

const readJson = <T>(path: string): T => JSON.parse(readFileSync(path, 'utf8')) as T;

let cache: { dir: string; samples: SampleBundle[] } | null = null;

/** Every shipped sample in every language, in folder order; none when the folder is missing. */
export function loadSamples(dir = samplesDir()): SampleBundle[] {
  if (cache?.dir === dir) return cache.samples;
  const samples: SampleBundle[] = [];
  const folders = existsSync(dir) ? readdirSync(dir).sort() : [];
  for (const key of folders) {
    const manifestPath = join(dir, key, 'quiz.json');
    if (!existsSync(manifestPath)) continue;
    const manifestText = readFileSync(manifestPath, 'utf8');
    const files: Record<string, Buffer> = {};
    const mediaDir = join(dir, key, 'media');
    for (const name of existsSync(mediaDir) ? readdirSync(mediaDir).sort() : []) {
      files[`media/${name}`] = readFileSync(join(mediaDir, name));
    }
    const manifest = JSON.parse(manifestText) as SampleBundle['manifest'];
    samples.push({ key, manifest, manifestText, files });
    const localesDir = join(dir, key, 'locales');
    if (!existsSync(localesDir)) continue;
    const names = readJson<string[]>(join(dir, key, 'steps.json'));
    for (const file of readdirSync(localesDir).sort()) {
      const language = file.replace(/\.json$/, '');
      if (language === file || language === 'en') continue;
      const texts = readJson<Texts>(join(localesDir, file));
      const translated = localize(key, manifest, names, language, texts);
      samples.push({
        key: localizedKey(key, language),
        translationOf: key,
        manifest: translated,
        manifestText: `${JSON.stringify(translated, null, 2)}\n`,
        files,
      });
    }
  }
  cache = { dir, samples };
  return samples;
}

/**
 * The samples an instance offers of itself: the English ones, and those in its own
 * language. Every other language is in the community store.
 */
export const samplesIn = (language: string): SampleBundle[] =>
  loadSamples().filter((s) => !s.translationOf || s.manifest.quiz.language === language);

/** How many questions a sample holds. */
export const questionCountOf = ({ manifest }: SampleBundle): number =>
  manifest.steps
    ? manifest.steps.filter((step) => step.type !== 'slide').length
    : (manifest.items ?? []).filter((it) => it.kind === 'question').length;
