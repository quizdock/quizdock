import {
  buildQtiDeliverySafeXml,
  createItemSession,
  parseQtiXml,
  validateAssessmentItem,
  type QtiDiagnostic,
  type QtiDocument,
  type QtiInteraction,
  type QtiValue,
} from '@longsightgroup/qti3-core';
import type {
  CandidateInteraction,
  CandidateItem,
  QdIssue,
  QdScore,
  QdValue,
  QtiRuntime,
} from './qti-runtime.js';

/** The library's diagnostics, said in QuizDock's shape: no library type crosses the adapter. */
const issues = (ds: readonly QtiDiagnostic[]): QdIssue[] =>
  ds.map((d) => ({
    code: d.code,
    severity: d.severity === 'error' ? 'error' : d.severity === 'warning' ? 'warning' : 'info',
    message: d.message,
  }));

const errors = (is: QdIssue[]) => is.some((i) => i.severity === 'error');

function parse(xml: string): { doc?: QtiDocument; issues: QdIssue[] } {
  const parsed = parseQtiXml(xml);
  const found = issues(parsed.diagnostics);
  if (!parsed.ok || !parsed.document) return { issues: found };
  return { doc: parsed.document, issues: found };
}

const number = (v: QtiValue | undefined): number => (typeof v === 'number' ? v : 0);

function interactionOf(i: QtiInteraction): CandidateInteraction {
  const picture = i.object
    ? {
        src: i.object.data ?? '',
        width: Number(i.object.width ?? 0),
        height: Number(i.object.height ?? 0),
        alt: i.object.text.trim(),
      }
    : undefined;
  return {
    kind: i.type,
    responseId: i.responseIdentifier ?? '',
    cardinality: i.responseCardinality ?? '',
    baseType: i.responseBaseType ?? '',
    prompt: i.prompt ?? '',
    maxChoices: Number(i.attributes['max-choices'] ?? i.attributes['max-associations'] ?? 0),
    choices: i.choices.map((c) => ({
      id: c.identifier,
      text: c.text.trim(),
      ...(c.role === 'matchSource' ? { set: 0 as const } : {}),
      ...(c.role === 'matchTarget' ? { set: 1 as const } : {}),
      ...(c.role === 'hotspot'
        ? {
            area: {
              shape: c.attributes.shape ?? '',
              coords: (c.attributes.coords ?? '').split(',').map(Number),
            },
          }
        : {}),
    })),
    ...(picture ? { picture } : {}),
  };
}

const refusal = (code: string, message: string): QdIssue => ({ code, severity: 'error', message });

/**
 * An answer checked against its declaration and its interaction's constraints, on the
 * server: the library records any value (a player checks in the browser), so QuizDock
 * does it here, once for every interaction, from the QTI attributes.
 */
