import type { NextFunction, Request, Response } from 'express';
import { isCrossOrigin, readOurCookie } from './session-cookie';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * `AUTH_MODE=oidc`: the session is a cookie the browser adds by itself, so a
 * request that changes something must come from the application's own pages
 * (CSRF). `SameSite=Lax` already keeps the cookie off other sites' requests; this
 * also covers the same site's other origins (another port, a sibling subdomain)
 * and the sign-in itself. Every path is checked, not only `/api/`: routing ignores
 * case, so `/API/...` reaches the same handlers. Local mode has the same check
 * for the requests that carry the locked host seat's cookie (`onlyWith`).
 */
export function sameOriginMiddleware(onlyWith?: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    // Local mode: only a request carrying the locked seat's cookie has anything to forge.
    if (onlyWith && !readOurCookie(req.headers.cookie, onlyWith)) {
      next();
      return;
    }
    if (!SAFE_METHODS.has(req.method) && isCrossOrigin(req.headers, req.host)) {
      res.status(403).json({ code: 'auth.cross_origin' });
      return;
    }
    next();
  };
}
