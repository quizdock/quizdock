import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { capabilitiesOf, interactions, QUESTION_TYPES, scoringsOf } from '@quiz-dock/contracts';
import { describe, expect, it } from 'vitest';
import editor from '../i18n/locales/en/editor.json';
import live from '../i18n/locales/en/live.json';
import { interactionScreens } from '../interactions/screens';

/** Every source file under a folder: tests and the generated client left out. */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'generated' ? [] : sources(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

/**
 * All that the screens and the editor know of an interaction is in its folder, `interactions/`
 * (SPECIFICATIONS-ANSWER-MODEL §8 septies), its own fields' names included.
 */
describe('no screen names an interaction, nor its own fields', () => {
  const root = resolve(process.cwd(), 'src');
  const names = interactions
    .all()
    .map((d) => d.name)
    .join('|');
  const own = interactions
    .all()
    .flatMap((d) => (d.own ?? []).map((f) => f.name))
    .join('|');
  // An interaction's name, or what its response is made of, compared to one; a field read,
  // given or listed, which is not a method called (`text.match(…)`).
  const NAMED = new RegExp(
    `'(?:${names}|${own})'|\\bbaseType\\s*[!=]==?\\s*'|\\.(?:${own})\\b(?!\\()|(?<![\\w'-])(?:${own})\\??\\s*:`,
  );
  const OTHERS = [
    // What the screens read of any response: its base type is all it asks.
    'game/interaction.ts',
    // A question made up to show a theme.
    'game/theme-preview.tsx',
    // An administration setting may be a `choice` too: another word, not an interaction.
    'routes/admin/setting-editor.tsx',
    'routes/admin/settings-model.ts',
  ];

  it('knows what it looks for', () => {
    expect([names, own]).toEqual(['choice|order|match|textEntry', 'match']);
    for (const line of [
      `if (caps.interaction === 'choice') {`,
      `question.interaction.kind !== 'order'`,
      `{caps.baseType === 'float' && <NumericSection />}`,
      `opt.match || '—'`,
      `match: o.match ?? '',`,
    ]) {
      expect(NAMED.test(line), line).toBe(true);
    }
    for (const line of ['read.ranked', `item.kind === 'question'`, 'path.match(/x/)']) {
      expect(NAMED.test(line), line).toBe(false);
    }
    for (const file of OTHERS) expect(statSync(join(root, file)).isFile(), file).toBe(true);
  });

  it('they are in its folder alone', () => {
    const found = sources(root).flatMap((file) => {
      const where = relative(root, file);
      if (where.startsWith('interactions/') || OTHERS.includes(where)) return [];
      return readFileSync(file, 'utf8')
        .split('\n')
        .flatMap((line, i) => (NAMED.test(line) ? [`${where}:${i + 1} ${line.trim()}`] : []));
    });
    expect(found).toEqual([]);
  });
});

/** What a file loads with it, by its path under `src`: the imports of types alone left out. */
function loads(file: string): string[] {
  const text = readFileSync(file, 'utf8');
  return [...text.matchAll(/(?:^|\n)(?:import|export)\s+(?!type\b)([^;]*?)\s*from\s+'([^']+)'/g)]
    .filter(([, what]) => !/^\{(\s*type\s[^,}]*,?)+\s*\}$/.test(what))
    .flatMap(([, , from]) => {
      const base = from.startsWith('@/')
        ? join(resolve(process.cwd(), 'src'), from.slice(2))
        : from.startsWith('.')
          ? resolve(dirname(file), from)
          : null;
      const found = base && ['', '.ts', '.tsx'].map((ext) => base + ext).find(isFile);
      return found ? [found] : [];
    });
}
const isFile = (path: string) => statSync(path, { throwIfNoEntry: false })?.isFile() ?? false;

describe('what the phone loads', () => {
  it('holds no part of the question’s form', () => {
    const root = resolve(process.cwd(), 'src');
    const seen = new Set<string>();
    // The pages a participant and the room load at once: the router's, not its lazy ones.
    const queue = [join(root, 'main.tsx')];
    for (let file = queue.pop(); file; file = queue.pop()) {
      if (seen.has(file)) continue;
      seen.add(file);
      queue.push(...loads(file));
    }
    const loaded = [...seen].map((file) => relative(root, file));
    expect(loaded).toContain('interactions/screens.tsx');
    expect(loaded).toContain('interactions/match/match-answer.tsx');
    expect(loaded.filter((f) => /editor|option-rows|question-form/.test(f))).toEqual([]);
  });
});

describe('every type of question has what the screens say of it', () => {
  it.each([...QUESTION_TYPES])('%s: its texts, its icon and its hue', (type) => {
    expect(editor.questionType[type]).toBeTruthy();
    expect(editor.questionTypeHelp[type]).toBeTruthy();
    expect(live.rules[type]).toBeTruthy();
    expect(live.control.types[type]).toBeTruthy();
    const { interaction } = capabilitiesOf(type);
    const look = interactionScreens(interaction).looks[type];
    expect(look?.icon).toBeTruthy();
    expect(look?.hue).toBeGreaterThanOrEqual(0);
    // A scoring to choose is named and explained.
    const scoring = editor.questionForm as unknown as Record<
      string,
      Record<string, Record<string, string>>
    >;
    for (const name of scoringsOf(type, { multiSelect: true }).flatMap((s) => ['standard', s])) {
      expect(scoring.scoring[type]?.[name], name).toBeTruthy();
      expect(scoring.scoringHelp[type]?.[name], name).toBeTruthy();
    }
  });

  it('no two of them share a colour', () => {
    const hues = QUESTION_TYPES.map(
      (type) => interactionScreens(capabilitiesOf(type).interaction).looks[type]?.hue,
    );
    expect(new Set(hues).size).toBe(QUESTION_TYPES.length);
  });
});
