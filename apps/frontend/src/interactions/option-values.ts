import { type FieldValues, OPTION_ORDER } from '@quiz-dock/contracts';

/** The options as the question's form holds them, whatever its interaction. */

// Eight distinct colour+shape pairs, one per position: no two options ever look alike (max 8).
export const PAIRS = OPTION_ORDER;

export interface OptionValue {
  /** Client-only stable key (drag and drop); never sent. */
  key: string;
  text: string;
  color: string;
  shape: string;
  isCorrect: boolean;
  correctOrderIndex: number;
  /** An answer's picture: an image choice's, or one kept from an import. */
  mediaId: string | null;
  /** Its alternative text, in the quiz's language (image choice). */
  alt: string;
  /** What its interaction alone has of an option (a pair's other side), by name. */
  fields: FieldValues;
  /** Struck by the question's 50:50: a wrong answer the author chose. */
  struck: boolean;
}

// Unique across page loads too: a restored draft keeps the keys of the previous load
// (a counter alone starts over at each load and would hand one out again).
let optionSeq = 0;
const optionKey = () => `opt-${Date.now().toString(36)}-${++optionSeq}`;

export function newOption(i: number, text = '', isCorrect = false): OptionValue {
  return {
    key: optionKey(),
    text,
    color: PAIRS[i % PAIRS.length].color,
    shape: PAIRS[i % PAIRS.length].shape,
    isCorrect,
    correctOrderIndex: i,
    mediaId: null,
    alt: '',
    fields: {},
    struck: false,
  };
}

/** Each option's place in the right order, as 0..n-1 in the order of the places they had. */
export function rankPlaces(options: { correctOrderIndex: number }[]): number[] {
  const byPlace = options
    .map((o, i) => ({ place: o.correctOrderIndex, i }))
    .sort((a, b) => a.place - b.place || a.i - b.i);
  const places: number[] = [];
  byPlace.forEach(({ i }, rank) => (places[i] = rank));
  return places;
}

/** Option `index` takes `place`; the option that held it takes the old place of `index`. */
export function swapPlace<T extends { correctOrderIndex: number }>(
  options: T[],
  index: number,
  place: number,
): T[] {
  const from = options[index].correctOrderIndex;
  return options.map((o, i) =>
    i === index
      ? { ...o, correctOrderIndex: place }
      : o.correctOrderIndex === place
        ? { ...o, correctOrderIndex: from }
        : o,
  );
}
