import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockApi } from '../test/harness';
import type { QuizDetailDtoSlidesItem } from '../api/generated/model';
import { SlideForm } from './slide-form';

const IMAGE = '01M3GM8JMFRA3DJ04SWWDWPPC1';
const slideWith = (over: Record<string, unknown>) =>
  ({
    id: 's1',
    quizId: 'q1',
    beforeQuestionId: null,
    orderIndex: 0,
    blocks: [],
    mediaId: null,
    gradient: null,
    backgroundStyle: null,
    videoMediaId: null,
    videoLoop: true,
    videoSound: true,
    audioMediaId: null,
    waveformSize: 'hidden',
    textTone: 'light',
    textOutline: true,
    displayDelayS: null,
    ...over,
  }) as unknown as QuizDetailDtoSlidesItem;

function renderForm(slide?: QuizDetailDtoSlidesItem) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={queryClient}>
      <SlideForm quizId="q1" slide={slide} onClose={onClose} />
    </QueryClientProvider>,
  );
  return onClose;
}
const sent = (fetchMock: ReturnType<typeof mockApi>, method: 'POST' | 'PUT') =>
  fetchMock.mock.calls
    .filter(([, o]) => o?.method === method)
    .map(([, o]) => JSON.parse(String((o as RequestInit).body)));
const POST_OK = [{ method: 'POST', path: '/quizzes/q1/slides', status: 201, body: {} }];
const PUT_OK = [{ method: 'PUT', path: '/slides/s1', status: 200, body: {} }];

/** Opens the layouts, picks one by its name, applies it. */
function change(name: string, opener = 'Changer') {
  fireEvent.click(screen.getByRole('button', { name: opener }));
  const dialog = screen.getByRole('dialog', { name: 'Mises en page de slide' });
  fireEvent.click(within(dialog).getByRole('button', { name }));
  return dialog;
}
const apply = () =>
  fireEvent.click(
    within(screen.getByRole('dialog', { name: 'Mises en page de slide' })).getByRole('button', {
      name: 'Appliquer',
    }),
  );
/** The slide's layout as its row says it: its name, where its media sits. */
const row = () => within(screen.getByRole('group', { name: 'Mise en page' }));

