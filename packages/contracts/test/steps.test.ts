import { describe, expect, it } from 'vitest';
import {
  capabilitiesOf,
  elementAllowed,
  elementKinds,
  elementRefusal,
  FIFTY_TYPES,
  layouts,
  mediaPositionRefusal,
  OPTION_TYPES,
  placeInTime,
  QUESTION_TYPE_INFO,
  QUESTION_TYPES,
  Registry,
  SCORING_BY_TYPE,
  scoringsFor,
  SLIDE_LAYOUTS,
  startOf,
  stepFacts,
  stepTypes,
  type ElementKindName,
} from '../src';

const KINDS: ElementKindName[] = [
  'image',
  'video',
  'audio',
  'reveal',
  'explanation',
  'hint',
  'fifty',
];

/** Every subset of a list. */
const subsets = <T>(list: T[]): T[][] =>
  list.reduce<T[][]>((all, x) => [...all, ...all.map((s) => [...s, x])], [[]]);

describe('step types', () => {
  it('describes every question type and the slide', () => {
    expect(stepTypes.all().map((d) => d.name)).toEqual([...QUESTION_TYPES, 'slide']);
    expect(stepTypes.all().every((d) => d.id === `quizdock.${d.name}`)).toBe(true);
  });

  it('keeps the constants the code read before the registries', () => {
    expect(QUESTION_TYPE_INFO).toEqual({
      single_choice: { timeLimitS: 20, icon: 'circle-dot' },
      multiple_choice: { timeLimitS: 20, icon: 'square-check' },
      true_false: { timeLimitS: 10, icon: 'check-check' },
      text_input: { timeLimitS: 30, icon: 'text-cursor-input' },
      numeric: { timeLimitS: 20, icon: 'hash' },
      ordering: { timeLimitS: 20, icon: 'arrow-down-wide-narrow' },
      matching: { timeLimitS: 45, icon: 'link', scoring: 'partial' },
      poll: { timeLimitS: 20, icon: 'bar-chart-3' },
      image_choice: { timeLimitS: 20, icon: 'layout-grid' },
    });
    expect(SCORING_BY_TYPE).toEqual({
      single_choice: [],
      multiple_choice: ['partial'],
      true_false: [],
      text_input: ['lenient'],
      numeric: ['closest'],
      ordering: ['partial'],
      matching: ['partial'],
      poll: [],
      image_choice: ['partial'],
    });
    expect(OPTION_TYPES).toEqual([
      'single_choice',
      'multiple_choice',
      'true_false',
      'ordering',
      'matching',
      'poll',
      'image_choice',
    ]);
    expect(FIFTY_TYPES).toEqual(['single_choice', 'multiple_choice', 'image_choice']);
  });

  it('reads the configuration in its capabilities: several right pictures only when set', () => {
    expect(capabilitiesOf('image_choice').severalRight).toBe(false);
    expect(capabilitiesOf('image_choice', { multiSelect: true }).severalRight).toBe(true);
    expect(scoringsFor('image_choice', false)).toEqual([]);
    expect(scoringsFor('image_choice', true)).toEqual(['partial']);
    expect(capabilitiesOf('multiple_choice').severalRight).toBe(true);
    expect(capabilitiesOf('slide')).toMatchObject({
      interaction: null,
      baseType: null,
      graded: false,
      options: false,
    });
  });

  it('offers nothing for an unknown type, without throwing', () => {
    expect(capabilitiesOf('acme.hotspot')).toMatchObject({ interaction: null, options: false });
  });
});

describe('registries', () => {
  it('refuses an identifier without a namespace, and one taken twice', () => {
    const r = new Registry<{ id: string; name: string }>('thing');
    expect(() => r.register({ id: 'fifty', name: 'fifty' })).toThrow(/namespaced/);
    r.register({ id: 'acme.hotspot', name: 'hotspot' });
    expect(() => r.register({ id: 'acme.hotspot', name: 'other' })).toThrow(/already/);
    expect(r.get('hotspot')?.id).toBe('acme.hotspot');
    expect(r.get('nothing')).toBeUndefined();
  });

  it('keeps every element kind scheduled for the room today', () => {
    expect(elementKinds.all().map((k) => k.name)).toEqual([
      'image',
      'video',
      'audio',
      'reveal',
      'hint',
      'fifty',
      'explanation',
    ]);
    expect(
      elementKinds.all().every((k) => k.trigger === 'scheduled' && k.audience === 'room'),
    ).toBe(true);
  });
});

/** The question timeline's + modal as it was written by hand, before the rules. */
function oldQuestionRefusal(
  kind: ElementKindName,
  q: { type: string; has: Set<ElementKindName>; wrong: number },
): string | null {
  const withVisual = q.type !== 'image_choice';
  const visual = q.has.has('image') || q.has.has('video');
  const refusedVisual = !withVisual ? 'refused.imageChoice' : visual ? 'refused.oneVisual' : null;
  switch (kind) {
    case 'image':
      return refusedVisual;
    case 'video':
      return refusedVisual ?? (q.has.has('audio') ? 'refused.videoHasSound' : null);
    case 'reveal':
      return !q.has.has('image')
        ? 'refused.revealNeedsImage'
        : q.has.has('reveal')
          ? 'refused.oneReveal'
          : null;
    case 'hint':
      return q.has.has('hint') ? 'refused.oneHint' : null;
    case 'fifty':
      return !['single_choice', 'multiple_choice', 'image_choice'].includes(q.type)
        ? 'refused.fiftyType'
        : q.has.has('fifty')
          ? 'refused.oneFifty'
          : q.wrong < 2
            ? 'refused.fiftyOneWrong'
            : null;
    case 'explanation':
      return q.type === 'poll'
        ? 'refused.pollExplanation'
        : q.has.has('explanation')
          ? 'refused.oneExplanation'
          : null;
    case 'audio':
      return q.has.has('audio')
        ? 'refused.oneAudio'
        : q.has.has('video')
          ? 'refused.videoHasSound'
          : null;
  }
}

