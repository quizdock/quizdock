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
    >
      <p>Panel {tab}</p>
    </Tabs>
  );
}

describe('Tabs', () => {
  it('shows the open tab’s panel only, labelled by its tab', () => {
    render(<Harness />);
    expect(screen.getByRole('tab', { name: 'Audio' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel', { name: 'Audio' })).toHaveTextContent('Panel a');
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
    expect(screen.getByText('Panel b')).toBeInTheDocument();
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowLeft' });
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowLeft' });
    expect(screen.getByRole('tab', { name: 'Motion' })).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: 'Home' });
    expect(screen.getByText('Panel a')).toBeInTheDocument();
    fireEvent.keyDown(document.activeElement!, { key: 'End' });
    expect(screen.getByText('Panel c')).toBeInTheDocument();
  });
});
