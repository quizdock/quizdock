import {
  OptionColor,
  OptionShape,
  type PublicOption,
  type QuestionRevealPayload,
  type QuestionStartPayload,
  stepTypes,
} from '@quiz-dock/contracts';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MotionRoot } from './motion/motion-root';
import fr from '../i18n/locales/fr/live.json';
import {
  type AnswerDraft,
  AnswerControl,
  PhoneReveal,
  RevealAnswer,
  RoomReveal,
  answerModeLive,
  registerAnswerModeLive,
} from './answer-modes';

const COLORS = [OptionColor.Red, OptionColor.Blue, OptionColor.Yellow, OptionColor.Green];
const SHAPES = [OptionShape.Triangle, OptionShape.Diamond, OptionShape.Circle, OptionShape.Square];
const TEXTS = ['Paris', 'Lyon', 'Nice', 'Lille'];
const texts = (count = 3): PublicOption[] =>
  TEXTS.slice(0, count).map((text, i) => ({
    id: `o${i}`,
    text,
    color: COLORS[i],
    shape: SHAPES[i],
    media: null,
  }));
const pictures = (count = 2): PublicOption[] =>
  texts(count).map((o, i) => ({
    ...o,
    text: null,
    media: { url: `/api/v1/media/p${i}`, kind: 'image', alt: `Picture ${i}` },
  }));
const question = (type: string, over: Partial<QuestionStartPayload> = {}) =>
  ({ questionIndex: 0, type, prompt: 'Where?', options: texts(), ...over }) as QuestionStartPayload;
const reveal = (over: Partial<QuestionRevealPayload> = {}) =>
  ({
    distribution: { o0: 3, o1: 1 },
    correctOptionIds: ['o0'],
    correctValue: null,
    ...over,
  }) as QuestionRevealPayload;
const draft = (over: Partial<AnswerDraft> = {}): AnswerDraft => ({
  selected: [],
  order: [],
  setOrder: vi.fn(),
  typed: '',
  setTyped: vi.fn(),
  ...over,
});
const control = (
  q: QuestionStartPayload,
  over: Partial<Parameters<typeof AnswerControl>[0]> = {},
) => {
  const props = { onPick: vi.fn(), submit: vi.fn(), draft: draft(), remote: false, ...over };
  const view = render(<AnswerControl question={q} {...props} />);
  return { ...props, ...view };
};
const send = () => screen.getByRole('button', { name: fr.player.submitAnswer });

describe('how an answer mode plays on the live screens (SPECIFICATIONS-STEP-MODEL §3)', () => {
  it('every mode a type answers by has its own', () => {
    const modes = [
      ...new Set(stepTypes.all().flatMap((d) => (d.answerMode ? [d.answerMode] : []))),
    ];
    expect(modes.sort()).toEqual(['input', 'order', 'pick']);
    const unknown = answerModeLive('acme.locate');
    for (const mode of modes) expect(answerModeLive(mode), mode).not.toBe(unknown);
    expect(answerModeLive(null)).toBe(unknown);
  });

  it('only tiles to tap are pinned to the bottom of the phone', () => {
    expect(
      ['pick', 'order', 'input', 'acme.locate'].map((mode) => answerModeLive(mode).pinned),
    ).toEqual([true, false, false, false]);
  });

  it('takes a new mode once: a name already taken is refused', () => {
    const locate = { ...answerModeLive('input'), pinned: true };
    registerAnswerModeLive('test.locate', locate);
    expect(answerModeLive('test.locate')).toBe(locate);
    expect(() => registerAnswerModeLive('test.locate', locate)).toThrow(/already registered/);
    expect(() => registerAnswerModeLive('pick', locate)).toThrow(/already registered/);
  });
});

