import { type FieldValues, textField } from '@quiz-dock/contracts';
import {
  all,
  CHOICE_PREFIX,
  choiceId,
  escapeAttr,
  escapeText,
  type ItemOption,
  type ItemParts,
  type ItemQuestion,
  itemXml,
  MAP_RESPONSE,
  MATCH_CORRECT,
  promptIn,
  promptXml,
  RESPONSE,
  scoringByTemplate,
} from '../../qti/item-xml';
import type { Preset } from '../interaction';

/** The other side of a pair, by its place in its column: its name says nothing of its pair. */
export const matchId = (place: number) => `M_${place + 1}`;

/**
 * The places of a match's second side, by pair: mixed once, when it is written, so that
 * every screen shows the same order. Never each in front of its own, except between two:
 * always crossed would tell the answer.
 */
export function mixedPlaces(count: number, random: () => number = Math.random): number[] {
  const places = Array.from({ length: count }, (_, i) => i);
  do {
    for (let i = count - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      [places[i], places[j]] = [places[j], places[i]];
    }
  } while (count > 2 && places.every((place, i) => place === i));
  return places;
}

/**
 * Two lists whose items go in pairs, one to one: every pair, or (`partial`) one for each
 * right pair, a wrong one earning nothing. The second list is in the order its places say.
 */
function matchItem(q: ItemQuestion): string {
  const pairs = q.options.map((o, i) => ({
    id: o.id,
    text: o.text,
    other: textField(o.fields, 'match'),
    place: o.place ?? i,
  }));
  const associable = (id: string, text: string) =>
    `<qti-simple-associable-choice identifier="${escapeAttr(id)}" match-max="1">${escapeText(text)}</qti-simple-associable-choice>`;
  const set = (choices: string[]) =>
    `<qti-simple-match-set>${choices.join('')}</qti-simple-match-set>`;
  const correct = pairs.map((o) => `${choiceId(o.id)} ${matchId(o.place)}`);
  const partial = q.scoring === 'partial';
  return itemXml(q, {
    cardinality: 'multiple',
    baseType: 'directedPair',
    correct,
    ...(partial ? { mapping: correct.map((pair) => [pair, 1]) } : {}),
    body: `<qti-match-interaction response-identifier="${RESPONSE}" max-associations="${pairs.length}">${promptXml(q)}${set(
      pairs.map((o) => associable(choiceId(o.id), o.text)),
    )}${set(
      [...pairs]
        .sort((a, b) => a.place - b.place)
        .map((o) => associable(matchId(o.place), o.other)),
    )}</qti-match-interaction>`,
    processing: { template: partial ? MAP_RESPONSE : MATCH_CORRECT },
  });
}

/** The pairs of a match, each by its first side, in that side's order. */
function pairsIn({ body, correct }: ItemParts): ItemOption[] {
  const [lefts = [], rights = []] = all(body, 'qti-simple-match-set').map((set) =>
    all(set, 'qti-simple-associable-choice'),
  );
  const pairOf = new Map(correct.map((pair) => pair.split(' ') as [string, string]));
  return lefts.map((left) => {
    const identifier = left.attributes.identifier ?? '';
    const place = rights.findIndex((r) => r.attributes.identifier === pairOf.get(identifier));
    const other = rights[place]?.text;
    const fields: FieldValues = other ? { match: other } : {};
    return {
      id: identifier.slice(CHOICE_PREFIX.length),
      text: left.text,
      picture: null,
      isCorrect: false,
      correctOrderIndex: null,
      fields,
      place,
    };
  });
}

export const matchPreset: Preset = {
  settle: (q) => {
    const places = mixedPlaces(q.options.length);
    return { ...q, options: q.options.map((o, i) => ({ ...o, place: places[i] })) };
  },
  write: matchItem,
  read: (parts) => ({
    prompt: promptIn(parts.body, 'qti-prompt'),
    scoring: scoringByTemplate(parts.processing),
    options: pairsIn(parts),
  }),
};
