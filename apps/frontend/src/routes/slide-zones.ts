import {
  hasMediaBlock,
  layoutBlocks,
  layoutMediaPosition,
  layoutSlots,
  type MediaPosition,
  SLIDE_LAYOUTS,
  type SlideBlock,
  type SlideLayoutId,
  type SlideLeafBlock,
  type StepZones,
} from '@quiz-dock/contracts';

/**
 * A slide that stores its layout (SPECIFICATIONS-STEP-MODEL §5), as its editor writes
 * it: one field per zone, in the layout's order. The form keeps every zone written,
 * those the current layout has no place for too, so that a change of layout loses
 * nothing while the slide is open; only the layout's own zones are saved.
 */

/** A zone: the slide's own, or a column's. */
export type ZoneRef =
  | { zone: 'title' | 'subtitle' | 'text' | 'source'; column?: undefined }
  | { zone: 'title' | 'text'; column: number };

/** The zone a laid-out block is drawn from, by its id (`z-title`, `z-c0-text`). */
export function zoneOf(blockId: string): ZoneRef | null {
  const inColumn = /^z-c(\d)-(title|text)$/.exec(blockId);
  if (inColumn) return { zone: inColumn[2] as 'title' | 'text', column: Number(inColumn[1]) };
  const own = /^z-(title|subtitle|text|source)$/.exec(blockId);
  return own ? { zone: own[1] as 'title' | 'subtitle' | 'text' | 'source' } : null;
}

export function zoneValue(zones: StepZones, ref: ZoneRef): string {
  return (
    (ref.column === undefined ? zones[ref.zone] : zones.columns?.[ref.column]?.[ref.zone]) ?? ''
  );
}

export function setZone(zones: StepZones, ref: ZoneRef, value: string): StepZones {
  if (ref.column === undefined) return { ...zones, [ref.zone]: value };
  const columns = Array.from(
    { length: Math.max(zones.columns?.length ?? 0, ref.column + 1) },
    (_, i) => zones.columns?.[i] ?? {},
  );
  columns[ref.column] = { ...columns[ref.column], [ref.zone]: value };
  return { ...zones, columns };
}

/**
 * The blocks a layout is edited by: every place of its own, each holding what is
 * written as it is typed (a save trims it, an edit must not).
 */
export function zoneBlocks(layout: SlideLayoutId, zones: StepZones): SlideBlock[] {
  const typed = (leaf: SlideLeafBlock): SlideLeafBlock => {
    const ref = zoneOf(leaf.id);
    if (!ref) return leaf;
    if (leaf.type === 'heading') return { ...leaf, text: zoneValue(zones, ref) };
    if (leaf.type === 'text') return { ...leaf, md: zoneValue(zones, ref) };
    return leaf;
  };
  return (layoutBlocks(layout, {}, { placeholders: true }) ?? []).map((b) =>
    b.type === 'columns' ? { ...b, columns: b.columns.map((c) => c.map(typed)) } : typed(b),
  );
}

const written = (value: string | undefined) => !!value?.trim();

/** What is saved of the zones: those the layout has, holding something. */
export function zonesToSave(layout: SlideLayoutId, zones: StepZones): StepZones {
  const slots = layoutSlots(layout);
  if (!slots) return {};
  const own = Object.fromEntries(
    slots.zones.filter((zone) => written(zones[zone])).map((zone) => [zone, zones[zone]!.trim()]),
  );
  const columns = slots.columns.map((names, i) =>
    Object.fromEntries(
      names
        .filter((zone) => written(zones.columns?.[i]?.[zone]))
        .map((zone) => [zone, zones.columns![i][zone]!.trim()]),
    ),
  );
  while (columns.length > 0 && Object.keys(columns[columns.length - 1]).length === 0) columns.pop();
  return { ...own, ...(columns.length > 0 ? { columns } : {}) };
}

/** The zones written that a layout has no place for: kept aside, not saved. */
export function zonesAside(layout: SlideLayoutId, zones: StepZones): ZoneRef[] {
  const slots = layoutSlots(layout);
  if (!slots) return [];
  const own = (['title', 'subtitle', 'text', 'source'] as const)
    .filter((zone) => written(zones[zone]) && !slots.zones.includes(zone))
    .map((zone): ZoneRef => ({ zone }));
  const inColumns = (zones.columns ?? []).flatMap((column, i) =>
    (['title', 'text'] as const)
      .filter((zone) => written(column[zone]) && !slots.columns[i]?.includes(zone))
      .map((zone): ZoneRef => ({ zone, column: i })),
  );
  return [...own, ...inColumns];
}

/** Whether a layout holds the media among its content: its place there is the layout's. */
export function layoutHoldsMedia(layout: SlideLayoutId): boolean {
  return hasMediaBlock(layoutBlocks(layout, {}, { placeholders: true }) ?? []);
}

/**
 * Where the media sits once a slide changes its layout: where the new one puts it when
 * it says so, behind when the one it leaves did, else where it was (the two axes).
 */
export function placeAfter(
  from: SlideLayoutId | null,
  to: SlideLayoutId,
  position: MediaPosition,
): MediaPosition {
  const places = (id: SlideLayoutId) => {
    const sketch = SLIDE_LAYOUTS.find((l) => l.id === id)?.sketch ?? [];
    return layoutHoldsMedia(id) || sketch.some((p) => p === 'behind' || p === 'alone');
  };
  if (places(to)) return layoutMediaPosition(to);
  return from && places(from) ? 'behind' : position;
}
