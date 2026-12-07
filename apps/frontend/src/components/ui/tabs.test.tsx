import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { Tabs } from './tabs';

function Harness() {
  const [tab, setTab] = useState<'a' | 'b' | 'c'>('a');
  return (
    <Tabs
      label="Settings"
      items={[
        { id: 'a', label: 'Audio' },
        { id: 'b', label: 'Effects' },
        { id: 'c', label: 'Motion' },
      ]}
      value={tab}
      onChange={setTab}
      panel={(id) => <p>Panel {id}</p>}
    />
  );
}

describe('Tabs', () => {
  it('shows the open tab’s panel only, labelled by its tab; the others keep their room', () => {
    render(<Harness />);
    expect(screen.getByRole('tab', { name: 'Audio' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel', { name: 'Audio' })).toHaveTextContent('Panel a');
    // Laid out in the same cell, so the tallest sets the height, but hidden and inert.
    const other = screen.getByText('Panel b').parentElement!;
    expect(other).toHaveClass('invisible');
    expect(other).toHaveAttribute('inert');
    fireEvent.click(screen.getByRole('tab', { name: 'Motion' }));
    expect(screen.getByRole('tabpanel', { name: 'Motion' })).toHaveTextContent('Panel c');
  });

  it('moves between the tabs with the arrow keys, Home and End, focus following', () => {
    render(<Harness />);
    const audio = screen.getByRole('tab', { name: 'Audio' });
    // Only the open tab is in the Tab order.
    expect(screen.getByRole('tab', { name: 'Effects' })).toHaveAttribute('tabindex', '-1');
    fireEvent.keyDown(audio, { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: 'Effects' })).toHaveFocus();
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Panel b');
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowLeft' });
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowLeft' });
    expect(screen.getByRole('tab', { name: 'Motion' })).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: 'Home' });
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Panel a');
    fireEvent.keyDown(document.activeElement!, { key: 'End' });
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Panel c');
  });
});
