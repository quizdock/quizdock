import { capabilitiesOf, OPTIONS_MIN } from '@quiz-dock/contracts';
import { ItemContent } from '../../qti/item-markdown';
import {
  correctOf,
  creditsOf,
  empty,
  type ForeignItem,
  idsOf,
  type ImportedItem,
  Left,
  nearest,
  type Read,
} from '../../qti/item-reader';
import { choiceId } from '../../qti/item-xml';
import { descendants, isElement, type XmlElement } from '../../qti/xml-tree';
import { matchId } from './preset';

/** Two lists whose items go one to one; several to one, or some to none, is another question. */
export function readMatch(item: ForeignItem): Read {
  const [lefts = [], rights = []] = descendants(item.interaction)
    .filter((e) => e.name === 'qti-simple-match-set')
    .map((set) => set.children.filter(isElement).map(associable));
  const pairs = correctOf(item).map((pair) => pair.split(/\s+/));
  if (pairs.length === 0) throw new Left('no_answer');
  const count = lefts.length;
  const each = (side: number, ids: string[]) =>
    pairs.length === ids.length && ids.every((id) => pairs.some((pair) => pair[side] === id));
  if (
    count < OPTIONS_MIN ||
    count > capabilitiesOf('matching').maxOptions! ||
    !each(0, idsOf(lefts)) ||
    !each(1, idsOf(rights))
  ) {
    throw new Left('pairs');
  }
  const places = idsOf(lefts).map((id) =>
    rights.findIndex((r) => r.id === pairs.find(([left]) => left === id)![1]),
  );
  const question: ImportedItem['question'] = {
    ...empty('matching'),
    options: lefts.map((left, i) => ({
      ...left,
      picture: null,
      isCorrect: false,
      correctOrderIndex: null,
      fields: { match: rights[places[i]].text },
      place: places[i],
    })),
  };
  // Each pair alone, all but one, two of them crossed, and all of them.
  const key = lefts.map((_, i) => [i, places[i]]);
  const crossed = (i: number) =>
    key.map(([left, place], at) =>
      at === i ? [left, places[i - 1]] : at === i - 1 ? [left, places[i]] : [left, place],
    );
  const answers = [
    key,
    ...key.map((pair) => [pair]),
    ...key.map((pair) => key.filter((other) => other !== pair)),
    ...key.slice(1).map((_, i) => crossed(i + 1)),
  ].map((given) => ({
    theirs: given.map(([left, place]) => `${lefts[left].id} ${rights[place].id}`),
    ours: given.map(([left, place]) => `${choiceId(lefts[left].id)} ${matchId(place)}`),
  }));
  const credits = creditsOf(
    item,
    answers.map((a) => a.theirs),
  );
  if (!credits) return { question, changes: [{ code: 'grading' }] };
  const found = nearest(item, [question, { ...question, scoring: 'partial' }], answers, credits);
  return { question: found.question, changes: found.same ? [] : [{ code: 'pair_share' }] };
}

/** An item of one of a match's lists. */
function associable(e: XmlElement): { id: string; text: string } {
  const content = new ItemContent();
  const text = content.line(e.children);
  if (content.pictures.length > 0) throw new Left('choice_pictures');
  return { id: e.attributes.identifier ?? '', text };
}