describe('the phone’s control, by answer mode', () => {
  it('a choice in the room is tiles to tap, without the texts the projection shows', () => {
    const { onPick, submit } = control(question('single_choice'));
    expect(screen.queryByText('Paris')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Lyon' }));
    expect(onPick).toHaveBeenCalledWith('o1');
    // One right answer: the tap sends, no button.
    expect(screen.queryByRole('button', { name: fr.player.submitAnswer })).toBeNull();
    expect(submit).not.toHaveBeenCalled();
  });

  it('at a distance the tiles carry their texts', () => {
    control(question('single_choice'), { remote: true });
    expect(screen.getByText('Paris')).toBeInTheDocument();
  });

  it('pictures are the answers, in the room as at a distance', () => {
    for (const remote of [false, true]) {
      const { onPick, unmount } = control(question('image_choice', { options: pictures() }), {
        remote,
      });
      expect(screen.getAllByRole('img').map((img) => img.getAttribute('alt'))).toEqual([
        'Picture 0',
        'Picture 1',
      ]);
      fireEvent.click(screen.getByRole('button', { name: 'Picture 1' }));
      expect(onPick).toHaveBeenCalledWith('o1');
      unmount();
    }
  });

  it('several may be right: the ticks are sent by the button, none ticked it waits', () => {
    const none = control(question('multiple_choice'));
    expect(send()).toBeDisabled();
    none.unmount();
    const { submit } = control(question('multiple_choice'), {
      draft: draft({ selected: ['o0', 'o2'] }),
    });
    expect(screen.getByRole('button', { name: 'Paris' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Lyon' })).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(send());
    expect(submit).toHaveBeenCalledWith(['o0', 'o2']);
  });

  it('several pictures to pick are sent by the button too, one picture by its tap', () => {
    const several = control(
      question('image_choice', { options: pictures(), multiSelect: true } as never),
      { draft: draft({ selected: ['o1'] }) },
    );
    fireEvent.click(send());
    expect(several.submit).toHaveBeenCalledWith(['o1']);
    several.unmount();
    control(question('image_choice', { options: pictures() }));
    expect(screen.queryByRole('button', { name: fr.player.submitAnswer })).toBeNull();
  });

  it('an answer the 50:50 struck is not picked', () => {
    const { onPick } = control(question('single_choice'), { struckIds: ['o1'] });
    const struck = screen.getByRole('button', { name: /Lyon/ });
    expect(struck).toBeDisabled();
    fireEvent.click(struck);
    expect(onPick).not.toHaveBeenCalled();
  });

  it('an order is the options to move, sent as they stand', () => {
    const untouched = control(question('ordering'));
    fireEvent.click(send());
    // Never moved: the options' own order.
    expect(untouched.submit).toHaveBeenCalledWith(['o0', 'o1', 'o2']);
    untouched.unmount();
    const moved = control(question('ordering'), { draft: draft({ order: ['o2', 'o0', 'o1'] }) });
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      expect.stringContaining('Nice'),
      expect.stringContaining('Paris'),
      expect.stringContaining('Lyon'),
    ]);
    fireEvent.click(send());
    expect(moved.submit).toHaveBeenCalledWith(['o2', 'o0', 'o1']);
  });

  it('a number is typed in a numeric field, and sent as a number once it is one', () => {
    const empty = control(question('numeric', { options: undefined }));
    const field = screen.getByPlaceholderText(fr.player.answerNumberPlaceholder);
    expect(field).toHaveAttribute('type', 'number');
    expect(field).toHaveAttribute('inputmode', 'decimal');
    expect(send()).toBeDisabled();
    fireEvent.change(field, { target: { value: '4' } });
    expect(empty.draft.setTyped).toHaveBeenCalledWith('4');
    empty.unmount();
    const { submit } = control(question('numeric', { options: undefined }), {
      draft: draft({ typed: ' 42.5 ' }),
    });
    fireEvent.click(send());
    expect(submit).toHaveBeenCalledWith(42.5);
  });

  it('a text is typed in a text field, and sent trimmed; blank, it waits', () => {
    const blank = control(question('text_input', { options: undefined }), {
      draft: draft({ typed: '   ' }),
    });
    const field = screen.getByPlaceholderText(fr.player.answerPlaceholder);
    expect(field).toHaveAttribute('type', 'text');
    expect(send()).toBeDisabled();
    blank.unmount();
    const { submit } = control(question('text_input', { options: undefined }), {
      draft: draft({ typed: '  Paris ' }),
    });
    fireEvent.click(send());
    expect(submit).toHaveBeenCalledWith('Paris');
  });

  it('a choice or an order without options cannot be answered, and says so', () => {
    for (const type of ['single_choice', 'ordering']) {
      const { unmount } = control(question(type, { options: [] }));
      expect(screen.getByText(fr.player.unsupportedType)).toBeInTheDocument();
      unmount();
    }
  });

  it('a type from elsewhere is tiles to tap when it has options, else says it cannot', () => {
    const { onPick, unmount } = control(question('acme.hotspot'));
    fireEvent.click(screen.getByRole('button', { name: 'Paris' }));
    expect(onPick).toHaveBeenCalledWith('o0');
    unmount();
    control(question('acme.hotspot', { options: undefined }));
    expect(screen.getByText(fr.player.unsupportedType)).toBeInTheDocument();
  });
});

describe('the answer revealed, by answer mode', () => {
  it('a choice shows each option with its share of the answers', () => {
    const { container } = render(
      <RevealAnswer question={question('single_choice')} reveal={reveal()} />,
    );
    expect(container.querySelector('.qd-distribution')).not.toBeNull();
    expect(screen.getByText('Paris')).toBeInTheDocument();
    // Three answers of four on the first, one on the second, none on the third.
    expect(
      [...container.querySelectorAll<HTMLElement>('[data-fill]')].map((bar) => bar.style.width),
    ).toEqual(['75%', '25%', '0%']);
  });

  it('an order says the right one by the options’ texts', () => {
    const { container } = render(
      <RevealAnswer
        question={question('ordering')}
        reveal={reveal({ correctValue: ['o2', 'o0', 'o1'] })}
      />,
    );
    expect(container.textContent).toBe(`${fr.reveal.goodOrder} Nice → Paris → Lyon`);
  });

  it('a typed answer says the right value, the accepted ones joined', () => {
    const one = render(
      <RevealAnswer
        question={question('numeric', { options: undefined })}
        reveal={reveal({ correctValue: 42 })}
      />,
    );
    expect(one.container.textContent).toBe(`${fr.reveal.goodAnswer} 42`);
    one.unmount();
    const several = render(
      <RevealAnswer
        question={question('text_input', { options: undefined })}
        reveal={reveal({ correctValue: ['Paris', 'Paname'] })}
      />,
    );
    expect(several.container.textContent).toBe(`${fr.reveal.goodAnswer} Paris ou Paname`);
  });

  it('a numeric answer lists the closest ones under it', () => {
    render(
      <RevealAnswer
        question={question('numeric', { options: undefined })}
        reveal={reveal({
          correctValue: 42,
          closest: [{ rank: 1, nickname: 'Hana', avatar: '', value: 41, distance: 1, points: 900 }],
        } as never)}
      />,
    );
    expect(screen.getByText(fr.reveal.closestTitle)).toBeInTheDocument();
    expect(screen.getByText('Hana')).toBeInTheDocument();
  });

  it('without options, a choice or an order still says the right value', () => {
    for (const type of ['single_choice', 'ordering', 'acme.hotspot']) {
      const { container, unmount } = render(
        <RevealAnswer
          question={question(type, { options: undefined })}
          reveal={reveal({ correctValue: 'Paris' })}
        />,
      );
      expect(container.textContent, type).toBe(`${fr.reveal.goodAnswer} Paris`);
      unmount();
    }
  });
});

describe('the answer revealed on the room’s screens', () => {
  const counted = (container: HTMLElement) =>
    [...container.querySelectorAll('[data-correct]')].map((el) => el.getAttribute('data-correct'));

  it('a choice’s tiles stay where they were, the right one marked; larger on the projection', () => {
    const projected = render(
      <RoomReveal question={question('single_choice')} reveal={reveal()} surface="screen" />,
    );
    expect(counted(projected.container)).toEqual(['true', 'false', 'false']);
    expect(projected.container.querySelector('.qd-answers')?.parentElement).toHaveClass(
      'w-full',
      'text-[1.2em]',
    );
    expect(projected.container.querySelector('.qd-distribution')).toBeNull();
    projected.unmount();
    const console_ = render(
      <RoomReveal question={question('single_choice')} reveal={reveal()} surface="console" />,
    );
    expect(counted(console_.container)).toEqual(['true', 'false', 'false']);
    expect(console_.container.firstElementChild).toHaveClass('qd-answers');
  });

  it('compares counts from a common baseline and falls back when the grid needs the space', async () => {
    let measure!: () => void;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          measure = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    try {
      const { container, rerender } = render(
        <RoomReveal question={question('single_choice')} reveal={reveal()} surface="screen" />,
        { wrapper: MotionRoot },
      );
      const area = container.firstElementChild as HTMLElement;
      area.style.fontSize = '20px';
      Object.defineProperties(area, {
        clientWidth: { value: 800 },
        clientHeight: { value: 500 },
      });
      const tiles = container.querySelector('.qd-answers')!.parentElement!;
      let height = 200;
      Object.defineProperty(tiles, 'offsetHeight', { get: () => height });
      act(() => measure());
      const chart = () => container.querySelector('.qd-answer-chart');
      expect([...chart()!.children].map((bar) => bar.textContent)).toEqual(['3', '1', '0']);
      await waitFor(() =>
        expect(chart()!.querySelector('.bg-answer-red')).toHaveStyle({ height: '100%' }),
      );
      expect(chart()!.querySelector('.bg-answer-yellow')).toHaveStyle({ height: '0%' });
      expect(tiles.querySelector('[data-color="blue"]')).toHaveAttribute('aria-label', 'Lyon · 1');
      expect(tiles.querySelector('[data-color="blue"]')).toHaveTextContent('25');
      expect(tiles.querySelector('[data-color="blue"]')).not.toHaveClass('text-answer-off-text');

      rerender(
        <RoomReveal
          question={question('poll')}
          reveal={reveal({ distribution: {}, correctOptionIds: [] })}
          surface="screen"
        />,
      );
      expect(chart()).toHaveTextContent('000');
      await waitFor(() =>
        expect(chart()!.querySelector('.bg-answer-red')).toHaveStyle({ height: '0%' }),
      );
      expect(tiles.querySelector('[data-correct="true"]')).toBeNull();

      height = 410;
      act(() => measure());
      expect(chart()).toBeNull();
      expect(tiles.querySelector('[data-color="blue"]')).toHaveClass('text-answer-off-text');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('pictures stay where they were: fitted to the projection, narrow on the console', () => {
    const q = question('image_choice', { options: pictures() });
    const projected = render(<RoomReveal question={q} reveal={reveal()} surface="screen" />);
    expect(screen.getAllByRole('img')).toHaveLength(2);
    expect(projected.container.querySelector('.flex-1')).not.toBeNull();
    expect(projected.container.querySelector('.max-w-xl')).toBeNull();
    projected.unmount();
    const console_ = render(<RoomReveal question={q} reveal={reveal()} surface="console" />);
    expect(screen.getAllByRole('img')).toHaveLength(2);
    expect(console_.container.querySelector('.max-w-xl')).not.toBeNull();
  });

  it('an order and a typed answer are said there as anywhere', () => {
    for (const surface of ['screen', 'console'] as const) {
      const order = render(
        <RoomReveal
          question={question('ordering')}
          reveal={reveal({ correctValue: ['o1', 'o0', 'o2'] })}
          surface={surface}
        />,
      );
      expect(order.container.textContent).toBe(`${fr.reveal.goodOrder} Lyon → Paris → Nice`);
      order.unmount();
      const typed = render(
        <RoomReveal
          question={question('text_input', { options: undefined })}
          reveal={reveal({ correctValue: ['Paris'] })}
          surface={surface}
        />,
      );
      expect(typed.container.textContent).toBe(`${fr.reveal.goodAnswer} Paris`);
      typed.unmount();
    }
  });
});

describe('the answer revealed on the phone, with what its participant answered', () => {
  const said = (answer: string) => `${fr.reveal.yourAnswer} ${answer}`;

  it('a choice lists the answers, the participant’s and the right one marked', () => {
    const { container } = render(
      <PhoneReveal question={question('single_choice')} reveal={reveal()} yourAnswer="o1" />,
    );
    const list = container.querySelector('[data-layout="list"]')!;
    expect(container.firstElementChild).toBe(list);
    const rows = [...list.querySelectorAll('li')];
    expect(rows.map((li) => li.getAttribute('data-correct'))).toEqual(['true', 'false', 'false']);
    expect(rows.map((li) => li.hasAttribute('data-picked'))).toEqual([false, true, false]);
    expect(container.querySelector('.qd-distribution')).toBeNull();
    expect(container.textContent).not.toContain(fr.reveal.yourAnswer);
  });

  it('an order says the one sent by the options’ texts, over the right one', () => {
    const { container } = render(
      <PhoneReveal
        question={question('ordering')}
        reveal={reveal({ correctValue: ['o0', 'o1', 'o2'] })}
        yourAnswer={['o2', 'o1', 'o0']}
      />,
    );
    expect(container.textContent).toBe(
      `${said('Nice → Lyon → Paris')}${fr.reveal.goodOrder} Paris → Lyon → Nice`,
    );
  });

  it('a typed answer says what was sent, over the right value', () => {
    const { container } = render(
      <PhoneReveal
        question={question('numeric', { options: undefined })}
        reveal={reveal({ correctValue: 42 })}
        yourAnswer={40}
      />,
    );
    expect(container.textContent).toBe(`${said('40')}${fr.reveal.goodAnswer} 42`);
  });

  it('nothing sent, nothing said: the right answer alone', () => {
    for (const type of ['ordering', 'text_input']) {
      const { container, unmount } = render(
        <PhoneReveal
          question={question(type, type === 'ordering' ? {} : { options: undefined })}
          reveal={reveal({ correctValue: ['o0', 'o1', 'o2'] })}
          yourAnswer={null}
        />,
      );
      expect(container.textContent, type).not.toContain(fr.reveal.yourAnswer);
      unmount();
    }
  });

  it('several picked are each marked in the list; none sent, none marked', () => {
    const picked = (answer: string[] | null) => {
      const { container, unmount } = render(
        <PhoneReveal
          question={question('multiple_choice')}
          reveal={reveal({ correctOptionIds: ['o0', 'o2'] })}
          yourAnswer={answer}
        />,
      );
      const marks = [...container.querySelectorAll('li')].map((li) =>
        li.hasAttribute('data-picked'),
      );
      unmount();
      return marks;
    };
    expect(picked(['o1', 'o2'])).toEqual([false, true, true]);
    expect(picked(null)).toEqual([false, false, false]);
  });

  it('a choice without options says the one value sent, never a list', () => {
    const one = render(
      <PhoneReveal
        question={question('single_choice', { options: [] })}
        reveal={reveal({ correctValue: 'Paris' })}
        yourAnswer="Lyon"
      />,
    );
    expect(one.container.textContent).toBe(`${said('Lyon')}${fr.reveal.goodAnswer} Paris`);
    one.unmount();
    const several = render(
      <PhoneReveal
        question={question('multiple_choice', { options: [] })}
        reveal={reveal({ correctValue: 'Paris' })}
        yourAnswer={['a', 'b']}
      />,
    );
    expect(several.container.textContent).toBe(`${fr.reveal.goodAnswer} Paris`);
  });
});
