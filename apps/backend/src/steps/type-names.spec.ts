import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { interactions, QUESTION_TYPES, stepTypes } from '@quiz-dock/contracts';

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'testing' ? [] : sources(path);
    return /\.ts$/.test(name) && !/\.spec\.ts$/.test(name) ? [path] : [];
  });
}

/**
 * The bundle's files speak the public names by design (STEP-MODEL §3: the names stay in
 * the formats): the version a format needs, the guide's text per type. Nothing else
 * decides on a name.
 */
const FORMAT_FILES = ['quizzes/portable/quiz-bundle.schema.ts', 'quizzes/portable/bundle-guide.ts'];

/**
 * The backend's twin of the screens' guard (frontend `steps/step-caps.test.ts`): what a
 * step does is read from its capabilities, so a type to come works wherever they do
 * (SPECIFICATIONS-STEP-MODEL §2, SPECIFICATIONS-ANSWER-MODEL §2).
 */
describe('no backend code tests a question type’s name', () => {
  const root = resolve(process.cwd(), 'src');
  const types = stepTypes
    .all()
    .filter((d) => d.interaction !== null)
    .map((d) => d.name);
  const names = types.join('|');
  // Compared, switched on, or listed to be searched: a name used to decide.
  const TESTED = new RegExp(
    `(?:[!=]==?\\s*'(?:${names})'|'(?:${names})'\\s*[!=]==?|case\\s+'(?:${names})'\\s*:|\\[\\s*'(?:${names})'\\s*(?:,\\s*'(?:${names})'\\s*)*\\]\\s*\\.includes|QuestionType\\.[A-Z]\\w*\\s*[!=]==?|[!=]==?\\s*QuestionType\\.[A-Z]\\w*|case\\s+QuestionType\\.)`,
  );

  it('knows the types it looks for', () => {
    expect([...types].sort()).toEqual([...QUESTION_TYPES].sort());
    expect(TESTED.test(`if (q.type === 'poll') {`)).toBe(true);
    expect(TESTED.test(`case 'numeric':`)).toBe(true);
    expect(TESTED.test(`q.type === QuestionType.Numeric`)).toBe(true);
    expect(TESTED.test(`case QuestionType.Ordering:`)).toBe(true);
    // A name given, not tested: an imported question's type, a date's format.
    expect(TESTED.test(`type: 'single_choice',`)).toBe(false);
    expect(TESTED.test(`year: 'numeric',`)).toBe(false);
  });

  it('it reads the capabilities instead', () => {
    const found = sources(root)
      .filter((file) => !FORMAT_FILES.includes(relative(root, file)))
      .flatMap((file) =>
        readFileSync(file, 'utf8')
          .split('\n')
          .flatMap((line, i) => (TESTED.test(line) ? [`${relative(root, file)}:${i + 1}`] : [])),
      );
    expect(found).toEqual([]);
  });
});

/**
 * All that a side knows of an interaction is in its own folder, `interactions/`
 * (SPECIFICATIONS-ANSWER-MODEL §8 septies), its own fields' names included: the rest asks its
 * registries, or which fields a question has.
 */
describe('no backend code names an interaction, nor its own fields', () => {
  const contracts = resolve(process.cwd(), '../../packages/contracts/src');
  const root = resolve(process.cwd(), 'src');
  const names = interactions
    .all()
    .map((d) => d.name)
    .join('|');
  const own = interactions
    .all()
    .flatMap((d) => (d.own ?? []).map((f) => f.name))
    .join('|');
  // An interaction's name, whatever it is for; a field read, given or listed, which is not a
  // method called (`text.match(…)`) nor a word of a longer key.
  const NAMED = new RegExp(
    `'(?:${names}|${own})'|\\.(?:${own})\\b(?!\\()|(?<![\\w'-])(?:${own})\\??\\s*:`,
  );

  it('knows the names it looks for', () => {
    expect([names, own]).toEqual(['choice|order|match|textEntry', 'match']);
    for (const line of [
      `if (caps.interaction === 'order') {`,
      `case 'choice':`,
      'o.match?.text',
      'match: o.other,',
    ]) {
      expect(NAMED.test(line)).toBe(true);
    }
    for (const line of [
      `caps.fields.has('isCorrect')`,
      'xml.match(TAG)',
      `'match-max',`,
      'fields: o.fields,',
    ]) {
      expect(NAMED.test(line)).toBe(false);
    }
  });

  it('they are in its folder alone, in the contracts too', () => {
    const found = [root, contracts].flatMap((dir) =>
      sources(dir)
        .filter((file) => !relative(dir, file).startsWith('interactions/'))
        .flatMap((file) =>
          readFileSync(file, 'utf8')
            .split('\n')
            .flatMap((line, i) =>
              NAMED.test(line) ? [`${relative(dir, file)}:${i + 1} ${line.trim()}`] : [],
            ),
        ),
    );
    expect(found).toEqual([]);
  });
});
