import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../i18n';
import { resetMixerForTests, useDeviceSound } from './audio-mixer';
import { SoundButton } from './sound-button';
import { SoundUnlockOverlay } from './sound-unlock-overlay';

vi.mock('./audio-unlock', () => ({
  unlockAudio: vi.fn(() => Promise.resolve(true)),
  audioContext: () => null,
  isAudioUnlocked: () => true,
}));

/** Shows the device's mute, so a test reads what the button did. */
function Probe() {
  const { muted, volume, trims } = useDeviceSound();
  return (
    <>
      <output data-testid="probe">{`${muted ? 'muted' : 'on'} ${volume}`}</output>
      <output data-testid="trims">{JSON.stringify(trims)}</output>
    </>
  );
}

const pointer = (hover: boolean) =>
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: hover, addEventListener: () => undefined })),
  );

describe('SoundButton (SPECIFICATIONS-MEDIA §9.2)', () => {
  beforeEach(() => resetMixerForTests());
  afterEach(() => vi.unstubAllGlobals());

  it('with a mouse, a click mutes, hovering shows the volume and the mixer', () => {
    pointer(true);
    const onUnmute = vi.fn();
    render(
      <>
        <SoundButton onUnmute={onUnmute} />
        <Probe />
      </>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Mute' }));
    expect(screen.getByTestId('probe')).toHaveTextContent('muted');
    fireEvent.click(screen.getByRole('button', { name: 'Turn audio on' }));
    expect(onUnmute).toHaveBeenCalled(); // turning the sound on unlocks what the browser holds
    fireEvent.mouseEnter(screen.getByRole('button', { name: 'Mute' }).parentElement!);
    fireEvent.change(screen.getByRole('slider', { name: 'Volume' }), { target: { value: '40' } });
    expect(screen.getByTestId('probe')).toHaveTextContent('on 0.4');
  });

  it('on a phone, a tap opens the panel; the mixer trims each bus of this device', () => {
    pointer(false);
    render(
      <>
        <SoundButton />
        <Probe />
      </>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Mute' }));
    fireEvent.click(screen.getByRole('button', { name: /Mixer/ }));
    const levels = { Questions: 20, Music: 40, Effects: 60, Interface: 80 };
    for (const [name, value] of Object.entries(levels)) {
      fireEvent.change(screen.getByRole('slider', { name }), { target: { value } });
    }
    expect(JSON.parse(screen.getByTestId('trims').textContent!)).toEqual({
      quiz: 0.2,
      music: 0.4,
      sfx: 0.6,
      ui: 0.8,
    });
  });

  it('the unlocking overlay can be declined: the click still counts, the screen stays muted', () => {
    render(
      <>
        <SoundUnlockOverlay />
        <Probe />
      </>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Without audio' }));
    expect(screen.getByTestId('probe')).toHaveTextContent('muted');
  });
});
