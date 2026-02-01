// apps/api/src/routes/auth.ts
import { Router, Request, Response, NextFunction } from "express";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { ENV } from "../config/env.js";
import { writeLimiter } from "../middlewares/rateLimit.js";
import { setAuthCookies } from "../lib/setAuthCookies.js"; // keep using your helper if present

const prisma = new PrismaClient();
const r = Router();

function normalizeEmail(email: string) {
  return String(email || "").trim().toLowerCase();
}

function getTokenFromReq(req: Request): string | null {
  const fromHeader = String(req.headers.authorization || "");
  if (fromHeader.toLowerCase().startsWith("bearer ")) {
    return fromHeader.slice(7).trim();
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const token = (req as any).cookies?.token;
  return token ? String(token) : null;
}

function jwtCookieOptions() {
  const isDev = process.env.NODE_ENV === "development";
  return {
    httpOnly: true,
    secure: !isDev, // secure cookies in prod
    sameSite: isDev ? ("lax" as const) : ("none" as const), // dev=lax, prod=none (requires HTTPS)
    path: "/",
    maxAge: 12 * 60 * 60 * 1000, // 12h
  };
}

async function fetchLegacyHash(email: string): Promise<string | null> {
  try {
    const rows = await prisma.$queryRaw<{ passwordhash?: string; passwordHash?: string }[]>`
      SELECT "passwordHash"
      FROM "User"
      WHERE email = ${email}
      LIMIT 1;
    `;
    const row = rows?.[0];
    return (row?.passwordHash ?? row?.passwordhash) ?? null;
  } catch {
    return null;
  }
}

function safeWriteLimiter(req: Request, res: Response, next: NextFunction) {
  try {
    (writeLimiter as any)(req, res, (err?: any) => {
      if (err) {
        console.error("writeLimiter error:", err?.message || err);
        return next();
      }
      return next();
    });
  } catch (e: any) {
    console.error("writeLimiter threw:", e?.message || e);
    return next();
  }
}

r.get("/health", (_req: Request, res: Response) => {
  return res.json({ ok: true, service: "auth", ts: new Date().toISOString() });
});

r.post("/login", safeWriteLimiter, async (req: Request, res: Response) => {
  const isDev = process.env.NODE_ENV !== "production";
  try {
    if (!ENV.JWT_SECRET) {
      return res
        .status(500)
        .json({ error: "config_error", ...(isDev ? { detail: "JWT_SECRET missing" } : {}) });
    }

    const body = (req.body ?? {}) as { email?: string; password?: string };
    const email = normalizeEmail(body.email ?? "");
    const password = String(body.password ?? "");

    if (!email || !password) {
      return res.status(400).json({ error: "bad_request", message: "email and password required" });
    }

    const user = await prisma.user.findFirst({
      where: { email },
      select: { id: true, email: true, password: true },
    });

    let stored = user?.password ?? null;
    if (!stored) stored = await fetchLegacyHash(email);
    if (!user || !stored || stored.length < 1) {
      return res.status(401).json({ error: "invalid_credentials" });
    }

    const looksBcrypt = stored.startsWith("$2a$") || stored.startsWith("$2b$") || stored.startsWith("$2y$");
    let ok = false;
    if (looksBcrypt) {
      ok = await bcrypt.compare(password, stored);
    } else {
      ok = password === stored;
      if (ok) {
        try {
          const newHash = await bcrypt.hash(password, 10);
          await prisma.user.update({ where: { id: user.id }, data: { password: newHash } });
        } catch (e: any) {
          if (isDev) console.warn("password upgrade failed:", e?.message || e);
        }
      }
    }

    if (!ok) return res.status(401).json({ error: "invalid_credentials" });

    const accessToken = jwt.sign({ sub: user.id, email: user.email }, ENV.JWT_SECRET, { expiresIn: "12h" });
    const refreshSecret = (ENV as any).JWT_REFRESH_SECRET || ENV.JWT_SECRET;
    const refreshToken = jwt.sign({ sub: user.id, email: user.email }, refreshSecret, { expiresIn: "7d" });

    try {
      // If you have a central helper that sets both cookies, use it.
      // If not, set cookies directly here using the same options (we keep both to be safe).
      try {
        setAuthCookies(res, accessToken, refreshToken);
      } catch (e) {
        // If helper fails (missing), fallback to setting cookies here:
        const opts = jwtCookieOptions();
        res.cookie("token", accessToken, opts);
        res.cookie("refresh_token", refreshToken, { ...opts, maxAge: 7 * 24 * 60 * 60 * 1000 });
      }
    } catch (e: any) {
      console.error("setAuthCookies failed:", e?.message || e);
      if (isDev) return res.json({ ok: true, token: accessToken, user: { id: user.id, email: user.email } });
      return res.status(500).json({ error: "cookie_set_failed" });
    }

    // <-- CRITICAL CHANGE: return token in JSON so cross-origin clients can persist it -->
    return res.json({ ok: true, user: { id: user.id, email: user.email }, token: accessToken });
  } catch (e: any) {
    const detail = process.env.NODE_ENV === "production" ? undefined : (e?.message || String(e));
    console.error("POST /auth/login error:", detail);
    return res.status(500).json({ error: "internal_error", ...(detail ? { detail } : {}) });
  }
});

r.get("/me", async (req: Request, res: Response) => {
  try {
    if (!ENV.JWT_SECRET) {
      return res.status(500).json({ error: "config_error" });
    }
    const raw = getTokenFromReq(req);
    if (!raw) return res.status(401).json({ error: "missing_token" });
    let decoded: any;
    try {
      decoded = jwt.verify(raw, ENV.JWT_SECRET);
    } catch {
      return res.status(401).json({ error: "invalid_token" });
    }
    const userId = decoded?.sub ?? decoded?.id;
    if (!userId) return res.status(401).json({ error: "invalid_token" });
    const user = await prisma.user.findUnique({
      where: { id: Number(userId) },
      select: { id: true, email: true },
    });
    if (!user) return res.status(404).json({ error: "user_not_found" });
    return res.json({ ok: true, user });
  } catch (e: any) {
    const detail = process.env.NODE_ENV === "production" ? undefined : (e?.message || String(e));
    console.error("GET /auth/me error:", detail);
    return res.status(500).json({ error: "internal_error", ...(detail ? { detail } : {}) });
  }
});

r.post("/refresh", async (req: Request, res: Response) => {
  try {
    const rtk = (req as any).cookies?.refresh_token;
    if (!rtk) return res.status(401).json({ error: "no_refresh" });
    const refreshSecret = (ENV as any).JWT_REFRESH_SECRET || ENV.JWT_SECRET;
    let decoded: any;
    try {
      decoded = jwt.verify(rtk, refreshSecret);
    } catch {
      return res.status(401).json({ error: "invalid_refresh" });
    }
    const payload = { sub: decoded.sub, email: decoded.email };
    const newAccess = jwt.sign(payload, ENV.JWT_SECRET, { expiresIn: "15m" });

    // Use same cookie options as login
    const opts = jwtCookieOptions();
    // For access token, shorter maxAge
    res.cookie("token", newAccess, { ...opts, maxAge: 15 * 60 * 1000 });

    return res.json({ ok: true });
  } catch (e: any) {
    console.error("POST /auth/refresh error:", e?.message || e);
    return res.status(500).json({ error: "internal_error" });
  }
});

r.post("/logout", (req: Request, res: Response) => {
  const isDev = process.env.NODE_ENV === "development";
  const opts = {
    httpOnly: true,
    secure: !isDev,
    sameSite: isDev ? ("lax" as const) : ("none" as const),
    path: "/",
  };
  // set cookies with empty value and Max-Age=0 / Expires in the past
  res.cookie("token", "", { ...opts, maxAge: 0, expires: new Date(0) });
  res.cookie("refresh_token", "", { ...opts, maxAge: 0, expires: new Date(0) });
  return res.json({ ok: true });
});

export default r;
