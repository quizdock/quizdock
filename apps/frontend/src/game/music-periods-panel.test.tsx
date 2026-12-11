import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { type MusicPeriods, silentMusic } from '@quiz-dock/contracts';
import { describe, expect, it, vi } from 'vitest';
import '../i18n';
import { mockApi } from '../test/harness';
import { followersOf, MusicPeriodsControls } from './music-periods-panel';

const URL_A = '/api/v1/media/m1/jingle.mp3';

/** Answers plays its own sound; the lobby and the podium follow it. */
function followed(): MusicPeriods {
  const periods = silentMusic(0.5);
  periods.answers.source = { kind: 'sound', url: URL_A };
  periods.lobby.source = { kind: 'like', period: 'answers' };
  periods.podium.source = { kind: 'like', period: 'answers' };
  return periods;
}

const sounds = (music: MusicPeriods, musicUnderStep = 0) => ({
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
  music,
  musicPreset: 'custom' as const,
  musicUnderStep,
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
});

function setup(music: MusicPeriods, underStep = 0) {
  mockApi([{ method: 'GET', path: /\/media/, body: [] }]);
  const onChange = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MusicPeriodsControls
        sounds={sounds(music, underStep)}
        idOf={() => ''}
        nameOf={() => 'jingle.mp3'}
        onChange={onChange}
      />
    </QueryClientProvider>,
  );
  return onChange;
}

describe('the music by period (SPECIFICATIONS-MEDIA §9.3)', () => {
  it('finds the periods that follow one', () => {
    expect(followersOf(followed(), 'answers')).toEqual(['lobby', 'podium']);
    expect(followersOf(followed(), 'reveal')).toEqual([]);
  });

  it('offers *like* only the periods with a sound of their own', () => {
    setup(followed());
    const reveal = screen.getByRole('combobox', { name: 'Musique de Révélation et classement' });
    const likes = [...reveal.querySelectorAll('option')].map((o) => o.value);
    expect(likes).toEqual(['', 'library', 'like:answers']);
  });

  it('sends a row change as a patch of its period', () => {
    const onChange = setup(followed());
    fireEvent.change(screen.getByRole('combobox', { name: 'Musique de Diapositive' }), {
      target: { value: 'like:answers' },
    });
    expect(onChange).toHaveBeenCalledWith({
      music: { periods: { slide: { kind: 'like', like: 'answers' } } },
    });
    fireEvent.click(screen.getAllByRole('checkbox', { name: 'Repartir du début' })[0]);
    expect(onChange).toHaveBeenLastCalledWith({ music: { periods: { lobby: { restart: true } } } });
  });

  it('asks before taking a followed sound away, and sends nothing on cancel', () => {
    const onChange = setup(followed());
    const answers = screen.getByRole('combobox', { name: 'Musique de Réponses' });
    fireEvent.change(answers, { target: { value: '' } });
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toContain('Salon, Podium');
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.change(answers, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Retirer quand même' }));
    expect(onChange).toHaveBeenCalledWith({ music: { periods: { answers: { kind: 'none' } } } });
  });

  it('says the music is off under a step’s own sound at 0, and sets that level', () => {
    const onChange = setup(followed());
    expect(screen.getByText('coupée')).toBeTruthy();
    fireEvent.change(
      screen.getByRole('slider', { name: 'Sous le son d’une question ou d’une diapositive' }),
      { target: { value: '30' } },
    );
    expect(onChange).toHaveBeenCalledWith({ musicUnderStep: 0.3 });
  });
});
