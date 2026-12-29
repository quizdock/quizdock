// Writes a sample's locales/en.json from its quiz.json, for the other languages to translate:
//   docker run --rm -v "$PWD:/app" -w /app node:24 node tools/publish-samples/texts.mjs <sample>
import { readFileSync, writeFileSync } from 'node:fs';
import { textsOf } from '../../apps/backend/src/quizzes/samples/localize.ts';

const folder = new URL(`../../apps/backend/samples/${process.argv[2]}/`, import.meta.url);
const json = (name) => JSON.parse(readFileSync(new URL(name, folder), 'utf8'));
const texts = textsOf(json('quiz.json'), json('steps.json'));
writeFileSync(new URL('locales/en.json', folder), `${JSON.stringify(texts, null, 2)}\n`);
console.log(`${process.argv[2]}/locales/en.json written`);
