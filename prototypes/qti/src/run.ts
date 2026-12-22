import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
// The harness only: proves the safe XML carries no key. The adapter is what QuizDock calls.
import { buildQtiDeliverySafeXml } from '@longsightgroup/qti3-core';
import { qflowlearnRuntime as qti } from './qflowlearn-runtime.js';
import type { QdValue } from './qti-runtime.js';
import { Item } from './render.js';

interface Case {
  file: string;
  kind: string;
  /** Answers and the credit each must earn. */
  graded: { answer: QdValue; credit: number; why: string }[];
  /** Answers that do not fit the item: refused. */
  invalid: { answer: QdValue; why: string }[];
  /** Strings that only the key holds: none may reach the client. */
  secrets: string[];
}

const CASES: Case[] = [
  {
    file: 'choice-multiple.xml',
    kind: 'choice',
    graded: [
      { answer: ['MARS', 'VENUS'], credit: 1, why: 'both right' },
      { answer: ['MARS'], credit: 0.5, why: 'one of two (map_response)' },
      { answer: ['MARS', 'MOON'], credit: 0, why: 'a wrong one cancels a right one' },
      { answer: [], credit: 0, why: 'nothing ticked' },
    ],
    invalid: [
      { answer: ['PLUTO'], why: 'an unknown choice' },
      { answer: 42, why: 'a number for identifiers' },
    ],
    secrets: ['qti-correct-response', 'qti-mapping', 'mapped-value', 'map_response'],
  },
  {
    file: 'order.xml',
    kind: 'order',
    graded: [
      { answer: ['WIN95', 'XP', 'WIN7'], credit: 1, why: 'the right order' },
      { answer: ['XP', 'WIN95', 'WIN7'], credit: 0, why: 'two swapped (match_correct)' },
    ],
    invalid: [
      { answer: ['WIN95', 'WIN95', 'WIN7'], why: 'a choice twice' },
      { answer: 'WIN95', why: 'one value for an ordered response' },
    ],
    secrets: ['qti-correct-response', 'match_correct'],
  },
  {
    file: 'match.xml',
    kind: 'match',
    graded: [
      { answer: ['FR PARIS', 'IT ROME', 'ES MADRID'], credit: 1, why: 'all three' },
      { answer: ['FR PARIS', 'IT MADRID'], credit: 1 / 3, why: 'one of three (map_response)' },
    ],
    invalid: [
      { answer: ['FR'], why: 'half a pair' },
      { answer: ['PARIS FR'], why: 'a pair the wrong way round (directed)' },
    ],
    secrets: ['FR PARIS', 'IT ROME', 'ES MADRID', 'qti-mapping'],
  },
  {
    file: 'hotspot.xml',
    kind: 'hotspot',
    graded: [
      { answer: 'LIGHTHOUSE', credit: 1, why: 'the right area' },
      { answer: 'BOAT', credit: 0, why: 'another area' },
    ],
    invalid: [
      { answer: ['LIGHTHOUSE', 'BOAT'], why: 'two areas for one' },
      { answer: 'SEA', why: 'an unknown area' },
    ],
    secrets: ['qti-correct-response', 'match_correct'],
  },
];

type Verdict = 'yes' | 'NO';
const rows: Record<string, Verdict | string>[] = [];
const notes: string[] = [];
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;

