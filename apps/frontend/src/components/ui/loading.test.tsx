import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import '../../i18n';
import { ListSkeleton, PageLoading, Spinner } from './loading';

describe('loading states', () => {
  it('says what it waits for, to screen readers at least', () => {
    render(<Spinner label="Envoi…" />);
    expect(screen.getByRole('status')).toHaveTextContent('Envoi…');
  });

  it('a page shows the wheel and its word', () => {
    const { rerender } = render(<Spinner label="Connexion…" />);
    // Alone, the wheel keeps its word for screen readers (no stylesheet here: by its class).
    expect(screen.getByText('Connexion…')).toHaveClass('sr-only');
    rerender(<PageLoading label="Connexion…" />);
    expect(screen.getByText('Connexion…')).not.toHaveClass('sr-only');
  });

  it('a list keeps the shape of what comes, one placeholder per row', () => {
    render(<ListSkeleton rows={3} />);
    expect(screen.getByRole('status').children).toHaveLength(3);
  });
});
