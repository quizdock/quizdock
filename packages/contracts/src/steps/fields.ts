import { z } from 'zod';

/**
 * An interaction's own fields (SPECIFICATIONS-ANSWER-MODEL §8 sexies): what it alone has,
 * on an option (a pair's other side) or on the question (a scale's bounds). Declared once
 * with the interaction, they go from the form to the item and the bundle in one place,
 * `fields`, that no file on the way needs to know the names of.
 */

/** A value of a field: a text (Markdown), a number. */
export type FieldValue = string | number;
/** The own fields of an option or of a question, by name; one left out is empty. */
export type FieldValues = Record<string, FieldValue>;

/** The longest text a field holds, whatever it declares. */
export const FIELD_TEXT_MAX = 500;
/** How many fields an option or a question holds at most. */
const FIELDS_MAX = 20;

/** A field an interaction declares. Data alone: what reads it needs none of the interaction's code. */
export type OwnField = {
  /** Its name in `fields`. */
  name: string;
  /** What holds it: each option, or the question. */
  on: 'option' | 'question';
} & ({ kind: 'text'; max?: number } | { kind: 'number'; min?: number; max?: number });

/** The own fields as they are sent, before what the interaction declares is read. */
export const fieldValuesSchema = z
  .record(z.string().min(1).max(40), z.union([z.string().trim().max(FIELD_TEXT_MAX), z.number()]))
  .refine((values) => Object.keys(values).length <= FIELDS_MAX, {
    message: 'question.field.not_allowed',
  });

/** Whether a field was left empty: its value then says nothing, and is not kept. */
const isEmpty = (value: FieldValue | null | undefined) =>
  value == null || (typeof value === 'string' && !value.trim());

/** Whether a value is what its field takes. */
function fits(field: OwnField, value: FieldValue): boolean {
  if (field.kind === 'text') {
    return typeof value === 'string' && value.length <= (field.max ?? FIELD_TEXT_MAX);
  }
  return (
    typeof value === 'number' &&
    value >= (field.min ?? -Infinity) &&
    value <= (field.max ?? Infinity)
  );
}

/** What `declared` refuses of the fields sent: one it does not have, a value it does not take. */
export function fieldIssues(
  values: FieldValues | null | undefined,
  declared: readonly OwnField[],
): { code: string; name: string }[] {
  return Object.entries(values ?? {}).flatMap(([name, value]) => {
    if (isEmpty(value)) return [];
    const field = declared.find((f) => f.name === name);
    if (!field) return [{ code: 'question.field.not_allowed', name }];
    return fits(field, value) ? [] : [{ code: 'question.field.invalid', name }];
  });
}

/**
 * The fields of `values` that are declared and say something, in the order they are
 * declared; `text` rewrites each text (a bundle's paths, what a format cannot hold).
 */
export function fieldsOf(
  values: FieldValues | null | undefined,
  declared: readonly OwnField[],
  text: (value: string) => string = (value) => value,
): FieldValues {
  return Object.fromEntries(
    declared.flatMap(({ name, kind }) => {
      const value = values?.[name];
      if (value === undefined || isEmpty(value)) return [];
      return [[name, kind === 'text' ? text(String(value)) : value]];
    }),
  );
}

/** An own field read as a text; empty when it says nothing. */
export const textField = (values: FieldValues | null | undefined, name: string): string => {
  const value = values?.[name];
  return value === undefined ? '' : String(value);
};
