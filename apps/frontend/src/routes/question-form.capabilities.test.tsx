import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import fr from '../i18n/locales/fr/editor.json';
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
  fireEvent.click(screen.getByRole('button', { name: 'Ajouter un élément' }));
  return within(screen.getByRole('dialog', { name: 'Ajouter un élément' }));
};
const HINT = {
  text: 'Regardez bien',
  imageMediaId: null,
  videoMediaId: null,
  audioMediaId: null,
  afterS: 15,
  penaltyPct: 20,
};
const RESET = /^Revenir aux valeurs par défaut/;
/** The hint's shape on the timeline: 15 s after the answers open, the reading before them. */
const HINT_SHAPE = { name: 'Indice, à partir de 18 s' };

/** In columns, the timeline's Clear stands at the foot of the Element tab. */
const clearButton = () => {
  fireEvent.click(screen.getByRole('tab', { name: 'Élément' }));
  return screen.getByRole('button', { name: 'Vider la timeline' });
};

describe('QuestionForm — what the type offers', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('a typed text starts with one line to fill; a number with none', () => {
    mockApi([]);
    renderForm();
    changeType('text_input');
    const accepted = screen.getByText('Réponses acceptées').closest('fieldset')!;
    expect(within(accepted).getAllByRole('textbox')).toHaveLength(1);
    changeType('numeric');
    expect(screen.queryByText('Réponses acceptées')).toBeNull();
    expect(screen.getByLabelText('Valeur cible')).toBeInTheDocument();
  });

  it('a poll has no points to set, and no right answer to tick', () => {
    mockApi([]);
    renderForm();
    expect(screen.getAllByText(fr.questionForm.pointsLegend).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('radio').length).toBeGreaterThan(0);
    changeType('poll');
    expect(screen.queryAllByText(fr.questionForm.pointsLegend)).toHaveLength(0);
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.queryAllByRole('checkbox', { name: 'Correcte' })).toHaveLength(0);
    // Its answers are still written.
    expect(screen.getByLabelText('choix 1')).toBeInTheDocument();
  });

  it('true or false has its two answers: none to add; a choice has more to add', () => {
    mockApi([]);
    renderForm();
    expect(screen.getByRole('button', { name: fr.questionForm.addOption })).toBeInTheDocument();
    changeType('true_false');
    expect(screen.queryByRole('button', { name: fr.questionForm.addOption })).toBeNull();
    expect(screen.getAllByRole('radio')).toHaveLength(2);
  });

  it('ticks chosen again under new rules are said; a poll has none to choose again', () => {
    draft();
    mockApi([]);
    renderForm();
    changeType('poll');
    expect(screen.queryByText(fr.questionForm.ticksCleared)).toBeNull();
  });

  it('ticks chosen again under new rules are said, going to a graded type', () => {
    draft();
    mockApi([]);
    renderForm();
    changeType('multiple_choice');
    expect(screen.getByText(fr.questionForm.ticksCleared)).toBeInTheDocument();
  });

  it('several right pictures is the image choice’s setting: leaving the type turns it off', () => {
    mockApi([]);
    renderForm();
    changeType('image_choice');
    const several = () =>
      screen.getByRole('checkbox', { name: new RegExp(fr.questionForm.multiSelectLabel) });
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
    fireEvent.click(openAdd().getByRole('button', { name: /^Révélation/ }));
    expect(screen.getByRole('region', { name: 'Image' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Révélation progressive : 10 s' }),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: 'Image' })).getByRole('checkbox', {
        name: /^Révélation progressive/,
      }),
    ).toBeChecked();
  });

  it('the reveal’s shape opens its picture’s drawer too', () => {
    draft({ media: picture, mediaStyle: { revealS: 8 } });
    withMeta();
    renderForm();
    fireEvent.click(screen.getByRole('button', { name: 'Révélation progressive : 8 s' }));
    expect(screen.getByRole('region', { name: 'Image' })).toBeInTheDocument();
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
    fireEvent.click(screen.getByRole('button', { name: 'Rétablir' }));
    expect(screen.queryByRole('button', HINT_SHAPE)).toBeNull();
    expect(screen.queryByRole('button', { name: RESET })).toBeNull();
    // Its content stays: still on the timeline, still to clear.
    expect(screen.getByRole('button', { name: /^Explication/ })).toBeInTheDocument();
    expect(clearButton()).toBeInTheDocument();
  });

  it('a hint is taken away from its drawer, which closes', () => {
    draft({ hint: HINT });
    mockApi([]);
    renderForm();
    fireEvent.click(screen.getByRole('button', HINT_SHAPE));
    const drawer = within(screen.getByRole('region', { name: 'Indice' }));
    fireEvent.click(drawer.getByRole('button', { name: fr.timeline.removeElement }));
    expect(screen.queryByRole('region', { name: 'Indice' })).toBeNull();
    expect(screen.queryByRole('button', HINT_SHAPE)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Vider la timeline' })).toBeNull();
  });

  it('an explanation’s drawer opens to be written: nothing to take away until it is', () => {
    // The drawer, not the preview's explanation, shown with the right answer once it opens.
    const inTimeline = () => within(document.querySelector<HTMLElement>('[data-step-drawer]')!);
    draft();
    mockApi([]);
    const first = renderForm();
    fireEvent.click(openAdd().getByRole('button', { name: /^Explication/ }));
    const empty = within(inTimeline().getByRole('region', { name: 'Explication' }));
    expect(empty.queryByRole('button', { name: fr.timeline.removeElement })).toBeNull();
    first.unmount();
    draft({ answerExplanation: 'Parce que.' });
    renderForm();
    // Written, it is on the timeline: its shape opens its drawer.
    fireEvent.click(screen.getByRole('button', { name: /^Explication, affichée/ }));
    const written = within(inTimeline().getByRole('region', { name: 'Explication' }));
    fireEvent.click(written.getByRole('button', { name: fr.timeline.removeElement }));
    // Taken away, its settings go with it.
    expect(document.querySelector('[data-step-drawer]')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Vider la timeline' })).toBeNull();
  });

  it('a hint’s drawer does not open without a hint', () => {
    draft({ hint: HINT });
    mockApi([]);
    renderForm();
    fireEvent.click(screen.getByRole('button', HINT_SHAPE));
    expect(screen.getByRole('region', { name: 'Indice' })).toBeInTheDocument();
    // Cleared while its drawer is open: the drawer goes with it.
    fireEvent.click(clearButton());
    fireEvent.click(screen.getByRole('button', { name: 'Vider' }));
    expect(screen.queryByRole('region', { name: 'Indice' })).toBeNull();
  });

  it('clearing the timeline takes the explanation away with the rest', () => {
    draft({ answerExplanation: 'Parce que.', hint: HINT });
    mockApi([]);
    renderForm();
    expect(screen.getByRole('button', HINT_SHAPE)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Explication/ })).toBeInTheDocument();
    fireEvent.click(clearButton());
    fireEvent.click(screen.getByRole('button', { name: 'Vider' }));
    expect(screen.queryByRole('button', HINT_SHAPE)).toBeNull();
    expect(screen.queryByRole('button', { name: /^Explication/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Vider la timeline' })).toBeNull();
  });
});
