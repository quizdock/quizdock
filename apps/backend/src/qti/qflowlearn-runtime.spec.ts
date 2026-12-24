import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { QtiResponseValue } from '@quiz-dock/contracts';
import { qflowlearnRuntime as qti } from './qflowlearn-runtime';

/**
 * The runtime on four QTI 3 interactions (SPECIFICATIONS-ANSWER-MODEL §9, lot P's
 * prototype, kept as tests): each item validates, grades in Node, refuses an answer that
 * does not fit it, and gives a candidate view without its key.
 */

const itemXml = (name: string) =>
  readFileSync(join(__dirname, 'testing', 'items', `${name}.xml`), 'utf8');

interface Case {
  name: string;
  kind: string;
  graded: [QtiResponseValue, number, string][];
  refused: [QtiResponseValue, string, string][];
  /** What only the key holds: none may reach a participant's screen. */
  secrets: string[];
}

const CASES: Case[] = [
  {
    name: 'choice-multiple',
    kind: 'choice',
    graded: [
      [['MARS', 'VENUS'], 1, 'both right'],
      [['MARS'], 0.5, 'one of two (map_response)'],
      [['MARS', 'MOON'], 0, 'a wrong one cancels a right one'],
      [[], 0, 'nothing ticked'],
    ],
    refused: [
      [['PLUTO'], 'response.domain', 'an unknown choice'],
      [42, 'response.cardinality', 'a number for identifiers'],
      [['MARS', 'MARS'], 'response.repeated', 'a choice twice'],
    ],
    secrets: ['correct', 'mapping', 'map_response', '-1'],
  },
  {
    name: 'order',
    kind: 'order',
    graded: [
      [['WIN95', 'XP', 'WIN7'], 1, 'the right order'],
      [['XP', 'WIN95', 'WIN7'], 0, 'two swapped (match_correct)'],
    ],
    refused: [
      [['WIN95', 'WIN95', 'WIN7'], 'response.domain', 'a choice twice'],
      [['WIN95', 'XP'], 'response.required', 'not every choice placed'],
      ['WIN95', 'response.cardinality', 'one value for a sequence'],
    ],
    secrets: ['correct', 'match_correct'],
  },
  {
    name: 'match',
    kind: 'match',
    graded: [
      [['FR PARIS', 'IT ROME', 'ES MADRID'], 1, 'all three'],
      [['FR PARIS', 'IT MADRID'], 1 / 3, 'one of three (map_response)'],
    ],
    refused: [
      [['FR'], 'response.baseType', 'half a pair'],
      [['PARIS FR'], 'response.domain', 'a pair the wrong way round'],
      [['FR PARIS', 'FR ROME'], 'response.matchMax', 'a country matched twice'],
    ],
    secrets: ['FR PARIS', 'IT ROME', 'ES MADRID', 'mapping'],
  },
  {
    name: 'hotspot',
    kind: 'hotspot',
    graded: [
      ['LIGHTHOUSE', 1, 'the right area'],
      ['BOAT', 0, 'another area'],
    ],
    refused: [
      [['LIGHTHOUSE', 'BOAT'], 'response.cardinality', 'two areas for one'],
      ['SEA', 'response.domain', 'an unknown area'],
    ],
    secrets: ['correct', 'match_correct'],
  },
];

describe.each(CASES)(
  'the QTI runtime on a $kind interaction',
  ({ name, kind, graded, refused, secrets }) => {
    const xml = itemXml(name);

    it('validates the item', () => {
      expect(qti.validate(xml)).toMatchObject({ ok: true });
    });

    it.each(graded)('grades %j to %d (%s)', (answer, credit) => {
      const r = qti.score(xml, { RESPONSE: answer });
      expect(r.accepted).toBe(true);
      expect(r.credit).toBeCloseTo(credit, 9);
    });

    it.each(refused)('refuses %j with %s (%s)', (answer, code) => {
      const r = qti.score(xml, { RESPONSE: answer });
      expect(r).toMatchObject({ accepted: false, credit: 0 });
      expect(r.issues.map((i) => i.code)).toContain(code);
    });

    it('shows the item without its key', () => {
      const view = qti.candidateView(xml);
      expect(view.ok).toBe(true);
      expect(view.item!.interactions[0].kind).toBe(kind);
      const sent = JSON.stringify(view.item);
      for (const secret of secrets) expect(sent).not.toContain(secret);
    });
  },
);

