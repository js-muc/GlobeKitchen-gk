/**
 * apps/web/lib/api.ts
 * Central API client and public facade.
 *
 * RULES:
 * - Pages import ONLY from "@/lib/api"
 * - Axios base is FULL backend API base (ends with /api)
 * - Domain files stay domain-focused (no circular deps)
 */

import axios, {
  AxiosError,
  AxiosHeaders,
  type InternalAxiosRequestConfig,
} from "axios";

import {
  SERVER_API as API_BASE_RAW,
  MENU_API as MENU_API_BASE_RAW,
  IS_SAME_ORIGIN as WEB_SAME_ORIGIN,
} from "./config";

/* ======================================================
   API BASE NORMALIZATION (FULL /api)
====================================================== */
function normalizeApiBase(raw: string | undefined, fallback: string) {
  const base = (raw ?? fallback).trim().replace(/\/+$/g, "");
  return base.endsWith("/api") ? base : `${base}/api`;
}

if (!API_BASE_RAW) {
  throw new Error(
    "SERVER_API / NEXT_PUBLIC_CORE_API is NOT set. Refusing to use localhost fallback."
  );
}

const CORE_API_BASE = normalizeApiBase(
  API_BASE_RAW,
  API_BASE_RAW,
);


const MENU_API_BASE = normalizeApiBase(
  MENU_API_BASE_RAW,
  CORE_API_BASE,
);

// Debug helpers
export {
  CORE_API_BASE as __API_BASE_FOR_DEBUG,
  MENU_API_BASE as __MENU_API_BASE_FOR_DEBUG,
};

/* ======================================================
   URL HELPERS
====================================================== */
function ensureLeadingSlash(p: string) {
  return p.startsWith("/") ? p : `/${p}`;
}

export function getApiUrl(path: string) {
  if (!path) return CORE_API_BASE;
  const trimmed = String(path).trim();

  try {
    return new URL(trimmed).toString();
  } catch {
    const noApi = trimmed.replace(/^\/+api\/?/i, "");
    return `${CORE_API_BASE}${ensureLeadingSlash(noApi)}`;
  }
}

/* ======================================================
   ORIGINS (BACK-COMPAT)
====================================================== */
export const CORE_ORIGIN = (() => {
  try {
    return new URL(CORE_API_BASE).origin;
  } catch {
    return CORE_API_BASE;
  }
})();

export const MENU_ORIGIN = (() => {
  try {
    return new URL(MENU_API_BASE).origin;
  } catch {
    return MENU_API_BASE;
  }
})();

export const IS_SAME_ORIGIN = CORE_ORIGIN === MENU_ORIGIN;
export const WEB_CORE_SAME_ORIGIN = WEB_SAME_ORIGIN;

/* ======================================================
   AUTH TOKEN
====================================================== */
let authToken: string | null = null;

function isPOS() {
  if (typeof window === "undefined") return false;

  const host = window.location.hostname;
  const isLocalServer = host === "localhost" || host === "127.0.0.1";

  // POS runs on LAN IP, not localhost
  return !isLocalServer;
}



export function setAuthToken(token: string | null) {
  authToken = token;
  if (typeof window !== "undefined") {
    if (token) localStorage.setItem("gk_token", token);
    else localStorage.removeItem("gk_token");
  }
}

export function getAuthToken(): string | null {
  if (authToken) return authToken;
  if (typeof window !== "undefined") {
    const t = localStorage.getItem("gk_token");
    if (t) authToken = t;
  }
  return authToken;
}

/* ======================================================
   AXIOS FACTORY
====================================================== */
type ErrorWithResponse = {
  response?: { data?: unknown; status?: number };
  status?: number;
  message?: string;
};

function createClient(apiBase: string) {
  const instance = axios.create({
    baseURL: apiBase.replace(/\/+$/g, ""),
    withCredentials: true,
    timeout: 15_000,
  });

  instance.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  // POS is PUBLIC: never attach Authorization
  if (isPOS()) {
    return config;
  }

  const token = getAuthToken();
  if (token) {
    const headers =
      config.headers instanceof AxiosHeaders
        ? config.headers
        : new AxiosHeaders(config.headers ?? {});
    headers.set("Authorization", `Bearer ${token}`);
    config.headers = headers;
  }
  return config;
});


  instance.interceptors.response.use(
    (r) => r,
    (err: AxiosError) => {
      const status = err.response?.status;
      // POS: never force logout / error loop
      if ((status === 401 || status === 403) && isPOS()) {
        throw err;
      }

      // Admin dashboard: real auth failure
      if (status === 401 || status === 403) {
        const e = new Error("unauthorized") as Error & { status?: number };
        e.status = status;
        throw e;
      }


      if (!err.response) {
        throw new Error(
          `Network error talking to ${instance.defaults.baseURL}`,
        );
      }

      throw err;
    },
  );

  return instance;
}

/* ======================================================
   AXIOS CLIENTS
====================================================== */
export const api = createClient(CORE_API_BASE);
export const menuApi = createClient(MENU_API_BASE);

/* ======================================================
   ERROR PARSER
====================================================== */
export function parseError(err: unknown, fallback = "Request failed.") {
  const e = err as ErrorWithResponse | undefined;
  const d = e?.response?.data as any;

  if (d?.error) return String(d.error);
  if (d?.message) return String(d.message);
  if (typeof d === "string") return d;
  if (e?.message) return e.message;

  return fallback;
}

/* ======================================================
   AUTH API
====================================================== */
export type LoginResponse =
  | { ok: true; token?: string }
  | { ok?: undefined; error?: string };

export async function login(email: string, password: string) {
  const { data } = await api.post<LoginResponse>("/auth/login", {
    email,
    password,
  });
  if ("token" in data && data.token) setAuthToken(data.token);
  return data;
}

export async function logout() {
  const { data } = await api.post("/auth/logout");
  setAuthToken(null);
  return data;
}

export async function me() {
  const { data } = await api.get("/auth/me");
  return data;
}

/* ======================================================
   GENERIC FETCH (SSE / FALLBACK)
====================================================== */
export async function apiFetch<T = unknown>(
  path: string,
  opts: RequestInit = {},
): Promise<T> {
  const normalized = path.replace(/^\/+/, "").replace(/^api\/+/i, "");
  const url = `${CORE_API_BASE}/${normalized}`;

  const headers: Record<string, string> = {
    ...(opts.headers as Record<string, string>),
  };

  const token = getAuthToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (opts.body && !headers["Content-Type"])
    headers["Content-Type"] = "application/json";

  const res = await fetch(url, { ...opts, headers });
  if (!res.ok) throw new Error(await res.text());
  return (await res.json()) as T;
}



