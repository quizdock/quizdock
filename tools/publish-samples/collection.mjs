// Writes every sample in every language as a store collection's quizzes/ folder. The
// translations are built by the backend's own function, whose types Node takes away.
// Run in a container (see run.sh): collection.mjs <samples-dir> <quizzes-dir>
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { localize, localizedKey } from '../../apps/backend/src/quizzes/samples/localize.ts';

const [src, out] = process.argv.slice(2);
const json = (path) => JSON.parse(readFileSync(path, 'utf8'));
const quizzes = new Map();
for (const key of readdirSync(src).sort()) {
  const folder = join(src, key);
  if (!existsSync(join(folder, 'quiz.json'))) continue;
  const manifest = readFileSync(join(folder, 'quiz.json'), 'utf8');
  quizzes.set(key, { folder, manifest });
  const locales = join(folder, 'locales');
  for (const file of existsSync(locales) ? readdirSync(locales).sort() : []) {
    const language = file.replace(/\.json$/, '');
    if (language === file || language === 'en') continue;
    const quiz = localize(
      key,
      JSON.parse(manifest),
      json(join(folder, 'steps.json')),
      language,
      json(join(locales, file)),
    );
    quizzes.set(localizedKey(key, language), {
      folder,
      manifest: `${JSON.stringify(quiz, null, 2)}\n`,
    });
  }
}
mkdirSync(out, { recursive: true });
for (const name of readdirSync(out)) {
  const key = /^(.+)\.quizdock$/.exec(name)?.[1];
  // A sample removed here is removed from the collection.
  if (key) rmSync(join(out, name), { recursive: true, force: true });
}
for (const [key, { folder, manifest }] of quizzes) {
  const dest = join(out, `${key}.quizdock`);
  mkdirSync(dest);
  writeFileSync(join(dest, 'quiz.json'), manifest);
  if (existsSync(join(folder, 'media')))
    cpSync(join(folder, 'media'), join(dest, 'media'), { recursive: true });
}
console.log(`${quizzes.size} samples written to quizzes/`);
