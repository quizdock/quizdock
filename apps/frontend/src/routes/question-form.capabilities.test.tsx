import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '../i18n/locales/en/editor.json';
import { changeType, mockApi } from '../test/harness';
import { QuestionForm } from './question-form';

const PIC = '01M3GM8JMFRA3DJ04SWWDWPPC9';
const DRAFT = 'draft:quiz:q1:question:new';

function renderForm() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <QuestionForm quizId="q1" onClose={vi.fn()} />
    </QueryClientProvider>,
  );
}
/** A question being written, as its draft keeps it. */
const draft = (over: Record<string, unknown> = {}) =>
  localStorage.setItem(
    DRAFT,
    JSON.stringify({
      type: 'single_choice',
      prompt: 'Où est-ce ?',
      media: { visual: null, audio: null },
      answerExplanation: '',
      background: { mediaId: null, gradient: null, textTone: 'light', textOutline: true },
      timeLimitS: 20,
      revealDelayS: null,
      pointsMode: 'standard',
      scoring: 'standard',
      numericValue: 0,
      numericTolerance: 0,
      options: [
        {
          key: 'a',
          text: 'Ici',
          color: 'green',
          shape: 'square',
          isCorrect: true,
          correctOrderIndex: 0,
        },
        {
          key: 'b',
          text: 'Là',
          color: 'red',
          shape: 'triangle',
          isCorrect: false,
          correctOrderIndex: 1,
        },
      ],
      acceptedAnswers: [],
      ...over,
    }),
  );
const openAdd = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Add an element' }));
  return within(screen.getByRole('dialog', { name: 'Add an element' }));
};
const HINT = {
  text: 'Regardez bien',
  imageMediaId: null,
  videoMediaId: null,
  audioMediaId: null,
  afterS: 15,
  penaltyPct: 20,
};
const RESET = /^Back to the defaults/;
/** The hint's shape on the timeline: 15 s after the answers open, the reading before them. */
const HINT_SHAPE = { name: 'Hint, from 18 s' };

/** In columns, the timeline's Clear stands on the preview's head, beside Add. */
const clearButton = () => screen.getByRole('button', { name: 'Clear the timeline' });

describe('QuestionForm — what the type offers', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('a typed text starts with one line to fill; a number with none', () => {
    mockApi([]);
    renderForm();
    changeType('text_input');
    const accepted = screen.getByText('Accepted answers').closest('fieldset')!;
    expect(within(accepted).getAllByRole('textbox')).toHaveLength(1);
    // No list of choices to write.
    expect(screen.queryByLabelText('choice 1')).toBeNull();
    changeType('numeric');
    expect(screen.queryByText('Accepted answers')).toBeNull();
    expect(screen.getByLabelText('Target value')).toBeInTheDocument();
    expect(screen.getByLabelText('Tolerance ±')).toBeInTheDocument();
  });

  it('a poll has no points to set, and no right answer to tick', () => {
    mockApi([]);
    renderForm();
    expect(screen.getAllByText(en.questionForm.pointsLegend).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('radio').length).toBeGreaterThan(0);
    changeType('poll');
    expect(screen.queryAllByText(en.questionForm.pointsLegend)).toHaveLength(0);
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.queryAllByRole('checkbox', { name: 'Correct' })).toHaveLength(0);
    // Its answers are still written.
    expect(screen.getByLabelText('choice 1')).toBeInTheDocument();
  });

  it('true or false has its two answers: none to add; a choice has more to add', () => {
    mockApi([]);
    renderForm();
    expect(screen.getByRole('button', { name: en.questionForm.addOption })).toBeInTheDocument();
    changeType('true_false');
    expect(screen.queryByRole('button', { name: en.questionForm.addOption })).toBeNull();
    expect(screen.getAllByRole('radio')).toHaveLength(2);
  });

  it('ticks chosen again under new rules are said; a poll has none to choose again', () => {
    draft();
    mockApi([]);
    renderForm();
    changeType('poll');
    expect(screen.queryByText(en.questionForm.ticksCleared)).toBeNull();
  });

  it('ticks chosen again under new rules are said, going to a graded type', () => {
    draft();
    mockApi([]);
    renderForm();
    changeType('multiple_choice');
    expect(screen.getByText(en.questionForm.ticksCleared)).toBeInTheDocument();
  });

  it('several right pictures is the image choice’s setting: leaving the type turns it off', () => {
    mockApi([]);
    renderForm();
    changeType('image_choice');
    const several = () =>
      screen.getByRole('checkbox', { name: new RegExp(en.questionForm.multiSelectLabel) });
    fireEvent.click(several());
    expect(several()).toBeChecked();
    changeType('single_choice');
    changeType('image_choice');
    expect(several()).not.toBeChecked();
  });
});

