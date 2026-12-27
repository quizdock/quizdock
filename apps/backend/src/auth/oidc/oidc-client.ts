import { createHash, randomBytes } from 'node:crypto';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { Logger } from '@nestjs/common';
import { createRemoteJWKSet, type JWTPayload, jwtVerify } from 'jose';
import { SETTINGS } from '@quiz-dock/contracts';
import { settings, type SettingsService } from '../../admin/settings/settings.service';

type Jwks = ReturnType<typeof createRemoteJWKSet>;

/**
 * How long the provider may take to answer (discovery, token exchange and
 * renewal): a provider that hangs must not hold a sign-in for minutes, nor a
 * renewal past its lock (`oidc-sessions.ts`).
 */
export const IDP_TIMEOUT_MS = 5_000;

/** A request on the back channel, as `fetch` takes it, plus the authority to name. */
export interface BackChannelInit {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  signal?: AbortSignal;
  /**
   * The `Host` to send (RFC 9110 §7.2): the provider's public authority while
   * the connection goes to its internal address.
   */
  host?: string;
}

/** What the backend reads of an answer. */
export interface BackChannelResponse {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}

export type BackChannel = (url: string, init?: BackChannelInit) => Promise<BackChannelResponse>;

/**
 * Sends a back-channel request. With a `host`, through `node:http(s)`: `fetch`
 * sets `Host` from the URL and ignores the one given.
 */
export const backChannelFetch: BackChannel = (url, init = {}) => {
  const { host, ...rest } = init;
  if (!host) return fetch(url, rest);
  const send = url.startsWith('https:') ? httpsRequest : httpRequest;
  return new Promise((resolve, reject) => {
    const req = send(
      url,
      { method: rest.method ?? 'GET', headers: { ...rest.headers, host }, signal: rest.signal },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('error', reject);
        res.on('end', () => {
          const status = res.statusCode ?? 0;
          const text = Buffer.concat(chunks).toString('utf8');
          resolve({
            ok: status >= 200 && status < 300,
            status,
            json: async () => JSON.parse(text) as unknown,
          });
        });
      },
    );
    req.on('error', reject);
    req.end(rest.body);
  });
};

/** The provider's endpoints the backend uses, each on the side it is reached from. */
interface Endpoints {
  /** Front channel (the browser goes there). */
  authorization: string;
  endSession: string | null;
  /** Back channel (the backend calls it). */
  token: string;
  jwks: string;
  /** Token introspection (RFC 7662), when the provider publishes it. */
  introspection: string | null;
}

/** What the token endpoint answers (RFC 6749 §5.1, OIDC Core §3.1.3.3). */
export interface TokenSet {
  accessToken: string;
  refreshToken: string | null;
  idToken: string | null;
  /** When the access token expires, in ms since the epoch. */
  expiresAt: number;
}

/** The token endpoint refused the grant (expired or revoked session, reused refresh token…). */
export class OidcGrantError extends Error {}

/** A valid token of the provider, but another application's (see `isForClient`). */
export class ForeignTokenError extends Error {}

/** Settings of the OIDC client, all from the environment (see `oidcSettings`). */
export interface OidcSettings {
  /** `iss` expected in the tokens: the provider as the browser sees it. */
  issuer: string;
  clientId: string;
  /** Confidential client when set; public client with PKCE otherwise. */
  clientSecret: string | null;
  audience: string | null;
  /** Where the backend reaches the provider when the public address is not reachable from its network. */
  internalUrl: string | null;
  jwksUri: string | null;
  scope: string;
}

const originOf = (url: string): string => new URL(url).origin;

/**
 * Where a provider publishes its discovery document (OIDC Discovery §4): the
 * issuer without its terminating `/`, then `/.well-known/openid-configuration`.
 * Only this URL drops the slash — the issuer itself is compared exactly.
 */
export function discoveryUrl(issuer: string): string {
  const url = new URL(issuer);
  url.pathname = `${url.pathname.replace(/\/+$/, '')}/.well-known/openid-configuration`;
  return url.toString();
}

