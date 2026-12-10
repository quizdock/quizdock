import { fireEvent, render, screen } from '@testing-library/react';
import { silentMusic } from '@quiz-dock/contracts';
import { describe, expect, it, vi } from 'vitest';
import '../i18n';
import { audioStep } from './media/room-audio';
import { RoomVolumeButton, shownState } from './room-volume-button';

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
  masterLevel: 0.8,
  musicLevel: 1,
  musicSetting: null,
  gains: {},
  audioTarget: 'projection_remote' as const,
  loudnessTargetLufs: -16 as const,
};

describe('the room’s volume button', () => {
  it('says why nothing is heard before what plays', () => {
    expect(shownState(SOUNDS, null)).toBe('none');
    expect(shownState(SOUNDS, { state: 'locked', level: 0 })).toBe('locked');
    expect(shownState(SOUNDS, { state: 'playing', level: 2 })).toBe('playing');
    // Muted, the room says so whatever its projection plays.
    expect(shownState({ ...SOUNDS, muted: true }, { state: 'playing', level: 2 })).toBe('muted');
  });

  it('puts the projection’s peak on the meter’s steps', () => {
    const db = (d: number) => 10 ** (d / 20);
    expect(audioStep(0)).toBe(0);
    expect(audioStep(db(-60))).toBe(0);
    expect(audioStep(db(-40))).toBe(1);
    expect(audioStep(db(-30))).toBe(2);
    expect(audioStep(db(-20))).toBe(3);
    expect(audioStep(db(-10))).toBe(4);
    expect(audioStep(db(-5))).toBe(5);
    expect(audioStep(1)).toBe(6);
  });

  it('opens the master, its mute and the way to every audio setting', () => {
    const onChange = vi.fn();
    const onMore = vi.fn();
    render(
      <RoomVolumeButton
        sounds={SOUNDS}
        audio={{ state: 'none', level: 0 }}
        onChange={onChange}
        onMore={onMore}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Son de la salle · Pas de projection/ }));
    // Without a projection, the panel says where the sound comes from.
    expect(screen.getByRole('status').textContent).toContain('fenêtre de projection');
    fireEvent.change(screen.getByRole('slider', { name: 'Master' }), { target: { value: '40' } });
    expect(onChange).toHaveBeenCalledWith({ masterLevel: 0.4 });
    fireEvent.click(screen.getByRole('button', { name: 'Couper le son de la salle' }));
    expect(onChange).toHaveBeenLastCalledWith({ muted: true });
    fireEvent.click(screen.getByRole('button', { name: 'Tous les réglages audio' }));
    expect(onMore).toHaveBeenCalled();
  });
});
