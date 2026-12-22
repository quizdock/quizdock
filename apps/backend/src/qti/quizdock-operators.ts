import { normalizeAnswer } from '@quiz-dock/contracts';

/**
 * QuizDock's QTI extensions (SPECIFICATIONS-ANSWER-MODEL §6): what QTI's operators do not
 * say, written as `qti-custom-operator`s under QuizDock's classes. Another engine ignores
 * them (the operator gives NULL there); QuizDock's runtime evaluates them with these.
 */
export const QUIZDOCK_OPERATORS = {
  /** A text as QuizDock compares it: no accents, no case, single spaces, trimmed. */
  normalize: 'quizdock.normalize',
  /** A normalised text within a typo or two of one of the texts given (`lenient`). */
  nearMember: 'quizdock.nearMember',
} as const;

/**
 * Levenshtein distance, for the `lenient` text scoring: a typo is not a wrong
 * answer. Tolerance: 1 edit up to 5 characters, 2 beyond.
 */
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

export function lenientMatch(normalizedAnswer: string, accepted: string): boolean {
  const tolerance = accepted.length <= 5 ? 1 : 2;
  // The distance is at least the gap in length: no need to compute it then.
  if (Math.abs(normalizedAnswer.length - accepted.length) > tolerance) return false;
  return editDistance(normalizedAnswer, accepted) <= tolerance;
}

/** `quizdock.normalize(text)`: the text normalised; NULL for anything but a text. */
export function normalizeOperator(values: readonly unknown[]): string | null {
  const [text] = values;
  return typeof text === 'string' ? normalizeAnswer(text) : null;
}

/** `quizdock.nearMember(text, texts)`: whether the text is within a typo of one of them. */
export function nearMemberOperator(values: readonly unknown[]): boolean | null {
  const [text, texts] = values;
  if (typeof text !== 'string' || !Array.isArray(texts)) return null;
  return texts.some((t) => typeof t === 'string' && lenientMatch(text, t));
}
