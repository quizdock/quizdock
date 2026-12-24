import {
  buildQtiDeliverySafeXml,
  createItemSession,
  maximumAllowedResponses,
  parseQtiPackageXmlTree,
  parseQtiXml,
  validateQtiResponseVariables,
  type QtiContentNode,
  type QtiCustomOperatorRegistry,
  type QtiDiagnostic,
  type QtiDocument,
  type QtiInteraction,
  type QtiPackageXmlNode,
  type QtiValue,
} from '@longsightgroup/qti3-core';
import type {
  CandidateInteraction,
  CandidateItem,
  QtiElement,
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
const NUMERIC = new Set(['float', 'integer']);

const refusal = (code: string, message: string): QtiIssue => ({ code, severity: 'error', message });

/**
 * QuizDock's own checks on top of QTI's, on what its screens never send:
 * - a choice picked twice: a QTI `multiple` container may repeat a value, and
 *   `map_response` counts it once;
 * - a number given as a text: QTI reads "0.8" as a float, the response processing then
 *   fails on it. At this border a number is a number.
 */
function ownIssues(doc: QtiDocument, responses: Record<string, QtiResponseValue>): QtiIssue[] {
  return doc.item.responseDeclarations.flatMap((d) => {
    const value = responses[d.identifier];
    if (value === null || value === undefined) return [];
    const values = Array.isArray(value) ? value : [value];
    if (NUMERIC.has(d.baseType ?? '') && values.some((v) => typeof v !== 'number')) {
      return [refusal('response.baseType', `${d.identifier} takes numbers, not texts.`)];
    }
    if (CHOSEN.has(d.baseType ?? '') && new Set(values.map(String)).size !== values.length) {
      return [refusal('response.repeated', `${d.identifier} gives the same value twice.`)];
    }
    return [];
  });
}

/** Interactions answered on a picture of their own: the others have none. */
const GRAPHIC = new Set([
  'hotspot',
  'selectPoint',
  'graphicOrder',
  'graphicAssociate',
  'graphicGapMatch',
  'positionObject',
]);

const withPicture = <T>(p: T | undefined) => (p ? { picture: p } : {});

/** A choice's picture: the first image of its content. */
function pictureOf(
  content: readonly QtiContentNode[] | undefined,
): { src: string; alt: string } | undefined {
  for (const node of content ?? []) {
    if (node.kind !== 'element') continue;
    if (node.qtiName === 'img' && node.attributes.src) {
      return { src: node.attributes.src, alt: node.attributes.alt ?? '' };
    }
    const inner = pictureOf(node.children);
    if (inner) return inner;
  }
  return undefined;
}

/**
 * A content's words as written. Not the library's `text`: it collapses spaces and line
 * breaks, and gives an empty choice its identifier.
 */
const wordsOf = (content: readonly QtiContentNode[] | undefined): string =>
  (content ?? [])
    .map((n) => (n.kind === 'text' ? n.text : n.kind === 'element' ? wordsOf(n.children) : ''))
    .join('');

/** What the view says in its own words, and the page's attributes, which say nothing of the question. */
const SAID =
  /^(response-identifier|max-choices|max-associations|shuffle|id|class|label|xml:.*|xmlns.*)$/;

function interactionOf(i: QtiInteraction): CandidateInteraction {
  const settings = Object.fromEntries(Object.entries(i.attributes).filter(([k]) => !SAID.test(k)));
  // The picture an interaction is answered on. A choice interaction's `object` is its
  // first choice's image, which is the choice's own.
  const stage =
    i.object && GRAPHIC.has(i.type)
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
    // The limit the engine enforces, QTI's defaults included (one choice when none is written).
    maxChoices: maximumAllowedResponses(i) ?? 0,
    choices: i.choices.map((c) => ({
      id: c.identifier,
      text: wordsOf(c.content),
      ...withPicture(pictureOf(c.content)),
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
    ...withPicture(stage),
    ...(Object.keys(settings).length > 0 ? { settings } : {}),
  };
}

const elementOf = (node: QtiPackageXmlNode): QtiElement => ({
  name: node.localName,
  attributes: node.attributes,
  children: node.children.map(elementOf),
  text: node.text,
});

const refused = (found: QtiIssue[]): QtiScore => ({
  accepted: false,
  issues: found,
  score: 0,
  maxScore: 0,
  credit: 0,
});

export const qflowlearnRuntime: QtiRuntime = {
  validate(xml) {
    // Parsing validates the item too: its diagnostics are the whole verdict.
    const parsed = parse(xml);
    return { ok: !!parsed.doc && !hasError(parsed.issues), issues: parsed.issues };
  },

  read(xml) {
    const { root, errors } = parseQtiPackageXmlTree(xml);
    return root && errors.length === 0 ? elementOf(root) : null;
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
      text: item.bodyText.trim(),
      interactions: item.interactions.map(interactionOf),
    };
    return { ok: true, issues: found, item: view };
  },

  correctResponses(xml) {
    const { doc } = parse(xml);
    return doc
      ? (createItemSession(doc).correctResponses() as Record<string, QtiResponseValue>)
      : {};
  },

  score(xml, responses) {
    const parsed = parse(xml);
    if (!parsed.doc) return refused(parsed.issues);
    const doc = parsed.doc;
    // The response checked against its declaration and its interaction first: a value
    // outside them is refused, never graded.
    const checked = validateQtiResponseVariables({ item: doc.item, responses });
    const found = [...issues(checked.diagnostics), ...ownIssues(doc, responses)];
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