function responseIssues(doc: QtiDocument, id: string, value: QdValue): QdIssue[] {
  const decl = doc.item.responseDeclarations.find((d) => d.identifier === id);
  if (!decl) return [refusal('response.undeclared', `No response ${id}.`)];
  if (value === null) return [];
  const many = decl.cardinality === 'multiple' || decl.cardinality === 'ordered';
  if (many !== Array.isArray(value)) {
    return [refusal('response.cardinality', `${id} is ${decl.cardinality}.`)];
  }
  const values = Array.isArray(value) ? value : [value];
  if (new Set(values.map(String)).size !== values.length) {
    return [refusal('response.duplicate', `${id} holds a value twice.`)];
  }
  const interaction = doc.item.interactions.find((i) => i.responseIdentifier === id);
  const ids = new Set(interaction?.choices.map((c) => c.identifier) ?? []);
  const role = (choiceId: string) =>
    interaction?.choices.find((c) => c.identifier === choiceId)?.role;
  const found: QdIssue[] = [];
  for (const v of values) {
    if (decl.baseType === 'identifier') {
      if (typeof v !== 'string' || (interaction && !ids.has(v))) {
        found.push(refusal('response.choice', `${String(v)} is not a choice of ${id}.`));
      }
    } else if (decl.baseType === 'pair' || decl.baseType === 'directedPair') {
      const ends = typeof v === 'string' ? v.trim().split(/\s+/) : [];
      const fits =
        ends.length === 2 &&
        ends.every((e) => ids.has(e)) &&
        (decl.baseType === 'pair' ||
          interaction?.type !== 'match' ||
          (role(ends[0]) === 'matchSource' && role(ends[1]) === 'matchTarget'));
      if (!fits) found.push(refusal('response.pair', `${String(v)} is not a pair of ${id}.`));
    } else if (decl.baseType === 'point') {
      if (typeof v !== 'string' || !/^-?\d+\s+-?\d+$/.test(v.trim())) {
        found.push(refusal('response.point', `${String(v)} is not a point.`));
      }
    } else if (decl.baseType === 'float' || decl.baseType === 'integer') {
      if (
        typeof v !== 'number' ||
        !Number.isFinite(v) ||
        (decl.baseType === 'integer' && !Number.isInteger(v))
      ) {
        found.push(refusal('response.number', `${String(v)} is not a ${decl.baseType}.`));
      }
    } else if (decl.baseType === 'string' && typeof v !== 'string') {
      found.push(refusal('response.string', `${String(v)} is not a text.`));
    }
  }
  if (found.length || !interaction) return found;
  const attr = (name: string) => Number(interaction.attributes[name] ?? 0);
  const max = attr(interaction.type === 'match' ? 'max-associations' : 'max-choices');
  const min = attr(interaction.type === 'match' ? 'min-associations' : 'min-choices');
  if (max > 0 && values.length > max)
    found.push(refusal('response.max', `${id} takes at most ${max}.`));
  if (min > 0 && values.length < min)
    found.push(refusal('response.min', `${id} takes at least ${min}.`));
  // An order without bounds puts every choice in place.
  if (interaction.type === 'order' && max === 0 && values.length !== ids.size) {
    found.push(refusal('response.order', `${id} orders all ${ids.size} choices.`));
  }
  // A choice associated more often than its match-max allows.
  if (interaction.type === 'match' || interaction.type === 'associate') {
    const uses = new Map<string, number>();
    for (const v of values)
      for (const e of String(v).trim().split(/\s+/)) uses.set(e, (uses.get(e) ?? 0) + 1);
    for (const c of interaction.choices) {
      const cap = Number(c.attributes['match-max'] ?? 1);
      if (cap > 0 && (uses.get(c.identifier) ?? 0) > cap) {
        found.push(
          refusal('response.matchMax', `${c.identifier} is used more than ${cap} time(s).`),
        );
      }
    }
  }
  return found;
}

export const qflowlearnRuntime: QtiRuntime = {
  validate(xml) {
    const { doc, issues: parseIssues } = parse(xml);
    if (!doc) return { ok: false, issues: parseIssues };
    const all = [...parseIssues, ...issues(validateAssessmentItem(doc).diagnostics)];
    return { ok: !errors(all), issues: all };
  },

  candidateView(xml) {
    // Redacted first, then read: the view is built from the safe XML only, so nothing of
    // the key can reach it, whatever the mapping below does.
    const safe = buildQtiDeliverySafeXml(xml);
    const safeIssues = issues(safe.diagnostics);
    if (!safe.ok || !safe.xml) return { ok: false, issues: safeIssues };
    const { doc, issues: parseIssues } = parse(safe.xml);
    if (!doc) return { ok: false, issues: [...safeIssues, ...parseIssues] };
    const item: CandidateItem = {
      id: doc.item.identifier,
      title: doc.item.title ?? '',
      interactions: doc.item.interactions.map(interactionOf),
    };
    return { ok: true, issues: [...safeIssues, ...parseIssues], item };
  },

  score(xml, responses): QdScore {
    const { doc, issues: parseIssues } = parse(xml);
    if (!doc) return { accepted: false, issues: parseIssues, score: 0, maxScore: 0, credit: 0 };
    const session = createItemSession(doc);
    const refused: QdIssue[] = [];
    for (const [id, value] of Object.entries(responses)) {
      refused.push(...responseIssues(doc, id, value));
      refused.push(...issues(session.respond(id, value as QtiValue)));
    }
    if (errors(refused)) {
      return { accepted: false, issues: refused, score: 0, maxScore: 0, credit: 0 };
    }
    const result = session.score();
    const score = number(result.outcomes.SCORE);
    // The maximum is what the correct response earns: one rule for every template.
    const best = createItemSession(doc);
    for (const [id, value] of Object.entries(best.correctResponses())) best.respond(id, value);
    const maxScore = number(best.score().outcomes.SCORE);
    const credit = maxScore > 0 ? Math.min(1, Math.max(0, score / maxScore)) : 0;
    return {
      accepted: true,
      issues: [...refused, ...issues(result.diagnostics)],
      score,
      maxScore,
      credit,
    };
  },
};
