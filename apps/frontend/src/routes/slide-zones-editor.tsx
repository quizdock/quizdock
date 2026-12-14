import type { MediaPosition, SlideLeafBlock, StepZones } from '@quiz-dock/contracts';
import { useTranslation } from 'react-i18next';
import { MediaBlockFields, ZoneField } from './slide-blocks';
import { PLACE_LAYOUT, SLIDE_LAYOUTS, type SlideLayoutId } from './slide-layouts';
import { SlideLayoutsButton, SlideSketch } from './slide-layouts-modal';
import {
  layoutHoldsMedia,
  setZone,
  zoneBlocks,
  zoneOf,
  type ZoneRef,
  zonesAside,
} from './slide-zones';

/** A zone's name, and the one that says its column too. */
export function useZoneNames() {
  const { t } = useTranslation('editor');
  const label = (ref: ZoneRef) => {
    if (ref.zone === 'source') return t('slideLayouts.source');
    if (ref.zone === 'subtitle') return t('slideForm.block.subheading');
    return ref.zone === 'title' ? t('slideForm.block.heading') : t('slideForm.block.text');
  };
  const column = (i: number) => t('slideLayouts.column', { n: i + 1 });
  const name = (ref: ZoneRef) =>
    ref.column === undefined ? label(ref) : `${column(ref.column)} · ${label(ref)}`;
  return { label, column, name };
}

/**
 * The content of a slide that stores its layout (SPECIFICATIONS-STEP-MODEL §5): the
 * layout it has, changed at any time, then one field per zone in the layout's order.
 * Nothing is added, removed or reordered here: the zones are the layout's.
 */
export function SlideZonesEditor({
  layout,
  zones,
  mediaPosition,
  onZones,
  onLayout,
}: {
  layout: SlideLayoutId;
  /** Every zone written, those this layout has no place for too. */
  zones: StepZones;
  mediaPosition: MediaPosition;
  onZones: (zones: StepZones) => void;
  /** A layout picked in the modal: an arrangement, or a place of the media. */
  onLayout: (id: SlideLayoutId) => void;
}) {
  const { t } = useTranslation('editor');
  const names = useZoneNames();
  const inLayout = layoutHoldsMedia(layout);
  const inContent = mediaPosition !== 'behind' && mediaPosition !== 'alone';
  const asideOf = (id: SlideLayoutId) => {
    const left = zonesAside(id, zones);
    return left.length > 0
      ? t('slideLayouts.aside', { zones: left.map(names.name).join(', ') })
      : null;
  };
  const field = (leaf: SlideLeafBlock) => {
    // The media's place in the layout, when the media is there.
    if (leaf.type === 'media') return inContent ? <MediaBlockFields key={leaf.id} /> : null;
    const ref = zoneOf(leaf.id);
    if (!ref) return null;
    return (
      // Found by its block's id: a click on its place in the preview comes here.
      <div key={leaf.id} data-block-id={leaf.id}>
        <ZoneField
          block={leaf}
          label={names.label(ref)}
          name={names.name(ref)}
          onChange={(next) =>
            onZones(
              setZone(
                zones,
                ref,
                next.type === 'heading' ? next.text : next.type === 'text' ? next.md : '',
              ),
            )
          }
        />
      </div>
    );
  };
  const aside = asideOf(layout);
  return (
    <>
      <div className="flex items-center gap-3 rounded-lg border p-2">
        {/* What the slide has, apart from the button that changes it. */}
        <div
          role="group"
          aria-label={t('timeline.layout')}
          className="flex min-w-0 flex-1 items-center gap-3"
        >
          <span className="w-26 shrink-0">
            <SlideSketch parts={SLIDE_LAYOUTS.find((l) => l.id === layout)?.sketch ?? []} />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-muted-foreground text-xs font-medium">
              {t('timeline.layout')}
            </span>
            <span className="text-sm font-semibold">{t(`slideLayouts.layout.${layout}`)}</span>
            <span className="text-muted-foreground text-xs">
              {inLayout && inContent
                ? t('slideLayouts.layout.mediaInLayout')
                : t(`slideLayouts.layout.${PLACE_LAYOUT[mediaPosition]}`)}
            </span>
          </div>
        </div>
        <SlideLayoutsButton
          label={t('slideLayouts.change')}
          current={{ layout, place: mediaPosition, inLayout }}
          aside={(id) => (id === layout ? null : asideOf(id))}
          onApply={onLayout}
        />
      </div>
      {zoneBlocks(layout, zones).map((b) =>
        b.type === 'columns' ? (
          <div
            key={b.id}
            className="grid gap-3"
            style={{ gridTemplateColumns: `repeat(${b.columns.length}, minmax(0, 1fr))` }}
          >
            {b.columns.map((column, i) => (
              <div key={i} className="bg-muted/40 flex min-w-0 flex-col gap-2 rounded-md p-2">
                <span className="text-muted-foreground text-xs font-medium">{names.column(i)}</span>
                {column.map(field)}
              </div>
            ))}
          </div>
        ) : (
          field(b)
        ),
      )}
      {aside ? <p className="text-muted-foreground text-xs">{aside}</p> : null}
    </>
  );
}
