import type { LiveChoice, LiveInteraction, LiveValue } from '@quiz-dock/contracts';
import { mediaUrl } from '../media/media.config';
import { choiceId } from '../qti/preset-item';
import { itemMediaId, questionItem } from '../qti/question-item';
import { qtiRuntime } from '../qti/qti-runtime';
import type { SnapshotQuestion } from './game.types';

/**
 * A question as a game plays it (SPECIFICATIONS-ANSWER-MODEL §8 ter): how it is answered
 * and what is right, read from its item and never from its type, so that an interaction
 * the engine has never heard of plays like the others.
 */
export interface LiveQuestion {
  interaction: LiveInteraction;
  correct: LiveValue[];
}

/** The snapshots from before these fields, read once per question. */
const derived = new WeakMap<SnapshotQuestion, LiveQuestion>();

/** How a question is answered and its right values: frozen with it, or read from its item. */
export function liveOf(q: SnapshotQuestion): LiveQuestion {
  if (q.interaction && q.correct) return { interaction: q.interaction, correct: q.correct };
  const known = derived.get(q);
  if (known) return known;
  const live = readLive(q);
  derived.set(q, live);
  return live;
}

/** Whether a question has a right answer: one without (a poll) scores nothing. */
export const isGraded = (q: SnapshotQuestion): boolean => liveOf(q).interaction.graded;

/** A question frozen with what its game needs of its item. */
export const withLive = (q: SnapshotQuestion): SnapshotQuestion => ({ ...q, ...readLive(q) });

/** An item's picture as the devices load it: an asset by its address, any other as written. */
const pictureUrl = (src: string) => {
  const id = itemMediaId(src);
  return id ? mediaUrl(id) : src;
};

function readLive(q: SnapshotQuestion): LiveQuestion {
  const item = q.item ?? questionItem(q);
  const seen = item ? qtiRuntime.candidateView(item).item?.interactions[0] : undefined;
  if (!item || !seen) return { interaction: UNREADABLE, correct: [] };
  // A game's options go by the item's names; those of an older snapshot, by their own.
  const optionByName = new Map(q.options.map((o) => [choiceId(o.id), o]));
  const nameOf = (name: string) => optionByName.get(name)?.id ?? name;
  const choices = seen.choices.map(({ picture, ...choice }): LiveChoice => {
    const option = optionByName.get(choice.id);
    return {
      ...choice,
      id: nameOf(choice.id),
      ...(picture ? { picture: { ...picture, src: pictureUrl(picture.src) } } : {}),
      ...(option ? { color: option.color, shape: option.shape } : {}),
    };
  });
  const key = qtiRuntime.correctResponses(item)[seen.responseId] ?? [];
  const values = [key].flat().map((v) => (typeof v === 'boolean' ? String(v) : v));
  // A text's key is one of the accepted ones: all of them are right, as the server compares them.
  const accepted = seen.baseType === 'string' ? q.acceptedAnswersNormalized.filter(Boolean) : [];
  const correct =
    accepted.length > 0 ? accepted : values.map((v) => (typeof v === 'string' ? nameOf(v) : v));
  const { kind, responseId, cardinality, baseType, maxChoices, picture, settings } = seen;
  return {
    interaction: {
      kind,
      responseId,
      cardinality,
      baseType,
      maxChoices,
      choices,
      graded: correct.length > 0,
      ...(picture ? { picture: { ...picture, src: pictureUrl(picture.src) } } : {}),
      ...(settings ? { settings } : {}),
    },
    correct,
  };
}

/** An item the engine cannot show: no screen draws it, and the game goes on. */
const UNREADABLE: LiveInteraction = {
  kind: '',
  responseId: '',
  cardinality: '',
  baseType: '',
  maxChoices: 0,
  choices: [],
  graded: false,
};
