/**
 * Whether a host name only answers on a local network: localhost, a private,
 * loopback or link-local address, a single-label name, or a name under a local
 * suffix. Anything else is taken as reached from the internet — a guess from the
 * name alone, enough to adapt the setup wizard's advice, never to grant access.
 */
export function isLocalHostname(hostname: string): boolean {
  const host = hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/\.$/, '');
  if (!host.includes('.') && !host.includes(':')) return true; // localhost, a bare machine name
  if (/\.(localhost|local|lan|home\.arpa|internal|intranet|test)$/.test(host)) return true;
  const v4 = /^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(host);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return (
      a === 10 ||
      a === 127 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 169 && b === 254) ||
      (a === 100 && b >= 64 && b <= 127) // carrier-grade NAT, Tailscale
    );
  }
  if (host.includes(':')) return host === '::1' || /^(fc|fd|fe[89ab])/.test(host);
  return false;
}
