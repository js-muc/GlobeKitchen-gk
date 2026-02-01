// apps/api/src/lib/realtime_token_alias.ts
import { Request, Response, NextFunction } from "express";

/**
 * Permissive SSE token alias middleware.
 * Accepts ?access_token=... or cookie named 'access_token' (or 'auth').
 * Attaches the token to req.access_token for downstream handlers to validate.
 *
 * NOTE: This middleware is deliberately permissive (doesn't validate).
 * If you have an existing token validator, call it after this aliasing
 * or replace the body with your validateToken(...) call.
 */
export default function tokenAlias(req: Request, res: Response, next: NextFunction) {
  try {
    const q = (req.query && (req.query as Record<string, unknown>)["access_token"]) as
      | string
      | undefined;
    const cookieToken =
      (req as any).cookies?.access_token || (req as any).cookies?.auth || (req as any).cookies?.token;

    const token = typeof q === "string" && q.trim() ? q.trim() : cookieToken;

    // attach for downstream use (non-invasive)
    (req as any).access_token = token ?? null;

    return next();
  } catch (err) {
    // ensure we never break SSE when token parsing fails; call next so upstream can handle auth
    return next();
  }
}
