// apps/api/src/lib/setAuthCookies.ts
import { Response } from "express";

/**
 * Small helper to set or clear auth cookies on responses.
 * Exported both as a named export `setAuthCookies` and as default export
 * so callers using either import style will work.
 */
export function setAuthCookies(
  res: Response,
  token?: string | null,
  refreshToken?: string | null,
  opts: { path?: string; httpOnly?: boolean; maxAge?: number } = {}
) {
  try {
    const cookieOpts = {
      httpOnly: opts.httpOnly ?? true,
      path: opts.path ?? "/",
      maxAge: opts.maxAge ?? 1000 * 60 * 60 * 24 * 7, // 7 days
      sameSite: "lax" as const,
    };

    if (token) {
      res.cookie("access_token", token, cookieOpts);
    } else {
      // clear cookie
      res.clearCookie("access_token", { path: cookieOpts.path });
    }

    if (refreshToken) {
      res.cookie("refresh_token", refreshToken, { ...cookieOpts, httpOnly: true });
    } else {
      res.clearCookie("refresh_token", { path: cookieOpts.path });
    }
  } catch (err) {
    // Do not throw from cookie setter — log and continue
    try {
      // eslint-disable-next-line no-console
      console.warn("[setAuthCookies] failed to set cookies", (err as Error).message || err);
    } catch {}
  }
}

export default setAuthCookies;
