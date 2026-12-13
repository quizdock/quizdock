import { questionStep, slideStep } from './testing/step-fixtures';
import { sequenceOf, splitSteps, withQuestionAdded, withQuestionsOrdered } from './step-rows';

describe('a quiz’s steps read as its questions and slides', () => {
  const steps = [
    slideStep({ id: 's1', orderIndex: 0 }),
    slideStep({ id: 's2', orderIndex: 1 }),
    questionStep({ id: 'q1', orderIndex: 2 }),
    questionStep({ id: 'q2', orderIndex: 3 }),
    slideStep({ id: 's3', orderIndex: 4 }),
  ];

  it('ranks the questions among themselves, and anchors each slide before the question after it', () => {
    const { questions, slides } = splitSteps([...steps].reverse());
    expect(questions.map((q) => [q.id, q.orderIndex])).toEqual([
      ['q1', 0],
      ['q2', 1],
    ]);
    expect(slides.map((s) => [s.id, s.beforeQuestionId, s.orderIndex])).toEqual([
      ['s1', 'q1', 0],
      ['s2', 'q1', 1],
      ['s3', null, 0],
    ]);
  });

  it('gives back the sequence it was read from', () => {
    const { questions, slides } = splitSteps(steps);
    expect(sequenceOf(questions, slides)).toEqual(['s1', 's2', 'q1', 'q2', 's3']);
  });

  it('reads a question with its elements as the columns it had', () => {
    const [question] = splitSteps([
      questionStep({
        id: 'q',
        visualMediaId: 'v',
        audioMediaId: 'a',
        hint: { text: 'Think', afterS: 5, penaltyPct: 20, imageMediaId: 'h' },
        config: { timeLimitS: 30, pointsMode: 'double', scoring: 'standard', numericValue: 4.5 },
      }),
    ]).questions;
    expect(question).toMatchObject({
      visualMediaId: 'v',
      audioMediaId: 'a',
      hint: { text: 'Think', afterS: 5, penaltyPct: 20, imageMediaId: 'h' },
      fifty: null,
      timeLimitS: 30,
      pointsMode: 'double',
      multiSelect: false,
    });
    expect(question.numericValue?.toNumber()).toBe(4.5);
  });

  it('moves a question with the slides before it, the closing slides staying last', () => {
    expect(withQuestionsOrdered(steps, ['q2', 'q1'])).toEqual(['q2', 's1', 's2', 'q1', 's3']);
  });

  it('adds a question after the last one, before the slides closing the quiz', () => {
    expect(withQuestionAdded(steps, 'new')).toEqual(['s1', 's2', 'q1', 'q2', 'new', 's3']);
    expect(withQuestionAdded([], 'new')).toEqual(['new']);
    expect(withQuestionAdded([{ id: 's', type: 'slide' }], 'new')).toEqual(['new', 's']);
  });
});
