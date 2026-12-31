import {
  OptionColor,
  OptionShape,
  type LiveChoice,
  type LiveValue,
  QUESTION_TYPES,
  type QuestionRevealPayload,
  type QuestionStartPayload,
} from '@quiz-dock/contracts';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import en from '../i18n/locales/en/live.json';
import {
  type AnswerDraft,
  AnswerControl,
  PhoneReveal,
  Answers,
  RevealAnswer,
  RoomReveal,
  interactionScreens,
  registerInteractionScreens,
} from './screens';
import { interactionOf, revealed } from '../test/live';

const COLORS = [OptionColor.Red, OptionColor.Blue, OptionColor.Yellow, OptionColor.Green];
const SHAPES = [OptionShape.Triangle, OptionShape.Diamond, OptionShape.Circle, OptionShape.Square];
const TEXTS = ['Paris', 'Lyon', 'Nice', 'Lille'];
const texts = (count = 3): LiveChoice[] =>
  TEXTS.slice(0, count).map((text, i) => ({
    id: `o${i}`,
    text,
    color: COLORS[i],
    shape: SHAPES[i],
  }));
const pictures = (count = 2): LiveChoice[] =>
  texts(count).map((o, i) => ({
    ...o,
    text: '',
    picture: { src: `/api/v1/media/p${i}`, alt: `Picture ${i}` },
  }));
/** The types answered by typing offer nothing to pick. */
const typed = (type: string) => type === 'numeric' || type === 'text_input';
const question = (type: string, choices = typed(type) ? [] : texts(), several = false) =>
  ({
    questionIndex: 0,
    type,
    prompt: 'Where?',
    interaction: interactionOf(type, choices, several),
  }) as unknown as QuestionStartPayload;
const reveal = (correct: LiveValue[] = ['o0'], over: Partial<QuestionRevealPayload> = {}) =>
  revealed(correct, { o0: 3, o1: 1 }, over);
