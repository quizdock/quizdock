import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockApi, renderApp } from '../test/harness';

describe('LoginPage', () => {
  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.unstubAllGlobals();
  });

  it('connecte en mode local et redirige vers le tableau de bord', async () => {
    mockApi([
      {
        method: 'GET',
        path: '/me',
        body: { id: 'u1', displayName: 'Marie', email: null, role: 'host' },
      },
      { method: 'GET', path: '/quizzes', body: [] },
    ]);
    renderApp('/login');

    const input = await screen.findByLabelText('Your name');
    fireEvent.change(input, { target: { value: 'Marie' } });
    fireEvent.click(screen.getByRole('button', { name: 'Take the host seat' }));

    // l'identité locale est mémorisée
    expect(localStorage.getItem('live.localUser')).toBe('Marie');
    // navigation effective vers le tableau de bord (rendu après login)
    expect(await screen.findByRole('link', { name: 'Quizzes' })).toBeInTheDocument();
  });

  it('seat held: offers to take part, and a name that is not the holder signs nobody in', async () => {
    mockApi([
      { method: 'GET', path: '/auth/host-seat', body: { holder: 'Alice' } },
      {
        method: 'GET',
        path: '/me',
        body: { id: 'u2', displayName: 'Bob', email: null, role: 'player' },
      },
    ]);
    renderApp('/login');

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Held by Alice'));
    expect(screen.getByRole('link', { name: 'Join a lobby as a participant' })).toHaveAttribute(
      'href',
      '/',
    );
    fireEvent.change(await screen.findByLabelText('Your name'), { target: { value: 'Bob' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign back in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('does not hold the seat');
    expect(screen.queryByRole('heading', { name: 'Quizzes' })).not.toBeInTheDocument();
    // Identité non conservée : pas de nav hôte, pas d'accès au tableau de bord.
    expect(localStorage.getItem('live.localUser')).toBeNull();
  });

  it('free seat: one step — name, how long, take it', async () => {
    const fetchMock = mockApi([
      { method: 'GET', path: '/auth/host-seat', body: { holder: null, expiresAt: null } },
      {
        method: 'GET',
        path: '/me',
        body: { id: 'u1', displayName: 'Marie', email: null, role: 'player' },
      },
      { method: 'POST', path: '/auth/host-seat/claim', body: { holder: 'Marie', expiresAt: null } },
      { method: 'GET', path: '/quizzes', body: [] },
    ]);
    renderApp('/login');

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Seat free'));
    fireEvent.change(await screen.findByLabelText('Your name'), { target: { value: 'Marie' } });
    fireEvent.change(screen.getByLabelText('Keep the seat'), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Take the host seat' }));

    await waitFor(() =>
      expect(
        fetchMock.mock.calls.find(([u, o]) => String(u).includes('/claim') && o?.method === 'POST'),
      ).toBeDefined(),
    );
    const claim = fetchMock.mock.calls.find(([u]) => String(u).includes('/claim'))!;
    expect(JSON.parse(String(claim[1]?.body))).toEqual({
      expiresInMinutes: null,
      passphrase: null,
    });
    expect(await screen.findByRole('heading', { name: 'Quizzes' })).toBeInTheDocument();
  });

  it('free seat: a passphrase locks it, long enough before the seat is taken', async () => {
    const fetchMock = mockApi([
      { method: 'GET', path: '/auth/host-seat', body: { holder: null, expiresAt: null } },
      {
        method: 'GET',
        path: '/me',
        body: { id: 'u1', displayName: 'Marie', email: null, role: 'player' },
      },
      { method: 'POST', path: '/auth/host-seat/claim', body: { holder: 'Marie', locked: true } },
      { method: 'GET', path: '/quizzes', body: [] },
    ]);
    renderApp('/login');

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Seat free'));
    fireEvent.change(await screen.findByLabelText('Your name'), { target: { value: 'Marie' } });
    // On localhost the lock is offered unchecked; the name as a key is said.
    expect(screen.getByText(/Your name is your key/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: /Lock the seat/ }));
    expect(screen.queryByText(/Your name is your key/)).not.toBeInTheDocument();
    const take = screen.getByRole('button', { name: 'Take the host seat' });
    fireEvent.change(screen.getByLabelText(/Passphrase/), { target: { value: 'short' } });
    expect(take).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Passphrase/), {
      target: { value: 'correct horse battery' },
    });
    fireEvent.click(take);

    await waitFor(() =>
      expect(fetchMock.mock.calls.find(([u]) => String(u).includes('/claim'))).toBeDefined(),
    );
    const claim = fetchMock.mock.calls.find(([u]) => String(u).includes('/claim'))!;
    expect(JSON.parse(String(claim[1]?.body))).toMatchObject({
      passphrase: 'correct horse battery',
    });
    expect(await screen.findByRole('heading', { name: 'Quizzes' })).toBeInTheDocument();
  });

  it("locked seat: the holder's name signs back in with the passphrase", async () => {
    const fetchMock = mockApi([
      { method: 'GET', path: '/auth/host-seat', body: { holder: 'Alice', locked: true } },
      {
        method: 'GET',
        path: '/me',
        body: { id: 'u1', displayName: 'Alice', email: null, role: 'player' },
      },
      { method: 'POST', path: '/auth/host-seat/unlock', body: { holder: 'Alice', locked: true } },
      { method: 'GET', path: '/quizzes', body: [] },
    ]);
    renderApp('/login');

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Held by Alice'));
    expect(screen.getByText(/the seat's passphrase bring you back/)).toBeInTheDocument();
    fireEvent.change(await screen.findByLabelText('Your name'), { target: { value: 'Alice' } });
    fireEvent.change(screen.getByLabelText(/Passphrase/), {
      target: { value: 'correct horse battery' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sign back in' }));

    await waitFor(() =>
      expect(fetchMock.mock.calls.find(([u]) => String(u).includes('/unlock'))).toBeDefined(),
    );
    const unlock = fetchMock.mock.calls.find(([u]) => String(u).includes('/unlock'))!;
    expect(JSON.parse(String(unlock[1]?.body))).toEqual({ passphrase: 'correct horse battery' });
    expect(await screen.findByRole('heading', { name: 'Quizzes' })).toBeInTheDocument();
  });

  it('shows who holds the seat and until when', async () => {
    mockApi([
      {
        method: 'GET',
        path: '/auth/host-seat',
        body: { holder: 'Alice', expiresAt: '2026-09-18T18:30:00.000Z' },
      },
    ]);
    renderApp('/login');
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Alice'));
    expect(screen.getByRole('status')).toHaveTextContent('until');
  });

  it('says so when the seat cannot be taken for another reason than someone else (audit E3)', async () => {
    mockApi([
      { method: 'GET', path: '/auth/host-seat', body: { holder: null, expiresAt: null } },
      {
        method: 'GET',
        path: '/me',
        body: { id: 'u1', displayName: 'Marie', email: null, role: 'player' },
      },
      { method: 'POST', path: '/auth/host-seat/claim', status: 500, body: {} },
    ]);
    renderApp('/login');
    fireEvent.change(await screen.findByLabelText('Your name'), { target: { value: 'Marie' } });
    fireEvent.click(screen.getByRole('button', { name: 'Take the host seat' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  describe('OIDC: silent return through the provider (#282)', () => {
    const provider = () =>
      mockApi([
        { method: 'POST', path: '/auth/login', body: { url: 'https://idp/auth?state=s1' } },
      ]);
    const leaving = () => {
      const replace = vi.fn();
      vi.stubGlobal('location', { ...window.location, replace, assign: vi.fn() });
      return replace;
    };

    it('tries through the provider at once, silently', async () => {
      const fetchMock = provider();
      const replace = leaving();
      renderApp('/login', 'oidc');
      await waitFor(() => expect(replace).toHaveBeenCalledWith('https://idp/auth?state=s1'));
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/auth/login?prompt=none'),
        expect.anything(),
      );
    });

    it('none on the way back from a declined attempt, nor after a sign-out', async () => {
      const fetchMock = provider();
      const replace = leaving();
      const back = renderApp('/login?interactive=true', 'oidc');
      expect(await screen.findByRole('button', { name: /Sign in/ })).toBeEnabled();
      back.unmount();

      localStorage.setItem('live.oidcSignedOut', '1');
      renderApp('/login', 'oidc');
      expect(await screen.findByRole('button', { name: /Sign in/ })).toBeEnabled();
      expect(replace).not.toHaveBeenCalled();
      expect(fetchMock).not.toHaveBeenCalledWith(
        expect.stringContaining('/auth/login'),
        expect.anything(),
      );
    });
  });
});
