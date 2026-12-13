import { MEDIA_POSITIONS, type MediaPosition } from '../question-media';
import { Registry, type Described } from './registry';
import { firstBroken, type StepFacts } from './rules';

/**
 * Layouts (SPECIFICATIONS-STEP-MODEL §5): a fixed arrangement of named zones, with the
 * steps it suits. The media position is the other axis, one setting shared by every
 * layout. They are said once here, as data: the editor's modals read them, and a
 * slide that stores one is drawn by the blocks it lays out (`zones.ts`).
 */

/** A sketch's parts, top to bottom: what a layout's preview draws. */
export type SketchPart =
  | 'h1'
  | 'h2'
  | 'text'
  | 'media'
  | { columns: SketchPart[][] }
  | 'behind'
  | 'alone'
  | 'left'
  | 'right';

/** What a zone holds. */
export type ZoneRole = 'title' | 'text' | 'media' | 'answers' | 'columns';

export interface LayoutDescriptor extends Described {
  step: StepFacts['step'];
  /** A slide's: only on an empty slide (it lays blocks out), or on any (it places the media). */
  scope: 'empty' | 'any';
  sketch: SketchPart[];
  /** Its zones, those it cannot do without marked. */
  zones: { role: ZoneRole; required: boolean }[];
}

export const layouts = new Registry<LayoutDescriptor>('layout');

const ROLE: Record<Exclude<SketchPart, { columns: SketchPart[][] }>, ZoneRole> = {
  h1: 'title',
  h2: 'title',
  text: 'text',
  media: 'media',
  behind: 'media',
  alone: 'media',
  left: 'media',
  right: 'media',
};

/** A sketch's zones, in order, each role once; a media-only layout needs its media. */
function zonesOf(sketch: SketchPart[]): LayoutDescriptor['zones'] {
  const roles = sketch.map((p) => (typeof p === 'string' ? ROLE[p] : 'columns'));
  return [...new Set(roles)].map((role) => ({ role, required: roles.length === 1 }));
}

const H1: SketchPart = 'h1';
const H2: SketchPart = 'h2';
const T: SketchPart = 'text';
const M: SketchPart = 'media';

const slide = (name: string, scope: LayoutDescriptor['scope'], sketch: SketchPart[]) =>
  layouts.register({
    id: `quizdock.slide-${name}`,
    name,
    step: 'slide',
    scope,
    sketch,
    zones: zonesOf(sketch),
  });

layouts.register({
  id: 'quizdock.question',
  name: 'question',
  step: 'question',
  scope: 'any',
  sketch: [H1, M],
  zones: [
    { role: 'title', required: false },
    { role: 'media', required: false },
    { role: 'answers', required: true },
  ],
});
slide('title', 'empty', [H1]);
slide('titleSubtitle', 'empty', [H1, H2]);
slide('titleText', 'empty', [H1, T]);
slide('titleTextMedia', 'empty', [H1, T, M]);
slide('mediaTitle', 'empty', [M, H1]);
slide('textMedia', 'empty', [{ columns: [[H2, T], [M]] }]);
slide('mediaText', 'empty', [{ columns: [[M], [H2, T]] }]);
slide('behindTitle', 'empty', ['behind', H1]);
slide('mediaAlone', 'empty', ['alone']);
slide('twoColumns', 'empty', [
  {
    columns: [
      [H2, T],
      [H2, T],
    ],
  },
]);
slide('titleTwoColumns', 'empty', [H1, { columns: [[T], [T]] }]);
slide('threeColumns', 'empty', [
  {
    columns: [
      [H2, T],
      [H2, T],
      [H2, T],
    ],
  },
]);
slide('section', 'empty', [H2, H1]);
slide('quote', 'empty', [T, T]);
slide('welcome', 'empty', [H1, T]);
slide('mediaAbove', 'any', [M, H1, T]);
slide('mediaBelow', 'any', [H1, T, M]);
slide('mediaLeft', 'any', ['left', H1, T]);
slide('mediaRight', 'any', ['right', H1, T]);
slide('mediaBehind', 'any', ['behind', H1, T]);
slide('mediaOnly', 'any', ['alone']);

/** The slide layouts' names. */
export type SlideLayoutId =
  | 'title'
  | 'titleSubtitle'
  | 'titleText'
  | 'titleTextMedia'
  | 'mediaTitle'
  | 'textMedia'
  | 'mediaText'
  | 'behindTitle'
  | 'mediaAlone'
  | 'twoColumns'
  | 'titleTwoColumns'
  | 'threeColumns'
  | 'section'
  | 'quote'
  | 'welcome'
  | 'mediaAbove'
  | 'mediaBelow'
  | 'mediaLeft'
  | 'mediaRight'
  | 'mediaBehind'
  | 'mediaOnly';

/** A slide layout as the editor's modal offers it. */
export interface SlideLayout {
  id: SlideLayoutId;
  scope: LayoutDescriptor['scope'];
  sketch: SketchPart[];
}

/** The ready-made slide layouts (SPECIFICATIONS-SLIDE-LAYOUTS), in their order. */
export const SLIDE_LAYOUTS: SlideLayout[] = layouts
  .all()
  .filter((l) => l.step === 'slide')
  .map((l) => ({ id: l.name as SlideLayoutId, scope: l.scope, sketch: l.sketch }));

/** The media positions, the axis every layout shares. */
export const LAYOUT_MEDIA_POSITIONS: readonly MediaPosition[] = MEDIA_POSITIONS;

/**
 * Why a step cannot place its media yet (a key under the editor's `timeline`), or null:
 * an image choice has no media zone, and there is nothing to place without a visual.
 */
export function mediaPositionRefusal(facts: StepFacts): string | null {
  const broken = firstBroken(['mediaZone', 'visualToPlace'], facts);
  return broken ? (broken.refusal[facts.step] ?? 'refused.unavailable') : null;
}
