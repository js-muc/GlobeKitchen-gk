/* eslint-disable @typescript-eslint/no-explicit-any */

// apps/web/lib/api.sales.ts
// LABEL: API_SALES_V10 (regenerated — defensive + route-compatible)
// - Preserves original exports & behavior
// - Adds defensive normalization & safer fallbacks
// - Normalizes shift objects returned from endpoints so UI gets stable shape

import { SERVER_API } from "@/lib/config";
import { getAuthToken } from "@/lib/api";

/** ----- Types (preserved + extended for runtime fields) ----- */
export type ShiftStatus = "OPEN" | "SUBMITTED" | "CLOSED";

export type Shift = {
  id: number;
  date: string; // YYYY-MM-DD (UI-level; backend stores ISO)
  employeeId: number;
  status: ShiftStatus;
  cashExpected: number;
  cashReceived: number;
  shortOver: number;
  // server-provided timestamps / raw fields (optional, added to avoid TS errors)
  openedAt?: string | null;
  closedAt?: string | null;
  // optional server money fields
  grossSales?: number | string;
  netSales?: number | string;
  cashRemit?: number | string | null;
  notes?: string | null;

  lines: Array<{
    id: number;
    type: "ISSUE" | "ADD" | "RETURN" | "SALE" | "ADJUSTMENT";
    itemId: number;
    qty: number;
    unit: string;
    unitPrice: number;
    tableCode?: string;
  }>;
};

export type SummaryRow = {
  itemId: number;
  unit: string;
  price: number;
  issued: number;
  added: number;
  returned: number;
  sold: number;
  remaining: number;
  cashDue: number;
};

export type ShiftSummary = {
  byItem: SummaryRow[];
  totals: { cashDue: number; lines: number };
};

export type CloseShiftInput = {
  cashReceived?: number;
  note?: string;
  submit?: boolean;
  force?: boolean;
  submittedBy?: number | string;
};

export type CashupInput = {
  submittedBy?: number | string;
  note?: string;
};

export type ShiftListItem = {
  id: number;
  date: string;
  employeeId: number;
  waiterType?: string;
  openedAt?: string | null;
  closedAt?: string | null;
  grossSales?: number | string;
  netSales?: number | string;
  cashRemit?: number | string | null;
  notes?: string | null;
};

/** ----- “Today grouped by employee” types ----- */
export type TodayEmployeeGroup = {
  employeeId: number;
  employeeName: string;
  totalCashDue: number;
  shifts: Array<{
    id: number;
    status: "OPEN" | "CLOSED";
    openedAt: string;
    closedAt: string | null;
    cashDue: number;
    lastCashupAt: string | null;
  }>;
};
export type TodayGroupedResponse = {
  date: string; // YYYY-MM-DD
  waiterType: "INSIDE" | "FIELD" | null;
  employees: TodayEmployeeGroup[];
};

/** ----- Utilities ----- */
function todayYmd() {
  // Align with backend: Nairobi business day (YYYY-MM-DD)
  return new Date().toLocaleDateString("en-CA", {
    timeZone: "Africa/Nairobi",
  });
}

/** Normalize server shift payload into the UI’s Shift shape */
function normalizeShift(raw: any): Shift {
  const iso = String(raw?.date ?? raw?.openedAt ?? raw?.createdAt ?? "");
  const ymd = (iso || "").slice(0, 10) || todayYmd();
  const status: ShiftStatus =
    (raw?.status as ShiftStatus) ?? (raw?.closedAt ? "CLOSED" : "OPEN");

  // server numeric fields may come as strings
  const num = (v: any) => {
    if (v === undefined || v === null) return 0;
    if (typeof v === "number") return v;
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  };

  // normalize lines to expected shape
  const lines = Array.isArray(raw?.lines)
    ? raw.lines.map((l: any) => ({
        id: Number(l?.id ?? 0),
        type: (l?.type as any) ?? "SALE",
        itemId: Number(l?.itemId ?? l?.productId ?? 0),
        qty: num(l?.qty ?? l?.quantity ?? 0),
        unit: l?.unit ?? l?.uom ?? "",
        unitPrice: num(l?.unitPrice ?? l?.price ?? 0),
        tableCode: l?.tableCode ?? undefined,
      }))
    : [];

  return {
    id: Number(raw?.id ?? 0),
    date: ymd,
    employeeId: Number(raw?.employeeId ?? raw?.userId ?? 0),
    status,
    cashExpected: num(raw?.cashExpected ?? raw?.netSales ?? raw?.grossSales),
    cashReceived: num(raw?.cashReceived ?? raw?.cashRemit),
    shortOver: num(raw?.shortOver ?? 0),
    openedAt: raw?.openedAt ?? raw?.opened_at ?? null,
    closedAt: raw?.closedAt ?? raw?.closed_at ?? null,
    grossSales: raw?.grossSales ?? raw?.gross_sales ?? undefined,
    netSales: raw?.netSales ?? raw?.net_sales ?? undefined,
    cashRemit: raw?.cashRemit ?? raw?.cash_remit ?? undefined,
    notes: raw?.notes ?? null,
    lines,
  };
}

