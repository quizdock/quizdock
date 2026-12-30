import { type QuestionStartPayload } from '@quiz-dock/contracts';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { QuizDetailDtoQuestionsItem } from '../api/generated/model';
import { AnswerRules } from '../game/live-components';
import en from '../i18n/locales/en/editor.json';
import live from '../i18n/locales/en/live.json';
import { QuestionPreview } from './quiz-stage-preview';
import { QuestionProperties } from './step-properties';
import { stepView } from './step-view';
import { interactionOf } from '../test/live';

const QUIZ = { title: '', description: null, questionCount: 1, tags: [], license: null };
const url = (id: string) => `/media/${id}`;
const option = (id: string, orderIndex: number, over: Record<string, unknown> = {}) => ({
  id,
  orderIndex,
  text: ['Alpha', 'Beta', 'Gamma'][orderIndex],
  mediaId: null,
  alt: null,
  color: ['red', 'blue', 'yellow'][orderIndex],
  shape: ['triangle', 'diamond', 'circle'][orderIndex],
  isCorrect: orderIndex === 0,
  correctOrderIndex: null,
  ...over,
});
function question(over: Record<string, unknown> = {}): QuizDetailDtoQuestionsItem {
  return {
    id: 'q1',
    quizId: 'z',
    orderIndex: 0,
    type: 'single_choice',
    prompt: 'La question ?',
    media: { visual: null, audio: null },
    answerExplanation: null,
    backgroundMediaId: null,
    backgroundGradient: null,
    backgroundStyle: null,
    textTone: 'light',
    textOutline: true,
    timeLimitS: 20,
    revealDelayS: null,
    audioTarget: null,
    waveformSize: 'M',
    mediaPosition: 'bottom',
    mediaStyle: null,
    hint: null,
    timerAfterMedia: false,
    pointsMode: 'standard',
    scoring: 'standard',
    numericValue: null,
    numericTolerance: null,
    multiSelect: false,
    options: [option('a', 0), option('b', 1), option('c', 2)],
    acceptedAnswers: [],
    ...over,
  } as unknown as QuizDetailDtoQuestionsItem;
}
/** An order: the options written as they come, their right places 3, 1, 2. */
const ordering = () =>
  question({
    type: 'ordering',
    options: [
      option('a', 0, { isCorrect: false, correctOrderIndex: 2 }),
      option('b', 1, { isCorrect: false, correctOrderIndex: 0 }),
      option('c', 2, { isCorrect: false, correctOrderIndex: 1 }),
    ],
  });
const pictures = (over: Record<string, unknown> = {}) =>
  question({
    type: 'image_choice',
    options: [0, 1].map((i) =>
      option(`p${i}`, i, { text: 'kept from before', mediaId: `m${i}`, alt: `Picture ${i}` }),
    ),
    ...over,
  });
const labels = (container: HTMLElement) =>
  [...container.querySelectorAll('dt')].map((dt) => dt.textContent);
const dimmed = (items: Element[]) => items.map((el) => el.className.includes('grayscale'));

