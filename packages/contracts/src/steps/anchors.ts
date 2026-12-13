/**
 * Elements in time (SPECIFICATIONS-STEP-MODEL §6): each is placed by an anchor and an
 * offset. An anchor names a phase of the step or another element's start or end; the
 * first version uses the phases only, and the shape holds both so that allowing
 * elements later migrates nothing. Positions are computed once, in the anchors' order
 * (a topological sort; a cycle is refused): the begin/end model of SMIL, a Gantt
 * chart's finish-to-start links.
 */

/** The phases of a step an element may hang on, in seconds from its display. */
export type StepPhase = 'start' | 'answersOpen' | 'answersClosed' | 'answerShown';

export type Anchor = { phase: StepPhase } | { element: string; edge: 'start' | 'end' };

/** An element to place: its anchor, its offset, its own length for those anchored on its end. */
export interface Placed {
  id: string;
  anchor: Anchor;
  offsetS: number;
  /** Its length once placed (s), for an element anchored on its end; null runs open. */
  lengthS?: number | null;
  /** It starts no later than this (s): an element never starts after its step closes. */
  latestS?: number;
}

/** Where each element starts and ends, in seconds from the step's display. */
export interface Placement {
  from: number;
  to: number | null;
}

/**
 * Places elements by their anchors, the phases given; an element anchored on another is
 * placed after it. Throws on an unknown anchor or a cycle: the schema refuses both first.
 */
export function placeInTime(
  phases: Record<StepPhase, number>,
  items: readonly Placed[],
): Map<string, Placement> {
  const byId = new Map(items.map((i) => [i.id, i]));
  const placed = new Map<string, Placement>();
  const visiting = new Set<string>();
  const place = (item: Placed): Placement => {
    const done = placed.get(item.id);
    if (done) return done;
    if (visiting.has(item.id)) throw new Error(`anchors: a cycle through "${item.id}"`);
    visiting.add(item.id);
    let base: number;
    if ('phase' in item.anchor) {
      base = phases[item.anchor.phase];
    } else {
      const on = byId.get(item.anchor.element);
      if (!on) throw new Error(`anchors: "${item.id}" hangs on unknown "${item.anchor.element}"`);
      const p = place(on);
      base = item.anchor.edge === 'start' ? p.from : (p.to ?? p.from);
    }
    const from = Math.min(base + item.offsetS, item.latestS ?? Number.POSITIVE_INFINITY);
    const length = item.lengthS ?? null;
    const result = { from, to: length === null ? null : from + length };
    visiting.delete(item.id);
    placed.set(item.id, result);
    return result;
  };
  items.forEach(place);
  return placed;
}

/**
 * Where an element of a built-in kind starts, its kind's anchor read: the phases given,
 * its offset (a hint's `afterS`), never after `latestS`.
 */
export function startOf(
  anchor: Anchor,
  phases: Record<StepPhase, number>,
  offsetS = 0,
  latestS?: number,
): number {
  return placeInTime(phases, [{ id: 'it', anchor, offsetS, latestS }]).get('it')!.from;
}