for (const c of CASES) {
  const xml = readFileSync(new URL(`../items/${c.file}`, import.meta.url), 'utf8');
  const row: Record<string, Verdict | string> = { interaction: c.kind };

  // Import and validate.
  const v = qti.validate(xml);
  row.validate = v.ok ? 'yes' : 'NO';
  for (const i of v.issues.filter((i) => i.severity !== 'info'))
    notes.push(`${c.kind} validate: ${i.code} ${i.message}`);

  // Grade in Node, no DOM (this process has none).
  const gradedOk = c.graded.every((g) => {
    const r = qti.score(xml, { RESPONSE: g.answer });
    const ok = r.accepted && near(r.credit, g.credit);
    if (!ok)
      notes.push(
        `${c.kind} grade "${g.why}": expected ${g.credit}, got ${r.credit} (accepted ${r.accepted}, ${r.issues.map((i) => i.code).join(', ')})`,
      );
    return ok;
  });
  row.grade = gradedOk ? 'yes' : 'NO';

  // An invalid attempt is refused.
  const refusedOk = c.invalid.every((g) => {
    const r = qti.score(xml, { RESPONSE: g.answer });
    if (r.accepted) notes.push(`${c.kind} invalid "${g.why}" accepted, credit ${r.credit}`);
    return !r.accepted;
  });
  row.refuse = refusedOk ? 'yes' : 'NO';

  // The candidate view and its React rendering.
  const view = qti.candidateView(xml);
  let html = '';
  if (view.ok && view.item) {
    html = renderToStaticMarkup(createElement(Item, { item: view.item }));
    const drawn = view.item.interactions[0]?.choices.every((ch) =>
      html.includes(`data-id="${ch.id}"`),
    );
    row.render = drawn && !html.includes('data-unsupported') ? 'yes' : 'NO';
  } else {
    row.render = 'NO';
    notes.push(`${c.kind} view: ${view.issues.map((i) => i.message).join('; ')}`);
  }

  // Nothing of the key leaves: not in the view, not in its HTML, not in the safe XML,
  // and the safe XML grades nothing (it holds no correct response).
  const safe = buildQtiDeliverySafeXml(xml);
  const sent = JSON.stringify(view.item ?? {}) + html + (safe.xml ?? '');
  const leaked = c.secrets.filter((s) => sent.includes(s));
  const safeMax = safe.xml ? qti.score(safe.xml, { RESPONSE: c.graded[0].answer }).maxScore : -1;
  if (leaked.length) notes.push(`${c.kind} leaks: ${leaked.join(', ')}`);
  if (safeMax !== 0) notes.push(`${c.kind} safe XML still grades: max ${safeMax}`);
  row['no leak'] = leaked.length === 0 && safeMax === 0 && safe.ok ? 'yes' : 'NO';

  rows.push(row);
}

// A broken item is refused on import: a key outside the choices, a malformed XML.
const base = readFileSync(new URL('../items/hotspot.xml', import.meta.url), 'utf8');
const broken = {
  'a key outside the choices': base.replace(
    '<qti-value>LIGHTHOUSE</qti-value>',
    '<qti-value>SEA</qti-value>',
  ),
  'a malformed XML': base.replace('</qti-item-body>', ''),
  'an undeclared response': base.replace(
    'response-identifier="RESPONSE"',
    'response-identifier="OTHER"',
  ),
};
for (const [why, xml] of Object.entries(broken)) {
  const v = qti.validate(xml);
  notes.push(
    `broken item, ${why}: ${v.ok ? 'ACCEPTED' : 'refused'}${
      v.ok
        ? ''
        : ` (${v.issues
            .filter((i) => i.severity === 'error')
            .map((i) => i.code)
            .join(', ')})`
    }`,
  );
}

// A room's worth of grading: 200 answers, as at a reveal, timed.
const choiceXml = readFileSync(new URL('../items/choice-multiple.xml', import.meta.url), 'utf8');
const t0 = performance.now();
for (let n = 0; n < 200; n++)
  qti.score(choiceXml, { RESPONSE: n % 2 ? ['MARS'] : ['MARS', 'VENUS'] });
notes.push(
  `200 answers graded in ${Math.round(performance.now() - t0)} ms (each parses the item: no cache)`,
);

console.log(
  '\n| interaction | validate | grade (Node) | refuse invalid | render (React) | no key leak |',
);
console.log('|---|---|---|---|---|---|');
for (const r of rows)
  console.log(
    `| ${r.interaction} | ${r.validate} | ${r.grade} | ${r.refuse} | ${r.render} | ${r['no leak']} |`,
  );
if (notes.length) console.log('\nNotes:\n' + notes.map((n) => `- ${n}`).join('\n'));
process.exitCode = rows.every((r) => Object.values(r).every((v) => v !== 'NO')) ? 0 : 1;
