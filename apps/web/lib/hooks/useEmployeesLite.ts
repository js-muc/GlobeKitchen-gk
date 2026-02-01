// apps/web/lib/hooks/useEmployeesLite.ts
// LABEL: HOOK_EMPLOYEES_LITE_V1
"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

export type EmployeeLite = {
  id: number;
  name: string;
  active: boolean;
  role?: string | null;
  type?: string | null;
  tableCode?: string | null;
};

type EmployeesApiRow = {
  id: number | string;
  name?: string;
  active?: boolean; // 🔑 ADD THIS
  role?: string | null;
  type?: string | null;
  waiterType?: string | null;
  tableCode?: string | null;
  [key: string]: unknown;
};


type EmployeesDataShape =
  | EmployeesApiRow[]
  | {
      employees?: EmployeesApiRow[];
      data?: EmployeesApiRow[];
    };

function normalizeEmployees(data: unknown): EmployeeLite[] {
  const src = data as EmployeesDataShape;

  const arr: EmployeesApiRow[] = Array.isArray((src as { employees?: unknown }).employees)
    ? ((src as { employees?: EmployeesApiRow[] }).employees ?? [])
    : Array.isArray((src as { data?: unknown }).data)
    ? ((src as { data?: EmployeesApiRow[] }).data ?? [])
    : Array.isArray(src)
    ? (src as EmployeesApiRow[])
    : [];

  return arr.map((e): EmployeeLite => {
    const idNum = Number(e.id);
    const safeId = Number.isFinite(idNum) ? idNum : 0;

    return {
      id: safeId,
      name: String(e.name ?? ""),
      active: Boolean(e.active),
      role: (e.role ?? null) as string | null,
      type: (e.type ?? e.waiterType ?? null) as string | null,
      tableCode: (e.tableCode ?? null) as string | null,
    };
  });
}

export function useEmployeesLite(search: string) {
  return useQuery<EmployeeLite[]>({
    queryKey: ["employees-lite", search],
    queryFn: async () => {
      // server supports /employees?page/limit/q (we normalize shapes)
      const { data } = await api.get("/employees", {
        params: {
          page: 1,
          limit: 50,
          q: search?.trim() || undefined,
          type: "INSIDE",
        },
      });
      return normalizeEmployees(data);
    },
    staleTime: 30_000,
    placeholderData: (prev) => prev ?? [],
  });
}