describe('SlideForm — a layout and its zones (SPECIFICATIONS-STEP-MODEL §5)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('a new slide takes the Title layout: one field, nothing to add, remove or drag', async () => {
    const fetchMock = mockApi(POST_OK);
    const onClose = renderForm();
    expect(row().getByText('Titre')).toBeInTheDocument();
    expect(screen.getAllByPlaceholderText('Titre…')).toHaveLength(1);
    for (const gone of ['Retirer le bloc', 'Texte', 'Niveau', 'Mises en page'])
      expect(screen.queryByRole('button', { name: gone })).toBeNull();
    expect(screen.queryByRole('combobox', { name: 'Niveau' })).toBeNull();
    expect(screen.queryByText('Vide — ignoré à l’enregistrement.')).toBeNull();
    fireEvent.change(screen.getByPlaceholderText('Titre…'), { target: { value: 'Bienvenue ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(sent(fetchMock, 'POST')[0]).toMatchObject({
      layout: 'title',
      zones: { title: 'Bienvenue' },
      blocks: [],
    });
  });

  it('another layout at any time: what is written follows, what has no place is said and kept', async () => {
    const fetchMock = mockApi(POST_OK);
    const onClose = renderForm();
    fireEvent.change(screen.getByPlaceholderText('Titre…'), { target: { value: 'Bienvenue' } });
    const dialog = change('Deux colonnes');
    // The slide's own layout and place are marked; what would be left is said first.
    expect(within(dialog).getByRole('button', { name: 'Titre' })).toHaveAttribute('aria-current');
    expect(within(dialog).getByRole('button', { name: 'Média derrière' })).toHaveAttribute(
      'aria-current',
    );
    expect(within(dialog).getByText(/Sans place dans cette mise en page : Titre\./)).toBeTruthy();
    apply();
    expect(row().getByText('Deux colonnes')).toBeInTheDocument();
    expect(screen.getByText('Colonne 2')).toBeInTheDocument();
    expect(screen.queryByDisplayValue('Bienvenue')).toBeNull();
    expect(screen.getByText(/Sans place dans cette mise en page : Titre\./)).toBeInTheDocument();
    fireEvent.change(screen.getByRole('textbox', { name: 'Colonne 2 · Titre' }), {
      target: { value: 'Programme' },
    });
    // Back to a layout with a title: it is there again, the column's waits in its turn.
    change('Titre et texte');
    apply();
    expect(screen.getByDisplayValue('Bienvenue')).toBeInTheDocument();
    expect(screen.getByText(/Sans place.*Colonne 2 · Titre\./)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    // Only the layout's own zones are saved.
    expect(sent(fetchMock, 'POST')[0]).toMatchObject({ layout: 'titleText', blocks: [] });
    expect(sent(fetchMock, 'POST')[0].zones).toEqual({ title: 'Bienvenue' });
  });

  it('a change of layout is taken back', () => {
    mockApi([]);
    renderForm();
    change('Accueil');
    apply();
    // The welcome's words, where nothing was written.
    expect(screen.getByDisplayValue('Bienvenue dans {title}')).toBeInTheDocument();
    expect(screen.getByText('Mise en page changée.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Rétablir' }));
    expect(screen.queryByDisplayValue('Bienvenue dans {title}')).toBeNull();
    expect(screen.getAllByPlaceholderText('Titre…')).toHaveLength(1);
    expect(screen.queryByText('Mise en page changée.')).toBeNull();
    // Its own layout applied again changes nothing.
    change('Titre');
    apply();
    expect(screen.queryByText('Mise en page changée.')).toBeNull();
  });

  it('a slide saved with a layout opens on its zones and saves them back', async () => {
    const fetchMock = mockApi(PUT_OK);
    renderForm(
      slideWith({
        layout: 'quote',
        zones: { text: 'Paix dans le pays', source: 'Atatürk' },
        // What the server draws it by: never edited as blocks.
        blocks: [{ type: 'text', id: 'z-text', md: 'Paix dans le pays', size: 'large' }],
      }),
    );
    expect(row().getByText('Citation')).toBeInTheDocument();
    expect(screen.getByText('Source')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retirer le bloc' })).toBeNull();
    change('Média à gauche');
    apply();
    expect(row().getByText('Média à gauche')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(sent(fetchMock, 'PUT')).toHaveLength(1));
    expect(sent(fetchMock, 'PUT')[0]).toMatchObject({
      layout: 'quote',
      zones: { text: 'Paix dans le pays', source: 'Atatürk' },
      blocks: [],
      mediaPosition: 'left',
    });
  });

  it('a layout that holds the media places it itself: one place for it among the content', () => {
    mockApi([]);
    renderForm(
      slideWith({ layout: 'textMedia', zones: {}, imageMediaId: IMAGE, mediaPosition: 'bottom' }),
    );
    expect(row().getByText('Média dans la mise en page')).toBeInTheDocument();
    expect(screen.getByText(/s’affiche ici\.$/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Changer' }));
    const dialog = screen.getByRole('dialog', { name: 'Mises en page de slide' });
    for (const gone of ['Média en haut', 'Média en bas', 'Média à gauche', 'Média à droite'])
      expect(within(dialog).queryByRole('button', { name: gone })).toBeNull();
    expect(
      within(dialog).getByRole('button', { name: 'Média dans la mise en page' }),
    ).toHaveAttribute('aria-current');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Média derrière' }));
    apply();
    // Behind: its place in the layout is not shown as holding it.
    expect(row().getByText('Média derrière')).toBeInTheDocument();
    expect(screen.queryByText(/s’affiche ici\.$/)).toBeNull();
  });

  it('a slide written with blocks takes a layout once empty, and stores it from then on', async () => {
    const fetchMock = mockApi(PUT_OK);
    renderForm(slideWith({ blocks: [{ type: 'heading', id: 'h1', text: 'Paris', level: 1 }] }));
    // Written: edited as before, no arrangement for it.
    fireEvent.click(screen.getByRole('button', { name: 'Mises en page' }));
    const dialog = screen.getByRole('dialog', { name: 'Mises en page de slide' });
    expect(within(dialog).getByRole('button', { name: 'Section' })).toBeDisabled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Annuler' }));
    fireEvent.click(screen.getByRole('button', { name: 'Retirer le bloc' }));
    change('Section', 'Mises en page');
    apply();
    expect(screen.getByRole('button', { name: 'Changer' })).toBeInTheDocument();
    fireEvent.change(screen.getByRole('textbox', { name: 'Titre' }), {
      target: { value: 'Partie 1' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(sent(fetchMock, 'PUT')).toHaveLength(1));
    expect(sent(fetchMock, 'PUT')[0]).toMatchObject({
      layout: 'section',
      zones: { title: 'Partie 1' },
      blocks: [],
    });
  });
});
