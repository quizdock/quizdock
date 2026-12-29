import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { silentMusic } from '@quiz-dock/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../i18n';
import { mockApi } from '../test/harness';
import { GameSoundsControls, RoomSoundsButton } from './game-sounds-panel';

const item = (id: string, name: string) => ({
  id,
  url: `/api/v1/media/${id}`,
  kind: 'audio',
  name,
  alt: null,
  credit: null,
  durationMs: 30000,
  peaks: [],
  width: null,
  height: null,
  sizeBytes: 1,
  createdAt: '2026-01-01T00:00:00.000Z',
  usedIn: 1,
  inHistory: false,
});

const SOUNDS = {
  tick: true,
  gong: true,
  countdown: true,
  ding: true,
  tickUrl: null,
  gongUrl: null,
  dingUrl: null,
  countdownUrl: null,
  hint: false,
  fifty: false,
  hintSynth: 'notes' as const,
  fiftySynth: 'strokes' as const,
  hintUrl: null,
  fiftyUrl: null,
  music: silentMusic(),
  musicPreset: 'answers' as const,
  musicUnderStep: 0,
  sfxLevel: 0.8,
  musicMuted: false,
  sfxMuted: false,
  mediaLevel: 1,
  mediaMuted: false,
  muted: false,
  masterLevel: 1,
  musicLevel: 1,
  musicSetting: null,
  gains: {},
  audioTarget: 'projection_remote' as const,
  loudnessTargetLufs: -16 as const,
};

