import { useEffect } from 'react';
import type { GameSocket } from '../game-client';
import { outputPeak } from './audio-mixer';

/** How often the projection measures what it plays (ms): its peak over each send. */
export const ROOM_AUDIO_MEASURE_MS = 50;
/** How often, at most, it tells the consoles (ms), on change only. */
export const ROOM_AUDIO_EVERY_MS = 200;

/** The peak (dBFS) from which each step of the meter lights up. */
const STEP_DB = [-48, -36, -24, -15, -8, -3];

/**
 * A peak (0..1) on the meter's steps: silent under −48 dBFS, then by about 12 dB,
 * finer near the top where it matters (−15, −8, and −3 close to clipping).
 */
export function audioStep(peak: number): number {
  if (peak <= 0) return 0;
  const db = 20 * Math.log10(peak);
  return STEP_DB.filter((from) => db >= from).length;
}

/**
 * The projection tells the consoles what the room hears (their volume button): its
 * sound unlocked or not, and its output's peak on the meter's steps, measured every
 * 50 ms and sent at most five times a second, on change only.
 */
export function useReportRoomAudio(
  socket: GameSocket | null,
  pin: string,
  enabled: boolean,
  unlocked: boolean,
): void {
  useEffect(() => {
    if (!socket || !enabled) return;
    let last = '';
    let peak = 0;
    const measure = () => {
      if (unlocked) peak = Math.max(peak, outputPeak());
    };
    const send = () => {
      const level = audioStep(peak);
      peak = 0;
      const key = `${unlocked}:${level}`;
      if (key === last) return;
      last = key;
      socket.emit('screen:audio', { pin, unlocked, level });
    };
    send();
    const measuring = setInterval(measure, ROOM_AUDIO_MEASURE_MS);
    const timer = setInterval(send, ROOM_AUDIO_EVERY_MS);
    // A socket back after a drop: the server forgot this window's last word.
    const again = () => {
      last = '';
      send();
    };
    socket.on('connect', again);
    return () => {
      clearInterval(measuring);
      clearInterval(timer);
      socket.off('connect', again);
    };
  }, [socket, pin, enabled, unlocked]);
}
