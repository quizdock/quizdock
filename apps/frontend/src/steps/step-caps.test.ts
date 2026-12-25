import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { OPTION_TYPES, QUESTION_TYPES, stepTypes } from '@quiz-dock/contracts';
import { describe, expect, it } from 'vitest';
import { fixedOptionsOf } from '../interactions/editor';
import { capsOf, severalRightIsSet } from './step-caps';

describe('what a step offers, read by the screens and the editor (SPECIFICATIONS-STEP-MODEL §3)', () => {
  const CASES = QUESTION_TYPES.flatMap((type) =>
    [false, true].map((multiSelect) => [type, multiSelect] as const),
  );

  it.each(CASES)('%s (several right: %s) offers what its name used to say', (type, multiSelect) => {
    const caps = capsOf({ type, multiSelect });
    const typed = type === 'numeric' || type === 'text_input';
    const others: Record<string, string> = { ordering: 'order', matching: 'match' };
    expect(caps.interaction).toBe(typed ? 'textEntry' : (others[type] ?? 'choice'));
    const base: Record<string, string> = {
      numeric: 'float',
      text_input: 'string',
      matching: 'directedPair',
    };
    expect(caps.baseType).toBe(base[type] ?? 'identifier');
    const fields: Record<string, string[]> = {
      numeric: ['numeric'],
      text_input: ['acceptedAnswers'],
      ordering: ['options', 'correctOrderIndex'],
      matching: ['options'],
      poll: ['options'],
    };
    expect([...caps.fields]).toEqual(fields[type] ?? ['options', 'isCorrect']);
    expect(caps.own.map((f) => f.name)).toEqual(type === 'matching' ? ['match'] : []);
    expect(!caps.graded).toBe(type === 'poll');
    expect(caps.mediaOptions).toBe(type === 'image_choice');
    expect(caps.fixedOptions !== null).toBe(type === 'true_false');
    expect(caps.options).toBe((OPTION_TYPES as readonly string[]).includes(type));
    expect(caps.severalRight).toBe(
      type === 'multiple_choice' || (type === 'image_choice' && multiSelect),
    );
    expect(severalRightIsSet(type)).toBe(type === 'image_choice');
  });

  it('reads a step as it comes: its setting absent or null is off', () => {
    expect(capsOf({ type: 'image_choice' }).severalRight).toBe(false);
    expect(capsOf({ type: 'image_choice', multiSelect: null }).severalRight).toBe(false);
  });

  it('a type it does not know offers nothing, and breaks nothing', () => {
    expect(capsOf({ type: 'acme.hotspot' })).toMatchObject({
      interaction: null,
      baseType: null,
      graded: false,
      options: false,
      mediaOptions: false,
      severalRight: false,
    });
    expect(severalRightIsSet('acme.hotspot')).toBe(false);
    expect(fixedOptionsOf('acme.hotspot')).toBeNull();
  });

  it('a fixed list starts as its type writes it: true ticked, then false', () => {
    expect(fixedOptionsOf('true_false')).toEqual([
      { label: 'questionForm.trueOption', correct: true },
      { label: 'questionForm.falseOption' },
    ]);
    for (const type of QUESTION_TYPES) {
      const fixed = capsOf({ type }).fixedOptions;
      // As many as the type fixes; none where the author writes the list.
      expect(fixedOptionsOf(type)?.length ?? null).toBe(fixed);
    }
  });
});

/** Every source file under a folder: tests and the generated client left out. */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'generated' ? [] : sources(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

/**
 * The types players answer. A slide is told from a question by the two shapes the API
 * still gives them (`kind`), which is not a type's name tested.
 */
describe('no screen tests a question type’s name (SPECIFICATIONS-STEP-MODEL §2)', () => {
  const root = resolve(process.cwd(), 'src');
  const types = stepTypes
    .all()
    .filter((d) => d.interaction !== null)
    .map((d) => d.name);
  const names = types.join('|');
  // Compared, switched on, or listed to be searched: a name used to decide.
  const TESTED = new RegExp(
    `(?:[!=]==?\\s*'(?:${names})'|'(?:${names})'\\s*[!=]==?|case\\s+'(?:${names})'\\s*:|\\[\\s*'(?:${names})'\\s*(?:,\\s*'(?:${names})'\\s*)*\\]\\s*\\.includes)`,
  );

  it('knows the types it looks for', () => {
    expect([...types].sort()).toEqual([...QUESTION_TYPES].sort());
    expect(TESTED.test(`if (q.type === 'poll') {`)).toBe(true);
    expect(TESTED.test(`q.type !== 'ordering' && x`)).toBe(true);
    expect(TESTED.test(`case 'numeric':`)).toBe(true);
    expect(TESTED.test(`['single_choice', 'true_false'].includes(type)`)).toBe(true);
    // A name given, not tested: a new question's type, a date's format.
    expect(TESTED.test(`type: 'single_choice',`)).toBe(false);
    expect(TESTED.test(`year: 'numeric',`)).toBe(false);
  });

  it('they read its capabilities instead', () => {
    const found = sources(root).flatMap((file) =>
      readFileSync(file, 'utf8')
        .split('\n')
        .flatMap((line, i) => (TESTED.test(line) ? [`${relative(root, file)}:${i + 1}`] : [])),
    );
    expect(found).toEqual([]);
  });
});
