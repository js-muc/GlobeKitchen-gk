// apps/web/lib/employeeClient.ts
import { ENDPOINTS } from "./fieldEndpoints";

export type EmployeeLite = {
  id: number;
  name: string;
  role?: string;
  type?: string;
};

type EmployeeApiRow = {
  id: number | string;
  name?: string;
  fullName?: string;
  displayName?: string;
  role?: string;
  type?: string;
  waiterType?: string;
  // extra fields ignored
  [key: string]: unknown;
};

type PaginationMeta = {
  hasNext?: boolean;
  page?: number;
  pages?: number;
};

type EmployeesEnvelope =
  | EmployeeApiRow[]
  | {
      data?: EmployeeApiRow[];
      meta?: PaginationMeta;
    };

// Robust, paginated fetch that does NOT call /employee-list at all.
export async function fetchAllEmployees(
  api: { get<T = unknown>(path: string): Promise<T> },
  opts?: { type?: "FIELD" | "INSIDE" }
): Promise<EmployeeLite[]> {
  const out: EmployeeLite[] = [];
  let page = 1;
  const limit = 100; // large, safe

  for (let safety = 0; safety < 100; safety++) {
    const qs = new URLSearchParams({
      page: String(page),
      limit: String(limit),
    });

    const resp = await api.get<EmployeesEnvelope>(
      `${ENDPOINTS.employeesPaged}?${qs.toString()}`
    );

    const isArray = Array.isArray(resp);
    const data: EmployeeApiRow[] = isArray
      ? resp
      : Array.isArray(resp.data)
      ? resp.data
      : [];

    const meta: PaginationMeta | undefined = isArray ? undefined : resp.meta;

    for (const e of data) {
      const idNum = Number(e.id);
      const safeId = Number.isFinite(idNum) ? idNum : 0;

      const name =
        e.name ??
        e.fullName ??
        e.displayName ??
        `#${String(e.id)}`;

      out.push({
        id: safeId,
        name,
        role: e.role ?? undefined,
        type: e.type ?? e.waiterType ?? undefined,
      });
    }

    const hasNext =
      Boolean(meta?.hasNext) ||
      (typeof meta?.page === "number" &&
        typeof meta?.pages === "number" &&
        meta.page < meta.pages);

    if (!hasNext || data.length === 0) break;
    page++;
  }

  return opts?.type
    ? out.filter(
        (e) => (e.type || "").toUpperCase() === opts.type
      )
    : out;
}
