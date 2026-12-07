import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;
const KEY_LENGTH = 32;

/** The shortest passphrase accepted: a few words, not a PIN. */
export const SEAT_PASSPHRASE_MIN = 8;
export const SEAT_PASSPHRASE_MAX = 200;

/** `scrypt:<salt>:<key>`, both base64url: a fresh salt for every lock. */
export async function hashPassphrase(passphrase: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(passphrase, salt, KEY_LENGTH);
  return `scrypt:${salt.toString('base64url')}:${key.toString('base64url')}`;
}

export async function verifyPassphrase(passphrase: string, stored: string): Promise<boolean> {
  const [scheme, salt, key] = stored.split(':');
  if (scheme !== 'scrypt' || !salt || !key) return false;
  const expected = Buffer.from(key, 'base64url');
  const given = await derive(passphrase, Buffer.from(salt, 'base64url'), expected.length);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * What a seat session is bound to: the lock's own salt. A new passphrase (a new
 * lock) or a seat taken by someone else, and the sessions opened before end.
 */
export const lockStamp = (stored: string): string => stored.split(':')[1] ?? '';
