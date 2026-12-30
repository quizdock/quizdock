import type { LiveQuestionMedia } from '@quiz-dock/contracts';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../i18n';
import { addClockSample, resetClock } from '../clock';
import { unlockAudio } from './audio-unlock';
import { QuestionMediaStage } from './question-media-stage';

const video: LiveQuestionMedia = {
  visual: { kind: 'video', source: 'upload', url: '/api/v1/media/v', gainDb: 0 },
  audio: null,
};
const sound: LiveQuestionMedia = {
  visual: null,
  audio: { url: '/api/v1/media/a', durationMs: 4000, peaks: new Array(200).fill(0.5), gainDb: 0 },
};

let play: ReturnType<typeof vi.fn<(el: HTMLMediaElement) => Promise<void>>>;
let pause: ReturnType<typeof vi.fn<() => void>>;

beforeEach(() => {
  play = vi.fn(async () => undefined);
  pause = vi.fn();
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function (
    this: HTMLMediaElement,
  ) {
    return play(this) as Promise<void>;
  });
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(function () {
    pause();
  });
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup(); // unmount (and release the elements) while the media stubs still stand
  vi.restoreAllMocks();
  resetClock();
});

const refused = () => Object.assign(new Error('blocked'), { name: 'NotAllowedError' });

describe('QuestionMediaStage', () => {
  it('plays the video as the question appears, and stops it when the screen moves on', async () => {
    const { unmount } = render(<QuestionMediaStage media={video} mode="play" />);
    await waitFor(() => expect(play).toHaveBeenCalledTimes(1));
    pause.mockClear();
    unmount();
    expect(pause).toHaveBeenCalled();
  });

  it('holds while the host pauses, and plays on when the game resumes', async () => {
    const { rerender } = render(<QuestionMediaStage media={sound} mode="play" />);
    await waitFor(() => expect(play).toHaveBeenCalledTimes(1));
    rerender(<QuestionMediaStage media={sound} mode="pause" />);
    expect(pause).toHaveBeenCalled();
    rerender(<QuestionMediaStage media={sound} mode="play" />);
    await waitFor(() => expect(play).toHaveBeenCalledTimes(2));
  });

  it('never plays in the console (still)', async () => {
    render(<QuestionMediaStage media={sound} mode="still" />);
    await act(async () => undefined);
    expect(play).not.toHaveBeenCalled();
    expect(screen.getByRole('img', { name: /Waveform/ })).toBeInTheDocument();
  });

  it('a refused video plays muted and says so, with a way to turn the sound on', async () => {
    play.mockImplementationOnce(async () => {
      throw refused();
    });
    render(<QuestionMediaStage media={video} mode="play" />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/without audio/);
    const el = document.querySelector('video') as HTMLVideoElement;
    expect(el.muted).toBe(true);
    expect(play).toHaveBeenCalledTimes(2); // muted retry
    fireEvent.click(screen.getByRole('button', { name: /Turn audio on/ }));
    await waitFor(() => expect(el.muted).toBe(false));
  });

  it('a refused sound is flagged, with a button', async () => {
    play.mockImplementationOnce(async () => {
      throw refused();
    });
    render(<QuestionMediaStage media={sound} mode="play" />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/Audio blocked/);
    expect(screen.getByRole('button', { name: /Turn audio on/ })).toBeInTheDocument();
  });

  it('after an interruption, resumes a second before where it was', async () => {
    sessionStorage.setItem(
      'media.pos:123456:0:/api/v1/media/a',
      JSON.stringify({ t: 7, ended: false }),
    );
    render(<QuestionMediaStage media={sound} mode="play" resumeKey="123456:0" />);
    await waitFor(() => expect(play).toHaveBeenCalled());
    const el = play.mock.calls[0][0] as HTMLMediaElement;
    expect(el.currentTime).toBe(6);
    sessionStorage.clear();
  });

  it('the host takes it back to the top', async () => {
    const { rerender } = render(
      <QuestionMediaStage media={sound} mode="play" resumeKey="123456:0" anchor={null} />,
    );
    await waitFor(() => expect(play).toHaveBeenCalledTimes(1));
    const el = play.mock.calls[0][0] as HTMLMediaElement;
    el.currentTime = 5;
    rerender(
      <QuestionMediaStage
        media={sound}
        mode="play"
        resumeKey="123456:0"
        anchor={{ seq: 1, t: 0, at: Date.now(), playing: true }}
      />,
    );
    el.dispatchEvent(new Event('loadedmetadata'));
    await waitFor(() => expect(play).toHaveBeenCalledTimes(2));
    expect(el.currentTime).toBeLessThan(0.5);
  });
  it('the host holds it, then sends it to a point where it plays on', async () => {
    const { rerender } = render(<QuestionMediaStage media={sound} mode="play" />);
    await waitFor(() => expect(play).toHaveBeenCalledTimes(1));
    const el = play.mock.calls[0][0] as HTMLMediaElement;
    rerender(
      <QuestionMediaStage
        media={sound}
        mode="play"
        anchor={{ seq: 1, t: 1, at: Date.now(), playing: false }}
      />,
    );
    await waitFor(() => expect(pause).toHaveBeenCalled());
    const plays = play.mock.calls.length;
    // A seek two seconds ago, playing: every device lands two seconds further on.
    rerender(
      <QuestionMediaStage
        media={sound}
        mode="play"
        anchor={{ seq: 2, t: 1, at: Date.now() - 2000, playing: true }}
      />,
    );
    el.dispatchEvent(new Event('loadedmetadata'));
    await waitFor(() => expect(play.mock.calls.length).toBeGreaterThan(plays));
    expect(el.currentTime).toBeGreaterThanOrEqual(3);
    expect(el.currentTime).toBeLessThan(3.5);
  });
  it('the projection’s older position never undoes the host’s anchor', async () => {
    render(
      <QuestionMediaStage
        media={sound}
        mode="play"
        catchUp={{ questionIndex: 0, t: 1, playing: true, receivedAt: performance.now() }}
        anchor={{ seq: 1, t: 3, at: Date.now(), playing: true }}
      />,
    );
    await waitFor(() => expect(play).toHaveBeenCalled());
    const el = play.mock.calls[0][0] as HTMLMediaElement;
    el.dispatchEvent(new Event('loadedmetadata'));
    el.dispatchEvent(new Event('playing'));
    expect(el.currentTime).toBeGreaterThanOrEqual(3);
  });
  it('a device that loads after the host moved the media lands where the host put it', async () => {
    render(
      <QuestionMediaStage
        media={sound}
        mode="play"
        startAt={Date.now() + 5000}
        anchor={{ seq: 1, t: 2, at: Date.now(), playing: true }}
      />,
    );
    // Not the common start (5 s away): the anchor, at once.
    await waitFor(() => expect(play).toHaveBeenCalledTimes(1));
    const el = play.mock.calls[0][0] as HTMLMediaElement;
    el.dispatchEvent(new Event('loadedmetadata'));
    expect(el.currentTime).toBeGreaterThanOrEqual(2);
  });
  it('on a device the sound is not meant for: the video plays muted, a sound is left out', async () => {
    render(<QuestionMediaStage media={video} mode="play" audible={false} />);
    await waitFor(() => expect(play).toHaveBeenCalledTimes(1));
    expect((play.mock.calls[0][0] as HTMLMediaElement).muted).toBe(true);
    cleanup();
    play.mockClear();
    const { container } = render(<QuestionMediaStage media={sound} mode="play" audible={false} />);
    await act(async () => undefined);
    expect(play).not.toHaveBeenCalled();
    expect(container).toBeEmptyDOMElement();
  });

  it('muted by its owner, it plays on silently, and gets its sound back', async () => {
    // On a page allowed to sound: until then, nothing unmutes it.
    await act(async () => void (await unlockAudio()));
    play.mockClear();
    const { rerender } = render(<QuestionMediaStage media={sound} mode="play" muted />);
    await waitFor(() => expect(play).toHaveBeenCalledTimes(1));
    const el = play.mock.calls[0][0] as HTMLMediaElement;
    expect(el.muted).toBe(true);
    rerender(<QuestionMediaStage media={sound} mode="play" muted={false} />);
    await waitFor(() => expect(el.muted).toBe(false));
  });
  it('draws the waveform at the size the author picked', async () => {
    const large = { ...sound, audio: { ...sound.audio!, size: 'L' as const } };
    render(<QuestionMediaStage media={large} mode="still" />);
    expect(screen.getByRole('img', { name: /Waveform/ })).toHaveClass('h-[5em]');
  });
  it('a hidden waveform: the sound plays, nothing is drawn — except on the console', async () => {
    const hidden = { ...sound, audio: { ...sound.audio!, size: 'hidden' as const } };
    const { unmount } = render(<QuestionMediaStage media={hidden} mode="play" />);
    await waitFor(() => expect(play).toHaveBeenCalled());
    expect(screen.queryByRole('img', { name: /Waveform/ })).toBeNull();
    unmount();

    render(
      <QuestionMediaStage
        media={hidden}
        mode="still"
        follow={{ questionIndex: 0, t: 0, playing: false, receivedAt: performance.now() }}
      />,
    );
    expect(screen.queryByRole('img', { name: /Waveform/ })).toBeNull();
    cleanup();

    render(<QuestionMediaStage media={hidden} mode="still" showHiddenWaveform />);
    expect(screen.getByRole('img', { name: /Waveform/ })).toHaveClass('h-[2.5em]');
  });
  it('the projection says where it is in the sound, for the other screens', async () => {
    const onPosition = vi.fn();
    render(<QuestionMediaStage media={sound} mode="play" onPosition={onPosition} />);
    await waitFor(() => expect(play).toHaveBeenCalled());
    const el = play.mock.calls[0][0] as HTMLMediaElement;
    el.dispatchEvent(new Event('pause'));
    expect(onPosition).toHaveBeenCalledWith(0, expect.any(Boolean));
  });

  it('a screen that does not play the sound draws it where the projection is, without playing it', async () => {
    // jsdom draws nothing: each bar's opacity says whether it has been played.
    const bars: number[] = [];
    const canvas = {
      globalAlpha: 1,
      clearRect: () => void (bars.length = 0),
      fillRect: () => void bars.push(canvas.globalAlpha),
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(canvas as never);
    render(
      <QuestionMediaStage
        media={sound}
        mode="still"
        follow={{ questionIndex: 0, t: 2, playing: false, receivedAt: performance.now() }}
      />,
    );
    await act(async () => undefined);
    expect(play).not.toHaveBeenCalled();
    expect(screen.getByRole('img', { name: /Waveform/ })).toBeInTheDocument();
    // Two seconds of four: half of the 200 bars, the playhead left out.
    expect(bars.slice(0, 200).filter((alpha) => alpha === 1)).toHaveLength(100);
  });
  it('a device that starts late jumps to where the projection is', async () => {
    render(
      <QuestionMediaStage
        media={sound}
        mode="play"
        catchUp={{ questionIndex: 0, t: 5, playing: true, receivedAt: performance.now() }}
      />,
    );
    await waitFor(() => expect(play).toHaveBeenCalled());
    const el = play.mock.calls[0][0] as HTMLMediaElement;
    el.dispatchEvent(new Event('playing'));
    expect(el.currentTime).toBeGreaterThanOrEqual(5);
  });
  it('waits for the common start, on the server’s clock', async () => {
    // This device is five seconds behind the server: read on its own clock, the start
    // would be more than five seconds away.
    const now = Date.now();
    addClockSample(now, now + 5000, now);
    render(<QuestionMediaStage media={sound} mode="play" startAt={now + 5300} />);
    await act(async () => undefined);
    expect(play).not.toHaveBeenCalled();
    await waitFor(() => expect(play).toHaveBeenCalledTimes(1), { timeout: 3000 });
  });

  it('arriving late, starts where the media is', async () => {
    render(<QuestionMediaStage media={sound} mode="play" startAt={Date.now() - 5000} />);
    await waitFor(() => expect(play).toHaveBeenCalled());
    const el = play.mock.calls[0][0] as HTMLMediaElement;
    el.dispatchEvent(new Event('loadedmetadata'));
    expect(el.currentTime).toBeGreaterThanOrEqual(5);
    expect(el.currentTime).toBeLessThan(5.5);
  });
  it('a position written as the element loads is not a resume: it still waits for the start', async () => {
    sessionStorage.setItem('media.pos:1:0:/api/v1/media/a', JSON.stringify({ t: 0, ended: false }));
    render(
      <QuestionMediaStage media={sound} mode="play" resumeKey="1:0" startAt={Date.now() + 300} />,
    );
    await act(async () => undefined);
    expect(play).not.toHaveBeenCalled();
    await waitFor(() => expect(play).toHaveBeenCalledTimes(1), { timeout: 1000 });
    sessionStorage.clear();
  });
});
