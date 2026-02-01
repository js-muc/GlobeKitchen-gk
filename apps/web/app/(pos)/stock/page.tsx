// apps/web/app/stock/page.tsx
"use client";

import React, { useEffect, useState } from "react";
import {
  listInventory,
  deleteItem,
  restoreItem,
  InventoryRow,
  listMovements,
} from "@/lib/stockApi";
import MovementModal from "@/components/MovementModal";
import DashboardShell from "@/components/layout/DashboardShell";


type MovRow = {
  id: number;
  itemId: number;
  direction: "IN" | "OUT";
  quantity: number;
  unitCost?: number | null;
  note?: string | null;
  createdAt: string;
  item?: { name?: string; unit?: string };
};

// --- helper types & utilities ------------------------------------------------

type InventorySource = {
  id?: unknown;
  itemId?: unknown;
  item_id?: unknown;
  name?: unknown;
  title?: unknown;
  itemName?: unknown;
  unit?: unknown;
  unitName?: unknown;
  category?: unknown;
  type?: unknown;
  createdAt?: unknown;
  created_at?: unknown;
  currentStock?: unknown;
  current_qty?: unknown;
  current?: unknown;
  qty?: unknown;
  quantity?: unknown;
  priceSell?: unknown;
  price?: unknown;
};

type MovementSource = {
  id?: unknown;
  itemId?: unknown;
  item_id?: unknown;
  direction?: unknown;
  quantity?: unknown;
  qty?: unknown;
  unitCost?: unknown;
  unit_cost?: unknown;
  note?: unknown;
  createdAt?: unknown;
  created_at?: unknown;
  item?: {
    id?: unknown;
    name?: unknown;
    unit?: unknown;
  };
};

function getPayload(res: unknown): unknown {
  if (res && typeof res === "object" && "data" in res) {
    return (res as { data: unknown }).data;
  }
  return res;
}

function toArray<T>(value: unknown): T[] {
  if (Array.isArray(value)) return value as T[];

  if (value && typeof value === "object") {
    const obj = value as { data?: unknown; rows?: unknown };
    if (Array.isArray(obj.data)) return obj.data as T[];
    if (Array.isArray(obj.rows)) return obj.rows as T[];
  }

  return [];
}

function normalizeListResponse<T>(res: unknown): T[] {
  const payload = getPayload(res);
  const fromPayload = toArray<T>(payload);
  if (fromPayload.length > 0) return fromPayload;

  const fromRaw = toArray<T>(res);
  return fromRaw;
}

