import { fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { configureDemo } from '../config';
import { renderApp } from '../test/harness';

describe('DemoBanner', () => {
  afterEach(() => {
    configureDemo(null);
    sessionStorage.clear();
  });

  it('closes, and stays closed for the tab’s visit; another tab shows it again', async () => {
    configureDemo({ user: 'demo_user' });
    const first = renderApp('/');
    const banner = await screen.findByRole('note');
    expect(banner).toHaveTextContent(/démo/i);
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    expect(screen.queryByRole('note')).toBeNull();
    first.unmount();

    const reloaded = renderApp('/');
    await screen.findByRole('main');
    expect(screen.queryByRole('note')).toBeNull();
    reloaded.unmount();

    sessionStorage.clear(); // a new tab
    renderApp('/');
    expect(await screen.findByRole('note')).toBeInTheDocument();
  });
});
