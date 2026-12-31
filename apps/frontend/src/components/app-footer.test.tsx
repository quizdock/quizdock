import { fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { configureDemo, configureStandalone } from '../config';
import { mockApi, renderApp } from '../test/harness';

beforeEach(() => localStorage.setItem('live.localUser', 'Marc'));
afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

/**
 * A public demo has to say what it does *not* do, in the host pages' footer —
 * otherwise a guard of that instance reads as a limit of the product.
 */
describe('AppFooter — demo limitations', () => {
  afterEach(() => {
    configureDemo(null);
    configureStandalone(false);
  });

  it('says nothing on an ordinary instance', async () => {
    mockApi([]);
    renderApp('/live');
    expect(await screen.findByRole('contentinfo')).toBeInTheDocument();
    expect(screen.queryByText(/What this demo does not do/i)).not.toBeInTheDocument();
  });

  it('lists the guards in demo mode, starting with the shared account', async () => {
    configureDemo({ user: 'demo_user' });
    mockApi([]);
    renderApp('/live');
    // One line in the footer, the whole of it on a click.
    fireEvent.click(await screen.findByRole('button', { name: 'What this demo does not do' }));
    expect(screen.getByText(/every visitor is demo_user/i)).toBeInTheDocument();
    // The three samples the backend puts back in the shared bank at each reset.
    expect(screen.getByText(/sample quizzes, one per country/i)).toBeInTheDocument();
    expect(screen.getByText(/No media upload/i)).toBeInTheDocument();
    // The reset waits for an open room, but not past DEMO_RESET_MAX_DEFER_MS.
    expect(screen.getByText(/wiped every hour: quizzes.*3 hours/i)).toBeInTheDocument();
    // Not the all-in-one image: that limitation is not this instance's.
    expect(screen.queryByText(/All-in-one image/i)).not.toBeInTheDocument();
    // And the point of the whole block: self-hosting has none of these.
    expect(screen.getByText(/Self-hosted/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Host your own/i })).toHaveAttribute(
      'href',
      'https://quizdock.github.io',
    );
  });

  it('adds the all-in-one image limitation when the backend says so', async () => {
    configureDemo({ user: 'demo_user' });
    configureStandalone(true);
    mockApi([]);
    renderApp('/live');
    fireEvent.click(await screen.findByRole('button', { name: 'What this demo does not do' }));
    expect(screen.getByText(/All-in-one image/i)).toBeInTheDocument();
  });
});

describe('AppFooter — feedback', () => {
  it('invites bug reports, feature ideas, translation fixes on Weblate and questions, and a star', async () => {
    mockApi([]);
    renderApp('/live');
    const feedback = await screen.findByRole('button', {
      name: 'Something wrong, or missing? Tell us',
    });
    // In sight on the page, not in the window.
    const star = screen.getByRole('link', { name: 'Give it a star on GitHub' });
    expect(star).toHaveAttribute('href', 'https://github.com/quizdock/quizdock');
    fireEvent.click(feedback);
    const bug = screen.getByRole('link', { name: 'Report a bug' });
    expect(bug.getAttribute('href')).toMatch(
      /^https:\/\/github\.com\/quizdock\/quizdock\/issues\/new\?template=bug\.yml&version=/,
    );
    expect(bug).toHaveAttribute('target', '_blank');
    expect(screen.getByRole('link', { name: 'Suggest a feature' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Fix a translation' })).toHaveAttribute(
      'href',
      'https://hosted.weblate.org/engage/quizdock/',
    );
    expect(screen.getByRole('link', { name: 'Ask a question' })).toHaveAttribute(
      'href',
      'https://github.com/quizdock/quizdock/discussions/new?category=q-a',
    );
  });

  it('links to the documentation, in a new tab', async () => {
    mockApi([]);
    renderApp('/live');
    const docs = await screen.findByRole('link', { name: 'Documentation' });
    expect(docs).toHaveAttribute('href', 'https://quizdock.github.io/docs/');
    expect(docs).toHaveAttribute('target', '_blank');
  });

  it('links to the documentation on a demo too', async () => {
    configureDemo({ user: 'demo_user' });
    try {
      mockApi([]);
      renderApp('/live');
      expect(await screen.findByRole('link', { name: 'Documentation' })).toHaveAttribute(
        'href',
        'https://quizdock.github.io/docs/',
      );
    } finally {
      configureDemo(null);
    }
  });
});