describe('QuestionForm — its elements, by kind', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });
  const picture = { visual: { kind: 'image', assetId: PIC }, audio: null };
  const withMeta = () =>
    mockApi([
      { method: 'GET', path: `/media/${PIC}/meta`, body: { id: PIC, alt: null, credit: null } },
    ]);

  it('a reveal added from the + is set in its picture’s drawer, which opens', () => {
    draft({ media: picture });
    withMeta();
    renderForm();
    fireEvent.click(openAdd().getByRole('button', { name: /^Progressive/ }));
    expect(screen.getByRole('region', { name: 'Picture' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Progressive reveal: 10 s' })).toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: 'Picture' })).getByRole('checkbox', {
        name: /^Progressive reveal/,
      }),
    ).toBeChecked();
  });

  it('the reveal’s shape opens its picture’s drawer too', () => {
    draft({ media: picture, mediaStyle: { revealS: 8 } });
    withMeta();
    renderForm();
    fireEvent.click(screen.getByRole('button', { name: 'Progressive reveal: 8 s' }));
    expect(screen.getByRole('region', { name: 'Picture' })).toBeInTheDocument();
  });

  it('an explanation alone leaves the timeline at its type’s defaults: nothing to bring back', () => {
    draft({ answerExplanation: 'Parce que.' });
    mockApi([]);
    renderForm();
    expect(screen.queryByRole('button', { name: RESET })).toBeNull();
    // It is on the timeline all the same, and can be cleared from it.
    expect(clearButton()).toBeInTheDocument();
  });

  it('back to the type’s defaults takes the hint away and leaves the explanation', () => {
    draft({ answerExplanation: 'Parce que.', hint: HINT });
    mockApi([]);
    renderForm();
    expect(screen.getByRole('button', HINT_SHAPE)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: RESET }));
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(screen.queryByRole('button', HINT_SHAPE)).toBeNull();
    expect(screen.queryByRole('button', { name: RESET })).toBeNull();
    // Its content stays: still on the timeline, still to clear.
    expect(
      screen.getByRole('button', { name: /^(Answer explanation|Explanation)/ }),
    ).toBeInTheDocument();
    expect(clearButton()).toBeInTheDocument();
  });

  it('a hint is taken away from its drawer, which closes', () => {
    draft({ hint: HINT });
    mockApi([]);
    renderForm();
    fireEvent.click(screen.getByRole('button', HINT_SHAPE));
    const drawer = within(screen.getByRole('region', { name: 'Hint' }));
    fireEvent.click(drawer.getByRole('button', { name: en.timeline.removeElement }));
    expect(screen.queryByRole('region', { name: 'Hint' })).toBeNull();
    expect(screen.queryByRole('button', HINT_SHAPE)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Clear the timeline' })).toBeNull();
  });

  it('an explanation’s drawer opens to be written: nothing to take away until it is', () => {
    // The drawer, not the preview's explanation, shown with the right answer once it opens.
    const inTimeline = () => within(document.querySelector<HTMLElement>('[data-step-drawer]')!);
    draft();
    mockApi([]);
    const first = renderForm();
    fireEvent.click(openAdd().getByRole('button', { name: /^(Answer explanation|Explanation)/ }));
    const empty = within(inTimeline().getByRole('region', { name: 'Explanation' }));
    expect(empty.queryByRole('button', { name: en.timeline.removeElement })).toBeNull();
    first.unmount();
    draft({ answerExplanation: 'Parce que.' });
    renderForm();
    // Written, it is on the timeline: its shape opens its drawer.
    fireEvent.click(screen.getByRole('button', { name: /^Explanation, shown/ }));
    const written = within(inTimeline().getByRole('region', { name: 'Explanation' }));
    fireEvent.click(written.getByRole('button', { name: en.timeline.removeElement }));
    // Taken away, its settings go with it.
    expect(document.querySelector('[data-step-drawer]')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Clear the timeline' })).toBeNull();
  });

  it('a hint’s drawer closes when the timeline is cleared', () => {
    draft({ hint: HINT });
    mockApi([]);
    renderForm();
    fireEvent.click(screen.getByRole('button', HINT_SHAPE));
    expect(screen.getByRole('region', { name: 'Hint' })).toBeInTheDocument();
    // Cleared while its drawer is open: the drawer goes with it.
    fireEvent.click(clearButton());
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(screen.queryByRole('region', { name: 'Hint' })).toBeNull();
  });

  it('clearing the timeline takes the explanation away with the rest', () => {
    draft({ answerExplanation: 'Parce que.', hint: HINT });
    mockApi([]);
    renderForm();
    expect(screen.getByRole('button', HINT_SHAPE)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /^(Answer explanation|Explanation)/ }),
    ).toBeInTheDocument();
    fireEvent.click(clearButton());
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(screen.queryByRole('button', HINT_SHAPE)).toBeNull();
    expect(screen.queryByRole('button', { name: /^(Answer explanation|Explanation)/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Clear the timeline' })).toBeNull();
  });
});
