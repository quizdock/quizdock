import { elementKinds } from '@quiz-dock/contracts';
import { describe, expect, it } from 'vitest';
import en from '../i18n/locales/en/editor.json';
import sessions from '../i18n/locales/en/sessions.json';
import { type TimedElement, elementKindUi, registerElementKindUi } from './element-kind-ui';

/** The keys asked of the editor's texts, with what each was given. */
const asked = () => {
  const calls: [string, unknown][] = [];
  const t = ((key: string, params?: unknown) => {
    calls.push([key, params]);
    return key;
  }) as never;
  return { t, calls };
};
const timed = (over: Partial<TimedElement> = {}): TimedElement => ({
  atS: 7,
  seconds: 12,
  sounds: false,
  ...over,
});
const at = (path: string, json: unknown) =>
  path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], json);

describe('how the screens show an element kind (SPECIFICATIONS-STEP-MODEL §4)', () => {
  const kinds = elementKinds.all().map((k) => k.name);

  it('every kind a step may carry is shown its own way', () => {
    const unknown = elementKindUi('acme.spark');
    for (const kind of kinds) expect(elementKindUi(kind), kind).not.toBe(unknown);
  });

  it('each has its icon and its colour, a token of the theme', () => {
    for (const kind of kinds) {
      const ui = elementKindUi(kind);
      expect(ui.icon, kind).toBeTruthy();
      expect(ui.color, kind).toMatch(/^var\(--[a-z-]+\)$/);
      if (ui.mark) expect(ui.mark.color, kind).toMatch(/^var\(--[a-z-]+\)$/);
    }
  });

  it('keeps each kind’s icon, colours and drawing as they were', () => {
    const drawn = Object.fromEntries(
      kinds.map((kind) => {
        const ui = elementKindUi(kind);
        return [
          kind,
          [
            (ui.icon as unknown as { displayName?: string }).displayName,
            ui.color,
            ui.mark ? `${ui.mark.color} ${ui.mark.moment ? 'moment' : 'length'}` : null,
            ui.soft ? 'soft' : 'full',
          ],
        ];
      }),
    );
    expect(drawn).toEqual({
      image: ['Image', 'var(--timeline-visual)', 'var(--timeline-visual) length', 'soft'],
      video: ['Video', 'var(--timeline-visual)', 'var(--timeline-visual) length', 'full'],
      audio: ['Music', 'var(--timeline-audio)', 'var(--timeline-audio) length', 'full'],
      reveal: ['Sparkles', 'var(--timeline-time)', null, 'soft'],
      hint: ['Lightbulb', 'var(--warning)', 'var(--warning) moment', 'soft'],
      fifty: ['CircleSlash2', 'var(--warning)', 'var(--warning) moment', 'soft'],
      explanation: [
        'MessageCircle',
        'var(--timeline-explanation)',
        'var(--timeline-explanation) moment',
        'soft',
      ],
    });
  });

  it('only the reveal has a fill of its own: blurred to sharp, in its channel’s colour', () => {
    const mix = (color: string, percent: number) => `${color}@${percent}`;
    expect(kinds.filter((kind) => elementKindUi(kind).fill)).toEqual(['reveal']);
    expect(elementKindUi('reveal').fill!('C', mix)).toBe('linear-gradient(90deg, C@8, C@55)');
  });

  it.each([
    ['image', timed(), 'timeline.element.image', undefined],
    ['explanation', timed(), 'timeline.element.explanation', undefined],
    ['hint', timed(), 'timeline.element.hint', { seconds: 7 }],
    ['fifty', timed(), 'timeline.element.fifty', { seconds: 7 }],
    ['reveal', timed(), 'timeline.element.reveal', { seconds: 12 }],
    ['video', timed({ loop: true }), 'timeline.element.videoLoop', undefined],
    ['video', timed({ seconds: null }), 'timeline.element.unknown', undefined],
    ['video', timed({ sounds: true }), 'timeline.element.video', { seconds: 12 }],
    ['video', timed(), 'timeline.element.videoMuted', { seconds: 12 }],
    ['audio', timed({ seconds: null }), 'timeline.element.unknown', undefined],
    ['audio', timed({ sounds: true }), 'timeline.element.audio', { seconds: 12 }],
  ] as const)('%s says what it does (%#)', (kind, element, key, params) => {
    const { t, calls } = asked();
    elementKindUi(kind).tip(element, t);
    expect(calls).toEqual([[key, params]]);
    // A text the editor has.
    expect(at(key, en), key).toEqual(expect.any(String));
  });

  it('a sound’s shape says its length, the others their kind’s short name', () => {
    expect(kinds.filter((kind) => elementKindUi(kind).label)).toEqual(['audio']);
    expect(elementKindUi('audio').label!(timed())).toBe('12 s');
    expect(elementKindUi('audio').label!(timed({ seconds: null }))).toBe('');
    for (const kind of kinds.filter((k) => k !== 'audio')) {
      expect(at(`timeline.label.${kind}`, en), kind).toEqual(expect.any(String));
    }
  });

  it('a kind that costs points has its column in the report, and no other', () => {
    const costly = elementKinds
      .all()
      .filter((k) => k.penalty)
      .map((k) => k.name);
    expect(kinds.filter((kind) => elementKindUi(kind).report)).toEqual(costly);
    for (const kind of costly) {
      const header = elementKindUi(kind).report!.header;
      expect(at(header, sessions), header).toEqual(expect.any(String));
    }
  });

  it('a kind it was not told of is shown plainly, and breaks nothing', () => {
    const { t, calls } = asked();
    const ui = elementKindUi('acme.spark');
    expect(ui.icon).toBeTruthy();
    expect(ui.tip(timed(), t)).toBe('');
    expect(ui.label!(timed())).toBe('');
    expect(calls).toEqual([]);
    expect(ui.mark).toBeUndefined();
    expect(ui.report).toBeUndefined();
  });

  it('takes a new kind once: a name already taken is refused', () => {
    const spark = { ...elementKindUi('hint'), color: 'var(--primary)' };
    registerElementKindUi('test.spark', spark);
    expect(elementKindUi('test.spark')).toBe(spark);
    expect(() => registerElementKindUi('test.spark', spark)).toThrow(/already registered/);
    expect(() => registerElementKindUi('hint', spark)).toThrow(/already registered/);
  });
});
