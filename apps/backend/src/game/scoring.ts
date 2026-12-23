import { PointsMode, basePointsFor as basePointsOf } from '@quiz-dock/contracts';
import { RESPONSE } from '../qti/preset-item';
import { questionItem, responseOf } from '../qti/question-item';
import { qtiRuntime } from '../qti/qti-runtime';
import type { AnswerValue, ScoreResult, SnapshotQuestion } from './game.types';
import { isGraded } from './live-question';

/**
 * Cœur produit : notation d'une réponse (SPECIFICATIONS §5).
 *
 * **Fonction pure** — aucune dépendance I/O, déterministe pour des entrées données.
 * Protégée par des golden tests (couverture 100 % visée). Toute évolution de la
 * formule doit passer par la mise à jour explicite de ces cas de référence.
 */

/** Points de base résolus depuis le mode : la règle vit dans les contrats (aperçu, écrans). */
export function basePointsFor(mode: PointsMode): number {
  return basePointsOf(mode);
}

/**
 * Exactitude d'une réponse selon le type (§4). **Côté serveur uniquement.**
 * Le sondage (`poll`) n'a pas de bonne réponse → toujours `false` (0 point).
 */
export function gradeAnswer(question: SnapshotQuestion, answer: AnswerValue): boolean {
  return creditFor(question, answer) === 1;
}

/** Longest text answer taken in: far beyond any accepted answer (200), short of abuse. */
export const ANSWER_TEXT_MAX = 1000;
/** Values in one answer, and the length of each (a pair names two choices): far beyond any question's. */
const ANSWER_VALUES_MAX = 64;
const ANSWER_NAME_MAX = 256;

const isAnswerText = (v: unknown, max: number): v is string =>
  typeof v === 'string' && v.length <= max && !v.includes('\u0000');

/**
 * Whether a client's answer has a shape the scoring can take: text, a list of
 * option ids, or a finite number, all bounded. Anything else is refused before
 * it is graded or stored.
 */
export function isAnswerValue(v: unknown): v is AnswerValue {
  if (typeof v === 'number') return Number.isFinite(v);
  if (Array.isArray(v)) {
    return v.length <= ANSWER_VALUES_MAX && v.every((id) => isAnswerText(id, ANSWER_NAME_MAX));
  }
  return isAnswerText(v, ANSWER_TEXT_MAX);
}

/**
 * Share of the credit an answer earns, 0..1 (§4), graded by the QTI engine on the
 * question's item (SPECIFICATIONS-ANSWER-MODEL §5): `standard` is all or nothing,
 * `partial` (several right options, ordering) counts the right elements, `lenient`
 * (text) tolerates typos. Numeric `closest` is graded at reveal, once every answer is
 * known — here it only tells whether the answer is exact (within the tolerance). An
 * answer that does not fit the item, or a step without an answer mode, earns nothing.
 */
export function creditFor(question: SnapshotQuestion, answer: AnswerValue): number {
  return gradeOf(question, answer)?.credit ?? 0;
}

/** An answer graded on the question's item; null when it does not fit it. */
function gradeOf(question: SnapshotQuestion, answer: AnswerValue): { credit: number } | null {
  const item = question.item ?? questionItem(question);
  if (!item) return null;
  const response = question.interaction?.responseId ?? RESPONSE;
  const result = qtiRuntime.score(item, { [response]: responseOf(question, answer) });
  return result.accepted ? { credit: result.credit } : null;
}

/** Numeric `closest`: points are settled at reveal, once every answer is known. */
export function isDeferred(question: SnapshotQuestion): boolean {
  return question.scoring === 'closest' && question.numericValue !== null;
}

/** Share of the base points by proximity rank (1 = closest); exact answers get everything. */
export const CLOSEST_RANK_SHARE = [1, 0.75, 0.5, 0.3] as const;
export const CLOSEST_TAIL_SHARE = 0.1;
/**
 * A lone answer has no one to be ranked against: the same steps, by its error relative to
 * the target (5 % off → 75 %, 10 % → 50 %, 25 % → 30 %), the tail beyond.
 */
export const CLOSEST_ALONE_STEPS = [
  { error: 0.05, share: 0.75 },
  { error: 0.1, share: 0.5 },
  { error: 0.25, share: 0.3 },
] as const;

/**
 * A number as its decimals say it: 0.8 − 0.7 is 0.1, not 0.10000000000000009. Distances
 * and their ratios are compared to round bounds, which binary floats miss by a hair.
 */
const decimal = (n: number) => Number(n.toPrecision(12));

/** A lone answer's share: by its relative error; a target of 0 has none, only the tail. */
function aloneShare(distance: number, target: number): number {
  if (target === 0) return CLOSEST_TAIL_SHARE;
  const error = decimal(distance / Math.abs(target));
  return CLOSEST_ALONE_STEPS.find((s) => error <= s.error)?.share ?? CLOSEST_TAIL_SHARE;
}

export interface ClosestEntry<T> {
  key: T;
  value: number;
  distance: number;
  rank: number;
  exact: boolean;
  points: number;
}

/**
 * Ranks numeric answers from the closest to the farthest and settles their
 * points: exact (within the tolerance) = full base points; otherwise a share
 * by rank (ties share the rank), 10 % beyond the fourth. A lone answer (a solo
 * game, a room where one answered) is graded by its relative error instead: first
 * of one is no rank. No speed bonus — precision is the game. Non-numeric answers
 * are left out (0 point).
 */
