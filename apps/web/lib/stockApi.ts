// apps/web/lib/stockApi.ts

const API_BASE =
  (typeof process !== "undefined" && (process.env.NEXT_PUBLIC_API_BASE_URL ?? "")) ||
  "http://localhost:4000";

export type Paged<T> = { page: number; limit: number; total: number; data: T[] };

export type InventoryRow = {
  id: number;
  name: string;
  unit?: string;
  category?: string;
  priceSell?: string | null;
  createdAt: string;
  currentStock: number;
};

export type StockMovement = {
  id: number;
  itemId: number;
  direction: "IN" | "OUT";
  quantity: number;
  unitCost: string | null;
  note?: string | null;
  createdAt: string;
  item?: { name: string; unit?: string; category?: string };
};

/** Primitive values allowed in query strings */
export type QueryPrimitive = string | number | boolean | null | undefined;

/** Generic query params map */
export type QueryParams = Record<string, QueryPrimitive>;

/** Params for listInventory (supports AbortSignal) */
export type ListInventoryParams = QueryParams & {
  signal?: AbortSignal;
};

/** Params for listMovements (supports AbortSignal) */
export type ListMovementsParams = QueryParams & {
  signal?: AbortSignal;
};

/** Custom error type so we can attach HTTP metadata without using `any`. */
type HttpError = Error & {
  status?: number;
  body?: unknown;
};

async function checkResp<T>(res: Response): Promise<T> {
  let json: unknown = null;

  try {
    // Try to parse JSON, but don’t crash if body is empty or invalid
    json = await res.json().catch(() => null);
  } catch {
    json = null;
  }

  if (!res.ok) {
    const body = json as
      | {
          error?: string | { message?: string } | unknown;
          message?: string;
          detail?: unknown;
        }
      | null;

     let msg = "Request failed";

     if (body?.message && typeof body.message === "string") {
       msg = body.message;
     } else if (typeof body?.error === "string") {
       msg = body.error;
     } else if (
       typeof body?.error === "object" &&
       body?.error &&
       "message" in body.error
     ) {
       msg = String((body.error as { message?: unknown }).message);
     }

     const err: HttpError = new Error(msg);
     err.status = res.status;
     err.body = json;
     throw err;

  }

  return json as T;
}

function buildUrl(path: string, params?: QueryParams) {
  const sp = new URLSearchParams();

  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      if (value === undefined || value === null) return;
      sp.set(key, String(value));
    });
  }

  const qs = sp.toString();
  return `${API_BASE}${path}${qs ? `?${qs}` : ""}`;
}

export async function listInventory(
  params: ListInventoryParams = {}
): Promise<Paged<InventoryRow>> {
  const { signal, ...qs } = params ?? {};
  const url = buildUrl("/api/stock", qs);
  const res = await fetch(url, { credentials: "include", signal });
  return checkResp<Paged<InventoryRow>>(res);
}

export async function createMovement(payload: {
  itemId: number;
  direction: "IN" | "OUT";
  quantity: number;
  unitCost?: number | null;
  note?: string | null;
}): Promise<StockMovement> {
  const url = buildUrl("/api/stock/movement");
  const res = await fetch(url, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (res.status === 409) {
    const json: unknown = await res.json().catch(() => null);
    const messageFromBody =
      (json as { message?: string } | null)?.message ?? "conflict";
    const conflictErr: HttpError = new Error(messageFromBody);
    conflictErr.status = 409;
    conflictErr.body = json;
    throw conflictErr;
  }

  return checkResp<StockMovement>(res);
}

export async function listMovements(
  params: ListMovementsParams = {}
): Promise<Paged<StockMovement>> {
  const { signal, ...qs } = params ?? {};
  const url = buildUrl("/api/stock/movements", qs);
  const res = await fetch(url, { credentials: "include", signal });
  return checkResp<Paged<StockMovement>>(res);
}

export async function getItemStock(
  itemId: number
): Promise<{ item_id: number; current_stock: string }> {
  const url = buildUrl(`/api/items/${itemId}/stock`);
  const res = await fetch(url, { credentials: "include" });
  return checkResp<{ item_id: number; current_stock: string }>(res);
}

export async function itemsStockSummary(): Promise<
  Array<{ itemId: number; name: string; current_qty: string }>
> {
  const url = buildUrl("/api/items/stock-summary");
  const res = await fetch(url, { credentials: "include" });
  return checkResp<
    Array<{ itemId: number; name: string; current_qty: string }>
  >(res);
}

export async function updateMovement(
  id: number,
  payload: Partial<{
    itemId: number;
    direction: "IN" | "OUT";
    quantity: number;
    unitCost: number | null;
    note: string | null;
  }>
): Promise<StockMovement> {
  const url = buildUrl(`/api/stock/movement/${id}`);
  const res = await fetch(url, {
    method: "PUT",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return checkResp<StockMovement>(res);
}

export async function deleteMovement(id: number): Promise<{ ok: boolean }> {
  const url = buildUrl(`/api/stock/movement/${id}`);
  const res = await fetch(url, {
    method: "DELETE",
    credentials: "include",
  });
  return checkResp<{ ok: boolean }>(res);
}

/**
 * Create an inventory item.
 */
export async function createItem(payload: {
  name: string;
  unit?: string | null;
  category?: string | null;
  startingQty?: number | null;
  priceSell?: number | null;
}) {
  const url = buildUrl("/api/items");

  const outPayload = {
    name: payload.name,
    unit: payload.unit ?? null,
    category: payload.category ?? null,
    priceSell:
      payload.priceSell !== undefined && payload.priceSell !== null
        ? payload.priceSell
        : 0,
    startingQty:
      payload.startingQty !== undefined ? payload.startingQty : undefined,
  };

  const res = await fetch(url, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(outPayload),
  });

  return checkResp(res);
}

/**
 * Delete an inventory item.
 * If force === true will call ?force=true (attempts hard delete). Default is soft-delete.
 */
export async function deleteItem(
  id: number,
  force = false
): Promise<{ ok: boolean }> {
  const url = buildUrl(
    `/api/items/${id}`,
    force ? { force: true } : undefined
  );
  const res = await fetch(url, {
    method: "DELETE",
    credentials: "include",
  });
  return checkResp<{ ok: boolean }>(res);
}

/**
 * Restore a soft-deleted item.
 */
export async function restoreItem(id: number): Promise<{ ok: boolean }> {
  const url = buildUrl(`/api/items/${id}/restore`);
  const res = await fetch(url, {
    method: "POST",
    credentials: "include",
  });
  return checkResp<{ ok: boolean }>(res);
}
