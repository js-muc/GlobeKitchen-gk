// apps/web/lib/hooks/useMenuItems.ts
// LABEL: HOOKS_USE_MENU_ITEMS_V2
"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

export type ItemLite = {
  id: number;
  name: string;
  category?: string | null;
  unit: string | null;
  priceSell: number | string;
};


type RawItemRow = {
  id: number | string;
  name?: string;
  title?: string;
  unit?: string | null;
  defaultUnit?: string | null;
  priceSell?: number | string | null;
  price?: number | string | null;
  [key: string]: unknown;
};

type RawItemsEnvelope =
  | RawItemRow[]
  | {
      data?: RawItemRow[];
    };

function normalizeRow(row: RawItemRow): ItemLite {
  const idNum = Number(row.id);
  const safeId = Number.isFinite(idNum) ? idNum : 0;

  const numericPrice =
    typeof row.priceSell === "number"
      ? row.priceSell
      : typeof row.price === "number"
      ? row.price
      : Number(row.priceSell ?? row.price ?? 0);

  return {
    id: safeId,
    name: row.name ?? row.title ?? `Item #${String(row.id)}`,
    unit: row.unit ?? row.defaultUnit ?? null,
    priceSell: numericPrice,
  };
}

/** Load a big (but cached) catalog for lookups/datalists */
export function useMenuItems(limit = 5000) {
  return useQuery<ItemLite[]>({
    queryKey: ["menu-items", "catalog", limit],
    queryFn: async () => {
      const res = await api.get<RawItemsEnvelope>("/items", { params: { limit } });
      const body = res.data;

      const rows: RawItemRow[] = Array.isArray(body)
        ? body
        : Array.isArray(body?.data)
        ? body.data ?? []
        : [];

      return rows.map(normalizeRow);
    },
    staleTime: 5 * 60 * 1000,
  });
}
