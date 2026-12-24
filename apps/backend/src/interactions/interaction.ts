import { type Capabilities, OPTION_ORDER } from '@quiz-dock/contracts';
import type { ForeignItem, Read } from '../qti/item-reader';
import type { ItemParts, ItemQuestion } from '../qti/item-xml';

/**
 * An interaction on the server (SPECIFICATIONS-ANSWER-MODEL §8 septies): all that this side
 * knows of it, said in its own folder. Its fields and its types are the contracts'.
 */
export interface ServerInteraction {
  /** Its QTI name, as the contracts declare it. */
  name: string;
  preset: Preset;
  /** How another tool's item is read as one of its questions; none: such an item is left out, and said so. */
  import?: {
    read: (item: ForeignItem) => Read;
    /** It stands in the question's text, a gap to fill; the others hold their prompt. */
    gap?: boolean;
    /** Its element's attributes the engine needs to grade it, besides those of any (`max-choices`…). */
    attributes?: readonly string[];
  };
  /** Its part of the format's guide; none for what a text alone cannot say. */
  guide?: InteractionGuide;
}

/** How an interaction's questions are written as items, and read back. */
export interface Preset {
  write: (q: ItemQuestion, caps: Capabilities) => string | null;
  /** What the item says of the question; what is left out is empty. */
  read: (parts: ItemParts, caps: Capabilities) => Partial<ItemQuestion>;
  /** What it settles by itself when the author writes the question, once: an order drawn. */
  settle?: (q: ItemQuestion) => ItemQuestion;
}

/** What the guide says of its questions, in Markdown (`quizzes/portable/bundle-guide.ts`). */
export interface InteractionGuide {
  /** By type, what it asks for and an example, on the guide's one theme. A type that is left out holds pictures. */
  types: Record<string, { rule: string; example: Record<string, unknown> }>;
  /** The line about the fields it alone has. */
  fields?: string;
  /** Its line of the checklist. */
  check: string;
}

/** An option of an example, with the colour and shape of its place. */
export const opt = (i: number, text: string, extra: Record<string, unknown> = {}) => ({
  text,
  color: OPTION_ORDER[i].color,
  shape: OPTION_ORDER[i].shape,
  ...extra,
});