/** The slide timeline's + modal as it was written by hand. */
function oldSlideRefusal(
  kind: ElementKindName,
  s: { has: Set<ElementKindName>; videoSound: boolean },
): string | null {
  const visual = s.has.has('image') || s.has.has('video');
  if (kind === 'image' || kind === 'video') return visual ? 'refused.oneSlideVisual' : null;
  if (kind === 'audio') {
    return s.has.has('audio')
      ? 'refused.oneSlideAudio'
      : s.has.has('video') && s.videoSound
        ? 'refused.slideVideoSound'
        : null;
  }
  return 'refused.unavailable';
}

describe('element refusals, as the + modal says them', () => {
  it('says what the hand-written question modal said, for every type and set of elements', () => {
    for (const type of QUESTION_TYPES) {
      for (const has of subsets(KINDS)) {
        for (const wrong of [1, 2]) {
          const facts = stepFacts({ step: 'question', type, elements: has, wrongOptions: wrong });
          for (const kind of KINDS) {
            const expected = oldQuestionRefusal(kind, { type, has: new Set(has), wrong });
            expect(
              elementRefusal(kind, facts),
              `${kind} on ${type} with ${has.join('+') || 'nothing'}, ${wrong} wrong`,
            ).toBe(expected);
          }
        }
      }
    }
  });

  it('says what the hand-written slide modal said', () => {
    for (const has of subsets<ElementKindName>(['image', 'video', 'audio'])) {
      for (const videoSound of [false, true]) {
        const facts = stepFacts({ step: 'slide', type: 'slide', elements: has, videoSound });
        for (const kind of ['image', 'video', 'audio'] as const) {
          expect(elementRefusal(kind, facts), `${kind} with ${has.join('+')}`).toBe(
            oldSlideRefusal(kind, { has: new Set(has), videoSound }),
          );
        }
      }
    }
  });

  it('refuses on a slide what only a question carries', () => {
    const facts = stepFacts({ step: 'slide', type: 'slide', elements: [] });
    expect(elementRefusal('hint', facts)).toBe('refused.unavailable');
  });

  it('flags an element whose need went away, not one that is only there once', () => {
    const fiftyOnPoll = stepFacts({ step: 'question', type: 'poll', elements: ['fifty'] });
    expect(elementAllowed('fifty', fiftyOnPoll)).toBe(false);
    const fifty = stepFacts({ step: 'question', type: 'single_choice', elements: ['fifty'] });
    expect(elementAllowed('fifty', fifty)).toBe(true);
    const reveal = stepFacts({ step: 'question', type: 'single_choice', elements: ['reveal'] });
    expect(elementAllowed('reveal', reveal)).toBe(false);
  });
});

describe('layouts', () => {
  it('keeps the slide layouts and their order', () => {
    expect(SLIDE_LAYOUTS.map((l) => l.id)).toEqual([
      'title',
      'titleSubtitle',
      'titleText',
      'titleTextMedia',
      'mediaTitle',
      'textMedia',
      'mediaText',
      'behindTitle',
      'mediaAlone',
      'twoColumns',
      'titleTwoColumns',
      'threeColumns',
      'section',
      'quote',
      'welcome',
      'mediaAbove',
      'mediaBelow',
      'mediaLeft',
      'mediaRight',
      'mediaBehind',
      'mediaOnly',
    ]);
    expect(layouts.get('mediaOnly')?.zones).toEqual([{ role: 'media', required: true }]);
  });

  it('says why the media cannot be placed, as the layout modal did', () => {
    const at = (type: string, elements: ElementKindName[]) =>
      mediaPositionRefusal(stepFacts({ step: 'question', type, elements }));
    expect(at('image_choice', [])).toBe('refused.imageChoice');
    expect(at('single_choice', [])).toBe('layoutNeedsVisual');
    expect(at('single_choice', ['video'])).toBeNull();
    expect(mediaPositionRefusal(stepFacts({ step: 'slide', type: 'slide', elements: [] }))).toBe(
      'layoutNeedsVisual',
    );
  });
});

describe('anchors', () => {
  const phases = { start: 0, answersOpen: 3, answersClosed: 23, answerShown: 23 };

  it('places an element on a phase, its offset added, never after its latest', () => {
    expect(startOf({ phase: 'answersOpen' }, phases, 5)).toBe(8);
    expect(startOf({ phase: 'answersOpen' }, phases, 40, 23)).toBe(23);
    expect(startOf({ phase: 'answerShown' }, phases)).toBe(23);
  });

  it('places an element after the one it hangs on, whatever their order', () => {
    const placed = placeInTime(phases, [
      { id: 'b', anchor: { element: 'a', edge: 'end' }, offsetS: 1 },
      { id: 'a', anchor: { phase: 'answersOpen' }, offsetS: 2, lengthS: 4 },
    ]);
    expect(placed.get('a')).toEqual({ from: 5, to: 9 });
    expect(placed.get('b')).toEqual({ from: 10, to: null });
  });

  it('refuses a cycle and an unknown anchor', () => {
    expect(() =>
      placeInTime(phases, [
        { id: 'a', anchor: { element: 'b', edge: 'start' }, offsetS: 0 },
        { id: 'b', anchor: { element: 'a', edge: 'start' }, offsetS: 0 },
      ]),
    ).toThrow(/cycle/);
    expect(() =>
      placeInTime(phases, [{ id: 'a', anchor: { element: 'z', edge: 'start' }, offsetS: 0 }]),
    ).toThrow(/unknown/);
  });
});
