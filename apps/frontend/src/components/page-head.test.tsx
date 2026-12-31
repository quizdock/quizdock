import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MoreMenu } from './more-menu';
import { EditableDescription, EditableTitle } from './page-head';

describe('The head of a page', () => {
  it('a name is saved when it is left, and on Enter', () => {
    const saved = vi.fn();
    render(<EditableTitle label="Name" value="Tour" onChange={() => undefined} onCommit={saved} />);
    const field = screen.getByLabelText('Name');
    field.focus();
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(saved).toHaveBeenCalledTimes(1);
    expect(field).not.toHaveFocus();
  });

  it('a description reads as a line, opens on a click, and is saved when it is left', () => {
    const saved = vi.fn();
    const text = { label: 'Description', placeholder: 'What it is for', onChange: vi.fn() };
    render(<EditableDescription {...text} value="" onCommit={saved} />);
    expect(screen.getByText('What it is for')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Description' }));
    fireEvent.blur(screen.getByRole('textbox', { name: 'Description' }));
    expect(saved).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Description' })).toBeInTheDocument();
  });

  it('a ⋮ with nothing to offer is not there; an entry refused says why', () => {
    const { container, rerender } = render(<MoreMenu label="More" entries={[null, false, '-']} />);
    expect(container).toBeEmptyDOMElement();
    const run = vi.fn();
    rerender(
      <MoreMenu
        label="More"
        entries={[
          { label: 'Export', onClick: run },
          { label: 'Delete', destructive: true, reason: 'Still used', onClick: run },
        ]}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    expect(screen.getByRole('button', { name: 'Delete' })).toBeDisabled();
    expect(screen.getByText('Still used')).toBeInTheDocument();
    expect(screen.getAllByRole('separator')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Export' }));
    expect(run).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
  });
});
