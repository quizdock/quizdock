import {
  capabilitiesOf,
  type Capabilities,
  type QtiElement,
  type Scoring,
  scoringsOf,
  stepTypes,
} from '@quiz-dock/contracts';
import { serverInteraction } from '../interactions';
import { all, first, ITEM_PREFIX, type ItemParts, type ItemQuestion } from './item-xml';
import { qtiRuntime } from './qti-runtime';

/**
 * QuizDock's presets (SPECIFICATIONS-ANSWER-MODEL §5): each of its question types as one QTI
 * 3 item, written and read back by its interaction (`interactions/`). What is written is read
 * back the same (§8 bis), a draft's missing parts included.
 */

const presetOf = (caps: Capabilities) => serverInteraction(caps.interaction)?.preset;

/** A question as its preset's item, by its interaction; null for a step that takes no answer. */
export function writePreset(q: ItemQuestion): string | null {
  const caps = capabilitiesOf(q.type, { multiSelect: q.multiSelect });
  return presetOf(caps)?.write(q, caps) ?? null;
}

/** A question as its author just wrote it, with what its interaction settles by itself. */
export function settlePreset(q: ItemQuestion): ItemQuestion {
  return presetOf(capabilitiesOf(q.type, { multiSelect: q.multiSelect }))?.settle?.(q) ?? q;
}

/**
 * An item as the question of a type, or null when it is not that type's preset: another
 * tool's item, one edited by hand. Recognised by writing it again, to the byte, so that
 * a question read here never loses a part of its item.
 */
export function readPreset(xml: string, type: string): ItemQuestion | null {
  const root = qtiRuntime.read(xml);
  if (root?.name !== 'qti-assessment-item') return null;
  const q = questionIn(root, type);
  return writePreset(q) === xml ? q : null;
}

function questionIn(root: QtiElement, type: string): ItemQuestion {
  const declaration = first(root, 'qti-response-declaration');
  const configurable = stepTypes.get(type)?.options?.severalRight === 'configurable';
  const multiSelect = configurable && declaration?.attributes.cardinality === 'multiple';
  const caps = capabilitiesOf(type, { multiSelect });
  const parts: ItemParts = {
    body: first(root, 'qti-item-body'),
    processing: first(root, 'qti-response-processing'),
    correct: all(first(declaration, 'qti-correct-response'), 'qti-value').map((v) => v.text),
  };
  return {
    id: (root.attributes.identifier ?? '').slice(ITEM_PREFIX.length),
    type,
    prompt: '',
    scoring: 'standard',
    multiSelect,
    numericValue: null,
    numericTolerance: null,
    options: [],
    acceptedAnswers: [],
    fields: {},
    ...presetOf(caps)?.read(parts, caps),
  };
}

/** The scoring an item says: one its type offers, `closest` left to the room. */
export function itemScoring(
  type: string,
  multiSelect: boolean,
  scoring: Scoring | undefined,
): ItemQuestion['scoring'] {
  if (!scoring || scoring === 'closest') return 'standard';
  return scoringsOf(type, { multiSelect }).includes(scoring) ? scoring : 'standard';
}
