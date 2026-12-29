import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LanguagePicker } from './language-picker';

vi.mock('../api/generated/quizzes/quizzes', () => ({
  useQuizzesControllerList: () => ({ data: undefined }),
}));

describe('LanguagePicker', () => {
  const onChange = vi.fn();
  const type = (text: string) => {
    fireEvent.change(screen.getByRole('combobox'), { target: { value: text } });
    return screen.queryAllByRole('option').map((o) => o.textContent);
  };
  beforeEach(() => {
    onChange.mockReset();
    render(<LanguagePicker value="en" onChange={onChange} />);
  });

  it.each([
    ['sco', 'Scots'],
    ['awa', 'Awadhi'],
    ['mag', 'Magahi'],
    ['ban', 'Balinese'],
  ])('takes %s by its code, beside the languages whose name holds it', (code, name) => {
    const shown = type(code);
    expect(shown.length).toBeGreaterThan(1);
    expect(shown.at(-1)).toContain(name);
    fireEvent.click(screen.getAllByRole('option').at(-1)!);
    expect(onChange).toHaveBeenCalledWith(code);
  });

  it('adds nothing for a word being typed, nor a language listed already', () => {
    expect(type('fr').filter((l) => l?.startsWith('français'))).toHaveLength(
      new Set(type('fr').filter((l) => l?.startsWith('français'))).size,
    );
    // Reads as a code, and names nothing: the start of a name.
    expect(type('spani').every((l) => /spani/i.test(l ?? ''))).toBe(true);
    expect(type('ger').some((l) => l === 'ger')).toBe(false);
  });

  it('still takes a code nothing else matches', () => {
    expect(type('qaa')).toEqual(['qaa']);
  });
});
