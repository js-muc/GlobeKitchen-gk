// LABEL: WEB_CONFIG_V3
// Central place for client-side API base URLs. Works in SSR and browser.
// Preserves original env priority while normalizing values for robust dev vs prod usage.

type EnvRecord = Record<string, string | undefined>;

type GlobalWithProcess = typeof globalThis & {
  process?: {
    env?: EnvRecord;
  };
};

/** Safe env accessor (SSR-friendly) */
function resolveEnv(): EnvRecord {
  try {
    const g = globalThis as GlobalWithProcess;
    return g.process?.env ?? {};
  } catch {
    return {};
  }
}

const env: EnvRecord = resolveEnv();

/** Strip trailing slashes */
function stripTrailingSlash(s: string): string {
  return s.replace(/\/+$/g, "");
}

/** Return first non-empty env value for given keys */
function firstEnvFromKeys(...keys: string[]): string | undefined {
  for (const k of keys) {
    const v = env[k];
    if (typeof v === "string" && v.trim().length > 0) return v.trim();
  }
  return undefined;
}

/**
 * Normalize a candidate API base:
 * - If candidate is a full URL and contains no meaningful pathname or only '/',
 *   return origin + '/api' (so "http://host:4000" -> "http://host:4000/api").
 * - If candidate is a full URL with a pathname, return origin + pathname (no trailing slash).
 * - If candidate is not a full URL (parse fails) return stripped candidate.
 */
function normalizeApiBase(candidate: string | undefined, fallback: string): string {
  const chosen = (candidate && candidate.trim().length > 0) ? candidate.trim() : fallback;
  const stripped = stripTrailingSlash(chosen);

  try {
    const u = new URL(chosen);
    const path = (u.pathname || "").replace(/\/+$/g, "");
    if (!path || path === "/") {
      return `${u.origin}/api`;
    }
    return `${u.origin}${path}`;
  } catch {
    // not a full URL — return stripped value
    return stripped;
  }
}

/* ============================
   CORE API (monolith) - priority list (keeps back-compat)
   Order:
    - NEXT_PUBLIC_CORE_API
    - NEXT_PUBLIC_API_BASE_URL
    - NEXT_PUBLIC_API_BASE
    - NEXT_PUBLIC_SERVER_API
   Fallback: http://localhost:4000/api
   Result: always returned without trailing slash, and appended /api when only origin provided.
   ============================ */
const SERVER_API_ENV = firstEnvFromKeys(
  "NEXT_PUBLIC_CORE_API",
  "NEXT_PUBLIC_API_BASE_URL",
  "NEXT_PUBLIC_API_BASE",
  "NEXT_PUBLIC_SERVER_API",
);

// ✅ SAFE fallback for LAN / POS
const FALLBACK_API = "http://192.168.50.10:4000/api"; //you will enable this
//const FALLBACK_API = "http://localhost:4000/api"; //you will disable this in production

export const SERVER_API: string = normalizeApiBase(
  SERVER_API_ENV ?? FALLBACK_API,
  FALLBACK_API,
);



/* ============================
   MENU API (separate service)
   Accepts:
    - NEXT_PUBLIC_MENU_API
    - NEXT_PUBLIC_MENU_API_BASE
   Fallback uses same default as SERVER_API to preserve legacy behaviour.
   ============================ */
export const MENU_API: string = normalizeApiBase(
  firstEnvFromKeys("NEXT_PUBLIC_MENU_API", "NEXT_PUBLIC_MENU_API_BASE") ??
    SERVER_API,
  SERVER_API,
);

/**
 * Whether SERVER_API is same-origin with the web app (useful for cookie auth decisions).
 * Returns false during SSR (no window).
 * Explicitly typed to avoid implicit-any circular init issues.
 */
export const IS_SAME_ORIGIN: boolean = (() => {
  try {
    if (typeof window === "undefined") return false;
    const apiOrigin = new URL(SERVER_API).origin;
    return window.location.origin === apiOrigin;
  } catch {
    return false;
  }
})();

/** SERVER_ORIGIN - the origin part of SERVER_API (eg "http://localhost:4000") */
export const SERVER_ORIGIN: string = (() => {
  try {
    return new URL(SERVER_API).origin;
  } catch {
    return SERVER_API;
  }
})();
