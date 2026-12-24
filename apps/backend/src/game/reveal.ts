import type { AnswerTally, LiveValue } from '@quiz-dock/contracts';
import type { AnswerRecord, SnapshotQuestion } from './game.types';
import { liveOf } from './live-question';

/** Partie **commune** d'un reveal (identique pour tous) — sans le résultat perso. */
export interface RevealCommon {
  correct: LiveValue[];
  tally: AnswerTally;
  /** Markdown explanation of the answer (#5), omitted when the question has none. */
  answerExplanation?: string;
}

/**
 * Calcule la partie commune du `question:reveal` (contrat §9) : les bonnes valeurs —
 * désormais divulguées (après ANSWERING, anti-triche §7) — et le décompte des réponses.
 * Fonction **pure** : lit le snapshot + les réponses gradées stockées.
 */
export function buildRevealCommon(q: SnapshotQuestion, records: AnswerRecord[]): RevealCommon {
  return {
    correct: liveOf(q).correct,
    tally: tallyOf(q, records),
    ...(q.answerExplanation ? { answerExplanation: q.answerExplanation } : {}),
  };
}

/** The base types whose values name something the question offers: they can be counted. */
const NAMED = new Set(['identifier', 'pair', 'directedPair']);

/** How a question was answered, in people; each value counted when it names a choice. */
export function tallyOf(q: SnapshotQuestion, records: AnswerRecord[]): AnswerTally {
  const { interaction } = liveOf(q);
  const tally: AnswerTally = {
    answered: records.length,
    right: records.filter((r) => r.isCorrect).length,
  };
  if (!NAMED.has(interaction.baseType) || interaction.cardinality === 'ordered') return tally;
  // A choice nobody picked is shown at 0; a pair nobody made is not one of the item's.
  const choices = interaction.baseType === 'identifier' ? interaction.choices : [];
  const counts = new Map<string, number>(choices.map((c) => [c.id, 0]));
  for (const { answer } of records) {
    for (const value of [answer].flat()) {
      if (typeof value !== 'string') continue;
      if (choices.length > 0 && !counts.has(value)) continue;
      counts.set(value, (counts.get(value) ?? 0) + 1);
    }
  }
  return { ...tally, counts: Object.fromEntries(counts) };
}
