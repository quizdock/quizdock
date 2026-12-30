import {
  interactions,
  type LiveInteraction,
  QUESTION_TYPES,
  questionContentSchema,
  type QuestionStartPayload,
  stepTypes,
} from '@quiz-dock/contracts';
import { SlidersHorizontal } from 'lucide-react';
import { useStore } from '@tanstack/react-form';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { Input } from '@/components/ui/input';
import { QuestionTypeIcon, questionTypeColor } from '@/lib/question-type-icon';
import type { QuizDetailDtoQuestionsItem } from '../api/generated/model';
import {
  AnswerControl,
  type AnswerControlProps,
  Answers,
  interactionScreens,
  PhoneReveal,
  registerInteractionScreens,
  RevealAnswer,
  RoomReveal,
} from './screens';
import en from '../i18n/locales/en/editor.json';
import { revealed } from '../test/live';
import { mockApi } from '../test/harness';
import { QuestionForm } from '../routes/question-form';
import { buildPayload, initialValues } from '../routes/question-form-model';
import { QuestionProperties } from '../routes/step-properties';
import { type AnswerFieldsProps, registerInteractionEditor } from './editor';
import { newOption } from './option-values';

/**
 * An interaction no screen knows (SPECIFICATIONS-ANSWER-MODEL §8 septies): a cursor on a
 * scale whose two bounds are its own, declared in this file alone. Written in the editor,
 * previewed, played on the phone and shown in the room, by its two entries on this side, its
 * screens and its form. Its
 * way through the server is the backend's `new-interaction` specs.
 */
const SLIDER = 'test_slider';
const bounds = ({ settings }: LiveInteraction) => ({
  min: Number(settings?.['lower-bound']),
  max: Number(settings?.['upper-bound']),
});

function SliderControl({ question, draft, submit }: AnswerControlProps) {
  const range = bounds(question.interaction);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit(Number(draft.typed));
      }}
    >
      <input
        type="range"
        aria-label="Cursor"
        {...range}
        value={draft.typed || range.min}
        onChange={(e) => draft.setTyped(e.target.value)}
      />
      <button type="submit">Send</button>
    </form>
  );
}

function SliderFields({ form }: AnswerFieldsProps) {
  const fields = useStore(form.store, (s) => s.values.fields);
  const target = useStore(form.store, (s) => s.values.numericValue);
  return (
    <>
      {['lower', 'upper'].map((name) => (
        <Input
          key={name}
          type="number"
          aria-label={name}
          value={fields[name] ?? ''}
          onChange={(e) =>
            form.setFieldValue('fields', { ...fields, [name]: Number(e.target.value) })
          }
        />
      ))}
      <Input
        type="number"
        aria-label="target"
        value={target ?? ''}
        onChange={(e) => form.setFieldValue('numericValue', Number(e.target.value))}
      />
    </>
  );
}

beforeAll(() => {
  interactions.register({
    id: 'test.slider',
    name: 'slider',
    fields: () => ['numeric'],
    own: [
      { name: 'lower', on: 'question', kind: 'number' },
      { name: 'upper', on: 'question', kind: 'number' },
    ],
  });
  stepTypes.register({
    id: `test.${SLIDER}`,
    name: SLIDER,
    step: 'question',
    interaction: 'slider',
    baseType: 'float',
    graded: true,
    scorings: [],
    defaults: { timeLimitS: 20 },
  });
  // The list of types is closed until plugins are loaded: widened here, for this test alone.
  (QUESTION_TYPES as unknown as string[]).push(SLIDER);
  (questionContentSchema.shape.type._zod.values as Set<string>).add(SLIDER);
  registerInteractionEditor('slider', {
    payload: (v) => ({ numericValue: v.numericValue ?? undefined }),
    Fields: SliderFields,
  });
  registerInteractionScreens('slider', {
    looks: { [SLIDER]: { icon: SlidersHorizontal, hue: 120 } },
    read: {
      live: (q) => ({
        interaction: {
          kind: 'slider',
          responseId: 'RESPONSE',
          cardinality: 'single',
          baseType: 'float',
          maxChoices: 1,
          choices: [],
          graded: true,
          settings: {
            'lower-bound': String(q.fields.lower),
            'upper-bound': String(q.fields.upper),
          },
        },
        correct: q.numericValue == null ? [] : [Number(q.numericValue)],
      }),
      Summary: ({ question: q }) => (
        <p>{`from ${q.fields.lower} to ${q.fields.upper}: ${q.numericValue}`}</p>
      ),
    },
    Control: SliderControl,
    pinned: false,
    Answers: ({ question, surface }) => {
      const { min, max } = bounds(question.interaction);
      return <p data-testid={`scale-${surface}`}>{`${min} … ${max}`}</p>;
    },
    Reveal: ({ reveal }) => <p>{`It was ${reveal.correct[0]}`}</p>,
    PhoneReveal: ({ reveal, yourAnswer }) => (
      <p>{`You said ${String(yourAnswer)}, it was ${reveal.correct[0]}`}</p>
    ),
  });
});

