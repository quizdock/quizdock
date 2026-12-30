import { fireEvent, render, screen } from '@testing-library/react';
import { silentMusic } from '@quiz-dock/contracts';
import { describe, expect, it, vi } from 'vitest';
import '../i18n';
import { MusicSettingControls } from './music-setting-controls';

const SOUNDS = {
  tick: false,
  gong: false,
  countdown: false,
  ding: false,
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
  musicPreset: 'custom' as const,
  musicUnderStep: 0,
  sfxLevel: 0.8,
  musicMuted: false,
  sfxMuted: false,
  mediaLevel: 1,
  mediaMuted: false,
  muted: false,
  masterLevel: 1,
  musicLevel: 1,
  musicSetting: null as { id: string; name: string; modified: boolean } | null,
  gains: {},
  audioTarget: 'projection_remote' as const,
  loudnessTargetLufs: -16 as const,
};
const SETTINGS = [
  { id: 's1', name: 'Soirée bistrot' },
  { id: 's2', name: 'Afterwork' },
];

const setup = (sounds = SOUNDS) => {
  const actions = { save: vi.fn(), rename: vi.fn(), remove: vi.fn() };
  const onChange = vi.fn();
  render(
    <MusicSettingControls
      sounds={sounds}
      settings={SETTINGS}
      onChange={onChange}
      actions={actions}
    />,
  );
  return { actions, onChange };
};
const name = () => screen.getByRole('textbox', { name: 'Setting name' });

describe('the saved music settings', () => {
  it('saves a custom setting under the name the host types, only on their word', () => {
    const { actions } = setup();
    expect(screen.getByRole('combobox', { name: 'When it plays' })).toHaveValue('custom');
    fireEvent.click(screen.getByRole('button', { name: 'Save this setting…' }));
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    fireEvent.change(name(), { target: { value: '  Quiz du jeudi ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(actions.save).toHaveBeenCalledWith('Quiz du jeudi', false);
  });

  it('offers to replace a setting whose name is taken', () => {
    const { actions } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Save this setting…' }));
    fireEvent.change(name(), { target: { value: 'Afterwork' } });
    expect(screen.getByRole('alert').textContent).toContain('“Afterwork” already exists.');
    fireEvent.click(screen.getByRole('button', { name: 'Replace' }));
    expect(actions.save).toHaveBeenCalledWith('Afterwork', true);
  });

  it('lists the host’s settings after the proposed ones, and picks one', () => {
    const { onChange } = setup({ ...SOUNDS, musicPreset: 'answers' as never });
    const groups = screen.getAllByRole('group').map((g) => g.getAttribute('label'));
    expect(groups).toEqual(['Proposed', 'My settings']);
    expect(screen.queryByRole('button', { name: 'Save this setting…' })).toBeNull();
    fireEvent.change(screen.getByRole('combobox', { name: 'When it plays' }), {
      target: { value: 'saved:s2' },
    });
    expect(onChange).toHaveBeenCalledWith({ music: { saved: 's2' } });
  });

  it('renames or deletes the setting picked, beside the selector', () => {
    const { actions } = setup({
      ...SOUNDS,
      musicSetting: { id: 's1', name: 'Soirée bistrot', modified: false },
    });
    expect(screen.getByRole('combobox', { name: 'When it plays' })).toHaveValue('saved:s1');
    fireEvent.click(screen.getByRole('button', { name: 'Rename “Soirée bistrot”' }));
    // Its own name is no clash; another's is.
    fireEvent.change(name(), { target: { value: 'Afterwork' } });
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    fireEvent.change(name(), { target: { value: 'Bistrot' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(actions.rename).toHaveBeenCalledWith('s1', 'Bistrot');
    fireEvent.click(screen.getByRole('button', { name: 'Delete “Soirée bistrot”' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(actions.remove).toHaveBeenCalledWith('s1');
  });

  it('changed since it was picked: custom, and saving offers to update it', () => {
    const { actions } = setup({
      ...SOUNDS,
      musicSetting: { id: 's1', name: 'Soirée bistrot', modified: true },
    });
    expect(screen.getByRole('combobox', { name: 'When it plays' })).toHaveValue('custom');
    fireEvent.click(screen.getByRole('button', { name: 'Save this setting…' }));
    fireEvent.click(screen.getByRole('button', { name: 'Update “Soirée bistrot”' }));
    expect(actions.save).toHaveBeenCalledWith('Soirée bistrot', true);
  });
});