/** Build a concrete Headers object; only set Content-Type if there’s a body */
function buildHeaders(extra?: HeadersInit, hasBody?: boolean): Headers {
  const h = new Headers();
  h.set("Accept", "application/json");
  if (hasBody) h.set("Content-Type", "application/json");

  const t = getAuthToken();
  if (t) h.set("Authorization", `Bearer ${t}`);

  if (extra) {
    if (extra instanceof Headers) {
      extra.forEach((v, k) => h.set(k, v));
    } else if (Array.isArray(extra)) {
      for (const [k, v] of extra) h.set(k, String(v));
    } else {
      for (const [k, v] of Object.entries(extra)) h.set(k, String(v));
    }
  }
  return h;
}

/** Standardized fetch wrapper */
async function http<T>(path: string, init?: RequestInit): Promise<T> {
  const hasBody = !!init?.body;
  const res = await fetch(`${SERVER_API}${path}`, {
    method: "GET",
    credentials: "include",
    ...init,
    headers: buildHeaders(init?.headers as HeadersInit, hasBody),
  });

  if (!res.ok) {
    let detail: unknown;
    try {
      detail = await res.json();
    } catch {
      try {
        detail = await res.text();
      } catch {
        detail = undefined;
      }
    }
    const err = new Error(
      `HTTP ${res.status} ${res.statusText} @ ${path} :: ${
        typeof detail === "string" ? detail : JSON.stringify(detail)
      }`
    ) as Error & { status?: number; detail?: unknown };
    err.status = res.status;
    err.detail = detail;
    throw err;
  }

  if (res.status === 204) return undefined as unknown as T;
  return (await res.json()) as T;
}

/** A small type guard for our http errors */
const isHttpError = (e: unknown): e is { detail?: unknown; status?: number } =>
  !!e && typeof e === "object" && e !== null && ("status" in (e as any) || "detail" in (e as any));

/** ----- API calls (aligned to /daily-sales routes) ----- */

/**
 * Open (or get) a shift — server is idempotent.
 * POST /daily-sales/shifts/open
 */
