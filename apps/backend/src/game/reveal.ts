import { capabilitiesOf } from '@quiz-dock/contracts';
import type { AnswerRecord, SnapshotQuestion } from './game.types';

/** Partie **commune** d'un reveal (identique pour tous) — sans le résultat perso. */
export interface RevealCommon {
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
  const common: RevealCommon = { distribution: {} };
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