describe('a question’s properties, by what its type offers', () => {
  const marks = (container: HTMLElement) =>
    dimmed([...container.querySelectorAll('li > span[aria-hidden]')]);

  it('a choice dims its wrong answers and says the right one', () => {
    const { container } = render(<QuestionProperties question={question()} />);
    expect(marks(container)).toEqual([false, true, true]);
    expect(screen.getAllByText(en.questionForm.correct)).toHaveLength(1);
    expect(labels(container)).toContain(en.questionForm.pointsLabel);
  });

  it('a poll dims none, and has no points to say', () => {
    const poll = question({
      type: 'poll',
      pointsMode: 'none',
      options: [0, 1, 2].map((i) => option(String(i), i, { isCorrect: false })),
    });
    const { container } = render(<QuestionProperties question={poll} />);
    expect(marks(container)).toEqual([false, false, false]);
    expect(labels(container)).not.toContain(en.questionForm.pointsLabel);
    expect(labels(container)).toContain(en.questionForm.optionsLegend);
  });

  it('an order lists its options in the right order, each with its rank, none dimmed', () => {
    const { container } = render(<QuestionProperties question={ordering()} />);
    const rows = [...container.querySelectorAll('li')].map((li) => li.textContent);
    expect(rows).toEqual(['1.Beta', '2.Gamma', '3.Alpha']);
    expect(marks(container)).toEqual([false, false, false]);
    expect(screen.getByText(en.readOnly.props.orderShown)).toBeInTheDocument();
  });

  it('a choice lists its options as written, with no rank and no word on their order', () => {
    const { container } = render(<QuestionProperties question={question()} />);
    const rows = [...container.querySelectorAll('li')].map((li) => li.textContent);
    expect(rows).toEqual([`Alpha${en.questionForm.correct}`, 'Beta', 'Gamma']);
    expect(screen.queryByText(en.readOnly.props.orderShown)).toBeNull();
  });

  it('a typed text says its accepted answers, a number its value, a choice neither', () => {
    const text = render(
      <QuestionProperties
        question={question({
          type: 'text_input',
          options: [],
          acceptedAnswers: [{ text: 'Paris' }, { text: 'Paname' }],
        })}
      />,
    );
    expect(labels(text.container)).toContain(en.questionForm.acceptedAnswersLegend);
    expect(labels(text.container)).not.toContain(en.questionForm.numericValueLabel);
    expect(labels(text.container)).not.toContain(en.questionForm.optionsLegend);
    expect(screen.getByText('Paris · Paname')).toBeInTheDocument();
    text.unmount();
    const number = render(
      <QuestionProperties
        question={question({ type: 'numeric', options: [], numericValue: '42' })}
      />,
    );
    expect(labels(number.container)).toContain(en.questionForm.numericValueLabel);
    expect(labels(number.container)).not.toContain(en.questionForm.acceptedAnswersLegend);
    number.unmount();
    const choice = render(<QuestionProperties question={question()} />);
    expect(labels(choice.container)).not.toContain(en.questionForm.acceptedAnswersLegend);
    expect(labels(choice.container)).not.toContain(en.questionForm.numericValueLabel);
  });
});

describe('a question on the stage’s preview, by what its type offers', () => {
  const tiles = (container: HTMLElement) => [...container.querySelectorAll('article ul > li')];

  it('a choice dims its wrong answers and marks the right one', () => {
    const { container } = render(<QuestionPreview question={question()} />);
    expect(dimmed(tiles(container))).toEqual([false, true, true]);
    expect(screen.getAllByLabelText(en.preview.correctAnswer)).toHaveLength(1);
    expect(container.textContent).not.toContain('#1');
  });

  it('an order dims none and says each option’s place', () => {
    const { container } = render(<QuestionPreview question={ordering()} />);
    expect(dimmed(tiles(container))).toEqual([false, false, false]);
    // Whatever its options' ticks say (an order left from a choice): no wrong one to dim.
    const ticked = ordering();
    ticked.options[0] = { ...ticked.options[0], isCorrect: true };
    const kept = render(<QuestionPreview question={ticked} />);
    expect(dimmed(tiles(kept.container))).toEqual([false, false, false]);
    expect(tiles(container).map((li) => li.textContent)).toEqual(['Alpha#3', 'Beta#1', 'Gamma#2']);
  });

  it('pictures are laid out as the projection lays them, the right one marked', () => {
    const { container } = render(<QuestionPreview question={pictures()} />);
    expect(screen.getAllByRole('img').map((img) => img.getAttribute('alt'))).toEqual([
      'Picture 0',
      'Picture 1',
    ]);
    const marks = [...container.querySelectorAll('[data-correct]')];
    expect(marks.map((el) => el.getAttribute('data-correct'))).toEqual(['true', 'false']);
    // Pictures, not the tiles of a text choice: no text kept from before shows.
    expect(container.textContent).not.toContain('kept from before');
  });

  it('a number says its target under the prompt; a typed text has none', () => {
    const number = render(
      <QuestionPreview
        question={question({
          type: 'numeric',
          options: [],
          numericValue: '42',
          numericTolerance: '2',
        })}
      />,
    );
    expect(number.container.textContent).toContain('Target: 42 (± 2)');
    number.unmount();
    const text = render(
      <QuestionPreview
        question={question({
          type: 'text_input',
          options: [],
          numericValue: '42',
          acceptedAnswers: [{ text: 'Paris' }],
        })}
      />,
    );
    expect(text.container.textContent).not.toContain('Target');
    expect(text.container.textContent).toContain('Paris');
  });
});

