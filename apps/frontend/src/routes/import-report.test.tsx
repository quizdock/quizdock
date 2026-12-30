import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/http';
import type { QuizImportDtoImportReport } from '../api/generated/model';
import en from '../i18n/locales/en/editor.json';

type QtiReport = Extract<QuizImportDtoImportReport, { source: 'qti' }>;

const { navigate, state } = vi.hoisted(() => ({
  navigate: vi.fn(),
  state: { value: {} as Record<string, unknown> },
}));
vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<typeof import('@tanstack/react-router')>()),
  useNavigate: () => navigate,
  useRouterState: ({ select }: { select: (s: unknown) => unknown }) =>
    select({ location: { state: state.value } }),
}));
import { ImportRefused, ImportReportNotice } from './import-report';

const qti = (over: Record<string, unknown> = {}) => ({
  source: 'qti',
  converted: 18,
  incomplete: [],
  simplified: [],
  left: [],
  ...over,
});
const simplified = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    id: `q${i + 1}`,
    question: i + 1,
    prompt: `Prompt ${i + 1}`,
    changes: [{ code: 'weights' }],
  }));
const left = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ title: `Item ${i + 1}`, reason: 'formula' }));
const words = en.importReport.qti;

const show = async (
  report: Record<string, unknown>,
  numberOf = (id: string): number | null => Number(id.slice(1)),
) => {
  state.value = { importReport: report, importFile: 'geography.zip' };
  const onOpen = vi.fn();
  render(<ImportReportNotice quizId="quiz" numberOf={numberOf} onOpen={onOpen} />);
  return onOpen;
};
const folded = (title: RegExp) => !screen.getByText(title).closest('details')!.open;

describe('a quiz bundle whose theme did not come along', () => {
  it('says which theme is used instead, until closed', async () => {
    state.value = { importFile: 'quiz.zip', importWarnings: ['theme.fallback'] };
    render(<ImportReportNotice quizId="quiz" numberOf={() => null} onOpen={vi.fn()} />);
    expect(screen.getByRole('alert')).toHaveTextContent(en.importReport.warnings.theme_fallback);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(navigate).toHaveBeenCalledWith(expect.objectContaining({ state: {}, replace: true }));
    navigate.mockClear();
  });

  it('says nothing of a bundle that came in whole', () => {
    state.value = { importFile: 'quiz.zip' };
    const { container } = render(
      <ImportReportNotice quizId="quiz" numberOf={() => null} onOpen={vi.fn()} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});

describe('the report of a QTI import', () => {
  afterEach(async () => {
    navigate.mockClear();
  });

  it('says how many questions came in, from which file, and nothing more when all is well', async () => {
    await show(qti());
    expect(screen.getByText('18 questions imported from “geography.zip”.')).toBeInTheDocument();
    expect(screen.getByText(words.dropped)).toBeInTheDocument();
    expect(document.querySelector('details')).toBeNull();
  });

  it('a question graded otherwise says how, and opens', async () => {
    const changes = [{ code: 'answer_worth', answer: 'york', percent: 50 }];
    const onOpen = await show(
      qti({ simplified: [{ id: 'q4', question: 4, prompt: 'Which city?', changes }] }),
    );
    expect(folded(/1 question to check/)).toBe(false);
    expect(
      screen.getByText('“york” was worth 50 % of the points: it is now worth all of them.'),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Question 4 · Which city?' }));
    expect(onOpen).toHaveBeenCalledWith('q4');
  });

  it('follows a question moved since, and strikes one removed', async () => {
    await show(qti({ simplified: simplified(2) }), (id) => (id === 'q1' ? 7 : null));
    expect(screen.getByRole('button', { name: 'Question 7 · Prompt 1' })).toBeInTheDocument();
    expect(screen.getByText('Question 2 · Prompt 2').tagName).toBe('S');
  });

  it('an item left out is named with its reason, its way to answer when that is the one', async () => {
    await show(
      qti({
        left: [
          { title: 'Place Lisbon', reason: 'interaction', interaction: 'selectPoint' },
          { title: 'Odd', reason: 'interaction', interaction: 'acmeWheel' },
          { title: 'Sum', reason: 'choices' },
        ],
      }),
    );
    const rows = screen.getAllByRole('listitem').map((li) => li.textContent);
    expect(rows).toEqual([
      `Place Lisbon${words.interactions.selectPoint}`,
      `Odd${words.reasons.interaction}`,
      'Sumfewer than 2 choices, or more than 8',
    ]);
  });

  it('a long list is folded, and the questions to check come before those left out', async () => {
    await show(qti({ simplified: simplified(6), left: left(2) }));
    expect(folded(/6 questions to check/)).toBe(true);
    expect(folded(/2 questions not imported/)).toBe(true);
    expect(
      screen
        .getByText(/6 questions to check/)
        .compareDocumentPosition(screen.getByText(/2 questions not imported/)) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('every reason and change it may name has its words', () => {
    // As the server's own types list them: one more there, and this no longer compiles.
    const reasons: Record<QtiReport['left'][number]['reason'], true> = {
      formula: true,
      table: true,
      random: true,
      sound_or_video: true,
      picture: true,
      media_missing: true,
      unreadable: true,
      interaction: true,
      several: true,
      no_question: true,
      shared_text: true,
      steps: true,
      choices: true,
      choice_pictures: true,
      partial_order: true,
      pairs: true,
      no_answer: true,
      too_long: true,
    };
    const changes: Record<QtiReport['simplified'][number]['changes'][number]['code'], true> = {
      answer_worth: true,
      weights: true,
      order_share: true,
      pair_share: true,
      tolerance: true,
      grading: true,
    };
    expect(Object.keys(words.reasons).sort()).toEqual(Object.keys(reasons).sort());
    expect(Object.keys(words.changes).sort()).toEqual(Object.keys(changes).sort());
  });
});

describe('a file that could not be imported', () => {
  it('says why, item by item when the server does', async () => {
    const onClose = vi.fn();
    const error = new ApiError(400, {
      code: 'import.qti_empty',
      params: { count: 2 },
      left: left(2),
    });
    const { unmount } = render(<ImportRefused error={error} fallback="No" onClose={onClose} />);
    const alert = screen.getByRole('alert');
    expect(
      within(alert).getByText('None of the 2 questions of this file can be imported.'),
    ).toBeInTheDocument();
    expect(within(alert).getAllByRole('listitem')).toHaveLength(2);
    fireEvent.click(within(alert).getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalled();
    unmount();
    render(<ImportRefused error={new Error('x')} fallback="No" onClose={onClose} />);
    expect(screen.getByRole('alert')).toHaveTextContent('No');
    expect(screen.queryByRole('listitem')).toBeNull();
  });
});
