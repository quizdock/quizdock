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
  /** Its words, as written; empty for a picture alone. */
  text: string;
  /** Its picture, when its content holds one, and the words for it. */
  picture?: { src: string; alt: string };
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
  /** Its own prompt; empty for an interaction set in the item's text (a text entry). */
  prompt: string;
  /**
   * At most this many choices or associations, QTI's defaults applied (an order: the
   * choices it places); 0: no limit.
   */
  maxChoices: number;
  choices: CandidateChoice[];
  /** The picture it is answered on (a hotspot's); none for an interaction without one. */
  picture?: { src: string; width: number; height: number; alt: string };
  /**
   * What its element says besides, by QTI's own attribute names (a slider's `lower-bound`):
   * what its screens need of the fields it alone has. Absent when there is nothing.
   */
  settings?: Record<string, string>;
}

/**
 * What a participant's screen receives: enough to show the item and answer it, nothing
 * to deduce its key from (no correct response, no mapping, no response processing).
 */
export interface CandidateItem {
  id: string;
  title: string;
  /** The body's text, flattened: where an interaction without a prompt has its question. */
  text: string;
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

/** An element of an item, as its XML says it: QTI's own names, no library's. */
export interface QtiElement {
  name: string;
  attributes: Record<string, string>;
  children: QtiElement[];
  /** Its own text, as written: spaces and line breaks kept, its children's left out. */
  text: string;
}

/** The QTI engine as QuizDock uses it: on the server only. */
export interface QtiRuntime {
  /** Parses and validates a full item. */
  validate(xml: string): { ok: boolean; issues: QtiIssue[] };
  /**
   * A full item as its elements, its key included: for the server, never for a
   * participant. Null when it is not XML; an incomplete item (a draft's) is still read.
   */
  read(xml: string): QtiElement | null;
  /** The candidate-safe view of an item: what the start of a step may send. */
  candidateView(xml: string): { ok: boolean; issues: QtiIssue[]; item?: CandidateItem };
  /** The correct responses of a full item, by response identifier: the server's alone until a reveal. */
  correctResponses(xml: string): Record<string, QtiResponseValue>;
  /** Grades responses, by response identifier, against a full item. */
  score(xml: string, responses: Record<string, QtiResponseValue>): QtiScore;
}
