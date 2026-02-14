// apps/web/src/lib/apiClient.ts
// Typed ApiClient + makeApi factory used across the web UI.
// Purpose: share a single typed API client so PreviewCells etc. can call api.get<T>()
// without "untyped function calls may not accept type arguments" errors.

export type ApiClient = {
  get<T = unknown>(path: string, init?: RequestInit): Promise<T>;
  post<T = unknown, B = unknown>(
    path: string,
    body?: B,
    init?: RequestInit
  ): Promise<T>;
};

const RAW_BASE = process.env.NEXT_PUBLIC_CORE_API as string;

if (!RAW_BASE) {
  throw new Error(
    "NEXT_PUBLIC_CORE_API is not set. Frontend cannot run without API base URL."
  );
}


export const API_BASE = /\/api\/?$/.test(RAW_BASE)
  ? RAW_BASE.replace(/\/$/, "")
  : `${RAW_BASE.replace(/\/$/, "")}/api`;

export function makeApi(token?: string): ApiClient {
  const baseHeaders: HeadersInit | undefined = token
    ? { Authorization: `Bearer ${token}` }
    : undefined;

  return {
    async get<T = unknown>(path: string, init?: RequestInit): Promise<T> {
      const initHeaders =
        (init?.headers as Record<string, string> | undefined) ?? {};
      const headers: HeadersInit = {
        ...initHeaders,
        ...(baseHeaders ?? {}),
      };

      const res = await fetch(`${API_BASE}${path}`, {
        ...init,
        cache: "no-store",
        headers,
      });

      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || `HTTP ${res.status}`);
      }

      return (res.json() as unknown) as T;
    },

    async post<T = unknown, B = unknown>(
      path: string,
      body?: B,
      init?: RequestInit
    ): Promise<T> {
      const initHeaders =
        (init?.headers as Record<string, string> | undefined) ?? {};
      const headers: HeadersInit = {
        "Content-Type": "application/json",
        ...initHeaders,
        ...(baseHeaders ?? {}),
      };

      const res = await fetch(`${API_BASE}${path}`, {
        method: "POST",
        ...init,
        headers,
        body: body != null ? JSON.stringify(body) : undefined,
      });

      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || `HTTP ${res.status}`);
      }

      return (res.json() as unknown) as T;
    },
  };
}
