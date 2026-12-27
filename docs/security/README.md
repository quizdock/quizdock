# Security

How QuizDock is scanned, hardened and audited.

## Continuous scanning

- [`.github/workflows/security.yml`](../../.github/workflows/security.yml) runs on every
  push to `main` and `dev`, every PR and weekly:
  - **`deps`** — `pnpm audit --prod` (high/critical **gate**, production dependencies only) +
    Trivy filesystem scan.
  - **`image`** — Trivy scan of the published `:latest` and `:standalone` images
    (**reports** to the Security tab, non-blocking for unfixable base-OS CVEs).
- Findings land in the repository **Security → Code scanning** tab (SARIF).
- [`.github/workflows/standalone-refresh.yml`](../../.github/workflows/standalone-refresh.yml)
  builds `:standalone` of the latest release again every Monday, before the scan, with
  no cache: the Debian fixes of the day reach PostgreSQL, Redis and their dependencies,
  and the alerts they fix close at the scan. The public demo is redeployed on it.

## Point-in-time audits

Each describes the release it reviewed, not the current one: its title says which release
fixed what it found.

| Date | Report |
|---|---|
| 2026-11-16 | [`cve-audit-2026-11-16.md`](cve-audit-2026-11-16.md) — fast-xml-parser, nestjs-zod 5.6 (patch dropped), hono, glob, minimatch |
| 2026-10-31 | [`cve-audit-2026-10-31.md`](cve-audit-2026-10-31.md) — MCP SDK, Zod 4.6 (with a `nestjs-zod` patch), multer, body-parser, vite |
| 2026-10-03 | [`audit-2026-10-03.md`](audit-2026-10-03.md) — global audit of `v0.13.1`: application, supply chain, robustness, accessibility, docs, dead code |
| 2026-09-21 | [`cve-audit-2026-09-21.md`](cve-audit-2026-09-21.md) — `:latest` was the standalone image; Prisma 7.10 drops hono; non-root dev images |
| 2026-06-25 | [`cve-audit-2026-06-25.md`](cve-audit-2026-06-25.md) |

## Runtime hardening

The image runs **non-root** (uid 65532), and its code belongs to root: the
application can read it, never rewrite it; only its data folders (`/data`) are its
own. `docker-compose.prod.yml` adds the rest to the application and its migrations:
**read-only** root filesystem, all Linux capabilities dropped, `no-new-privileges`;
media on a volume, `/tmp` on tmpfs. A plain `docker run` gets none of these unless
given the same flags. See
[the environment reference](https://quizdock.github.io/docs/operator/configuration/).

## Content-Security-Policy

Every page of the application is sent with a `Content-Security-Policy`
(`apps/backend/src/common/csp.ts`), built from the configuration: scripts and requests
from this origin only, no frames, plus a logo served elsewhere (`APP_LOGO_URL`). The
OIDC provider needs no exception: the backend talks to it, the browser only navigates
there. No
inline script and no `eval`; `'wasm-unsafe-eval'` and `blob:` workers for the in-browser
media converter; `img-src https:` (the Markdown editor may show a web image while it
is typed; the rendered Markdown keeps the application's own media only);
`connect-src` adds the public demo's statistics endpoint (`DEMO_STATS_URL`) when
`DEMO_MODE` and `DEMO_STATS_TOKEN` are set; `object-src 'none'`, `frame-ancestors 'self'`. The API (`/api`, Swagger
included) and the socket are left out. What stays loose, and why, is in
[`../tech-debt.md`](../tech-debt.md).

## Sessions under OIDC

The backend is the OIDC client (Authorization Code + PKCE, `apps/backend/src/auth/oidc/`)
and keeps the tokens in Redis; the browser holds a random session id in an `httpOnly`,
`SameSite=Lax` cookie (`Secure` over HTTPS), so a script injected in a page has no token
to take away. Each sign-in gets a fresh id and Redis stores only its hash. The access
token is renewed there, one renewal at a time per session. Requests that change
something, and the game socket, are accepted with the cookie only from the application's
own pages (`Sec-Fetch-Site`, else `Origin` against the host). Which proxies may speak for
the client is `TRUST_PROXY`.

In local mode there is no account: the host's name takes the seat back. A host may lock it
with a passphrase (`apps/backend/src/users/host-seat.service.ts`), kept hashed; the name then
counts only with a seat session, opened by the passphrase and held in an `httpOnly` cookie
(`qd_seat`), and the wrong passphrases an address may give are limited.

For sign-in to survive a browser restart, configure persistence at the OIDC provider.
With Keycloak, enable **Remember Me**, choose suitable SSO Session Idle and Max limits
for remembered sessions, and select **Remember Me** at sign-in. QuizDock can then
open a fresh session on return through `/login` without asking for credentials.
With Authentik, set the **Session duration** of the flow's login stage
(`default-authentication-login`), for example `days=8`. The QuizDock cookie remains a
browser-session cookie and its idle limit is 24 hours.

`/login` tries this silent return (`prompt=none`) once a minute at most for the whole
browser, never after the user signed out there, and leaves the page it came from out of
the history. A provider that declines it (`login_required` and the like) leaves the
usual sign-in button; any other failure is shown. With Authentik's default flows, its
session outlives a QuizDock sign-out: the button then signs in without a password.

## Reporting a vulnerability

See [`SECURITY.md`](../../SECURITY.md) at the repository root.
