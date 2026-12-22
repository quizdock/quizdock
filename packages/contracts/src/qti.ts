/**
 * The QTI runtime adapter's border (SPECIFICATIONS-ANSWER-MODEL §2): QuizDock's own
 * types, no library's. The game and the screens see only these; a QTI 3 engine sits
 * behind an implementation of `QtiRuntime`, on the server, and can be replaced without
 * touching them.
 */

/** A response's value at the border: a scalar, a list (a set or a sequence), or nothing. */
export type QtiResponseValue = string | number | boolean | (string | number | boolean)[] | null;

/** What the engine says of an item or a response, in QuizDock's words. */
export interface QtiIssue {
  code: string;
  severity: 'error' | 'warning' | 'info';
  message: string;
}

/** A choice as a participant's screen sees it: never whether it is right. */
export interface CandidateChoice {
  id: string;
  text: string;
  /** A match's side: 0 the sources, 1 the targets. */
  set?: 0 | 1;
  /** A hotspot's area on its interaction's picture, in the picture's coordinates. */
  area?: { shape: string; coords: number[] };
}

/** An interaction as a participant's screen sees it. */
export interface CandidateInteraction {
  /** The QTI interaction by its information-model name: `choice`, `order`, `match`, `hotspot`… */
  kind: string;
  responseId: string;
  /** The response declaration's cardinality and base type, as QTI says them. */
  cardinality: string;
  baseType: string;
  prompt: string;
  /** At most this many choices or associations; 0: no limit. */
  maxChoices: number;
  choices: CandidateChoice[];
  picture?: { src: string; width: number; height: number; alt: string };
}

/**
 * What a participant's screen receives: enough to show the item and answer it, nothing
 * to deduce its key from (no correct response, no mapping, no response processing).
 */
export interface CandidateItem {
  id: string;
  title: string;
  interactions: CandidateInteraction[];
}

/** A response graded against a full item. */
export interface QtiScore {
  /** False when the response does not fit the item: refused, never graded. */
  accepted: boolean;
  issues: QtiIssue[];
  /** The item's `SCORE` outcome. */
  score: number;
  /** The `SCORE` the item's correct response earns. */
  maxScore: number;
  /** `score / maxScore`, clamped to 0..1: the share of its points a step gives. */
  credit: number;
}

/** The QTI engine as QuizDock uses it: on the server only. */
export interface QtiRuntime {
  /** Parses and validates a full item. */
  validate(xml: string): { ok: boolean; issues: QtiIssue[] };
  /** The candidate-safe view of an item: what the start of a step may send. */
  candidateView(xml: string): { ok: boolean; issues: QtiIssue[]; item?: CandidateItem };
  /** Grades responses, by response identifier, against a full item. */
  score(xml: string, responses: Record<string, QtiResponseValue>): QtiScore;
}
