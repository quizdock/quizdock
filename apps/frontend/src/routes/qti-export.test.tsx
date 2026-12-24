import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/http';
import i18n from '../i18n';

const { report, download } = vi.hoisted(() => ({
  report: { value: undefined as unknown },
  download: vi.fn(),
}));
vi.mock('../api/generated/quizzes/quizzes', () => ({
  useQuizzesControllerQtiReport: () => ({ data: report.value && { data: report.value } }),
}));
vi.mock('../api/download', () => ({ downloadFile: download }));
import { QtiExportDialog } from './qti-export';

const of = (over: Record<string, unknown> = {}) => ({
  questions: 8,
  pictures: false,
  sounds: false,
  videos: false,
  explanations: false,
  incomplete: [],
  stricter: [],
  slides: 0,
  hints: 0,
  fifties: 0,
  theme: false,
  ...over,
});
const show = (value: unknown) => {
  report.value = value;
  const onClose = vi.fn();
  render(<QtiExportDialog quizId="q1" onClose={onClose} />);
  return onClose;
};
const button = () => screen.getByRole('button', { name: 'Download', hidden: true });

describe('exporting a quiz as QTI', () => {
  beforeEach(() => i18n.changeLanguage('en'));
  afterEach(async () => {
    download.mockReset();
    await i18n.changeLanguage('fr');
  });

  it('says what goes and what stays, and no more for a plain quiz', () => {
    show(of());
    expect(screen.getByText('8 questions')).toBeInTheDocument();
    expect(screen.getByText('the times and the points, the layouts')).toBeInTheDocument();
    expect(screen.queryByText(/strictly/)).toBeNull();
    expect(screen.queryByText(/unfinished/)).toBeNull();
  });

  it('names what the quiz has, what is graded otherwise elsewhere, what is unfinished', () => {
    show(
      of({
        pictures: true,
        sounds: true,
        explanations: true,
        slides: 5,
        hints: 1,
        fifties: 2,
        theme: true,
        stricter: [
          { question: 3, reasons: ['closest'] },
          { question: 6, reasons: ['typos'] },
        ],
        incomplete: [{ question: 7, issues: ['question.prompt.required'] }],
      }),
    );
    expect(
      screen.getByText('8 questions, with their pictures, sounds, and explanations'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Question 3: “closest wins” becomes an answer within the margin'),
    ).toBeInTheDocument();
    expect(screen.getByText('Question 6: small typos will count as wrong')).toBeInTheDocument();
    expect(screen.getByText('1 unfinished question will not go')).toBeInTheDocument();
    expect(screen.getByText(/^Question 7: ./)).toBeInTheDocument();
    expect(
      screen.getByText(
        '5 slides, the times and the points, 1 hint, 2 50:50s, the layouts, the theme',
      ),
    ).toBeInTheDocument();
  });

  it('downloads the package, then closes', async () => {
    const onClose = show(of());
    fireEvent.click(button());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(download).toHaveBeenCalledWith('/api/v1/quizzes/q1/qti/export', 'quiz.qti.zip');
  });

  it('stays open and says why when it fails; with no question to take, it cannot start', async () => {
    download.mockRejectedValue(new ApiError(400, { code: 'export.qti_empty' }));
    const onClose = show(of());
    fireEvent.click(button());
    expect(await screen.findByRole('alert', { hidden: true })).toHaveTextContent(
      'No question of this quiz is complete',
    );
    expect(onClose).not.toHaveBeenCalled();
  });

  it('with no question to take, there is nothing to download', () => {
    show(of({ questions: 0 }));
    expect(screen.getByText('No question can go yet')).toBeInTheDocument();
    expect(button()).toBeDisabled();
  });
});
