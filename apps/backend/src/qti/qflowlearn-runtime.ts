import {
  buildQtiDeliverySafeXml,
  createItemSession,
  parseQtiXml,
  validateAssessmentItem,
  validateQtiResponseVariables,
  type QtiCustomOperatorRegistry,
  type QtiDiagnostic,
  type QtiDocument,
  type QtiInteraction,
  type QtiValue,
} from '@longsightgroup/qti3-core';
import type {
  CandidateInteraction,
  CandidateItem,
  QtiIssue,
  QtiResponseValue,
  QtiRuntime,
  QtiScore,
} from '@quiz-dock/contracts';
import { QUIZDOCK_OPERATORS, nearMemberOperator, normalizeOperator } from './quizdock-operators';

/**
 * The QTI runtime over QFlowLearn's `@longsightgroup/qti3-core` (SPECIFICATIONS-ANSWER-MODEL
 * §2). The only file that imports the library: its types never leave it, so replacing the
 * engine is replacing this file.
 */

const issues = (ds: readonly QtiDiagnostic[]): QtiIssue[] =>
  ds.map((d) => ({ code: d.code, severity: d.severity, message: d.message }));

const hasError = (is: readonly QtiIssue[]) => is.some((i) => i.severity === 'error');

const operators: QtiCustomOperatorRegistry = {
  [QUIZDOCK_OPERATORS.normalize]: ({ values }) => normalizeOperator(values),
  [QUIZDOCK_OPERATORS.nearMember]: ({ values }) => nearMemberOperator(values),
};

/** A parsed item and the score its correct response earns, kept by its XML. */
interface Parsed {
  doc?: QtiDocument;
  issues: QtiIssue[];
  maxScore?: number;
}

/**
 * Parsed items, by their XML: a step's item is graded once per participant, the same
 * text each time. Bounded; the oldest goes first.
 */
const PARSED_MAX = 256;
const parsedByXml = new Map<string, Parsed>();

function parse(xml: string): Parsed {
  const known = parsedByXml.get(xml);
  if (known) {
    parsedByXml.delete(xml);
    parsedByXml.set(xml, known);
    return known;
  }
  const result = parseQtiXml(xml);
  const parsed: Parsed = {
    ...(result.ok && result.document ? { doc: result.document } : {}),
    issues: issues(result.diagnostics),
  };
  parsedByXml.set(xml, parsed);
  if (parsedByXml.size > PARSED_MAX) parsedByXml.delete(parsedByXml.keys().next().value!);
  return parsed;
}

const SCORE = 'SCORE';
const numberOf = (v: QtiValue | undefined): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : 0;

/** The SCORE an item's correct responses earn: one rule for every response processing. */
function maxScoreOf(parsed: Parsed, doc: QtiDocument): number {
  if (parsed.maxScore !== undefined) return parsed.maxScore;
  const best = createItemSession(doc, undefined, { customOperators: operators });
  for (const [id, value] of Object.entries(best.correctResponses())) best.respond(id, value);
  parsed.maxScore = numberOf(best.score().outcomes[SCORE]);
  return parsed.maxScore;
}

/** Base types whose containers name choices: one cannot be given twice. */
const CHOSEN = new Set(['identifier', 'pair', 'directedPair']);

/**
 * QuizDock's own check on top of QTI's: a choice picked twice is refused. A QTI
 * `multiple` container may repeat a value, and `map_response` counts it once; the
 * screens never send one, so a repeat is a client's error.
 */
function repeats(doc: QtiDocument, responses: Record<string, QtiResponseValue>): QtiIssue[] {
  return doc.item.responseDeclarations.flatMap((d) => {
    const value = responses[d.identifier];
    if (!Array.isArray(value) || !CHOSEN.has(d.baseType ?? '')) return [];
    if (new Set(value.map(String)).size === value.length) return [];
    return [
      {
        code: 'response.repeated',
        severity: 'error' as const,
        message: `${d.identifier} gives the same value twice.`,
      },
    ];
  });
}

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

const refused = (found: QtiIssue[]): QtiScore => ({
  accepted: false,
  issues: found,
  score: 0,
  maxScore: 0,
  credit: 0,
});

export const qflowlearnRuntime: QtiRuntime = {
  validate(xml) {
    const parsed = parse(xml);
    if (!parsed.doc) return { ok: false, issues: parsed.issues };
    const all = [...parsed.issues, ...issues(validateAssessmentItem(parsed.doc).diagnostics)];
    return { ok: !hasError(all), issues: all };
  },

  candidateView(xml) {
    // Redacted first, then read: the view is built from the safe XML alone, so nothing
    // of the key can reach it, whatever the reading below does.
    const safe = buildQtiDeliverySafeXml(xml);
    const safeIssues = issues(safe.diagnostics);
    if (!safe.ok || !safe.xml) return { ok: false, issues: safeIssues };
    const result = parseQtiXml(safe.xml);
    const found = [...safeIssues, ...issues(result.diagnostics)];
    if (!result.ok || !result.document) return { ok: false, issues: found };
    const { item } = result.document;
    const view: CandidateItem = {
      id: item.identifier,
      title: item.title ?? '',
      interactions: item.interactions.map(interactionOf),
    };
    return { ok: true, issues: found, item: view };
  },

  score(xml, responses) {
    const parsed = parse(xml);
    if (!parsed.doc) return refused(parsed.issues);
    const doc = parsed.doc;
    // The response checked against its declaration and its interaction first: a value
    // outside them is refused, never graded.
    const checked = validateQtiResponseVariables({ item: doc.item, responses });
    const found = [...issues(checked.diagnostics), ...repeats(doc, responses)];
    if (hasError(found)) return refused(found);
    const session = createItemSession(doc, undefined, { customOperators: operators });
    for (const [id, value] of Object.entries(responses)) {
      found.push(...issues(session.respond(id, value as QtiValue)));
    }
    const result = session.score();
    found.push(...issues(result.diagnostics));
    if (hasError(found)) return refused(found);
    const score = numberOf(result.outcomes[SCORE]);
    const maxScore = maxScoreOf(parsed, doc);
    const credit = maxScore > 0 ? Math.min(1, Math.max(0, score / maxScore)) : 0;
    return { accepted: true, issues: found, score, maxScore, credit };
  },
};
