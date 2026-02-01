// apps/web/lib/payrollApi.ts
// Self-contained fetch wrapper (no CORE import)

type Json = Record<string, unknown>;

const RAW_BASE =
  process.env.NEXT_PUBLIC_CORE_API || "http://localhost:4000/api";

const API_BASE = /\/api\/?$/.test(RAW_BASE)
  ? RAW_BASE.replace(/\/$/, "")
  : `${RAW_BASE.replace(/\/$/, "")}/api`;

function qs(params?: Record<string, unknown>): string {
  if (!params) return "";
  const sp = new URLSearchParams();

  Object.entries(params).forEach(([k, v]) => {
    if (v === undefined || v === null || v === "") return;
    sp.set(k, String(v));
  });

  const s = sp.toString();
  return s ? `?${s}` : "";
}

function authHeaders(): Record<string, string> {
  const h: Record<string, string> = {};
  if (typeof window !== "undefined") {
    const t = localStorage.getItem("adminJWT");
    if (t) h.Authorization = `Bearer ${t}`;
  }
  return h;
}

async function httpGet<T = unknown>(
  path: string,
  params?: Json,
): Promise<T> {
  const res = await fetch(`${API_BASE}${path}${qs(params)}`, {
    headers: authHeaders(),
    cache: "no-store",
  });

  if (!res.ok) {
    // keep original simple error behaviour
    throw new Error(await res.text());
  }

  return (res.json() as Promise<unknown>) as Promise<T>;
}

async function httpPost<T = unknown>(
  path: string,
  body?: unknown,
  params?: Json,
): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...authHeaders(),
  };

  const res = await fetch(`${API_BASE}${path}${qs(params)}`, {
    method: "POST",
    headers,
    body: body == null ? undefined : JSON.stringify(body),
  });

  if (!res.ok) {
    // keep original simple error behaviour
    throw new Error(await res.text());
  }

  return (res.json() as Promise<unknown>) as Promise<T>;
}

export async function listPayrollRuns<T = unknown>(params?: {
  year?: number;
  month?: number;
  includeLines?: boolean;
}): Promise<T> {
  // GET /payroll?year=&month=&includeLines=
  return httpGet<T>("/payroll", params);
}

export async function runPayroll<T = unknown>(
  year: number,
  month: number,
  rerun = false,
): Promise<T> {
  // POST /payroll/run?year=&month=&rerun=
  return httpPost<T>("/payroll/run", null, {
    year,
    month,
    rerun: rerun ? "true" : undefined,
  });
}

export async function getPayrollByYm<T = unknown>(
  year: number,
  month: number,
): Promise<T> {
  // GET /payroll/{year}-{month}
  return httpGet<T>(`/payroll/${year}-${month}`);
}