describe("the room's sound controls (#93)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it('offers the built-in sound or one of the library, with the editor’s picker', async () => {
    mockApi([
      { method: 'GET', path: /\/media\/instance/, body: [item('i1', 'Gong of the house')] },
      { method: 'GET', path: /\/media\?/, body: [item('m1', 'My jingle')] },
    ]);
    const onChange = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <GameSoundsControls sounds={SOUNDS} onChange={onChange} />
      </QueryClientProvider>,
    );
    const track = screen.getByRole('combobox', { name: 'Audio file' });
    // Only the built-in choice and the way to the library: no list of every file.
    expect(screen.queryByRole('option', { name: 'My jingle' })).toBeNull();
    fireEvent.change(track, { target: { value: 'library' } });
    // The editor's picker: upload a sound, or take one of *My sounds* (and the instance's).
    expect(await screen.findByText('Add audio')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /My audio/ })).toBeInTheDocument();
    fireEvent.change(track, { target: { value: '' } });
    expect(onChange).toHaveBeenCalledWith({ music: { preset: 'answers', soundId: '' } });

    fireEvent.click(screen.getByRole('switch', { name: 'An effect at each answer' }));
    expect(onChange).toHaveBeenCalledWith({ tick: false });
    fireEvent.change(screen.getByRole('slider', { name: 'Effects' }), { target: { value: '30' } });
    expect(onChange).toHaveBeenCalledWith({ sfxLevel: 0.3 });
    // Every effect can be heard here first, the room does not hear it.
    for (const name of ['Question start', 'Answer received', 'Countdown', "Time's up"]) {
      expect(
        screen.getByRole('button', { name: `Hear “${name}” (here only)` }),
      ).toBeInTheDocument();
    }
    // Each channel of the room has its own mute.
    fireEvent.click(screen.getByRole('button', { name: 'Mute Music for the lobby' }));
    expect(onChange).toHaveBeenCalledWith({ musicMuted: true });
  });

  it('the hint’s and the 50:50’s effects: off by default, each with its built-in sounds to choose', () => {
    mockApi([
      { method: 'GET', path: /\/media\/instance/, body: [] },
      { method: 'GET', path: /\/media\?/, body: [] },
    ]);
    const onChange = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <GameSoundsControls sounds={{ ...SOUNDS, hint: true }} onChange={onChange} />
      </QueryClientProvider>,
    );
    expect(
      screen.getByRole('switch', { name: 'An effect as each 50:50 strikes its answers' }),
    ).not.toBeChecked();
    const hint = screen.getByRole('combobox', { name: 'An effect as each hint comes' });
    expect(hint).toHaveDisplayValue('Two rising notes');
    fireEvent.change(hint, { target: { value: 'synth:sparkle' } });
    expect(onChange).toHaveBeenCalledWith({ hintId: '' });
    expect(onChange).toHaveBeenCalledWith({ hintSynth: 'sparkle' });
    expect(
      screen.getByRole('combobox', { name: 'An effect as each 50:50 strikes its answers' }),
    ).toHaveDisplayValue('Two strokes');
    for (const name of ['Hint', '50:50']) {
      expect(
        screen.getByRole('button', { name: `Hear “${name}” (here only)` }),
      ).toBeInTheDocument();
    }
  });

  it('a sound of the library already chosen shows as such, ready to change or remove', async () => {
    mockApi([
      { method: 'GET', path: /\/media\/instance/, body: [] },
      { method: 'GET', path: /\/media\?/, body: [item('m1', 'My jingle')] },
    ]);
    const onChange = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <GameSoundsControls
          sounds={{
            ...SOUNDS,
            music: {
              ...SOUNDS.music,
              answers: {
                ...SOUNDS.music.answers,
                source: { kind: 'sound', url: '/api/v1/media/m1' },
              },
            },
          }}
          onChange={onChange}
        />
      </QueryClientProvider>,
    );
    const track = screen.getByRole('combobox', { name: 'Audio file' });
    expect(track).toHaveValue('library');
    // The preset's own slot; the Answers row of *Customize* shows the same sound.
    fireEvent.click((await screen.findAllByRole('button', { name: /Remove/ }))[0]);
    expect(onChange).toHaveBeenCalledWith({ music: { preset: 'answers', soundId: '' } });
  });

  it('sets who hears and the sound level for the whole room, on the Audio tab (§11)', () => {
    const onChange = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <GameSoundsControls sounds={SOUNDS} onChange={onChange} part="audio" />
      </QueryClientProvider>,
    );
    const who = screen.getByRole('combobox', { name: 'Who hears the audio' });
    expect(who).toHaveValue('projection_remote');
    fireEvent.change(who, { target: { value: 'everyone' } });
    expect(onChange).toHaveBeenCalledWith({ audioTarget: 'everyone' });
    const level = screen.getByRole('combobox', { name: 'Sound level' });
    expect(level).toHaveValue('-16');
    fireEvent.change(level, { target: { value: '-23' } });
    expect(onChange).toHaveBeenCalledWith({ loudnessTargetLufs: -23 });
  });

  it('chooses a preset of the music by period (SPECIFICATIONS-MEDIA §9.3)', () => {
    mockApi([
      { method: 'GET', path: /\/media\/instance/, body: [] },
      { method: 'GET', path: /\/media\?/, body: [] },
    ]);
    const onChange = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <GameSoundsControls sounds={SOUNDS} onChange={onChange} />
      </QueryClientProvider>,
    );
    const preset = screen.getByRole('combobox', { name: 'When it plays' });
    expect(preset).toHaveValue('answers');
    fireEvent.change(preset, { target: { value: 'allGame' } });
    expect(onChange).toHaveBeenCalledWith({ music: { preset: 'allGame' } });
  });

  it('the room muted shows in the control bar, and the mixer turns it back on (#150)', () => {
    mockApi([
      { method: 'GET', path: /\/media\/instance/, body: [] },
      { method: 'GET', path: /\/media\?/, body: [] },
    ]);
    const onChange = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <RoomSoundsButton sounds={{ ...SOUNDS, muted: true }} onChange={onChange} />
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Lobby muted' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Projection audio' }));
    expect(onChange).toHaveBeenCalledWith({ muted: false });
    fireEvent.click(screen.getByRole('button', { name: /Mute Media/ }));
    expect(onChange).toHaveBeenCalledWith({ mediaMuted: true });
  });
});
