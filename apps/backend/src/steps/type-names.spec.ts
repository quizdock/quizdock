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
 * An interaction is said once, where its questions are written as items and read back
 * (SPECIFICATIONS-ANSWER-MODEL §8 quater); the rest asks which fields it has a use for.
 */
describe('no backend code tests an interaction’s name', () => {
  const contracts = resolve(process.cwd(), '../../packages/contracts/src');
  const root = resolve(process.cwd(), 'src');
  const names = interactions
    .all()
    .map((d) => d.name)
    .join('|');
  const TESTED = new RegExp(`(?:[!=]==?\\s*'(?:${names})'|case\\s+'(?:${names})'\\s*:)`);

  it('knows the interactions it looks for', () => {
    expect(names).toBe('choice|order|match|textEntry');
    expect(TESTED.test(`if (caps.interaction === 'order') {`)).toBe(true);
    expect(TESTED.test(`case 'choice':`)).toBe(true);
    expect(TESTED.test(`caps.fields.has('isCorrect')`)).toBe(false);
  });

  it('it asks its fields or its registries instead, the contracts too', () => {
    const found = [root, contracts].flatMap((dir) =>
      sources(dir).flatMap((file) =>
        readFileSync(file, 'utf8')
          .split('\n')
          .flatMap((line, i) => (TESTED.test(line) ? [`${relative(dir, file)}:${i + 1}`] : [])),
      ),
    );
    expect(found).toEqual([]);
  });
});

/**
 * A field an interaction alone has is declared with it and carried by name in `fields`
 * (SPECIFICATIONS-ANSWER-MODEL §8 sexies): where the interaction is said knows the name,
 * nothing on the way does.
 */
describe('no backend code names an interaction’s own field', () => {
  const root = resolve(process.cwd(), 'src');
  const names = interactions
    .all()
    .flatMap((d) => (d.own ?? []).map((f) => f.name))
    .join('|');
  // Read, given or listed; not a method called (`text.match(…)`), nor a word of a longer key.
  const NAMED = new RegExp(
    `\\.(?:${names})\\b(?!\\()|(?<![\\w'-])(?:${names})\\??\\s*:|'(?:${names})'`,
  );
  /** Where an interaction is said, and the format's guide, which speaks to authors. */
  const SAID = ['qti/item-import.ts', 'qti/preset-item.ts', 'quizzes/portable/bundle-guide.ts'];

  it('knows the names it looks for', () => {
    expect(names).toBe('match');
    for (const line of ['o.match?.text', 'match: o.other,', `fields.has('match')`]) {
      expect(NAMED.test(line)).toBe(true);
    }
    for (const line of ['xml.match(TAG)', `'match-max',`, 'fields: o.fields,']) {
      expect(NAMED.test(line)).toBe(false);
    }
  });

  it('it carries them by what is declared', () => {
    const found = sources(root)
      .filter((file) => !SAID.includes(relative(root, file)))
      .flatMap((file) =>
        readFileSync(file, 'utf8')
          .split('\n')
          .flatMap((line, i) => (NAMED.test(line) ? [`${relative(root, file)}:${i + 1}`] : [])),
      );
    expect(found).toEqual([]);
  });
});