const stored = (): QuizDetailDtoQuestionsItem =>
  ({
    id: 'qi',
    quizId: 'q1',
    orderIndex: 0,
    type: SLIDER,
    prompt: 'How full?',
    media: { visual: null, audio: null },
    answerExplanation: null,
    backgroundMediaId: null,
    backgroundGradient: null,
    textTone: 'light',
    textOutline: true,
    timeLimitS: 20,
    revealDelayS: null,
    waveformSize: 'M',
    timerAfterMedia: false,
    pointsMode: 'standard',
    scoring: 'standard',
    numericValue: '40',
    numericTolerance: null,
    multiSelect: false,
    options: [],
    acceptedAnswers: [],
    fields: { lower: 0, upper: 100 },
  }) as unknown as QuizDetailDtoQuestionsItem;

const played = (): QuestionStartPayload => {
  const q = stored();
  const { interaction } = interactionScreens('slider').read.live(q, undefined as never, () => '');
  return {
    questionIndex: 0,
    type: SLIDER,
    prompt: q.prompt,
    interaction,
  } as unknown as QuestionStartPayload;
};

describe('an interaction no screen knows', () => {
  it('is written in the editor, its preview following its fields, and sent with them', async () => {
    const fetchMock = mockApi([{ method: 'PUT', path: '/questions/qi', body: {} }]);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <QuestionForm quizId="q1" question={stored()} quizStatus="draft" onClose={vi.fn()} />
      </QueryClientProvider>,
    );
    expect(screen.getByLabelText('upper')).toHaveValue(100);
    fireEvent.change(screen.getByLabelText('lower'), { target: { value: '20' } });
    fireEvent.change(screen.getByLabelText('target'), { target: { value: '55' } });
    // The preview is the screens' own, on what is being written.
    expect(screen.getAllByText('20 … 100').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByText('Save'));
    expect(await screen.findByText('Saved')).toBeInTheDocument();
    const put = fetchMock.mock.calls.find(([, opts]) => opts?.method === 'PUT')!;
    expect(JSON.parse(String((put[1] as RequestInit).body))).toMatchObject({
      type: SLIDER,
      numericValue: 55,
      fields: { lower: 20, upper: 100 },
    });
  });

  it('leaves its fields behind when the question changes to a type without them', () => {
    const values = initialValues(stored());
    expect(buildPayload(values)).toMatchObject({ fields: { lower: 0, upper: 100 } });
    expect(buildPayload({ ...values, type: 'numeric' }).fields).toBeUndefined();
  });

  it('sends nothing of the types before it: neither their options nor a tolerance', () => {
    const sent = buildPayload({
      ...initialValues(stored()),
      options: [newOption(0, 'Paris', true), newOption(1, 'Lyon')],
      numericTolerance: 2,
    });
    expect(sent).toMatchObject({ numericValue: 40 });
    expect(JSON.parse(JSON.stringify(sent))).not.toHaveProperty('options');
    expect(JSON.parse(JSON.stringify(sent))).not.toHaveProperty('numericTolerance');
  });

  it('has its own icon and colour, in the one tone of the types', () => {
    expect(questionTypeColor(SLIDER)).toBe('oklch(var(--question-tone) 120)');
    const { container } = render(<QuestionTypeIcon type={SLIDER} />);
    expect(container.querySelector('svg')).toHaveClass('lucide-sliders-horizontal');
  });

  it('is said in words where a question is read', () => {
    render(<QuestionProperties question={stored()} />);
    expect(screen.getByText('from 0 to 100: 40')).toBeInTheDocument();
    expect(screen.queryByText(en.questionForm.optionsLegend)).toBeNull();
  });

  it('is answered on the phone within its bounds, shown in the room and revealed', () => {
    const question = played();
    const setTyped = vi.fn();
    const submit = vi.fn();
    const draft = { selected: [], setSelected: vi.fn(), order: [], setOrder: vi.fn(), setTyped };
    const control = (typed: string) => (
      <AnswerControl
        question={question}
        draft={{ ...draft, typed }}
        onPick={vi.fn()}
        submit={submit}
        remote={false}
      />
    );
    const { rerender, unmount } = render(control(''));
    const cursor = screen.getByLabelText('Cursor');
    expect([cursor.getAttribute('min'), cursor.getAttribute('max')]).toEqual(['0', '100']);
    fireEvent.change(cursor, { target: { value: '42' } });
    expect(setTyped).toHaveBeenCalledWith('42');
    rerender(control('42'));
    fireEvent.click(screen.getByText('Send'));
    expect(submit).toHaveBeenCalledWith(42);
    unmount();

    const reveal = revealed([40]);
    render(
      <>
        <Answers question={question} surface="screen" />
        <RoomReveal question={question} reveal={reveal} surface="screen" />
        <RevealAnswer question={question} reveal={reveal} />
        <PhoneReveal question={question} reveal={reveal} yourAnswer={42} />
      </>,
    );
    expect(screen.getByTestId('scale-screen')).toHaveTextContent('0 … 100');
    expect(screen.getAllByText('It was 40')).toHaveLength(2);
    expect(screen.getByText('You said 42, it was 40')).toBeInTheDocument();
  });
});
