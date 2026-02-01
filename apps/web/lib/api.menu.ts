// File: apps/web/lib/api.menu.ts
// --------------------------------
import {
  api as coreApi,
  menuApi as rawMenuApi,
  parseError,
  getAuthToken,
  IS_SAME_ORIGIN,
} from "@/lib/api";
import type {
  MenuItem,
  MenuItemRaw,
  MenuListEnvelope,
  MenuListMeta,
  MenuItemCreate,
  MenuItemUpdate,
  
} from "./types/menu";


export type ListMenuParams = {
  page?: number;
  limit?: number;
  search?: string;
  sortBy?: "createdAt" | "name" | "priceSell";
  sortDir?: "asc" | "desc";
};

import { toMenuItem } from "./types/menu";

type AuthHeaders = Record<string, string> | undefined;

type ClientPick = {
  client: typeof coreApi | typeof rawMenuApi;
  headers: AuthHeaders;
};

/**
 * Pick the right client per call:
 * - Same origin (cookie auth) -> use core API
 * - Cross origin:
 *    - if token exists -> use menu API with Bearer
 *    - if no token (cookie-only session) -> fall back to core API so it works
 */
function pickClient(): ClientPick {
  const tok = getAuthToken();
  if (IS_SAME_ORIGIN) {
    return { client: coreApi, headers: undefined };
  }
  if (tok) {
    return { client: rawMenuApi, headers: { Authorization: `Bearer ${tok}` } };
  }
  // No token + cross origin: prefer core API (cookie-based) to avoid 401
  return { client: coreApi, headers: undefined };
}

// --- helpers (ensure backend receives numbers, not strings) ---
function numOrNull(v: string | number | null | undefined): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export const MENU_QK = {
  all: ["menu", "items"] as const,
  list: (params: ListMenuParams) => ["menu", "items", params] as const,
  byId: (id: number) => ["menu", "item", id] as const,
};

export async function listMenuItems(
  params: ListMenuParams
): Promise<{ items: MenuItem[]; meta?: MenuListMeta }> {
  try {
    const { client, headers } = pickClient();
    const res = await client.get("/items", { params, headers });
    const body = res.data as MenuItemRaw[] | MenuListEnvelope;

    // raw array (fallback shape)
    if (Array.isArray(body)) {
      return { items: body.map(toMenuItem) };
    }

    // canonical shape from our backend: { data, meta }
    if (body && Array.isArray(body.data)) {
      return {
        items: body.data.map(toMenuItem),
        meta: body.meta,
      };
    }

    return { items: [] };
  } catch (err: unknown) {
    throw new Error(parseError(err, "Failed to load menu items."));
  }
}

export async function createMenuItem(
  payload: MenuItemCreate
): Promise<MenuItem> {
  try {
    const { client, headers } = pickClient();
    const body: MenuItemCreate = {
      ...payload,
      priceSell: Number(payload.priceSell),
      costUnit: numOrNull(payload.costUnit ?? null),
      ...(payload.active !== undefined ? { active: !!payload.active } : {}),
    };
    const res = await client.post("/items", body, { headers });
    return toMenuItem(res.data as MenuItemRaw);
  } catch (err: unknown) {
    throw new Error(parseError(err, "Failed to create menu item."));
  }
}

export async function updateMenuItem(
  id: number,
  patch: MenuItemUpdate
): Promise<MenuItem> {
  try {
    const { client, headers } = pickClient();
    const body: Partial<MenuItemUpdate> = { ...patch };

    if (body.priceSell !== undefined) {
      body.priceSell = Number(body.priceSell);
    }

    if ("costUnit" in body) {
      const v = body.costUnit ?? null;
      body.costUnit = v === undefined ? undefined : numOrNull(v);
    }

    if (body.active !== undefined) {
      body.active = !!body.active;
    }

    // ✅ confirmed edit route is PUT /items/:id
    const res = await client.put(`/items/${id}`, body, { headers });
    return toMenuItem(res.data as MenuItemRaw);
  } catch (err: unknown) {
    throw new Error(parseError(err, "Failed to update menu item."));
  }
}

/**
 * Default delete: try hard delete via DELETE /items/:id.
 * Graceful fallback to soft-delete (PATCH { active:false }) if DELETE is not available.
 */
export async function deleteMenuItem(id: number): Promise<void> {
  try {
    const { client, headers } = pickClient();
    await client.delete(`/items/${id}`, { headers });
  } catch (err: unknown) {
    // Narrow to read HTTP status if present
    const status =
      typeof err === "object" &&
      err !== null &&
      "response" in err &&
      typeof (err as { response?: { status?: number } }).response?.status ===
        "number"
        ? (err as { response?: { status?: number } }).response?.status
        : undefined;

    if (status === 404 || status === 405) {
      const { client, headers } = pickClient();
      await client.patch(`/items/${id}`, { active: false }, { headers });
      return;
    }

    throw new Error(parseError(err, "Failed to delete menu item."));
  }
}
