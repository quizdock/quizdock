import { normalizeAnswer } from '@quiz-dock/contracts';

/**
 * QuizDock's QTI extensions (SPECIFICATIONS-ANSWER-MODEL §6): what QTI's operators do not
 * say, written as `qti-custom-operator`s under QuizDock's classes. Another engine ignores
 * them (the operator gives NULL there); QuizDock's runtime evaluates them with these.
 */
export const QUIZDOCK_OPERATORS = {
  /** A text, or each of a list's, as QuizDock compares it: no accents, no case, single spaces, trimmed. */
  normalize: 'quizdock.normalize',
  /** A normalised text within a typo or two of one of the texts given (`lenient`). */
  nearMember: 'quizdock.nearMember',
} as const;

/** Levenshtein distance, for the `lenient` text scoring: a typo is not a wrong answer. */
export function editDistance(a: string, b: string): number {
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
}

/**
 * Whether an answer is an accepted one within a typo. The tolerance follows the accepted
 * answer's length: none up to 3 characters (there a typo is another answer: "8" for "7",
 * "13" for "12"), 1 edit up to 5, 2 beyond.
 */
export function lenientMatch(normalizedAnswer: string, accepted: string): boolean {
  const tolerance = accepted.length <= 3 ? 0 : accepted.length <= 5 ? 1 : 2;
  // The distance is at least the gap in length: no need to compute it then.
  if (Math.abs(normalizedAnswer.length - accepted.length) > tolerance) return false;
  return editDistance(normalizedAnswer, accepted) <= tolerance;
}

/**
 * A text normalised for good: once is not always enough ("İ" lowercases to an "i" and a
 * combining dot, which only a second pass drops), and a text may come normalised already.
 */
const normalized = (text: string) => normalizeAnswer(normalizeAnswer(text));

/**
 * `quizdock.normalize(value)`: a text normalised, or each of a list's, those left with
 * nothing dropped (QTI reads an empty text as no value); NULL for anything else.
 */
export function normalizeOperator(values: readonly unknown[]): string | string[] | null {
  const [value] = values;
  if (typeof value === 'string') return normalized(value);
  if (!Array.isArray(value)) return null;
  return value.flatMap((t) => (typeof t === 'string' ? normalized(t) || [] : []));
}

/** `quizdock.nearMember(text, texts)`: whether the text is one of them within a typo (`lenientMatch`). */
export function nearMemberOperator(values: readonly unknown[]): boolean | null {
  const [text, texts] = values;
  if (typeof text !== 'string' || !Array.isArray(texts)) return null;
  return texts.some((t) => typeof t === 'string' && lenientMatch(text, t));
}
