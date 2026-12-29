import { lookup } from 'node:dns/promises';
import { request } from 'node:https';
import { request as plainRequest } from 'node:http';
import * as ipaddr from 'ipaddr.js';

const NONE: ReadonlySet<string> = new Set();

/**
 * A store URL the server may read: HTTPS on the default port, on an allowed host.
 * A host the operator declared private (`QUIZ_STORE_PRIVATE_HOSTS`) is their own
 * forge on their own network: plain HTTP and any port are accepted there.
 */
export function allowedUrl(
  value: string,
  hosts: ReadonlySet<string>,
  privateHosts: ReadonlySet<string> = NONE,
): URL {
  const url = new URL(value);
  const host = url.hostname.toLowerCase();
  const own = privateHosts.has(host);
  if (
    !(url.protocol === 'https:' || (own && url.protocol === 'http:')) ||
    url.username ||
    url.password ||
    url.hash ||
    (!own && url.port && url.port !== '443') ||
    !(hosts.has(host) || own)
  )
    throw new Error('Disallowed store URL');
  return url;
}
/** Bundle URLs are trusted only within the source index's own directory. */
export function sourceBase(index: string): URL {
  return new URL('.', index);
}
export function allowedArtifactUrl(value: string, base: URL): URL {
  const url = new URL(value);
  const decoded = decodeURIComponent(url.pathname);
  // The base is a URL already read, so already allowed: its origin settles the scheme, host and port.
  if (
    !['https:', 'http:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.hash ||
    url.origin !== base.origin ||
    !url.pathname.startsWith(base.pathname) ||
    /%2f|%5c/i.test(url.pathname) ||
    decoded.split('/').some((part) => part === '..' || part === '.')
  )
    throw new Error('Bundle outside source base');
  return url;
}

/** The asset CDN is a transfer hop, never a source an index can name directly. */
export function artifactRedirect(
  value: string,
  current: URL,
  base: URL,
  hosts: ReadonlySet<string>,
  privateHosts: ReadonlySet<string> = NONE,
): URL {
  const url = allowedUrl(value, hosts, privateHosts);
  if (url.origin === base.origin) return allowedArtifactUrl(url.href, base);
  // Other origins must be explicitly allowed, and reached through the source
  // or that same transfer host; another repository on the source host is refused.
  if (
    url.hostname === base.hostname ||
    (current.origin !== base.origin && url.origin !== current.origin)
  )
    throw new Error('Bundle redirect outside source');
  return url;
}

export function publicAddress(address: string): boolean {
  try {
    return ipaddr.process(address).range() === 'unicast';
  } catch {
    return false;
  }
}

/** The one address of a host this server may talk to: resolved in time, public unless declared private. */
async function checkedAddress(url: URL, privateHosts: ReadonlySet<string>, deadline: number) {
  let dnsTimer: ReturnType<typeof setTimeout> | undefined;
  const addresses = await Promise.race([
    lookup(url.hostname, { all: true, verbatim: true }),
    new Promise<never>((_, reject) => {
      dnsTimer = setTimeout(
        () => reject(new Error('Store DNS timeout')),
        Math.max(1, Math.min(3000, deadline - Date.now())),
      );
      dnsTimer.unref();
    }),
  ]).finally(() => clearTimeout(dnsTimer));
  const own = privateHosts.has(url.hostname.toLowerCase());
  if (!addresses.length || (!own && addresses.some((a) => !publicAddress(a.address))))
    throw new Error('Non-public store address');
  return addresses[0];
}

/**
 * Sends a small request to a store's service, under the same rules as a download, and gives its
 * status: no redirect is followed, and what it answers is not read.
 */
export async function sendToStore(
  method: 'PUT' | 'DELETE',
  value: string,
  body: unknown,
  hosts: ReadonlySet<string>,
  privateHosts: ReadonlySet<string> = NONE,
  timeoutMs = 5000,
): Promise<number> {
  const deadline = Date.now() + timeoutMs;
  const url = allowedUrl(value, hosts, privateHosts);
  const address = await checkedAddress(url, privateHosts, deadline);
  const sent = body === undefined ? undefined : Buffer.from(JSON.stringify(body));
  return new Promise<number>((resolve, reject) => {
    const req = (url.protocol === 'http:' ? plainRequest : request)(
      url,
      {
        method,
        agent: false,
        family: address.family,
        lookup: (_hostname, _options, callback) => callback(null, address.address, address.family),
        headers: {
          'User-Agent': 'QuizDock-community-store',
          ...(sent ? { 'Content-Type': 'application/json', 'Content-Length': sent.length } : {}),
        },
      },
      (res) => {
        resolve(res.statusCode ?? 0);
        res.destroy();
      },
    );
    const timer = setTimeout(
      () => req.destroy(new Error('Store timeout')),
      Math.max(1, deadline - Date.now()),
    );
    req.on('close', () => clearTimeout(timer));
    req.on('error', reject);
    req.end(sent);
  });
}

/**
 * Resolve once, reject every non-public answer, and pin the checked IP to the socket (no DNS rebinding).
 * A host the operator declared private may answer from a private address; no public host redirects to it.
 */
export async function downloadStore(
  value: string,
  hosts: ReadonlySet<string>,
  maxBytes: number,
  timeoutMs = 15_000,
  base?: URL,
  privateHosts: ReadonlySet<string> = NONE,
): Promise<Buffer> {
  const deadline = Date.now() + Math.min(timeoutMs, 15_000);
  let url = allowedUrl(value, hosts, privateHosts);
  if (base) allowedArtifactUrl(url.href, base);
  for (let redirect = 0; redirect <= 4; redirect++) {
    if (Date.now() >= deadline) throw new Error('Store timeout');
    const own = privateHosts.has(url.hostname.toLowerCase());
    const address = await checkedAddress(url, privateHosts, deadline);
    const response = await new Promise<{ bytes?: Buffer; location?: string }>((resolve, reject) => {
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        reject(new Error('Store timeout'));
        return;
      }
      const req = (url.protocol === 'http:' ? plainRequest : request)(
        url,
        {
          agent: false,
          family: address.family,
          lookup: (_hostname, _options, callback) =>
            callback(null, address.address, address.family),
          headers: {
            Accept: 'application/json, application/zip',
            'Accept-Encoding': 'identity',
            'User-Agent': 'QuizDock-community-store',
          },
        },
        (res) => {
          if (
            res.statusCode &&
            [301, 302, 303, 307, 308].includes(res.statusCode) &&
            res.headers.location
          ) {
            const location = res.headers.location;
            res.destroy();
            resolve({ location });
            return;
          }
          if (
            res.statusCode !== 200 ||
            (res.headers['content-encoding'] && res.headers['content-encoding'] !== 'identity') ||
            Number(res.headers['content-length'] ?? 0) > maxBytes
          ) {
            res.destroy();
            reject(new Error('Store response refused'));
            return;
          }
          const chunks: Buffer[] = [];
          let size = 0;
          res.on('data', (chunk: Buffer) => {
            size += chunk.length;
            if (size > maxBytes) {
              res.destroy(new Error('Store response too large'));
              return;
            }
            chunks.push(chunk);
          });
          res.on('end', () => resolve({ bytes: Buffer.concat(chunks, size) }));
          res.on('error', reject);
          res.on('aborted', () => reject(new Error('Store response aborted')));
        },
      );
      const timer = setTimeout(() => req.destroy(new Error('Store timeout')), remaining);
      req.on('close', () => clearTimeout(timer));
      req.on('error', reject);
      req.end();
    });
    if (response.bytes) return response.bytes;
    const next = new URL(response.location!, url).href;
    const target = base
      ? artifactRedirect(next, url, base, hosts, privateHosts)
      : allowedUrl(next, hosts, privateHosts);
    // The operator's network is reached from the operator's own store only.
    if (privateHosts.has(target.hostname.toLowerCase()) && !own)
      throw new Error('Disallowed store URL');
    url = target;
  }
  throw new Error('Too many store redirects');
}
