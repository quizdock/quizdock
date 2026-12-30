import { QuizValidationController } from './quiz-validation.controller';

describe('validation endpoint', () => {
  it('answers the verdict on the quiz it is sent', () => {
    const verdict = (json: string) => new QuizValidationController().validate({ json });
    expect(verdict('{}')).toMatchObject({ valid: false, warnings: [] });
    const quiz = { format: 'quizdock/quiz', quiz: { title: 'Ports' }, items: [] };
    expect(verdict(JSON.stringify(quiz))).toMatchObject({ valid: true, errors: [] });
  });
});