describe('the rules said with a question, by what its type offers', () => {
  const rules = (type: string, { basePoints = 1000, several = false } = {}) => {
    const interaction = interactionOf(type, [], several);
    return render(
      <AnswerRules question={{ type, basePoints, interaction } as QuestionStartPayload} />,
    ).container.textContent;
  };

  it('double points are said on a graded question, never on a poll', () => {
    expect(rules('single_choice', { basePoints: 2000 })).toContain(live.rules.double);
    expect(rules('single_choice')).not.toContain(live.rules.double);
    expect(rules('poll', { basePoints: 2000 })).not.toContain(live.rules.double);
  });

  it('pictures read as one to pick, or several when the author set it', () => {
    expect(rules('image_choice')).toBe(live.rules.image_choice);
    expect(rules('image_choice', { several: true })).toBe(live.rules.image_choice_multi);
    // A type whose rule is fixed reads the same whatever that setting says.
    expect(rules('single_choice', { several: true })).toBe(live.rules.single_choice);
    expect(rules('multiple_choice')).toBe(live.rules.multiple_choice);
  });
});

describe('a question as the preview sends it to the live screens', () => {
  const sent = (q: QuizDetailDtoQuestionsItem, reveal = false) =>
    stepView([{ kind: 'question', id: q.id, question: q }], 0, QUIZ, url, { reveal });

  it('pictures are sent without a text, each with its picture and its alternative text', () => {
    expect(sent(pictures()).question!.interaction.choices).toEqual([
      expect.objectContaining({ text: '', picture: { src: '/media/m0', alt: 'Picture 0' } }),
      expect.objectContaining({ text: '', picture: { src: '/media/m1', alt: 'Picture 1' } }),
    ]);
    expect(sent(question()).question!.interaction.choices.map((c) => c.text)).toEqual([
      'Alpha',
      'Beta',
      'Gamma',
    ]);
  });

  it('says whether several may be right only where the author sets it', () => {
    const cardinality = (q: QuizDetailDtoQuestionsItem) =>
      sent(q).question!.interaction.cardinality;
    expect(cardinality(pictures({ multiSelect: true }))).toBe('multiple');
    expect(cardinality(pictures())).toBe('single');
    expect(cardinality(question({ multiSelect: true }))).toBe('single');
  });

  it('a hint and a 50:50 out from the start wait for the answers: none while it is read', () => {
    const q = question({
      hint: { text: 'Regardez bien', afterS: 0, penaltyPct: 20 },
      fifty: { afterS: 0, penaltyPct: 50 },
    } as never);
    const at = (step: 'reading' | 'hint') =>
      stepView([{ kind: 'question', id: q.id, question: q }], 0, QUIZ, url, { step });
    expect(at('reading')).toMatchObject({ hint: null, fifty: null });
    expect(at('hint').hint).toMatchObject({ text: 'Regardez bien' });
    expect(at('hint').fifty).not.toBeNull();
  });

  it('reveals what its interaction says is right, with its explanation', () => {
    expect(sent(question({ answerExplanation: 'Because.' }), true).reveal).toEqual({
      correct: ['a'],
      tally: { answered: 0, right: 0, counts: { a: 0, b: 0, c: 0 } },
      answerExplanation: 'Because.',
    });
    expect(sent(ordering(), true).reveal).toEqual({
      correct: ['b', 'c', 'a'],
      tally: { answered: 0, right: 0 },
    });
    expect(
      sent(question({ type: 'numeric', options: [], numericValue: '42' }), true).reveal,
    ).toEqual({ correct: [42], tally: { answered: 0, right: 0 } });
    const poll = question({
      type: 'poll',
      options: [0, 1].map((i) => option(String(i), i, { isCorrect: false })),
    });
    expect(sent(poll, true).reveal).toEqual({
      correct: [],
      tally: { answered: 0, right: 0, counts: { '0': 0, '1': 0 } },
    });
  });
});
