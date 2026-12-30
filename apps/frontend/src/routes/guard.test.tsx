import { screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { configureAnonymousParticipants } from '../config';
import { mockApi, renderApp } from '../test/harness';

describe('Garde de route', () => {
  afterEach(() => {
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it('sends a participant to the sign-in page under OIDC (RG-15)', async () => {
    mockApi([]);
    renderApp('/join/123456', 'oidc');
    expect(await screen.findByText('Sign in to take part')).toBeInTheDocument();
    expect(screen.queryByLabelText('Your nickname')).not.toBeInTheDocument();
  });

  it('keeps the join pages public under OIDC when hosts may open a game to all (#57)', async () => {
    configureAnonymousParticipants(true);
    mockApi([]);
    renderApp('/join', 'oidc');
    expect(await screen.findByLabelText('PIN, 6 digits')).toBeInTheDocument();
    configureAnonymousParticipants(false);
  });

  it('keeps the join pages public in local mode', async () => {
    mockApi([]);
    renderApp('/join');
    expect(await screen.findByLabelText('PIN, 6 digits')).toBeInTheDocument();
  });

  it('redirige vers /login si non connecté', async () => {
    mockApi([]);
    renderApp('/quizzes');
    // la garde renvoie vers la connexion (champ propre à la page de login)
    expect(await screen.findByLabelText('Your name')).toBeInTheDocument();
    expect(screen.queryByText('My quizzes')).not.toBeInTheDocument();
  });
});

describe('document title', () => {
  it('reads "<page> · <app>" from the matched route', async () => {
    localStorage.setItem('live.localUser', 'Marc');
    mockApi([{ method: 'GET', path: '/quizzes', body: [] }]);
    renderApp('/quizzes');
    await waitFor(() => expect(document.title).toBe('My quizzes · QuizDock'));
    localStorage.clear();
  });
});