/**
 * `OIDC_ISSUER` checked, not rewritten: an http(s) URL without query or
 * fragment (OIDC Discovery §3). Surrounding spaces are the only thing dropped.
 */
function readIssuer(raw: string | undefined): string {
  const issuer = raw?.trim();
  if (!issuer) throw new Error('OIDC_ISSUER is required when AUTH_MODE=oidc.');
  let url: URL;
  try {
    url = new URL(issuer);
  } catch {
    throw new Error(`OIDC_ISSUER "${issuer}" is not a URL.`);
  }
  if (!['https:', 'http:'].includes(url.protocol) || /[?#]/.test(issuer)) {
    throw new Error(`OIDC_ISSUER "${issuer}" must be an http(s) URL without query or fragment.`);
  }
  return issuer;
}

/**
 * Why the discovery document's `issuer` will not match the tokens, or null if
 * it will. Comparison is exact (OIDC Discovery §4.3): a trailing slash counts.
 */
export function issuerMismatch(discovered: string, configured: string): string | null {
  if (discovered === configured) return null;
  const slashOnly = discovered.replace(/\/+$/, '') === configured.replace(/\/+$/, '');
  return `discovery issuer "${discovered}" differs from OIDC_ISSUER "${configured}"${
    slashOnly ? ' by a trailing slash only' : ''
  } — tokens must carry OIDC_ISSUER exactly; set it to the provider's issuer`;
}

/**
 * Reads the OIDC settings. `OIDC_INTERNAL_URL` defaults to the origin of an
 * `OIDC_JWKS_URI` pointing elsewhere than the issuer — the setup that variable
 * already described (the provider seen under another name from the backend).
 */
export function oidcSettings(from: SettingsService = settings): OidcSettings {
  const issuer = readIssuer(from.get(SETTINGS.OIDC_ISSUER));
  const jwksUri = from.get(SETTINGS.OIDC_JWKS_URI) || null;
  const configuredInternal = from.get(SETTINGS.OIDC_INTERNAL_URL);
  let internalUrl = configuredInternal ? originOf(configuredInternal) : null;
  if (!internalUrl && jwksUri && originOf(jwksUri) !== originOf(issuer)) {
    internalUrl = originOf(jwksUri);
  }
  return {
    issuer,
    clientId: from.get(SETTINGS.OIDC_CLIENT_ID),
    clientSecret: from.get(SETTINGS.OIDC_CLIENT_SECRET) || null,
    audience: from.get(SETTINGS.OIDC_AUDIENCE) || null,
    internalUrl,
    jwksUri,
    scope: from.get(SETTINGS.OIDC_SCOPE).trim().split(/\s+/).join(' '),
  };
}

/**
 * The `Host` of a request to `url`: the issuer's authority when `url` is on
 * `OIDC_INTERNAL_URL`, else none (the URL's own).
 */
export function backChannelHost(settings: OidcSettings, url: string): string | undefined {
  const { internalUrl, issuer } = settings;
  return internalUrl && url.startsWith(internalUrl) ? new URL(issuer).host : undefined;
}

/** A random URL-safe string (state, nonce, PKCE verifier, session id). */
export const randomToken = (bytes = 32): string => randomBytes(bytes).toString('base64url');

/** PKCE `S256` challenge of a verifier (RFC 7636 §4.2). */
export const pkceChallenge = (verifier: string): string =>
  createHash('sha256').update(verifier).digest('base64url');

/**
 * The backend's OpenID Connect client (Authorization Code + PKCE, RFC 6749 /
 * 7636, OIDC Core and Discovery). Nothing provider-specific: every endpoint
 * comes from the discovery document. The browser never sees a token — the
 * backend exchanges the code, keeps the tokens and renews them.
 */
export class OidcClient {
  private readonly logger = new Logger(OidcClient.name);
  private endpoints: Promise<Endpoints> | null = null;
  private jwks: Promise<Jwks> | null = null;
  private readonly introspected = new Map<string, { active: boolean; until: number }>();

  constructor(
    readonly settings: OidcSettings,
    private readonly transport: BackChannel = backChannelFetch,
  ) {}

  /**
   * A request to the provider. On its internal address, it still names the
   * provider by the issuer's authority: a provider that derives its issuer
   * from the request (Authentik) then signs tokens with the public one.
   */
  private send(url: string, init: BackChannelInit = {}): Promise<BackChannelResponse> {
    return this.transport(url, {
      ...init,
      signal: AbortSignal.timeout(IDP_TIMEOUT_MS),
      host: backChannelHost(this.settings, url),
    });
  }

  /** A URL on the provider's public address → the same on its internal one (back channel). */
  private toInternal(url: string): string {
    const { internalUrl, issuer } = this.settings;
    return internalUrl && url.startsWith(originOf(issuer))
      ? internalUrl + url.slice(originOf(issuer).length)
      : url;
  }

  /** The reverse, for the addresses the browser is sent to (front channel). */
  private toPublic(url: string): string {
    const { internalUrl, issuer } = this.settings;
    return internalUrl && url.startsWith(internalUrl)
      ? originOf(issuer) + url.slice(internalUrl.length)
      : url;
  }

  /**
   * The discovery document, fetched once. A failure is not kept, so the next
   * request tries again — the provider may simply not be up yet.
   */
  private discover(): Promise<Endpoints> {
    if (!this.endpoints) {
      this.endpoints = this.fetchDiscovery();
      this.endpoints.catch(() => {
        this.endpoints = null;
      });
    }
    return this.endpoints;
  }

  private async fetchDiscovery(): Promise<Endpoints> {
    const url = this.toInternal(discoveryUrl(this.settings.issuer));
    const res = await this.send(url);
    if (!res.ok) throw new Error(`OIDC discovery failed: ${url} → HTTP ${res.status}`);
    const doc = (await res.json()) as Record<string, unknown>;
    const str = (key: string): string | null => (typeof doc[key] === 'string' ? doc[key] : null);
    const authorization = str('authorization_endpoint');
    const token = str('token_endpoint');
    const jwks = str('jwks_uri');
    if (!authorization || !token || !jwks) {
      throw new Error(`OIDC discovery document at ${url} lacks an endpoint.`);
    }
    const issuer = str('issuer');
    const mismatch = issuer && issuerMismatch(issuer, this.settings.issuer);
    if (mismatch) this.logger.warn(mismatch);
    const endSession = str('end_session_endpoint');
    const introspection = str('introspection_endpoint');
    return {
      authorization: this.toPublic(authorization),
      endSession: endSession ? this.toPublic(endSession) : null,
      token: this.toInternal(token),
      jwks: this.settings.jwksUri ?? this.toInternal(jwks),
      introspection: introspection ? this.toInternal(introspection) : null,
    };
  }

  private keys(): Promise<Jwks> {
    if (!this.jwks) {
      const uri = this.settings.jwksUri
        ? Promise.resolve(this.settings.jwksUri)
        : this.discover().then((e) => e.jwks);
      this.jwks = uri.then((u) => createRemoteJWKSet(new URL(u)));
      this.jwks.catch(() => {
        this.jwks = null;
      });
    }
    return this.jwks;
  }

  /** The address the browser is sent to, to sign in (OIDC Core §3.1.2.1). */
  async authorizationUrl(p: {
    redirectUri: string;
    state: string;
    nonce: string;
    codeVerifier: string;
    prompt?: 'none';
  }): Promise<string> {
    const url = new URL((await this.discover()).authorization);
    url.search = new URLSearchParams({
      response_type: 'code',
      client_id: this.settings.clientId,
      redirect_uri: p.redirectUri,
      scope: this.settings.scope,
      state: p.state,
      nonce: p.nonce,
      code_challenge: pkceChallenge(p.codeVerifier),
      code_challenge_method: 'S256',
    }).toString();
    if (p.prompt) url.searchParams.set('prompt', p.prompt);
    return url.toString();
  }

  /** Where the browser goes to end the provider's session too, or null if it has no such endpoint. */
  async endSessionUrl(
    idToken: string | null,
    postLogoutRedirectUri: string,
  ): Promise<string | null> {
    const endpoint = (await this.discover()).endSession;
    if (!endpoint) return null;
    const url = new URL(endpoint);
    url.search = new URLSearchParams({
      client_id: this.settings.clientId,
      post_logout_redirect_uri: postLogoutRedirectUri,
      ...(idToken ? { id_token_hint: idToken } : {}),
    }).toString();
    return url.toString();
  }

  /** Authorization code → tokens (RFC 6749 §4.1.3, with the PKCE verifier). */
  exchangeCode(code: string, codeVerifier: string, redirectUri: string): Promise<TokenSet> {
    return this.tokenRequest({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      code_verifier: codeVerifier,
    });
  }

  /** Refresh token → new tokens (RFC 6749 §6); the old refresh token stays if none is sent back. */
  async refresh(refreshToken: string): Promise<TokenSet> {
    const set = await this.tokenRequest({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    });
    return { ...set, refreshToken: set.refreshToken ?? refreshToken };
  }

  private async tokenRequest(params: Record<string, string>): Promise<TokenSet> {
    const { clientId, clientSecret } = this.settings;
    const headers: Record<string, string> = {
      'content-type': 'application/x-www-form-urlencoded',
      accept: 'application/json',
    };
    const body = new URLSearchParams(params);
    if (clientSecret) {
      // client_secret_basic (RFC 6749 §2.3.1): both parts form-encoded, then Base64.
      const pair = `${encodeURIComponent(clientId)}:${encodeURIComponent(clientSecret)}`;
      headers.authorization = `Basic ${Buffer.from(pair).toString('base64')}`;
    } else {
      body.set('client_id', clientId);
    }
    const res = await this.send((await this.discover()).token, {
      method: 'POST',
      headers,
      body: body.toString(),
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      // 400 invalid_grant & co: the grant is dead. Anything else is the provider's trouble.
      if (res.status === 400 || res.status === 401) {
        throw new OidcGrantError(String(json.error ?? `HTTP ${res.status}`));
      }
      throw new Error(`OIDC token endpoint → HTTP ${res.status}`);
    }
    if (typeof json.access_token !== 'string') {
      throw new Error('OIDC token endpoint answered without an access token.');
    }
    const expiresIn = typeof json.expires_in === 'number' ? json.expires_in : 300;
    return {
      accessToken: json.access_token,
      refreshToken: typeof json.refresh_token === 'string' ? json.refresh_token : null,
      idToken: typeof json.id_token === 'string' ? json.id_token : null,
      expiresAt: Date.now() + expiresIn * 1000,
    };
  }

  /**
   * A `Bearer` token, as a resource server checks it: signature against the
   * JWKS, `iss`, `exp`, and whom it is for: `OIDC_AUDIENCE` when set, else our
   * own client — the provider signs the tokens of its other applications with
   * the same keys. Then whether it is an access token at all — an ID token must
   * not open the API (ours travels in the browser, in the logout's
   * `id_token_hint`). The provider says so:
   * - in the token itself, with the `typ` header of RFC 9068 (`at+jwt`);
   * - else through introspection (RFC 7662), for a confidential client.
   * Neither: `kind: 'unproven'`, and the caller decides.
   */
  async verifyBearer(token: string): Promise<{ payload: JWTPayload; kind: BearerKind }> {
    const { payload, protectedHeader } = await jwtVerify(token, await this.keys(), {
      issuer: this.settings.issuer,
      ...(this.settings.audience ? { audience: this.settings.audience } : {}),
    });
    if (!this.settings.audience && !isForClient(payload, this.settings.clientId)) {
      throw new ForeignTokenError(
        `it is for another application (client ${JSON.stringify(payload.azp ?? payload.client_id ?? null)}, audience ${JSON.stringify(payload.aud ?? null)})`,
      );
    }
    if (isJwtAccessTokenType(protectedHeader.typ)) return { payload, kind: 'rfc9068' };
    const active = await this.introspect(token, payload.exp);
    if (active === null) return { payload, kind: 'unproven' };
    if (!active)
      throw new Error('The provider does not hold this token as an active access token.');
    return { payload, kind: 'introspected' };
  }

  /**
   * Asks the provider whether a token is an active access token (RFC 7662), or
   * null when it cannot be asked: no introspection endpoint, or a public client
   * (the request authenticates with the secret). The answer is kept a minute at
   * most, and never past the token's expiry.
   */
  private async introspect(token: string, exp: number | undefined): Promise<boolean | null> {
    const { clientId, clientSecret } = this.settings;
    if (!clientSecret) return null;
    const endpoint = (await this.discover()).introspection;
    if (!endpoint) return null;
    const key = createHash('sha256').update(token).digest('base64url');
    const known = this.introspected.get(key);
    if (known && known.until > Date.now()) return known.active;
    const pair = `${encodeURIComponent(clientId)}:${encodeURIComponent(clientSecret)}`;
    const res = await this.send(endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        accept: 'application/json',
        authorization: `Basic ${Buffer.from(pair).toString('base64')}`,
      },
      body: new URLSearchParams({ token, token_type_hint: 'access_token' }).toString(),
    });
    if (!res.ok) throw new Error(`OIDC introspection endpoint → HTTP ${res.status}`);
    const json = (await res.json()) as Record<string, unknown>;
    // `token_type`, when given, is an OAuth access token type (RFC 7662 §2.2):
    // a provider that answers for an ID token says so there (Keycloak: `ID`).
    const active =
      json.active === true &&
      (json.token_type === undefined || String(json.token_type).toLowerCase() === 'bearer');
    for (const [k, v] of this.introspected) if (v.until <= Date.now()) this.introspected.delete(k);
    const until = Math.min(Date.now() + INTROSPECTION_CACHE_MS, (exp ?? 0) * 1000);
    this.introspected.set(key, { active, until });
    return active;
  }

  /**
   * Validates an ID token (OIDC Core §3.1.3.7): issuer, audience = us, and the
   * nonce of the sign-in. A renewed one (§12.2) is checked without nonce.
   */
  async verifyIdToken(token: string, nonce: string | null): Promise<JWTPayload> {
    const { payload } = await jwtVerify(token, await this.keys(), {
      issuer: this.settings.issuer,
      audience: this.settings.clientId,
    });
    if (nonce !== null && payload.nonce !== nonce) throw new Error('ID token nonce mismatch.');
    return payload;
  }
}

