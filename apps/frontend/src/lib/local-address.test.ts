import { describe, expect, it } from 'vitest';
import { isLocalHostname } from './local-address';

describe('isLocalHostname', () => {
  it.each([
    'localhost',
    'quizpc',
    'app.localhost',
    'quiz.lan',
    'nas.local',
    'box.home.arpa',
    '127.0.0.1',
    '10.1.2.3',
    '172.20.0.5',
    '192.168.1.103',
    '169.254.0.1',
    '100.101.0.4',
    '[::1]',
    'fd00::12',
    'fe80::1',
  ])('%s is local', (host) => expect(isLocalHostname(host)).toBe(true));

  it.each(['quizdock.onrender.com', 'quiz.example.org', '8.8.8.8', '172.32.0.1', '2001:db8::1'])(
    '%s is reached from the internet',
    (host) => expect(isLocalHostname(host)).toBe(false),
  );
});
