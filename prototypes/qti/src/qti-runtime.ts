/**
 * The QTI runtime adapter's interface (SPECIFICATIONS-ANSWER-MODEL §2): QuizDock's own
 * types, no library's. The domain and the screens see only these; the library sits
 * behind an implementation of `QtiRuntime`.
 */

/** A response's value, as QuizDock passes it: a scalar, a list, or nothing. */
export type QdValue = string | number | boolean | (string | number | boolean)[] | null;

export interface QdIssue {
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
  /** A hotspot's area on the interaction's picture. */
  area?: { shape: string; coords: number[] };
}

export interface CandidateInteraction {
  /** The QTI interaction, by its information-model name (`choice`, `order`, `match`, `hotspot`…). */
  kind: string;
  responseId: string;
  cardinality: string;
  baseType: string;
  prompt: string;
  /** At most this many choices or associations; 0: no limit. */
  maxChoices: number;
  choices: CandidateChoice[];
  picture?: { src: string; width: number; height: number; alt: string };
}

/** What a participant's screen receives: enough to show and answer, nothing to deduce the key. */
export interface CandidateItem {
  id: string;
  title: string;
  interactions: CandidateInteraction[];
}

export interface QdScore {
  /** False when the answer does not fit the item: refused, never graded 0 in silence. */
  accepted: boolean;
  issues: QdIssue[];
  /** The item's SCORE. */
  score: number;
  /** The SCORE the correct response earns. */
  maxScore: number;
  /** score / maxScore, clamped to 0..1: what QuizDock's points apply to. */
  credit: number;
}

export interface QtiRuntime {
  /** Parses and validates a full item (on import, on every save). */
  validate(xml: string): { ok: boolean; issues: QdIssue[] };
  /** The candidate-safe view: what the start of a step sends. */
  candidateView(xml: string): { ok: boolean; issues: QdIssue[]; item?: CandidateItem };
  /** Grades responses against the full item, on the server. */
  score(xml: string, responses: Record<string, QdValue>): QdScore;
}
