import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/http';
import en from '../i18n/locales/en/editor.json';
import i18n from '../i18n';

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
  await i18n.changeLanguage('en');
  state.value = { importReport: report, importFile: 'geography.zip' };
  const onOpen = vi.fn();
  render(<ImportReportNotice quizId="quiz" numberOf={numberOf} onOpen={onOpen} />);
  return onOpen;
};
const folded = (title: RegExp) => !screen.getByText(title).closest('details')!.open;

describe('a quiz bundle whose theme did not come along', () => {
  it('says which theme is used instead, until closed', async () => {
    await i18n.changeLanguage('en');
    state.value = { importFile: 'quiz.zip', importWarnings: ['theme.fallback'] };
    render(<ImportReportNotice quizId="quiz" numberOf={() => null} onOpen={vi.fn()} />);
    expect(screen.getByRole('alert')).toHaveTextContent(en.importReport.warnings.theme_fallback);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(navigate).toHaveBeenCalledWith(expect.objectContaining({ state: {}, replace: true }));
    navigate.mockClear();
    await i18n.changeLanguage('fr');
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
    await i18n.changeLanguage('fr');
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
  });

  it('every reason, change and interaction it may name has its words', () => {
    // As the server lists them (`QTI_LEFT_REASONS`, `QTI_CHANGES`).
    expect(Object.keys(words.reasons)).toHaveLength(18);
    expect(Object.keys(words.changes)).toHaveLength(6);
  });

  it('closed, it does not come back', async () => {
    await show(qti());
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(navigate).toHaveBeenCalledWith(expect.objectContaining({ state: {}, replace: true }));
  });
});

describe('a file that could not be imported', () => {
  it('says why, item by item when the server does', async () => {
    await i18n.changeLanguage('en');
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
    await i18n.changeLanguage('fr');
  });
});
