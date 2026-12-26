import { render, screen } from '@testing-library/react';
import { GameState } from '@quiz-dock/contracts';
import { describe, expect, it } from 'vitest';
import type { QuizDetailDtoQuestionsItem } from '../api/generated/model';
import { ParticipantPreview } from '../game/participant-preview';
import { shown } from '../test/shown';
import { type PreviewStep, previewSteps, stepView } from './step-view';

const QUIZ = { title: '', description: null, questionCount: 1, tags: [], license: null };
const url = (id: string) => `/media/${id}`;

function question(over: Partial<QuizDetailDtoQuestionsItem> = {}): QuizDetailDtoQuestionsItem {
  return {
    id: 'q1',
    quizId: 'z',
    orderIndex: 0,
    type: 'single_choice',
    prompt: 'Quel est ce monument ?',
    media: { visual: null, audio: null },
    answerExplanation: 'Construite pour 1889.',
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
    options: [
      {
        id: 'a',
        orderIndex: 0,
        text: 'Tour Eiffel',
        mediaId: null,
        alt: null,
        color: 'green',
        shape: 'star',
        isCorrect: true,
        correctOrderIndex: null,
      },
      {
        id: 'b',
        orderIndex: 1,
        text: 'Big Ben',
        mediaId: null,
        alt: null,
        color: 'red',
        shape: 'hexagon',
        isCorrect: false,
        correctOrderIndex: null,
      },
    ],
    acceptedAnswers: [],
    ...over,
  } as unknown as QuizDetailDtoQuestionsItem;
}

const HINT = { text: 'Elle devait être démontée', afterS: 12, penaltyPct: 20 };
const view = (q: QuizDetailDtoQuestionsItem, step: PreviewStep) =>
  stepView([{ kind: 'question', id: q.id, question: q }], 0, QUIZ, url, { step });

describe('the preview’s moments of a question', () => {
  it('a hint adds its own; a hint from the start opens the answers with it', () => {
    expect(previewSteps(question())).toEqual(['reading', 'answers', 'answer']);
    expect(previewSteps(question({ hint: HINT } as never))).toEqual([
      'reading',
      'answers',
      'hint',
      'answer',
    ]);
    expect(previewSteps(question({ hint: { ...HINT, afterS: 0 } } as never))).toEqual([
      'reading',
      'hint',
      'answer',
    ]);
  });

  it('stands on each moment: the reading before the answers, the hint at its time, the answer revealed', () => {
    const q = question({ hint: HINT } as never);
    expect(view(q, 'reading')).toMatchObject({
      state: GameState.QuestionShow,
      stillAtS: -3,
      hint: null,
    });
    expect(view(q, 'answers')).toMatchObject({ stillAtS: 0, hint: null });
    expect(view(q, 'hint')).toMatchObject({
      stillAtS: 12,
      hint: { text: 'Elle devait être démontée', penaltyPct: 20, shown: true },
    });
    expect(view(q, 'answer')).toMatchObject({
      state: GameState.Reveal,
      reveal: { correct: ['a'], answerExplanation: 'Construite pour 1889.' },
    });
  });

  it('a 50:50 adds its own, in time order with the hint; at once with it, one moment', () => {
    const fifty = { afterS: 5, penaltyPct: 30 };
    expect(previewSteps(question({ fifty } as never))).toEqual([
      'reading',
      'answers',
      'fifty',
      'answer',
    ]);
    expect(previewSteps(question({ hint: HINT, fifty } as never))).toEqual([
      'reading',
      'answers',
      'fifty',
      'hint',
      'answer',
    ]);
    expect(
      previewSteps(question({ hint: HINT, fifty: { ...fifty, afterS: 12 } } as never)),
    ).toEqual(['reading', 'answers', 'hint', 'answer']);
  });

  it('on the 50:50 the struck answers show, not the hint still to come; later, both', () => {
    const q = question({ hint: HINT, fifty: { afterS: 5, penaltyPct: 30 } } as never);
    q.options[1] = { ...q.options[1], struck: true } as never;
    expect(view(q, 'fifty')).toMatchObject({
      stillAtS: 5,
      hint: null,
      fifty: { struck: ['b'], penaltyPct: 30 },
    });
    expect(view(q, 'hint')).toMatchObject({ stillAtS: 12, fifty: { struck: ['b'] } });
    expect(view(q, 'hint').hint).not.toBeNull();
    expect(view(q, 'answers').fifty).toBeNull();
  });

  it('the phone counts down the reading, then shows the hint over its answers', () => {
    const q = question({ hint: HINT } as never);
    const reading = render(<ParticipantPreview view={view(q, 'reading')} note={false} />);
    expect(screen.getByText(shown('live:player.readQuestion'))).toBeInTheDocument();
    expect(screen.queryByLabelText('Tour Eiffel')).not.toBeInTheDocument();
    reading.unmount();
    render(<ParticipantPreview view={view(q, 'hint')} note={false} />);
    expect(screen.getByText('Elle devait être démontée')).toBeInTheDocument();
    expect(screen.getByLabelText('Tour Eiffel')).toBeInTheDocument();
    expect(screen.queryByText(shown('live:player.readQuestion'))).not.toBeInTheDocument();
  });
});
