// apps/web/src/lib/apiClient.ts
// Typed ApiClient + makeApi factory used across the web UI.
// Purpose: share a single typed API client so PreviewCells etc. can call api.get<T>()
// without "untyped function calls may not accept type arguments" errors.

export class NotFoundError extends Error {
  constructor(message = "Resource not found") {
    super(message);
    this.name = "NotFoundError";
  }
}

export type ApiClient = {
  get<T = unknown>(path: string, init?: RequestInit): Promise<T>;
  post<T = unknown, B = unknown>(
    path: string,
    body?: B,
    init?: RequestInit
  ): Promise<T>;
  delete<T = unknown>(path: string, init?: RequestInit): Promise<T>;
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

    async delete<T = unknown>(path: string, init?: RequestInit): Promise<T> {
      try {
        const initHeaders =
          (init?.headers as Record<string, string> | undefined) ?? {};
        const headers: HeadersInit = {
          ...initHeaders,
          ...(baseHeaders ?? {}),
        };

        const res = await fetch(`${API_BASE}${path}`, {
          method: "DELETE",
          ...init,
          headers,
        });

        // Distinguish 404 Not Found from other errors
        if (res.status === 404) {
          const text = (await res.text()).trim();
          throw new NotFoundError(text || "Resource not found");
        }

        if (!res.ok) {
          const text = await res.text();
          throw new Error(text || `HTTP ${res.status}`);
        }

        // DELETE may return empty body
        const text = (await res.text()).trim();
        if (!text) return {} as T;
        return (JSON.parse(text) as unknown) as T;
      } catch (err) {
        if (err instanceof Error) {
          throw err;
        }
        throw new Error("Network error");
      }
    },
  };
}
