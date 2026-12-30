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
function change(name: string, opener = 'Change') {
  fireEvent.click(screen.getByRole('button', { name: opener }));
  const dialog = screen.getByRole('dialog', { name: 'Slide layouts' });
  fireEvent.click(within(dialog).getByRole('button', { name }));
  return dialog;
}
const apply = () =>
  fireEvent.click(
    within(screen.getByRole('dialog', { name: 'Slide layouts' })).getByRole('button', {
      name: 'Apply',
    }),
  );
/** The slide's layout as its row says it: its name, where its media sits. */
const row = () => within(screen.getByRole('group', { name: 'Layout' }));

describe('SlideForm — a layout and its zones (SPECIFICATIONS-STEP-MODEL §5)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('a new slide takes the Title layout: one field, nothing to add, remove or drag', async () => {
    const fetchMock = mockApi(POST_OK);
    const onClose = renderForm();
    expect(row().getByText('Title')).toBeInTheDocument();
    expect(screen.getAllByPlaceholderText('Heading…')).toHaveLength(1);
    for (const gone of ['Remove the block', 'Text', 'Level', 'Layouts'])
      expect(screen.queryByRole('button', { name: gone })).toBeNull();
    expect(screen.queryByRole('combobox', { name: 'Level' })).toBeNull();
    expect(screen.queryByText('Empty — skipped when saved.')).toBeNull();
    fireEvent.change(screen.getByPlaceholderText('Heading…'), { target: { value: 'Bienvenue ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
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
    fireEvent.change(screen.getByPlaceholderText('Heading…'), { target: { value: 'Bienvenue' } });
    const dialog = change('Two columns');
    // The slide's own layout and place are marked; what would be left is said first.
    expect(within(dialog).getByRole('button', { name: 'Title' })).toHaveAttribute('aria-current');
    expect(within(dialog).getByRole('button', { name: 'Media behind' })).toHaveAttribute(
      'aria-current',
    );
    expect(within(dialog).getByText(/No place in this layout: Heading\./)).toBeTruthy();
    apply();
    expect(row().getByText('Two columns')).toBeInTheDocument();
    expect(screen.getByText('Column 2')).toBeInTheDocument();
    expect(screen.queryByDisplayValue('Bienvenue')).toBeNull();
    expect(screen.getByText(/No place in this layout: Heading\./)).toBeInTheDocument();
    fireEvent.change(screen.getByRole('textbox', { name: 'Column 2 · Heading' }), {
      target: { value: 'Programme' },
    });
    // Back to a layout with a title: it is there again, the column's waits in its turn.
    change('Title and text');
    apply();
    expect(screen.getByDisplayValue('Bienvenue')).toBeInTheDocument();
    expect(screen.getByText(/No place.*Column 2 · Heading\./)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    // Only the layout's own zones are saved.
    expect(sent(fetchMock, 'POST')[0]).toMatchObject({ layout: 'titleText', blocks: [] });
    expect(sent(fetchMock, 'POST')[0].zones).toEqual({ title: 'Bienvenue' });
  });

  it('a change of layout is taken back', () => {
    mockApi([]);
    renderForm();
    change('Welcome');
    apply();
    // The welcome's words, where nothing was written.
    expect(screen.getByDisplayValue('Welcome to {title}')).toBeInTheDocument();
    expect(screen.getByText('Layout changed.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.queryByDisplayValue('Welcome to {title}')).toBeNull();
    expect(screen.getAllByPlaceholderText('Heading…')).toHaveLength(1);
    expect(screen.queryByText('Layout changed.')).toBeNull();
    // Its own layout applied again changes nothing.
    change('Title');
    apply();
    expect(screen.queryByText('Layout changed.')).toBeNull();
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
    expect(row().getByText('Quote')).toBeInTheDocument();
    expect(screen.getByText('Source')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove the block' })).toBeNull();
    change('Media left');
    apply();
    expect(row().getByText('Media left')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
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
    expect(row().getByText('Media in the layout')).toBeInTheDocument();
    expect(screen.getByText(/shows here\.$/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    const dialog = screen.getByRole('dialog', { name: 'Slide layouts' });
    for (const gone of ['Media above', 'Media below', 'Media left', 'Media right'])
      expect(within(dialog).queryByRole('button', { name: gone })).toBeNull();
    expect(within(dialog).getByRole('button', { name: 'Media in the layout' })).toHaveAttribute(
      'aria-current',
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'Media behind' }));
    apply();
    // Behind: its place in the layout is not shown as holding it.
    expect(row().getByText('Media behind')).toBeInTheDocument();
    expect(screen.queryByText(/shows here\.$/)).toBeNull();
  });

  it('a slide written with blocks takes a layout once empty, and stores it from then on', async () => {
    const fetchMock = mockApi(PUT_OK);
    renderForm(slideWith({ blocks: [{ type: 'heading', id: 'h1', text: 'Paris', level: 1 }] }));
    // Written: edited as before, no arrangement for it.
    fireEvent.click(screen.getByRole('button', { name: 'Layouts' }));
    const dialog = screen.getByRole('dialog', { name: 'Slide layouts' });
    expect(within(dialog).getByRole('button', { name: 'Section' })).toBeDisabled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove the block' }));
    change('Section', 'Layouts');
    apply();
    expect(screen.getByRole('button', { name: 'Change' })).toBeInTheDocument();
    fireEvent.change(screen.getByRole('textbox', { name: 'Heading' }), {
      target: { value: 'Partie 1' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(sent(fetchMock, 'PUT')).toHaveLength(1));
    expect(sent(fetchMock, 'PUT')[0]).toMatchObject({
      layout: 'section',
      zones: { title: 'Partie 1' },
      blocks: [],
    });
  });
});
