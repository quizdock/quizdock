import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockApi, setMarkdownField } from '../test/harness';
import { QuestionForm } from './question-form';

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

/** The parts of the preview marked with what writes them. */
const marked = (prefix: string) =>
  [...document.querySelectorAll<HTMLElement>(`[data-edit^="${prefix}"]`)].filter(
    (el) => !el.closest('[hidden]'),
  );

describe('the preview, clicked, goes to the field that writes it', () => {
  afterEach(() => localStorage.clear());

  it('the prompt goes to the prompt', () => {
    mockApi([]);
    renderForm();
    // An empty prompt shows nothing to click.
    setMarkdownField('Énoncé', 'Où est-ce ?');
    (document.activeElement as HTMLElement | null)?.blur();
    const [prompt] = marked('prompt');
    expect(prompt).toBeDefined();
    fireEvent.click(prompt);
    expect(document.getElementById('qf-prompt')?.contains(document.activeElement)).toBe(true);
  });

  it('an answer goes to its own row', () => {
    mockApi([]);
    renderForm();
    const answers = marked('option:');
    expect(answers.length).toBe(2);
    fireEvent.click(answers[1]);
    const key = answers[1].getAttribute('data-edit')!.slice('option:'.length);
    const row = document.querySelector(`#qf-options [data-sortable-id="${key}"]`);
    expect(row?.contains(document.activeElement)).toBe(true);
    // The second row, not the first.
    expect(row).toBe(document.querySelectorAll('#qf-options [data-sortable-id]')[1]);
  });

  it('the background opens its fold, closed until then, and goes to its field', () => {
    mockApi([]);
    renderForm();
    const box = document.getElementById('qf-backgroundGradient')!;
    const fold = box.querySelector('details')!;
    expect(fold.open).toBe(false);
    fireEvent.click(marked('background')[0]);
    expect(fold.open).toBe(true);
    expect(box.contains(document.activeElement)).toBe(true);
  });

  it('the part clicked keeps its outline, until another one is clicked', () => {
    mockApi([]);
    renderForm();
    const [first, second] = marked('option:');
    fireEvent.click(first);
    expect(first).toHaveAttribute('data-edit-selected');
    fireEvent.click(marked('option:')[1]);
    expect(marked('option:')[0]).not.toHaveAttribute('data-edit-selected');
    expect(marked('option:')[1]).toHaveAttribute('data-edit-selected');
    expect(second).toBeDefined();
  });
});
