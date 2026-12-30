import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { act, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { NavigationProgress } from './navigation-progress';

describe('NavigationProgress', () => {
  const after = (ms: number) => act(() => new Promise<void>((done) => setTimeout(done, ms)));

  /** An application whose second page takes `ms` to come. */
  async function start(ms: number) {
    const root = createRootRoute({
      component: () => (
        <>
          <NavigationProgress />
          <Outlet />
        </>
      ),
    });
    const page = (path: string, wait: number) =>
      createRoute({
        getParentRoute: () => root,
        path,
        loader: () => new Promise<null>((done) => setTimeout(() => done(null), wait)),
        component: () => <p>{path}</p>,
      });
    const router = createRouter({
      routeTree: root.addChildren([page('/', 0), page('/next', ms)]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
    });
    // As main.tsx: the first page is there before anything is drawn.
    await router.load();
    render(<RouterProvider router={router as never} />);
    expect(await screen.findByText('/')).toBeInTheDocument();
    await waitFor(() => expect(router.state.status).toBe('idle'));
    expect(screen.queryByRole('progressbar')).toBeNull();
    act(() => void router.navigate({ to: '/next' as never }));
  }

  it('shows while a page takes its time, the one left still in sight, then goes', async () => {
    await start(500);
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(await screen.findByRole('progressbar', { name: 'Loading…' })).toBeInTheDocument();
    expect(screen.getByText('/')).toBeInTheDocument();
    expect(await screen.findByText('/next')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('progressbar')).toBeNull());
  });

  it('stays away from a page that comes at once', async () => {
    await start(20);
    expect(await screen.findByText('/next')).toBeInTheDocument();
    for (let i = 0; i < 6; i++) {
      expect(screen.queryByRole('progressbar')).toBeNull();
      await after(40);
    }
  });
});
