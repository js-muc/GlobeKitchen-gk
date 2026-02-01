// LABEL: HOOKS_USE_MENU_ITEMS_SEARCH_V2
//GlobeKitchen\apps\web\lib\hooks\useMenuItemsSearch.ts
"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { ItemLite } from "./useMenuItems";

/**
 * Normalize a raw item row from the API into ItemLite.
 */




  /**
 * Normalize a raw item row from the API into ItemLite.
 */
function normalizeRow(row: unknown): ItemLite {
  const raw = row as {
    id: unknown;
    name?: string | null;
    title?: string | null;
    category?: string | null;
    unit?: string | null;
    defaultUnit?: string | null;
    priceSell?: unknown;
    price?: unknown;
  };

  const id = Number(raw.id);
  const name = raw.name ?? raw.title ?? `Item #${raw.id}`;
  const unit = raw.unit ?? raw.defaultUnit ?? null;

  let priceSell: number | string;
  if (typeof raw.priceSell === "number") {
    priceSell = raw.priceSell;
  } else if (typeof raw.price === "number") {
    priceSell = raw.price;
  } else {
    priceSell = Number(
      (raw.priceSell as number | string | null | undefined) ??
        raw.price ??
        0
    );
  }

  return {
    id,
    name,
    category: raw.category ?? null,
    unit,
    priceSell,
  };
}


// Explicitly re-export the type so other modules can import it from here.
export type { ItemLite };

/** Server-side filtering if BE supports q=; else client-side fallback is handled by UI */
export function useMenuItemsSearch(q: string, limit = 100) {
  return useQuery<ItemLite[]>({
    queryKey: ["menu-items", "search", "v2", q, limit],
    queryFn: async () => {
      const params: Record<string, string | number> = { limit };
      const trimmed = q.trim();

      if (trimmed.length > 0) {
        params.q = trimmed;
      }

      const res = await api.get("/items", { params });
      const rows = Array.isArray(res.data?.data) ? res.data.data : res.data;
      const list: ItemLite[] = (rows ?? [])
        .filter((row: any) => {
          // HARD STOP: never show deleted/inactive items
          if (row?.deletedAt) return false;
          if (row?.isDeleted === true) return false;
          if (row?.active === false) return false;
          if (typeof row?.status === "string" && row.status !== "ACTIVE") return false;
          return true;
        })
        .map((row: unknown) => normalizeRow(row));

      // If server didn’t implement q, do a gentle client-side filter:
      if (!("q" in params) || !params.q) return list;

      const needle = String(params.q).toLowerCase();
      return list.filter((x) =>
        String(x.name || "").toLowerCase().includes(needle)
      );
    },
    staleTime: 30_000,
  });
}
