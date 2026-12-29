import { unlockAudio } from './audio-unlock';
import { claimMediaElements } from './media-pool';

/**
 * Lets this device play the game's sound and media later. Called inside a tap: the only moment a
 * phone allows it.
 */
export function claimDeviceSound(): void {
  claimMediaElements();
  void unlockAudio();
}
