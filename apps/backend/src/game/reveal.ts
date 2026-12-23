import { type AnswerTally, capabilitiesOf, type LiveValue } from '@quiz-dock/contracts';
import type { AnswerRecord, SnapshotQuestion } from './game.types';
import { liveOf } from './live-question';

/** Partie **commune** d'un reveal (identique pour tous) — sans le résultat perso. */
export interface RevealCommon {
  correct: LiveValue[];
  tally: AnswerTally;
  correctOptionIds?: string[];
  correctValue?: number | string | string[];
  /** Markdown explanation of the answer (#5), omitted when the question has none. */
  answerExplanation?: string;
  distribution: Record<string, number>;
}

/**
 * Calcule la partie commune du `question:reveal` (contrat §9) : bonne(s) réponse(s)
 * — désormais divulguées (après ANSWERING, anti-triche §7) — et la **répartition**
 * des réponses. Fonction **pure** : lit le snapshot + les réponses gradées stockées.
 *
 * - QCM/V-F/sondage : répartition par id d'option (toutes initialisées à 0).
 * - Ordre/texte/numérique : répartition correct/incorrect (les options libres ne se
 *   comptent pas par valeur).
 */
export function buildRevealCommon(q: SnapshotQuestion, records: AnswerRecord[]): RevealCommon {
  const common: RevealCommon = {
    correct: liveOf(q).correct,
    tally: tallyOf(q, records),
    distribution: {},
  };
  if (q.answerExplanation) common.answerExplanation = q.answerExplanation;

  // Bonne(s) réponse(s) selon le mode de réponse ; un sondage n'en a pas.
  const caps = capabilitiesOf(q.type, { multiSelect: q.multiSelect });
  if (caps.graded && caps.answerMode === 'pick') {
    common.correctOptionIds = q.options.filter((o) => o.isCorrect).map((o) => o.id);
  } else if (caps.graded && caps.answerMode === 'order') {
    common.correctValue = [...q.options]
      .sort((a, b) => (a.correctOrderIndex ?? 0) - (b.correctOrderIndex ?? 0))
      .map((o) => o.id);
  } else if (caps.graded && caps.inputType === 'number') {
    if (q.numericValue !== null) common.correctValue = q.numericValue;
  } else if (caps.graded && caps.inputType === 'text') {
    common.correctValue = q.acceptedAnswersNormalized;
  }

  // Répartition : par option choisie quand on choisit, sinon juste ou faux.
  if (caps.answerMode === 'pick') {
    for (const o of q.options) common.distribution[o.id] = 0;
    for (const r of records) {
      const picks = Array.isArray(r.answer) ? r.answer : [r.answer];
      for (const p of picks) {
        if (typeof p === 'string' && p in common.distribution) common.distribution[p] += 1;
      }
    }
  } else {
    const correct = records.filter((r) => r.isCorrect).length;
    common.distribution = { correct, incorrect: records.length - correct };
  }

  return common;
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