function parseNumber(value: unknown, fallback = 0): number {
  if (typeof value === "number") return value;
  if (typeof value === "string") {
    const parsed = parseFloat(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  const coerced = Number(value);
  return Number.isFinite(coerced) ? coerced : fallback;
}

function parseString(value: unknown, fallback = ""): string {
  if (typeof value === "string") return value;
  if (value == null) return fallback;
  return String(value);
}

function parseDateString(value: unknown): string {
  if (typeof value === "string") return value;
  return new Date().toISOString();
}

function getErrorMessage(error: unknown): string {
  if (typeof error === "string") return error;

  if (error && typeof error === "object") {
    const maybe = error as {
      message?: unknown;
      body?: { message?: unknown };
    };

    if (maybe.body?.message && typeof maybe.body.message === "string") {
      return maybe.body.message;
    }
    if (maybe.message && typeof maybe.message === "string") {
      return maybe.message;
    }
  }

  try {
    return JSON.stringify(error);
  } catch {
    return "Unknown error";
  }
}

// -----------------------------------------------------------------------------

export default function InventoryPage() {
  const [rows, setRows] = useState<InventoryRow[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [page, setPage] = useState<number>(1);

  // Movement modal
  const [movementOpen, setMovementOpen] = useState<boolean>(false);
  const [movementDefaultItem, setMovementDefaultItem] = useState<number | null>(
    null,
  );

  // History modal
  const [historyOpen, setHistoryOpen] = useState<boolean>(false);
  const [historyItemId, setHistoryItemId] = useState<number | null>(null);
  const [historyRows, setHistoryRows] = useState<MovRow[]>([]);
  const [historyLoading, setHistoryLoading] = useState<boolean>(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const [busyDeleteId, setBusyDeleteId] = useState<number | null>(null);

  const PAGE_LIMIT = 50;

// --- load inventory (Materials only) ---

  async function fetchPageData() {
    setLoading(true);
    setErrorMessage(null);

  try {
    const res = await listInventory({
      page,
      limit: PAGE_LIMIT,
      category: "Materials",
    });

    const listRaw = normalizeListResponse<InventorySource>(res);

    const normalized: InventoryRow[] = listRaw.map((raw) => {
      const r = raw as InventorySource;
      return {
        id: parseNumber(r.id ?? r.itemId ?? r.item_id, NaN),
        name: parseString(r.name ?? r.title ?? r.itemName),
        unit: r.unit ? parseString(r.unit) : undefined,
        category: r.category ? parseString(r.category) : undefined,
        priceSell: r.priceSell ? String(r.priceSell) : null,
        createdAt: parseDateString(r.createdAt ?? r.created_at),
        currentStock: parseNumber(
          r.currentStock ?? r.current_qty ?? r.current ?? r.qty ?? r.quantity,
          0
        ),
      };
    });

    setRows(normalized);
  } catch (error) {
    setErrorMessage(`Failed to load inventory. ${getErrorMessage(error)}`);
  } finally {
    setLoading(false);
  }
}


  
  useEffect(() => {
    fetchPageData();
  }, [page]);


  // --- open movement modal (with optional default item) ---
  function openMovementFor(itemId?: number | null) {
    setMovementDefaultItem(itemId ?? null);
    setMovementOpen(true);
  }

  // --- history fetch & modal ---
  async function openHistory(itemId: number) {
    setHistoryItemId(itemId);
    setHistoryOpen(true);
    await loadHistory(itemId, 1);
  }

  async function loadHistory(itemId: number | null, pageToLoad = 1) {
    if (!itemId) return;
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const res = await listMovements({
        itemId,
        page: pageToLoad,
        limit: 100,
      });

      const listRaw = normalizeListResponse<MovementSource>(res);

      const mapped: MovRow[] = listRaw.map((raw) => {
        const m = raw as MovementSource;

        const id = parseNumber(m.id, 0);
        const itemIdSource = m.itemId ?? m.item_id ?? m.item?.id ?? 0;
        const itemIdParsed = parseNumber(itemIdSource, 0);

        const directionRaw = m.direction ?? "IN";
        const direction: "IN" | "OUT" =
          directionRaw === "OUT" ? "OUT" : "IN";

        const quantityRaw = m.quantity ?? m.qty ?? 0;
        const quantity = parseNumber(quantityRaw, 0);

        const unitCostRaw = m.unitCost ?? m.unit_cost ?? null;
        const unitCost =
          typeof unitCostRaw === "number" ||
          typeof unitCostRaw === "string"
            ? parseNumber(unitCostRaw, 0)
            : null;

        const noteRaw = m.note ?? null;
        const note = noteRaw != null ? parseString(noteRaw) : null;

        const createdSource =
          m.createdAt ?? m.created_at ?? new Date().toISOString();
        const createdAt = parseDateString(createdSource);

        const item =
          m.item != null
            ? {
                name:
                  typeof m.item.name === "string" ? m.item.name : undefined,
                unit:
                  typeof m.item.unit === "string" ? m.item.unit : undefined,
              }
            : undefined;

        return {
          id,
          itemId: itemIdParsed,
          direction,
          quantity,
          unitCost,
          note,
          createdAt,
          item,
        };
      });

      setHistoryRows(mapped);
    } catch (error: unknown) {
      console.error("Failed to load history", error);
      const friend = getErrorMessage(error);
      setHistoryError(friend);
    } finally {
      setHistoryLoading(false);
    }
  }

  // --- delete / restore helpers ---
  type DeleteResult = { deleted?: "soft" | "hard" | "none" } | null | undefined;

  async function handleDelete(item: InventoryRow) {
    if (
      !confirm(
        `Delete "${item.name}"? (Use "Force delete" to permanently remove even if there are movements)`,
      )
    )
      return;

    setBusyDeleteId(item.id);
    setErrorMessage(null);

    try {
      const res = (await deleteItem(item.id, false)) as DeleteResult;

      if (res?.deleted === "soft") {
        setRows((prev) => prev.filter((r) => r.id !== item.id));
        alert(`"${item.name}" marked inactive (soft-deleted).`);
      } else {
        setRows((prev) => prev.filter((r) => r.id !== item.id));
        alert(`"${item.name}" permanently deleted.`);
      }
    } catch (error: unknown) {
      console.error("Delete item failed", error);
      const msg = getErrorMessage(error);
      setErrorMessage(`Failed to delete item: ${msg}`);
    } finally {
      setBusyDeleteId(null);
    }
  }

  async function handleForceDelete(item: InventoryRow) {
    if (
      !confirm(
        `PERMANENTLY delete "${item.name}"? This removes the item record entirely (admin only). Proceed?`,
      )
    )
      return;

    setBusyDeleteId(item.id);
    setErrorMessage(null);

    try {
      await deleteItem(item.id, true);
      setRows((prev) => prev.filter((r) => r.id !== item.id));
      alert(`"${item.name}" permanently deleted.`);
    } catch (error: unknown) {
      console.error("Force delete failed", error);
      const msg = getErrorMessage(error);
      setErrorMessage(`Failed to permanently delete item: ${msg}`);
    } finally {
      setBusyDeleteId(null);
    }
  }

  async function handleRestore(itemId: number) {
    if (!confirm("Restore this item (mark active)?")) return;
    try {
      await restoreItem(itemId);
      // refresh page (simple approach)
      setPage((p) => Math.max(1, p));
      alert("Item restored.");
    } catch (error: unknown) {
      console.error("Restore failed", error);
      const msg = getErrorMessage(error);
      setErrorMessage(`Failed to restore item: ${msg}`);
    }
  }

  // --- render ---
  return (
    <DashboardShell>
      <div className="p-4 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between mb-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-semibold">
              Materials Inventory
            </h1>
          <div className="text-sm text-muted-foreground">
            Showing items in category: <strong>Materials</strong>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              // trigger refresh by toggling page (cheap)
              fetchPageData();
            }}
            className="px-3 py-1 border rounded text-sm bg-background hover:bg-muted transition"
          >
            Refresh
          </button>

          <button
            onClick={() => openMovementFor(null)}
            className="px-3 py-1 bg-blue-600 text-white rounded text-sm hover:bg-blue-700 transition"
          >
            Create Movement
          </button>
        </div>
       </div>

       {loading ? (
        <div className="py-12 text-center">
          <div className="inline-flex items-center gap-2">
            <svg
              className="animate-spin h-5 w-5"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden
            >
              <circle
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeWidth="4"
                className="opacity-20"
              />
              <path
                d="M22 12a10 10 0 0 1-10 10"
                stroke="currentColor"
                strokeWidth="4"
                strokeLinecap="round"
              />
            </svg>
            <span>Loading inventory…</span>
          </div>
         </div>
       ) : errorMessage ? (
        <div className="py-6">
          <div className="rounded border border-red-200 bg-red-50 p-4">
            <div className="text-red-800 mb-2 font-medium">Error</div>
            <div className="text-sm text-red-700 mb-3">{errorMessage}</div>
            <div className="flex gap-2">
              <button
                className="px-3 py-1 bg-white border rounded text-sm"
                onClick={() => setPage((p) => Math.max(1, p))}
              >
                Retry
              </button>
              <button
                className="px-3 py-1 bg-white border rounded text-sm"
                onClick={() => openMovementFor(null)}
              >
                Create Movement
              </button>
            </div>
          </div>
        </div>
       ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full table-auto text-sm">
            <thead className="bg-muted/60">
              <tr className="text-left">
                <th className="p-2 font-medium">Name</th>
                <th className="p-2 font-medium">Unit</th>
                <th className="p-2 font-medium">Category</th>
                <th className="p-2 font-medium">Current</th>
                <th className="p-2 font-medium">Actions</th>
              </tr>
            </thead>

            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t">
                  <td className="p-2 align-middle">{r.name}</td>
                  <td className="p-2 align-middle">{r.unit ?? "-"}</td>
                  <td className="p-2 align-middle">{r.category ?? "-"}</td>
                  <td className="p-2 align-middle">
                    {Number(r.currentStock).toFixed(1)}
                  </td>
                  <td className="p-2 align-middle">
                    <div className="flex flex-wrap gap-2">
                      <button
                        className="text-sm underline"
                        onClick={() => {
                          setMovementDefaultItem(r.id);
                          setMovementOpen(true);
                        }}
                      >
                        Stock In / Out
                      </button>

                      <button
                        className="text-sm text-blue-600 underline"
                        onClick={(e) => {
                          e.preventDefault();
                          openHistory(r.id);
                        }}
                      >
                        History
                      </button>

                      <button
                        className="px-2 py-1 text-xs border rounded hover:bg-muted transition"
                        onClick={() => handleDelete(r)}
                        disabled={busyDeleteId === r.id}
                      >
                        {busyDeleteId === r.id ? "Deleting…" : "Delete"}
                      </button>

                      <button
                        className="px-2 py-1 text-xs border rounded bg-red-50 text-red-700 hover:bg-red-100 transition"
                        onClick={() => handleForceDelete(r)}
                        disabled={busyDeleteId === r.id}
                        title="Permanently delete (admin only)"
                      >
                        Permanently delete
                      </button>

                      <button
                        className="px-2 py-1 text-xs border rounded bg-green-50 text-green-700 hover:bg-green-100 transition"
                        onClick={() => handleRestore(r.id)}
                      >
                        Restore
                      </button>
                    </div>
                  </td>
                </tr>
              ))}

              {rows.length === 0 && (
                <tr>
                  <td
                    colSpan={5}
                    className="p-4 text-center text-sm text-muted-foreground"
                  >
                    No items found
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
       )}

       <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
        <div className="text-sm text-muted-foreground">Page {page}</div>
        <div className="flex gap-2">
          <button
            className="px-3 py-1 border rounded text-sm bg-background disabled:opacity-50 disabled:cursor-not-allowed hover:bg-muted transition"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page <= 1}
          >
            Previous
          </button>
          <button
            className="px-3 py-1 border rounded text-sm bg-background hover:bg-muted transition"
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </button>
        </div>
       </div>

       <MovementModal
        open={movementOpen}
        onClose={() => setMovementOpen(false)}
        defaultItemId={movementDefaultItem}
        onCreated={() => {
          setMovementOpen(false);
          // refresh inventory after creating movement
          setPage((p) => Math.max(1, p));
       }}
       />

       {/* History modal implementation (keeps previous local component behaviour) */}
       {historyOpen && (
        <div className="fixed inset-0 z-40 flex items-start justify-center p-4">
          <div className="w-full max-w-2xl bg-white rounded shadow-lg overflow-hidden relative z-50">
            <div className="p-4 border-b flex items-center justify-between">
              <div>
                <h3 className="text-lg font-medium">Movement History</h3>
                <div className="text-sm text-muted-foreground">
                  {rows.find((x) => x.id === historyItemId)?.name ??
                    `Item ${historyItemId}`}
                </div>
              </div>
              <div className="flex gap-2 items-center">
                <button
                  onClick={() => {
                    if (historyItemId) loadHistory(historyItemId, 1);
                  }}
                  className="px-3 py-1 border rounded text-sm bg-background hover:bg-muted transition"
                >
                  Refresh
                </button>
                <button
                  onClick={() => {
                    setHistoryOpen(false);
                    setHistoryRows([]);
                  }}
                  className="px-3 py-1 bg-white border rounded text-sm hover:bg-muted transition"
                >
                  Close
                </button>
              </div>
            </div>

            <div className="p-4 max-h-[60vh] overflow-y-auto">
              {historyLoading ? (
                <div className="text-center py-8 text-sm text-muted-foreground">
                  Loading...
                </div>
              ) : historyError ? (
                <div className="rounded border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                  {historyError}
                </div>
              ) : historyRows.length === 0 ? (
                <div className="text-sm text-muted-foreground">
                  No movements found for this item.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full table-auto text-sm">
                    <thead className="bg-muted/60">
                      <tr className="text-left">
                        <th className="p-2 text-xs font-medium">Date</th>
                        <th className="p-2 text-xs font-medium">Dir</th>
                        <th className="p-2 text-xs font-medium">Qty</th>
                        <th className="p-2 text-xs font-medium">Unit cost</th>
                        <th className="p-2 text-xs font-medium">Note</th>
                      </tr>
                    </thead>
                    <tbody>
                      {historyRows.map((r) => (
                        <tr key={r.id} className="border-t">
                          <td className="p-2 text-sm">
                            {new Date(r.createdAt).toLocaleString()}
                          </td>
                          <td className="p-2 text-sm">{r.direction}</td>
                          <td className="p-2 text-sm">
                            {Number(r.quantity).toFixed(1)}
                          </td>
                          <td className="p-2 text-sm">
                            {r.unitCost != null ? String(r.unitCost) : "-"}
                          </td>
                          <td className="p-2 text-sm break-words max-w-xs">
                            {r.note ?? "-"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
          <button
            type="button"
            className="fixed inset-0 bg-black/30"
            onClick={() => {
              setHistoryOpen(false);
              setHistoryRows([]);
            }}
            aria-label="Close history modal"
          />
        </div>
       )}
      </div>
    </DashboardShell>
  );
}