/** How a `Bearer` token was shown to be an access token, if it was. */
export type BearerKind = 'rfc9068' | 'introspected' | 'unproven';

/** How long an introspection answer is kept. */
const INTROSPECTION_CACHE_MS = 60_000;

/**
 * Whether a token is for our client: named in its audience (RFC 9068 §4), or
 * the client it was issued to — `azp` (OIDC Core §2) or `client_id` (RFC 9068
 * §2.2), for a provider that leaves the audience to its own services (Keycloak:
 * `account`).
 */
export function isForClient(payload: JWTPayload, clientId: string): boolean {
  return (
    [payload.aud].flat().includes(clientId) ||
    payload.azp === clientId ||
    payload.client_id === clientId
  );
}

/** The `typ` header of a JWT access token (RFC 9068 §2.1), media type prefix optional. */
const isJwtAccessTokenType = (typ: string | undefined): boolean =>
  typeof typ === 'string' && /^(application\/)?at\+jwt$/i.test(typ);

/**
 * Deprecated — for a `Bearer` token the provider vouched for neither way. An
 * ID token told by the claims only an ID token should have (OIDC Core §2,
 * §3.1.3.6, §3.3.2.11): `nonce`, `at_hash`, `c_hash`, or Keycloak's `typ: ID`.
 * A guess: Authentik copies `nonce` into its access tokens.
 */
export function looksLikeIdToken(payload: JWTPayload): boolean {
  return (
    payload.typ === 'ID' ||
    payload.nonce !== undefined ||
    payload.at_hash !== undefined ||
    payload.c_hash !== undefined
  );
}
