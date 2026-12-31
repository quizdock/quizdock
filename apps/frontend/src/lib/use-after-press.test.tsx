import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { useAfterPress } from './use-after-press';

function Pane() {
  const [folded, setFolded] = useState(false);
  const { onPointerDownCapture, afterPress } = useAfterPress();
  return (
    <div
      onPointerDownCapture={onPointerDownCapture}
      onFocusCapture={() => afterPress(() => setFolded(true))}
    >
      <button type="button">{folded ? 'folded' : 'open'}</button>
    </div>
  );
}

describe('useAfterPress', () => {
  it('a focus given by a press acts once the press is over', async () => {
    render(<Pane />);
    const button = screen.getByRole('button');
    fireEvent.pointerDown(button);
    fireEvent.focusIn(button);
    expect(button).toHaveTextContent('open');
    fireEvent.pointerUp(button);
    expect(button).toHaveTextContent('open');
    await waitFor(() => expect(button).toHaveTextContent('folded'));
  });

  it('a focus given by the keyboard acts at once', () => {
    render(<Pane />);
    fireEvent.focusIn(screen.getByRole('button'));
    expect(screen.getByRole('button')).toHaveTextContent('folded');
  });
});