export async function createOrGetShift(
  params: { employeeId: number; date?: string } & Record<string, any>
) {
  const payload = {
    date: params.date ?? todayYmd(),
    employeeId: params.employeeId,
    waiterType: (params.waiterType as "INSIDE" | "FIELD") ?? "INSIDE",
    tableCode: params.tableCode ?? undefined,
    openingFloat: params.openingFloat ?? undefined,
    route: params.route ?? undefined,
    notes: params.notes ?? undefined,
    forceNew: params.forceNew ?? undefined,
  };

  try {
    const data = await http<any>(`/daily-sales/shifts/open`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
    // server may return { ok: true, shift } or direct shift object
    return normalizeShift(data?.shift ?? data);
  } catch (e: any) {
    // If server returns 409 with existing shift, surface that as a normalised shift
    if (isHttpError(e) && e.status === 409) {
      const detail = (e as any).detail ?? {};
      // The server returns { error: 'previous_open_not_closed', existing: <shift> }
      const existing =
        (detail && (detail as any).existing) ?? (detail && (detail as any).shift) ?? null;
      if (existing) {
        return normalizeShift(existing);
      }
      // If no existing included, rethrow for UI to show message
    }
    throw e;
  }
}

/**
 * Resolve current open shift for an employee (by employeeId).
 * There is no server endpoint for "for-employee/current", so we:
 * - list today’s shifts for that employee
 * - pick the open one if any; otherwise the latest
 *
 * NOTE: this function is flexible — it accepts either:
 * - a plain employeeId: number
 * - or an object that includes employeeId (e.g. { employeeId, waiterType, ... })
 */
export async function getCurrentShiftForEmployee(
  employeeRef: number | { employeeId?: number; id?: number; [k: string]: any }
) {
  // Defensive coercion: accept number or object containing id/employeeId
  let employeeId: number;
  if (typeof employeeRef === "number") {
    employeeId = Number(employeeRef) || 0;
  } else if (employeeRef && typeof employeeRef === "object") {
    employeeId = Number(employeeRef.employeeId ?? employeeRef.id ?? 0) || 0;
  } else {
    employeeId = 0;
  }

  if (!employeeId) {
    const err = new Error("no_employee_id") as Error & { status?: number };
    err.status = 400;
    throw err;
  }

  const today = todayYmd();
  const list = await listShifts({
    dateFrom: today,
    dateTo: today,
    employeeId,
    page: 1,
    limit: 50,
  });

  const rows = Array.isArray((list as any)?.data) ? (list as any).data : [];
  if (!rows.length) {
    const err = new Error("no_shift_today") as Error & { status?: number };
    err.status = 404;
    throw err;
  }

  // prefer open; else latest by openedAt/id
  const open = rows.find((r: any) => !r.closedAt);
  if (open) return normalizeShift(open);

  const latest = [...rows].sort((a: any, b: any) => {
    const aTime = new Date(a.openedAt ?? a.createdAt ?? 0).getTime() || a.id || 0;
    const bTime = new Date(b.openedAt ?? b.createdAt ?? 0).getTime() || b.id || 0;
    return bTime - aTime;
  })[0];

  return normalizeShift(latest);
}

/** reopen shift helper */
export async function reopenShift(shiftId: number, reason = "resume selling") {
  // server accepts POST /daily-sales/shifts/:id/reopen
  const data = await http<any>(`/daily-sales/shifts/${shiftId}/reopen`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
  return normalizeShift(data?.shift ?? data);
}

export type LinePayload = {
  type?: "ISSUE" | "ADD" | "RETURN" | "SALE" | "ADJUSTMENT"; // optional on server
  itemId: number;
  qty: number;
  unit: string;
  unitPrice: number;
  tableCode?: string;
  note?: string;
};

/**
 * NEW: Add a line and return the server's { ok, line, shift }.
 * Always use this in places where the active shift may change
 * (e.g., adding to a previously closed shift or after cashup).
 *
 * POST /daily-sales/lines
 */
export async function addSaleLine(body: {
  shiftId: number;
  itemId: number;
  qty: number;
  unitPrice: number;
  unit?: string;
  note?: string;
}): Promise<{ ok: true; line: any; shift?: Shift | null }> {
  const data = await http<any>(`/daily-sales/lines`, {
    method: "POST",
    body: JSON.stringify({
      shiftId: body.shiftId,
      itemId: body.itemId,
      qty: body.qty,
      unitPrice: body.unitPrice,
      unit: body.unit,
      note: body.note ?? undefined,
    }),
  });

  // Normalise any returned shift for UI stability
  const ok = data?.ok ?? true;
  const line = data?.line ?? data;
  const shiftRaw = data?.shift ?? null;
  const shift = shiftRaw ? normalizeShift(shiftRaw) : null;
  return { ok, line, shift };
}

/**
 * LEGACY: Add a line and return only the created line (preserved behavior).
 * Now delegates to addSaleLine(), discarding the shift so old callers don’t break.
 */
export async function addShiftLine(shiftId: number, payload: LinePayload) {
  const resp = await addSaleLine({
    shiftId,
    itemId: payload.itemId,
    qty: payload.qty,
    unitPrice: payload.unitPrice,
    unit: payload.unit,
    note: payload.note,
  });
  // keep legacy contract: return whatever server gave as 'line' (and maybe ok)
  return { ok: resp.ok, line: resp.line, shift: resp.shift };
}

/**
 * POST /daily-sales/lines/:id/cancel
 * Returns { ok: true, line, shift }
 * Single authoritative implementation — validates input, posts payload, normalizes returned shift.
 */
export async function cancelSaleLine(
  lineId: number,
  reason?: string
): Promise<{ ok: true; line: any; shift?: Shift | null }> {
  if (!lineId || Number.isNaN(Number(lineId))) {
    const err = new Error("no_line_id") as Error & { status?: number };
    err.status = 400;
    throw err;
  }

  const payload = reason ? { reason } : {};

  const res = await http<any>(`/daily-sales/lines/${encodeURIComponent(lineId)}/cancel`, {
    method: "POST",
    body: JSON.stringify(payload),
  });

  const ok = res?.ok ?? true;
  const line = res?.line ?? res;
  const shiftRaw = res?.shift ?? null;
  const shift = shiftRaw ? normalizeShift(shiftRaw) : null;

  return { ok, line, shift };
}


/** GET /daily-sales/shifts/:id/summary (fallback derives from lines) */
export async function getShiftSummary(shiftId: number): Promise<ShiftSummary> {
  try {
    // Try canonical summary endpoint first
    const maybe = await http<any>(`/daily-sales/shifts/${shiftId}/summary`);

    // Some servers wrap in { data: { byItem, totals } } or { summary: {...} }
    const candidate = maybe?.summary ?? maybe?.data ?? maybe;
    // ensure shape
    const byItem = Array.isArray(candidate?.byItem)
      ? candidate.byItem
      : candidate?.data ?? candidate ?? [];
    const totals =
      candidate?.totals ?? { cashDue: 0, lines: Array.isArray(byItem) ? byItem.length : 0 };

    return { byItem: byItem as SummaryRow[], totals };
  } catch (e: any) {
    if (!isHttpError(e) || e.status !== 404) throw e;

    // Fallback: derive from lines (align with backend's /shifts/:id/lines output)
    const list = await http<any>(
      `/daily-sales/shifts/${shiftId}/lines?page=1&limit=1000`
    );

    const rawLines: Array<{
      id?: number;
      itemId?: number;
      item_id?: number;
      qty?: number;
      unit?: string;
      unitPrice?: number | string;
      unit_price?: number | string;
    }> =
      (Array.isArray(list?.data) && list.data) ||
      (Array.isArray(list?.lines) && list.lines) ||
      [];

    const rows = new Map<number, SummaryRow>();

    for (const l of rawLines) {
      const itemId = Number(l.itemId ?? l.item_id ?? 0);
      if (!itemId) continue;

      const unit = l.unit ?? "";
      const priceRaw = l.unitPrice ?? l.unit_price ?? 0;
      const priceNum =
        typeof priceRaw === "string" ? Number(priceRaw) || 0 : Number(priceRaw ?? 0);
      const qtyNum = Number(l.qty ?? 0);

      const existing =
        rows.get(itemId) ??
        ({
          itemId,
          unit,
          price: priceNum || 0,
          issued: 0,
          added: 0,
          returned: 0,
          sold: 0,
          remaining: 0,
          cashDue: 0,
        } as SummaryRow);

      existing.sold = (existing.sold || 0) + qtyNum;
      existing.cashDue = (existing.cashDue || 0) + qtyNum * (priceNum || 0);
      rows.set(itemId, existing);
    }

    const byItem = Array.from(rows.values());
    const totals = {
      cashDue: byItem.reduce((s, r) => s + (r.cashDue || 0), 0),
      lines: rawLines.length,
    };
    return { byItem, totals };
  }
}

/**
 * Close a shift (preferred then fallbacks).
 * 1) POST /daily-sales/shifts/:id/close
 * 2) PATCH /daily-sales/shifts/:id  (legacy/optional)
 * 3) POST /daily-sales/shifts/close (legacy)
 */
export async function closeShift(
  shiftId: number,
  payload: CloseShiftInput = {}
): Promise<Shift> {
  try {
    const res = await http<any>(`/daily-sales/shifts/${shiftId}/close`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
    return normalizeShift(res?.shift ?? res);
  } catch (e: any) {
    if (!isHttpError(e) || e.status !== 404) throw e;
  }

  try {
    const body = { status: "CLOSED", ...payload };
    const res = await http<any>(`/daily-sales/shifts/${shiftId}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    });
    return normalizeShift(res?.shift ?? res);
  } catch (e: any) {
    if (!isHttpError(e) || e.status !== 404) throw e;
  }

  const final = await http<any>(`/daily-sales/shifts/close`, {
    method: "POST",
    body: JSON.stringify({ shiftId, ...payload }),
  });
  return normalizeShift(final?.shift ?? final);
}

/** POST /daily-sales/shifts/:id/cashup */
export async function createCashup(shiftId: number, payload: CashupInput = {}) {
  return http<any>(`/daily-sales/shifts/${shiftId}/cashup`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/** GET /daily-sales/shifts?dateFrom=&dateTo=&status=&employeeId=&page=&limit= */
export async function listShifts(params: {
  dateFrom?: string;
  dateTo?: string;
  status?: "OPEN" | "CLOSED";
  employeeId?: number | { id?: number } | string;
  page?: number;
  limit?: number;
}) {
  // Defensive coercion: ensure employeeId becomes a plain number if caller accidentally passed an object
  const safeParams: Record<string, any> = { ...(params ?? {}) };
  if (safeParams.employeeId !== undefined && safeParams.employeeId !== null) {
    if (typeof safeParams.employeeId === "object") {
      // common case: passing { id: 26 } or an employee object — try to pick id
      const maybeId =
        (safeParams.employeeId as any)?.id ??
        (safeParams.employeeId as any)?.employeeId;
      if (maybeId != null && !Number.isNaN(Number(maybeId))) {
        safeParams.employeeId = Number(maybeId);
      } else {
        safeParams.employeeId = String(safeParams.employeeId);
      }
    }
  }

  const qs = new URLSearchParams(
    Object.entries(safeParams ?? {})
      .filter(([, v]) => v !== undefined && v !== null && String(v).length > 0)
      .map(([k, v]) => [k, String(v)])
  ).toString();

  const res = await http<any>(`/daily-sales/shifts${qs ? `?${qs}` : ""}`);
  // Normalize to { data, meta } format (UI expects .data)
  if (res && res.ok && (res.data || res.shifts)) {
    return {
      data: res.data ?? res.shifts,
      meta:
        res.meta ??
        {
          total: res.total ?? 0,
          page: res.page ?? 1,
          limit: res.limit ?? 50,
          pages: Math.ceil((res.total ?? 0) / (res.limit ?? 50)),
        },
    };
  }
  // Fallback: if server returned array directly
  if (Array.isArray(res))
    return {
      data: res,
      meta: { total: res.length, page: 1, limit: res.length, pages: 1 },
    };
  return res;
}

/** ----- Cashup helpers ----- */

export async function getShiftCashup(shiftId: number) {
  return http<any>(`/daily-sales/shifts/${shiftId}/cashup`);
}

export async function listCashups(params: {
  date?: string; // YYYY-MM-DD
  employeeId?: number;
  page?: number;
  limit?: number;
}) {
  const qs = new URLSearchParams(
    Object.entries(params || {})
      .filter(([, v]) => v !== undefined && v !== null && String(v).length > 0)
      .map(([k, v]) => [k, String(v)])
  ).toString();

  return http<{
    data: any[];
    meta: { total: number; page: number; limit: number; pages: number };
  }>(`/daily-sales/cashups${qs ? `?${qs}` : ""}`);
}

/** Optional: DELETE /daily-sales/cashups/:id (if server supports) */
export async function deleteCashup(cashupId: number) {
  return http<{ ok: true }>(`/daily-sales/cashups/${cashupId}`, {
    method: "DELETE",
  });
}

/** GET /daily-sales/shifts/today?waiterType=INSIDE|FIELD */
export async function getTodayShiftsGrouped(waiterType?: "INSIDE" | "FIELD") {
  const qs = waiterType ? `?waiterType=${encodeURIComponent(waiterType)}` : "";
  return http<TodayGroupedResponse>(`/daily-sales/shifts/today${qs}`);
}

/** GET /daily-sales/summary/daily?date=YYYY-MM-DD */
export async function getDailyRollup(date: string = todayYmd()) {
  return http<{ byItem: SummaryRow[]; totals: { cashDue: number; lines: number } }>(
    `/daily-sales/summary/daily?date=${encodeURIComponent(date)}`
  );
}

/** -----------------------------------------------------------------
 *  NEW: Reopen-first helper for UI flows
 *  Try current -> latest today (reopen if closed) -> open new
 *  ----------------------------------------------------------------- */
//export async function getOrReopenOrOpenShiftForEmployee(args: {
  //employeeId: number;
  //aiterType?: "INSIDE" | "FIELD";
  //tableCode?: string;
  //date?: string; // default today
  //openingFloat?: number;
//}): Promise<Shift> {
  //const date = args.date ?? todayYmd();

  // 1) Try an existing open/current shift for the employee
  //try {
    //const cur = await getCurrentShiftForEmployee(args.employeeId);
    //if (cur?.id) return cur;
  //} catch (e: any) {
    // tolerate not-found; rethrow other errors
    //const status = (e as any)?.status ?? (e as any)?.response?.status ?? undefined;
    //if (status && status !== 404) throw e;
  //}

  // 2) Look for today's latest shift and reopen if it is closed
  //try {
    //const list = await listShifts({
      //dateFrom: date,
      //dateTo: date,
      //employeeId: args.employeeId,
      //page: 1,
      //limit: 50,
    //});

    //const rows = Array.isArray((list as any)?.data) ? (list as any).data : [];

    //if (rows.length) {
      //const latest = [...rows].sort((a: any, b: any) => {
        //const aTime = new Date(a.openedAt ?? a.createdAt ?? 0).getTime() || a.id || 0;
        //const bTime = new Date(b.openedAt ?? b.createdAt ?? 0).getTime() || b.id || 0;
        //return bTime - aTime;
      //})[0];

      // If latest was closed, try to reopen
      //if (latest && latest.closedAt) {
        //try {
          //await reopenShift(latest.id, "resume selling");
          // after reopen, re-resolve the current open shift:
          //try {
            //const cur = await getCurrentShiftForEmployee(args.employeeId);
            //if (cur?.id) return cur;
          //} catch {
            // If still not visible, fall back to normalized latest
          //}
          //return normalizeShift(latest);
        //} catch (err: any) {
          //const detail = String(
            //(err as any)?.detail ?? (err as any)?.message ?? err ?? ""
          //);
          //f (detail.includes("cashup_exists") || detail.includes("cashup")) {
            //const fresh = await createOrGetShift({
              //,
              //employeeId: args.employeeId,
              //waiterType: args.waiterType ?? "INSIDE",
              //tableCode: args.tableCode,
              //openingFloat: args.openingFloat,
             // forceNew: true,
            //} as any);
            //return normalizeShift(fresh);
         // }
          //throw err;
        //}
      //}

      // If latest exists and is not closed, return it
      //if (latest && !latest.closedAt) {
        //return normalizeShift(latest);
      //}
    //}
  //} catch {
    // ignore errors when listing/reopening and fall through to opening a new shift
  //}

  // 3) Nothing today -> open new (idempotent)
  //const opened = await createOrGetShift({
    //date,
    //employeeId: args.employeeId,
   // waiterType: args.waiterType ?? "INSIDE",
    //tableCode: args.tableCode,
    //openingFloat: args.openingFloat,
  //} as any);

  //return normalizeShift(opened);
//}

// aliases / compatibility wrappers

export async function openShift(args: {
  employeeId: number;
  pin: string; // ✅ ADD THIS
  waiterType?: "INSIDE" | "FIELD";
  tableCode?: string;
  date?: string;
  openingFloat?: number | string | null;
  notes?: string;
}) {
  const data = await http<any>(`/shifts/open`, {
    method: "POST",
    body: JSON.stringify({
      employeeId: args.employeeId,
      pin: args.pin, // ✅ THIS WAS MISSING
      waiterType: args.waiterType ?? "INSIDE",
      tableCode: args.tableCode ?? undefined,
      notes: args.notes ?? undefined,
    }),
  });
  return normalizeShift(data?.shift ?? data);
}

//export function createShift(args: {
  //employeeId: number;
  //waiterType?: "INSIDE" | "FIELD";
  //tableCode?: string;
  //date?: string;
  //openingFloat?: number | string | null;
//}) {
  //return openShift({ ...args, forceNew: true } as any);
//}

/* =========================================
   Manual Sales API (for backdating sales)
   ========================================= */

export type ManualSaleLine = {
  id: number;
  shiftId: number;
  itemId: number;
  qty: number;
  unit: string;
  unitPrice: number;
  total: number;
  date: string;
  status: "ACTIVE" | "CANCELLED";
  note?: string;
};

export type ManualSaleItem = {
  itemId: number;
  qty: number;
  unitPrice: number;
  unit?: string;
  note?: string;
};

export type ManualSaleInput = {
  employeeId: number;
  date: string; // YYYY-MM-DD
  itemId: number;
  qty: number;
  unitPrice: number;
  unit?: string;
  note?: string;
  shiftId?: number;
};

export type BulkManualSaleInput = {
  employeeId: number;
  date: string; // YYYY-MM-DD
  waiterType?: "INSIDE" | "FIELD";
  items: ManualSaleItem[];
};

/**
 * Create a manual sale line (for backdating)
 * POST /api/manual-sales
 */
export async function createManualSale(input: ManualSaleInput): Promise<{
  ok: boolean;
  line: any;
  shift?: any;
}> {
  return http<any>("/manual-sales", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

/**
 * Create bulk manual sales (multiple items at once)
 * POST /api/manual-sales/bulk
 */
export async function createBulkManualSales(input: BulkManualSaleInput): Promise<{
  ok: boolean;
  lines: any[];
  shift?: any;
  count: number;
}> {
  return http<any>("/manual-sales/bulk", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

/**
 * Update a manual sale line
 * PUT /api/manual-sales/:id
 */
export async function updateManualSale(
  lineId: number,
  input: Partial<ManualSaleItem>
): Promise<{
  ok: boolean;
  line: any;
  shift?: any;
}> {
  return http<any>(`/manual-sales/${encodeURIComponent(lineId)}`, {
    method: "PUT",
    body: JSON.stringify(input),
  });
}

/**
 * Cancel/delete a manual sale line (soft delete)
 * DELETE /api/manual-sales/:id
 */
export async function deleteManualSale(lineId: number): Promise<{
  ok: boolean;
  line: any;
  shift?: any;
}> {
  return http<any>(`/manual-sales/${encodeURIComponent(lineId)}`, {
    method: "DELETE",
  });
}

/**
 * List manual sale lines with filters
 * GET /api/manual-sales?dateFrom=&dateTo=&employeeId=&shiftId=&page=&limit=
 */
export async function listManualSales(filters?: {
  dateFrom?: string;
  dateTo?: string;
  employeeId?: number;
  shiftId?: number;
  page?: number;
  limit?: number;
}): Promise<{
  ok: boolean;
  data: any[];
  meta: { total: number; page: number; limit: number; pages: number };
}> {
  const params = new URLSearchParams();
  if (filters?.dateFrom) params.set("dateFrom", filters.dateFrom);
  if (filters?.dateTo) params.set("dateTo", filters.dateTo);
  if (filters?.employeeId) params.set("employeeId", String(filters.employeeId));
  if (filters?.shiftId) params.set("shiftId", String(filters.shiftId));
  if (filters?.page) params.set("page", String(filters.page));
  if (filters?.limit) params.set("limit", String(filters.limit));

  const query = params.toString();
  return http<any>(`/manual-sales${query ? `?${query}` : ""}`);
}

/**
 * List shifts for manual sales
 * GET /api/manual-sales/shifts?dateFrom=&dateTo=&employeeId=&page=&limit=
 */
export async function listManualSalesShifts(filters?: {
  dateFrom?: string;
  dateTo?: string;
  employeeId?: number;
  page?: number;
  limit?: number;
}): Promise<{
  ok: boolean;
  data: any[];
  meta: { total: number; page: number; limit: number; pages: number };
}> {
  const params = new URLSearchParams();
  if (filters?.dateFrom) params.set("dateFrom", filters.dateFrom);
  if (filters?.dateTo) params.set("dateTo", filters.dateTo);
  if (filters?.employeeId) params.set("employeeId", String(filters.employeeId));
  if (filters?.page) params.set("page", String(filters.page));
  if (filters?.limit) params.set("limit", String(filters.limit));

  const query = params.toString();
  return http<any>(`/manual-sales/shifts${query ? `?${query}` : ""}`);
}
