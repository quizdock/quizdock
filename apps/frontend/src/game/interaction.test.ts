import { type AnswerTally, OptionColor, type QuestionStartPayload } from '@quiz-dock/contracts';
import { describe, expect, it } from 'vitest';
import { interactionOf, revealed } from '../test/live';
import {
  answersArePictures,
  choiceLabel,
  foundBy,
  rightChoices,
  takesSeveral,
} from './interaction';

const CHOICES = ['a', 'b', 'c'].map((id) => ({ id, text: id.toUpperCase() }));
const picture = { src: '/m', alt: 'A cat' };

describe('how many found the answer', () => {
  const found = (type: string, tally: AnswerTally) =>
    foundBy({ interaction: interactionOf(type, CHOICES) } as QuestionStartPayload, {
      ...revealed(['a', 'b']),
      tally,
    });

  it('counts people, not ticks: four who found both right answers are four of four', () => {
    const counts = { a: 4, b: 4, c: 0 };
    expect(found('multiple_choice', { answered: 4, right: 4, counts })).toEqual({
      right: 4,
      answered: 4,
    });
  });

  it('is not said of a poll, nor before anybody answered, nor where no value is counted', () => {
    expect(found('poll', { answered: 2, right: 0, counts: { a: 2 } })).toBeNull();
    expect(found('single_choice', { answered: 0, right: 0, counts: { a: 0 } })).toBeNull();
    expect(found('ordering', { answered: 2, right: 1 })).toBeNull();
    const question = { interaction: interactionOf('single_choice', CHOICES) };
    expect(foundBy(question as QuestionStartPayload, null)).toBeNull();
  });
});

describe('what the screens read of an interaction', () => {
  it('the right choices to mark: none for an order, whose choices are all right', () => {
    expect(rightChoices(interactionOf('multiple_choice', CHOICES), ['a', 'c'])).toEqual(['a', 'c']);
    expect(rightChoices(interactionOf('ordering', CHOICES), ['c', 'a', 'b'])).toEqual([]);
    expect(rightChoices(interactionOf('numeric'), [42])).toEqual([]);
    expect(rightChoices(interactionOf('single_choice', CHOICES), undefined)).toEqual([]);
  });

  it('several may be given by its cardinality', () => {
    expect(takesSeveral(interactionOf('multiple_choice'))).toBe(true);
    expect(takesSeveral(interactionOf('image_choice', [], true))).toBe(true);
    expect(takesSeveral(interactionOf('image_choice'))).toBe(false);
  });

  it('its answers are pictures when each is one, without words', () => {
    const pictures = (...choices: object[]) =>
      answersArePictures(interactionOf('single_choice', choices as never));
    expect(pictures({ id: 'a', picture }, { id: 'b', picture })).toBe(true);
    expect(pictures({ id: 'a', picture, text: 'A' }, { id: 'b', picture })).toBe(false);
    expect(pictures({ id: 'a', picture }, { id: 'b' })).toBe(false);
    expect(pictures()).toBe(false);
  });

  it('a choice is named by its text, else its picture’s words, else its colour', () => {
    expect(choiceLabel({ text: 'Paris', picture, color: OptionColor.Red })).toBe('Paris');
    expect(choiceLabel({ text: '', picture, color: OptionColor.Red })).toBe('A cat');
    expect(choiceLabel({ text: '', color: OptionColor.Red })).toBe('red');
    expect(choiceLabel({ text: '' })).toBe('');
  });
});