export function rankClosest<T>(
  question: SnapshotQuestion,
  answers: { key: T; answer: AnswerValue }[],
): ClosestEntry<T>[] {
  const target = question.numericValue;
  if (target === null) return [];
  const numeric = answers
    .filter(
      (a): a is { key: T; answer: number } =>
        typeof a.answer === 'number' && Number.isFinite(a.answer),
    )
    .map((a) => ({
      key: a.key,
      value: a.answer,
      distance: decimal(Math.abs(a.answer - target)),
    }))
    .sort((a, b) => a.distance - b.distance);
  const out: ClosestEntry<T>[] = [];
  numeric.forEach((a, i) => {
    const rank = i > 0 && numeric[i - 1].distance === a.distance ? out[i - 1].rank : i + 1;
    // Exact is what the question's item says (within its tolerance): one rule with a
    // `standard` numeric, graded by the same engine.
    const exact = creditFor(question, a.value) === 1;
    const share = exact
      ? 1
      : numeric.length === 1
        ? aloneShare(a.distance, target)
        : (CLOSEST_RANK_SHARE[rank - 1] ?? CLOSEST_TAIL_SHARE);
    out.push({
      ...a,
      rank,
      exact,
      points: Math.round(question.basePoints * share),
    });
  });
  return out;
}

/**
 * Part de points liée à la rapidité, pour une bonne réponse (§5).
 * `ratio = clamp(t/T, 0, 1)` → instantané = P_max ; au temps limite = P_max/2.
 */
export function timePoints(basePoints: number, tSeconds: number, timeLimitS: number): number {
  if (timeLimitS <= 0) return basePoints;
  const ratio = Math.min(Math.max(tSeconds / timeLimitS, 0), 1);
  return Math.round(basePoints * (1 - ratio / 2));
}

/** A question's points once the hint took its share (%), for an answer given after it. */
export function withHint(points: number, penaltyPct: number): number {
  if (penaltyPct <= 0) return points;
  return Math.round(points * (1 - Math.min(penaltyPct, 100) / 100));
}

/** Bonus de série : `+ min(streak - 1, 5) * 100`, cap +500 (§5). */
export function streakBonus(newStreak: number): number {
  if (newStreak <= 1) return 0;
  return Math.min(newStreak - 1, 5) * 100;
}

export interface ScoreInput {
  question: SnapshotQuestion;
  answer: AnswerValue;
  /** Temps de réponse serveur en ms (déjà compensé latence, ≥ 0 — §6). */
  tMs: number;
  /** Série de bonnes réponses consécutives AVANT cette question. */
  prevStreak: number;
  /** Réponse hors délai (`receivedAt > endsAt + grace`) → 0 point, série remise à 0 (§6). */
  isLate?: boolean;
  /** Given after the question's hint: this share (%) of its question points goes (SPECIFICATIONS-HINTS). */
  hintPenaltyPct?: number;
  /** Given after the question's 50:50: this share (%) goes too, on top of the hint's. */
  fiftyPenaltyPct?: number;
}

/**
 * What the hint and the 50:50 took of a share of the points: their total, split between
 * them by their penalties (the 50:50 takes the rounding).
 */
function lostTo(
  full: number,
  timed: number,
  share: number,
  hintPct: number,
  fiftyPct: number,
): { hintLost?: number; fiftyLost?: number } {
  const total = Math.round(full * share) - Math.round(timed * share);
  const hintLost = hintPct > 0 ? Math.round((total * hintPct) / (hintPct + fiftyPct)) : 0;
  return {
    ...(hintPct > 0 ? { hintLost } : {}),
    ...(fiftyPct > 0 ? { fiftyLost: total - hintLost } : {}),
  };
}

/**
 * Note une soumission : exactitude + points temps + bonus série (§5/§6).
 *
 * - Question **sans enjeu** (sondage, ou `points_mode=none` → base 0) : 0 point et
 *   série **neutre** (ni montée ni rupture) — « ça ne compte pas » n'influe sur rien.
 * - Sinon, réponse incorrecte OU hors délai : 0 point et série remise à 0.
 */
export function scoreAnswer(input: ScoreInput): ScoreResult {
  const {
    question,
    answer,
    tMs,
    prevStreak,
    isLate = false,
    hintPenaltyPct = 0,
    fiftyPenaltyPct = 0,
  } = input;
  const grade = isLate ? { credit: 0 } : gradeOf(question, answer);
  // A value the question cannot take: not a wrong answer, none at all.
  if (!grade) return { correct: false, points: 0, newStreak: prevStreak, credit: 0, refused: true };
  const { credit } = grade;
  const correct = credit === 1;

  const unscored = !isGraded(question) || question.basePoints === 0;
  if (unscored) {
    return { correct, points: 0, newStreak: prevStreak, credit };
  }
  // Numeric `closest`: settled at reveal (rankClosest); exactness is known already.
  if (isDeferred(question)) {
    return {
      correct,
      points: 0,
      newStreak: prevStreak,
      credit,
      deferred: true,
    };
  }
  if (credit === 0) {
    return { correct: false, points: 0, newStreak: 0, credit };
  }
  // `fixed`: full base points whatever the speed; else the usual time weighting.
  const full =
    question.pointsMode === PointsMode.Fixed
      ? question.basePoints
      : timePoints(question.basePoints, tMs / 1000, question.timeLimitS);
  // The hint and the 50:50 take their shares of the question's points, never of the
  // streak bonus; together, never more than all of them.
  const timed = withHint(full, hintPenaltyPct + fiftyPenaltyPct);
  const lost = (share: number) => lostTo(full, timed, share, hintPenaltyPct, fiftyPenaltyPct);
  if (!correct) {
    // Partial credit: a share of the points; the streak neither grows nor breaks.
    return {
      correct: false,
      points: Math.round(timed * credit),
      newStreak: prevStreak,
      credit,
      ...lost(credit),
    };
  }
  const newStreak = prevStreak + 1;
  return {
    correct: true,
    points: timed + streakBonus(newStreak),
    newStreak,
    credit,
    ...lost(1),
  };
}