const draft = (over: Partial<AnswerDraft> = {}): AnswerDraft => ({
  selected: [],
  setSelected: vi.fn(),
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
const send = () => screen.getByRole('button', { name: en.player.submitAnswer });

describe('how an interaction plays on the live screens (SPECIFICATIONS-ANSWER-MODEL §8 ter)', () => {
  it('every interaction QuizDock’s types are answered by has its own', () => {
    const kinds = [...new Set(QUESTION_TYPES.map((type) => interactionOf(type).kind))];
    expect(kinds.sort()).toEqual(['choice', 'match', 'order', 'textEntry']);
    const unknown = interactionScreens('hotspot');
    for (const kind of kinds) expect(interactionScreens(kind), kind).not.toBe(unknown);
    // An item the server could not read has no kind.
    expect(interactionScreens('')).toBe(unknown);
  });

  it('only tiles to tap are pinned to the bottom of the phone', () => {
    expect(
      ['choice', 'match', 'order', 'textEntry', 'hotspot'].map(
        (kind) => interactionScreens(kind).pinned,
      ),
    ).toEqual([true, true, false, false, false]);
  });

  it('takes a new kind once: one already taken is refused', () => {
    const locate = { ...interactionScreens('textEntry'), pinned: true };
    registerInteractionScreens('test.locate', locate);
    expect(interactionScreens('test.locate')).toBe(locate);
    expect(() => registerInteractionScreens('test.locate', locate)).toThrow(/already registered/);
    expect(() => registerInteractionScreens('choice', locate)).toThrow(/already registered/);
  });

  it('a kind no screen draws says so everywhere, whatever it offers, and shows no raw value', () => {
    const q = question('hotspot');
    const right = reveal(['A1 B2']);
    const screens = {
      phone: <PhoneReveal question={q} reveal={right} yourAnswer="A1 B2" />,
      projection: <RoomReveal question={q} reveal={right} surface="screen" />,
      console: <RoomReveal question={q} reveal={right} surface="console" />,
      preview: <RevealAnswer question={q} reveal={right} />,
      'projection, running': <Answers question={q} surface="screen" />,
      'console, running': <Answers question={q} surface="console" />,
      'phone preview, running': <Answers question={q} surface="phone" />,
    };
    for (const [where, shown] of Object.entries(screens)) {
      const { container, unmount } = render(shown);
      expect(container.textContent, where).toBe(en.player.unsupportedType);
      unmount();
    }
    const { container } = control(q);
    expect(container.textContent).toBe(en.player.unsupportedType);
  });
});

describe('what a screen shows of the answers while the question runs', () => {
  const shown = (q: QuestionStartPayload, surface: 'screen' | 'console' | 'phone') => {
    const { container, unmount } = render(
      <Answers question={q} surface={surface} highlightIds={['o0']} struckIds={['o1']} />,
    );
    const seen = {
      text: container.textContent,
      tiles: container.querySelectorAll('.qd-answer').length,
      pictures: container.querySelectorAll('img').length,
      buttons: container.querySelectorAll('button').length,
      struck: container.querySelectorAll('[data-struck]').length,
      highlighted: container.querySelectorAll('.outline-success').length,
      input: container.querySelectorAll('input:disabled').length,
    };
    unmount();
    return seen;
  };

  it('choices are tiles in the room, the right one outlined for the host alone', () => {
    for (const type of ['single_choice', 'ordering']) {
      const q = question(type);
      expect(shown(q, 'screen'), type).toMatchObject({ tiles: 3, struck: 1, highlighted: 0 });
      expect(shown(q, 'screen').text).toContain('Paris');
      expect(shown(q, 'console'), type).toMatchObject({ tiles: 3, struck: 1, highlighted: 1 });
      // A phone's preview: its tiles without their words, nothing to tap.
      expect(shown(q, 'phone'), type).toMatchObject({ tiles: 3, buttons: 0, text: '' });
    }
  });

  it('pictures are shown on each, the right one outlined for the host alone', () => {
    const q = question('image_choice', pictures());
    expect(shown(q, 'screen')).toMatchObject({ pictures: 2, struck: 1, highlighted: 0 });
    expect(shown(q, 'console')).toMatchObject({ pictures: 2, struck: 1, highlighted: 1 });
    expect(shown(q, 'phone')).toMatchObject({ pictures: 2, buttons: 0 });
  });

  it('a typed answer says where it is given', () => {
    for (const type of ['numeric', 'text_input']) {
      expect(shown(question(type), 'screen').text).toBe(en.screen.answerOnPhone);
      expect(shown(question(type), 'console').text).toBe(en.control.freeAnswer);
      expect(shown(question(type), 'phone').input).toBe(1);
    }
  });
});

describe('the phone’s control, by interaction', () => {
  it('a choice in the room is tiles to tap, without the texts the projection shows', () => {
    const { onPick, submit } = control(question('single_choice'));
    expect(screen.queryByText('Paris')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Lyon' }));
    expect(onPick).toHaveBeenCalledWith('o1');
    // One right answer: the tap sends, no button.
    expect(screen.queryByRole('button', { name: en.player.submitAnswer })).toBeNull();
    expect(submit).not.toHaveBeenCalled();
  });

  it('at a distance the tiles carry their texts', () => {
    control(question('single_choice'), { remote: true });
    expect(screen.getByText('Paris')).toBeInTheDocument();
  });

  it('pictures are the answers, in the room as at a distance', () => {
    for (const remote of [false, true]) {
      const { onPick, unmount } = control(question('image_choice', pictures()), {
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
    const several = control(question('image_choice', pictures(), true), {
      draft: draft({ selected: ['o1'] }),
    });
    fireEvent.click(send());
    expect(several.submit).toHaveBeenCalledWith(['o1']);
    several.unmount();
    control(question('image_choice', pictures()));
    expect(screen.queryByRole('button', { name: en.player.submitAnswer })).toBeNull();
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
    const empty = control(question('numeric'));
    const field = screen.getByPlaceholderText(en.player.answerNumberPlaceholder);
    expect(field).toHaveAttribute('type', 'number');
    expect(field).toHaveAttribute('inputmode', 'decimal');
    expect(send()).toBeDisabled();
    fireEvent.change(field, { target: { value: '4' } });
    expect(empty.draft.setTyped).toHaveBeenCalledWith('4');
    empty.unmount();
    const { submit } = control(question('numeric'), {
      draft: draft({ typed: ' 42.5 ' }),
    });
    fireEvent.click(send());
    expect(submit).toHaveBeenCalledWith(42.5);
  });

  it('a text is typed in a text field, and sent trimmed; blank, it waits', () => {
    const blank = control(question('text_input'), {
      draft: draft({ typed: '   ' }),
    });
    const field = screen.getByPlaceholderText(en.player.answerPlaceholder);
    expect(field).toHaveAttribute('type', 'text');
    expect(send()).toBeDisabled();
    blank.unmount();
    const { submit } = control(question('text_input'), {
      draft: draft({ typed: '  Paris ' }),
    });
    fireEvent.click(send());
    expect(submit).toHaveBeenCalledWith('Paris');
  });

  it('a choice or an order without options cannot be answered, and says so', () => {
    for (const type of ['single_choice', 'ordering']) {
      const { unmount } = control(question(type, []));
      expect(screen.getByText(en.player.unsupportedType)).toBeInTheDocument();
      unmount();
    }
  });
});

describe('the answer revealed, by interaction', () => {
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
      <RevealAnswer question={question('ordering')} reveal={reveal(['o2', 'o0', 'o1'])} />,
    );
    expect(container.textContent).toBe(`${en.reveal.goodOrder} Nice → Paris → Lyon`);
  });

  it('a typed answer says the right value, the accepted ones joined', () => {
    const one = render(<RevealAnswer question={question('numeric')} reveal={reveal([42])} />);
    expect(one.container.textContent).toBe(`${en.reveal.goodAnswer} 42`);
    one.unmount();
    const several = render(
      <RevealAnswer question={question('text_input')} reveal={reveal(['Paris', 'Paname'])} />,
    );
    expect(several.container.textContent).toBe(`${en.reveal.goodAnswer} Paris or Paname`);
  });

  it('a numeric answer lists the closest ones under it', () => {
    render(
      <RevealAnswer
        question={question('numeric')}
        reveal={reveal([42], {
          closest: [{ rank: 1, nickname: 'Hana', avatar: '', value: 41, distance: 1, points: 900 }],
        })}
      />,
    );
    expect(screen.getByText(en.reveal.closestTitle)).toBeInTheDocument();
    expect(screen.getByText('Hana')).toBeInTheDocument();
  });
});

describe('the answer revealed on the room’s screens', () => {
  it('each count is a share of the people, who may have given several', () => {
    // Five people: four gave the first two, one the third.
    const several = revealed(
      ['o0', 'o1'],
      { o0: 4, o1: 4, o2: 1 },
      { tally: { answered: 5, right: 4, counts: { o0: 4, o1: 4, o2: 1 } } },
    );
    const q = question('multiple_choice');
    const room = render(<RoomReveal question={q} reveal={several} surface="screen" />);
    const shares = [...room.container.querySelectorAll('.qd-answer .tabular-nums > span')];
    expect(shares.map((el) => el.textContent?.replace(/\s/g, ''))).toEqual(['80%', '80%', '20%']);
    room.unmount();
    const { container } = render(<RevealAnswer question={q} reveal={several} />);
    expect(
      [...container.querySelectorAll<HTMLElement>('[data-fill]')].map((bar) => bar.style.width),
    ).toEqual(['80%', '80%', '20%']);
  });

  const counted = (container: HTMLElement) =>
    [...container.querySelectorAll('[data-correct]')].map((el) => el.getAttribute('data-correct'));

  /** Whether the answers sit in a text size of their own, which sizes them. */
  const larger = (container: HTMLElement) =>
    container.querySelector('.qd-answers')!.parentElement!.closest('[class*="text-live-"]') !==
    null;

  it('a choice’s tiles stay where they were, the right one marked; larger on the projection', () => {
    const projected = render(
      <RoomReveal question={question('single_choice')} reveal={reveal()} surface="screen" />,
    );
    expect(counted(projected.container)).toEqual(['true', 'false', 'false']);
    expect(larger(projected.container)).toBe(true);
    expect(projected.container.querySelector('.qd-distribution')).toBeNull();
    projected.unmount();
    const console_ = render(
      <RoomReveal question={question('single_choice')} reveal={reveal()} surface="console" />,
    );
    expect(counted(console_.container)).toEqual(['true', 'false', 'false']);
    expect(larger(console_.container)).toBe(false);
  });

  it('pictures stay where they were: fitted to the projection’s height, not on the console', () => {
    // The grid worked out from its container's two sides (`screenFitWidth`).
    const fitted = (container: HTMLElement) =>
      container.querySelector<HTMLElement>('.qd-answers')!.style.width !== '';
    const q = question('image_choice', pictures());
    const projected = render(<RoomReveal question={q} reveal={reveal()} surface="screen" />);
    expect(screen.getAllByRole('img')).toHaveLength(2);
    expect(fitted(projected.container)).toBe(true);
    projected.unmount();
    const console_ = render(<RoomReveal question={q} reveal={reveal()} surface="console" />);
    expect(screen.getAllByRole('img')).toHaveLength(2);
    expect(fitted(console_.container)).toBe(false);
  });

  it('an order and a typed answer are said there as anywhere', () => {
    for (const surface of ['screen', 'console'] as const) {
      const order = render(
        <RoomReveal
          question={question('ordering')}
          reveal={reveal(['o1', 'o0', 'o2'])}
          surface={surface}
        />,
      );
      expect(order.container.textContent).toBe(`${en.reveal.goodOrder} Lyon → Paris → Nice`);
      order.unmount();
      const typed = render(
        <RoomReveal
          question={question('text_input')}
          reveal={reveal(['Paris'])}
          surface={surface}
        />,
      );
      expect(typed.container.textContent).toBe(`${en.reveal.goodAnswer} Paris`);
      typed.unmount();
    }
  });
});

describe('the answer revealed on the phone, with what its participant answered', () => {
  const said = (answer: string) => `${en.reveal.yourAnswer} ${answer}`;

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
    expect(container.textContent).not.toContain(en.reveal.yourAnswer);
  });

  it('an order says the one sent by the options’ texts, over the right one', () => {
    const { container } = render(
      <PhoneReveal
        question={question('ordering')}
        reveal={reveal(['o0', 'o1', 'o2'])}
        yourAnswer={['o2', 'o1', 'o0']}
      />,
    );
    expect(container.textContent).toBe(
      `${said('Nice → Lyon → Paris')}${en.reveal.goodOrder} Paris → Lyon → Nice`,
    );
  });

  it('a typed answer says what was sent, over the right value', () => {
    const { container } = render(
      <PhoneReveal question={question('numeric')} reveal={reveal([42])} yourAnswer={40} />,
    );
    expect(container.textContent).toBe(`${said('40')}${en.reveal.goodAnswer} 42`);
  });

  it('nothing sent, nothing said: the right answer alone', () => {
    for (const type of ['ordering', 'text_input']) {
      const { container, unmount } = render(
        <PhoneReveal
          question={question(type)}
          reveal={reveal(['o0', 'o1', 'o2'])}
          yourAnswer={null}
        />,
      );
      expect(container.textContent, type).not.toContain(en.reveal.yourAnswer);
      unmount();
    }
  });

  it('several picked are each marked in the list; none sent, none marked', () => {
    const picked = (answer: string[] | null) => {
      const { container, unmount } = render(
        <PhoneReveal
          question={question('multiple_choice')}
          reveal={reveal(['o0', 'o2'])}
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
});
