// apps/web/lib/apiClient.ts

const API_BASE = (() => {
  if (typeof window !== "undefined") {
    const base = (window as any).__CORE_API__ ?? process.env.NEXT_PUBLIC_CORE_API;
    if (!base) {
      throw new Error("NEXT_PUBLIC_CORE_API not set");
    }
    const root = base.replace(/\/+$/, "");
    return root.endsWith("/api") ? root : `${root}/api`;
  }

  // server-side (build / SSR)
  const base = process.env.NEXT_PUBLIC_CORE_API;
  if (!base) {
    throw new Error("NEXT_PUBLIC_CORE_API not set");
  }
  const root = base.replace(/\/+$/, "");
  return root.endsWith("/api") ? root : `${root}/api`;
})();

export { API_BASE };

async function handle<T>(res: Response): Promise<T> {
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!res.ok) {
    const msg =
      data?.error ||
      data?.message ||
      res.statusText ||
      `HTTP ${res.status}`;
    throw new Error(typeof msg === "string" ? msg : JSON.stringify(msg));
  }

  return data as T;
}

export function makeApi(token?: string | null) {
  return {
    API_BASE,

    async get<T>(path: string): Promise<T> {
      const res = await fetch(`${API_BASE}${path}`, {
        method: "GET",
        headers: {
          Accept: "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        credentials: "include",
        cache: "no-store",
      });

      return handle<T>(res);
    },

    async post<T>(path: string, body?: unknown): Promise<T> {
      const res = await fetch(`${API_BASE}${path}`, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        credentials: "include",
      });

      return handle<T>(res);
    },
  };
}
