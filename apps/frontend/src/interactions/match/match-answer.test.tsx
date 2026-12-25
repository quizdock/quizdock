import {
  OptionColor,
  OptionShape,
  type LiveChoice,
  type QuestionStartPayload,
} from '@quiz-dock/contracts';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import i18n from '../../i18n';
import { interactionOf, revealed } from '../../test/live';
import { AnswerControl, Answers, PhoneReveal, RoomReveal } from '../screens';

const COLORS = [OptionColor.Green, OptionColor.Red, OptionColor.Blue];
const SHAPES = [OptionShape.Square, OptionShape.Triangle, OptionShape.Diamond];
const left = (id: string, text: string, i: number): LiveChoice => ({
  id,
  text,
  set: 0,
  color: COLORS[i],
  shape: SHAPES[i],
});
const right = (id: string, text: string): LiveChoice => ({ id, text, set: 1 });
const CHOICES = [
  left('F', 'France', 0),
  left('I', 'Italy', 1),
  left('S', 'Spain', 2),
  right('M_1', 'Madrid'),
  right('M_2', 'Paris'),
  right('M_3', 'Rome'),
];
const KEY = ['F M_2', 'I M_3', 'S M_1'];
const question = {
  questionIndex: 0,
  type: 'matching',
  prompt: 'Which?',
  interaction: interactionOf('matching', CHOICES),
} as unknown as QuestionStartPayload;

/** The phone's page, which keeps the draft. */
function Phone({ submit }: { submit: (answer: unknown) => void }) {
  const [selected, setSelected] = useState<string[]>([]);
  return (
    <AnswerControl
      question={question}
      draft={{
        selected,
        setSelected,
        order: [],
        setOrder: vi.fn(),
        typed: '',
        setTyped: vi.fn(),
      }}
      onPick={vi.fn()}
      submit={submit}
      remote={false}
    />
  );
}
const tile = (name: string) => screen.getByRole('button', { name });
const tap = (...names: string[]) => names.forEach((name) => fireEvent.click(tile(name)));
const held = () =>
  screen.queryAllByRole('button', { pressed: true }).map((b) => b.getAttribute('aria-label'));

describe('two lists to pair (SPECIFICATIONS-ANSWER-MODEL §8 quinquies)', () => {
  beforeAll(() => i18n.changeLanguage('en'));

  it('pairs an item tapped with the next one of the other list, and holds the next to pair', () => {
    const submit = vi.fn();
    render(<Phone submit={submit} />);
    const send = tile('Submit my answer');
    expect(send).toBeDisabled();
    tap('France', 'Paris');
    expect(tile('Paris, paired with France')).toHaveAttribute('data-color', 'green');
    expect(tile('France, paired with Paris')).toBeInTheDocument();
    expect(held()).toEqual(['Italy']);
    tap('Rome', 'Madrid');
    expect(held()).toEqual([]);
    expect(send).toBeEnabled();
    fireEvent.click(send);
    expect(submit).toHaveBeenCalledWith(KEY);
  });

  it('keeps the item it offers when it is tapped: item then match, pair after pair', () => {
    render(<Phone submit={vi.fn()} />);
    tap('France', 'Paris', 'Italy');
    expect(held()).toEqual(['Italy']);
    tap('Rome', 'Spain', 'Madrid');
    expect(tile('Rome, paired with Italy')).toBeInTheDocument();
    expect(tile('Madrid, paired with Spain')).toBeInTheDocument();
  });

  it('starts from either list; a tap again lets go', () => {
    render(<Phone submit={vi.fn()} />);
    tap('Madrid');
    expect(held()).toEqual(['Madrid']);
    tap('Madrid');
    expect(held()).toEqual([]);
    tap('Rome', 'Madrid', 'Spain');
    expect(tile('Madrid, paired with Spain')).toBeInTheDocument();
    expect(tile('Rome')).not.toHaveAttribute('data-color');
  });

  it('frees a paired item tapped, and takes one from its pair for another', () => {
    render(<Phone submit={vi.fn()} />);
    tap('France', 'Rome');
    expect(held()).toEqual(['Italy']);
    // Italy is held: it takes Rome from France, which is held in its turn.
    tap('Rome, paired with France');
    expect(tile('Rome, paired with Italy')).toBeInTheDocument();
    expect(held()).toEqual(['France']);
    // Nothing held (France confirmed, then let go): a paired item tapped is free again,
    // the first list's one held.
    tap('France', 'France', 'Rome, paired with Italy');
    expect(tile('Rome')).not.toHaveAttribute('data-color');
    expect(held()).toEqual(['Italy']);
  });

  it('shows both lists while the question runs, and nothing of their pairs', () => {
    for (const surface of ['screen', 'console', 'phone'] as const) {
      const { container, unmount } = render(<Answers question={question} surface={surface} />);
      const tiles = [...container.querySelectorAll('.qd-answer')];
      expect(tiles.map((el) => el.textContent)).toEqual([
        'France',
        'Madrid',
        'Italy',
        'Paris',
        'Spain',
        'Rome',
      ]);
      expect(tiles.map((el) => el.getAttribute('data-color'))).toEqual([
        'green',
        null,
        'red',
        null,
        'blue',
        null,
      ]);
      expect(screen.queryAllByRole('button')).toEqual([]);
      unmount();
    }
  });

  it('reveals each item beside its own, with how many made the pair', () => {
    const reveal = revealed(KEY, undefined, {
      tally: { answered: 5, right: 2, counts: { 'F M_2': 4, 'I M_3': 5, 'F M_1': 1 } },
    });
    const { container } = render(
      <RoomReveal question={question} reveal={reveal} surface="screen" />,
    );
    const tiles = [...container.querySelectorAll('.qd-answer')];
    expect(tiles.map((el) => el.getAttribute('data-color'))).toEqual([
      'green',
      'green',
      'red',
      'red',
      'blue',
      'blue',
    ]);
    expect(tiles[1]).toHaveTextContent('Paris4 / 5');
    expect(screen.getByText('0 of 5 made this pair')).toBeInTheDocument();
  });

  it('tells the phone each pair, right or not, and what was answered instead', () => {
    const reveal = revealed(KEY);
    const { unmount } = render(
      <PhoneReveal question={question} reveal={reveal} yourAnswer={['F M_2', 'I M_1']} />,
    );
    const [france, italy, spain] = screen.getAllByRole('listitem');
    expect(within(france).getByText('right')).toBeInTheDocument();
    expect(italy).toHaveTextContent('Italy → Rome');
    expect(italy).toHaveTextContent('Your answer: Madrid');
    expect(within(italy).getByText('wrong')).toBeInTheDocument();
    expect(spain).toHaveTextContent('Not paired');
    unmount();
    // No answer: the right pairs alone, no verdict on each.
    render(<PhoneReveal question={question} reveal={reveal} yourAnswer={null} />);
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(screen.queryByText('wrong')).toBeNull();
    expect(screen.queryByText('Not paired')).toBeNull();
  });
});