describe('the QTI runtime’s border', () => {
  it('draws a match’s two sides and a hotspot’s areas for the screens', () => {
    const match = qti.candidateView(itemXml('match')).item!.interactions[0];
    expect(match.choices.filter((c) => c.set === 0).map((c) => c.id)).toEqual(['FR', 'IT', 'ES']);
    expect(match.choices.filter((c) => c.set === 1).map((c) => c.id)).toEqual([
      'ROME',
      'MADRID',
      'PARIS',
    ]);
    const hotspot = qti.candidateView(itemXml('hotspot')).item!.interactions[0];
    expect(hotspot.picture).toMatchObject({ src: 'media/coast.png', width: 400, height: 300 });
    expect(hotspot.choices[0].area).toEqual({ shape: 'circle', coords: [320, 60, 25] });
  });

  it.each([
    [
      'a key outside the choices',
      (x: string) => x.replace('<qti-value>LIGHTHOUSE</qti-value>', '<qti-value>SEA</qti-value>'),
    ],
    ['a malformed XML', (x: string) => x.replace('</qti-item-body>', '')],
    [
      'an undeclared response',
      (x: string) => x.replace('response-identifier="RESPONSE"', 'response-identifier="OTHER"'),
    ],
  ])('refuses a broken item: %s', (_why, broken) => {
    const v = qti.validate(broken(itemXml('hotspot')));
    expect(v.ok).toBe(false);
    expect(v.issues.some((i) => i.severity === 'error')).toBe(true);
  });

  it('grades a malformed item as nothing, refused', () => {
    expect(qti.score('<qti-assessment-item', { RESPONSE: 'A' })).toMatchObject({
      accepted: false,
      credit: 0,
    });
  });

  it('keeps two items apart, the same response graded by each', () => {
    const hotspot = itemXml('hotspot');
    const other = hotspot.replace(
      '<qti-value>LIGHTHOUSE</qti-value>',
      '<qti-value>BOAT</qti-value>',
    );
    expect(qti.score(hotspot, { RESPONSE: 'BOAT' }).credit).toBe(0);
    expect(qti.score(other, { RESPONSE: 'BOAT' }).credit).toBe(1);
    expect(qti.score(hotspot, { RESPONSE: 'BOAT' }).credit).toBe(0);
  });

  it('leaves an operator it does not know to NULL: another engine’s extension grades nothing', () => {
    const xml = itemXml('hotspot').replace(
      /<qti-response-processing[^>]*\/>/,
      `<qti-response-processing><qti-response-condition><qti-response-if>
        <qti-match><qti-custom-operator class="acme.unknown"><qti-variable identifier="RESPONSE"/></qti-custom-operator><qti-correct identifier="RESPONSE"/></qti-match>
        <qti-set-outcome-value identifier="SCORE"><qti-base-value base-type="float">1</qti-base-value></qti-set-outcome-value>
      </qti-response-if></qti-response-condition></qti-response-processing>`,
    );
    // Taken and graded to nothing, the correct response included: not a refusal.
    expect(qti.score(xml, { RESPONSE: 'LIGHTHOUSE' })).toMatchObject({
      accepted: true,
      score: 0,
      maxScore: 0,
      credit: 0,
    });
  });

  it('says the limit the engine enforces: one choice when the item writes none', () => {
    const xml = itemXml('hotspot').replace(' max-choices="1"', '');
    expect(qti.candidateView(xml).item!.interactions[0].maxChoices).toBe(1);
    expect(qti.score(xml, { RESPONSE: 'LIGHTHOUSE' }).credit).toBe(1);
    // An order places its three choices; a match takes what it writes.
    expect(qti.candidateView(itemXml('order')).item!.interactions[0].maxChoices).toBe(3);
    expect(qti.candidateView(itemXml('match')).item!.interactions[0].maxChoices).toBe(3);
  });

  it('reports a warning once, the item still valid', () => {
    const xml = itemXml('hotspot').replace(
      '<qti-item-body>',
      '<qti-item-body><div class="qti-layout-row"><div class="qti-layout-col13">x</div></div>',
    );
    const v = qti.validate(xml);
    expect(v.ok).toBe(true);
    expect(v.issues.map((i) => [i.severity, i.code])).toEqual([
      ['warning', 'item.sharedVocabulary.layoutColumnInvalid'],
    ]);
  });

  it('takes a number as a number: a text for a float is refused before any grading', () => {
    const xml = itemXml('hotspot')
      .replace('base-type="identifier"', 'base-type="float"')
      .replace('<qti-value>LIGHTHOUSE</qti-value>', '<qti-value>0.8</qti-value>')
      .replace(
        /<qti-hotspot-interaction[\s\S]*<\/qti-hotspot-interaction>/,
        '<p><qti-text-entry-interaction response-identifier="RESPONSE"/></p>',
      );
    expect(qti.validate(xml).ok).toBe(true);
    expect(qti.score(xml, { RESPONSE: 0.8 }).credit).toBe(1);
    const asText = qti.score(xml, { RESPONSE: '0.8' });
    expect(asText).toMatchObject({ accepted: false, credit: 0 });
    expect(asText.issues.map((i) => i.code)).toEqual(['response.baseType']);
  });
});
