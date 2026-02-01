// apps/web/components/MovementModal.tsx
"use client";

import React, {
  useEffect,
  useMemo,
  useState,
  useRef,
  useCallback,
} from "react";
import {
  createMovement,
  listInventory,
  createItem,
  listMovements,
} from "@/lib/stockApi";
import MovementsTable, { MovRow } from "@/components/MovementsTable";

type Props = {
  open: boolean;
  onClose: () => void;
  defaultItemId?: number | null;
  onCreated?: () => void;
};

type MaterialItem = {
  id: number;
  name: string;
  unit?: string | null;
  currentStock: number;
  category?: string | null;
  reorderLevel?: number | null;
};

/** Shapes used for error parsing from server-like objects */
type ErrorBodyShape = {
  fieldErrors?: Record<string, unknown>;
  formErrors?: unknown[];
  error?: unknown;
  message?: unknown;
};

type ErrorLike = {
  body?: ErrorBodyShape;
  message?: unknown;
  name?: string;
};

/** Normalized inventory response “envelope” types */
type InventoryListEnvelope =
  | { data?: unknown }
  | { rows?: unknown }
  | { items?: unknown }
  | Record<string, unknown>
  | unknown;

/** A single row from inventory API (we tolerate multiple key variants) */
type InventoryRow = {
  id?: number | string;
  itemId?: number | string;
  item_id?: number | string;
  name?: string;
  title?: string;
  itemName?: string;
  currentStock?: number | string | null;
  current_qty?: number | string | null;
  current?: number | string | null;
  qty?: number | string | null;
  quantity?: number | string | null;
  unit?: string | null;
  unitName?: string | null;
  reorderLevel?: number | null;
  reorder_level?: number | null;
  category?: string | null;
  type?: string | null;
  [key: string]: unknown;
};

type MovementRowApi = {
  id?: number | string;
  itemId?: number | string;
  item_id?: number | string;
  direction?: "IN" | "OUT" | string;
  quantity?: number | string | null;
  qty?: number | string | null;
  unitCost?: number | string | null;
  unit_cost?: number | string | null;
  note?: string | null;
  createdAt?: string;
  created_at?: string;
  item?: {
    id?: number | string;
    name?: string;
    unit?: string;
  } | null;
  [key: string]: unknown;
};

type MovementsEnvelope =
  | { data?: unknown }
  | { rows?: unknown }
  | { items?: unknown }
  | unknown;

/** createItem / createMovement payload helpers (no explicit any) */
type CreateItemArgs = Parameters<typeof createItem>[0];
type CreateMovementArgs = Parameters<typeof createMovement>[0];

/** Format server-like error object to a user-facing string (no `any`) */
function formatServerError(err: unknown): string {
  if (err == null) return "Request failed";

  if (typeof err === "string") return err;

  const e = err as ErrorLike;

  if (e.body) {
    const b = e.body as ErrorBodyShape;

    if (b.fieldErrors && typeof b.fieldErrors === "object") {
      const parts: string[] = [];
      for (const key of Object.keys(b.fieldErrors)) {
        const rawVal = b.fieldErrors[key];
        const arr = Array.isArray(rawVal)
          ? (rawVal as unknown[])
          : [rawVal];
        const texts = arr.map((v) => String(v));
        parts.push(`${key}: ${texts.join("; ")}`);
      }
      if (parts.length) return parts.join(" · ");
    }

    if (Array.isArray(b.formErrors) && b.formErrors.length > 0) {
      return b.formErrors.map((v) => String(v)).join(" · ");
    }

    if (b.error != null) return String(b.error);
    if (b.message != null) return String(b.message);

    try {
      return JSON.stringify(b);
    } catch {
      // fall through
    }
  }

  if (e.message != null) return String(e.message);

  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}

/** Normalize inventory payload into MaterialItem[] */
function normalizeInventoryList(res: InventoryListEnvelope): MaterialItem[] {
  const envelope = res as InventoryListEnvelope;

  const raw =
    (envelope as { data?: unknown }).data ??
    (envelope as { rows?: unknown }).rows ??
    (envelope as { items?: unknown }).items ??
    envelope;

  let list: unknown[] = [];

  if (Array.isArray(raw)) {
    list = raw;
  } else if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    const firstArray = Object.values(raw).find((v) => Array.isArray(v)) as
      | unknown[]
      | undefined;
    if (firstArray) {
      list = firstArray;
    } else {
      // no recognizable array; let caller decide what to do
      list = [];
      throw raw;
    }
  }

  return list.map((row) => {
    const r = row as InventoryRow;

    const idRaw = r.id ?? r.itemId ?? r.item_id;
    const idNum = Number(idRaw ?? 0);
    const id = Number.isFinite(idNum) ? idNum : NaN;

    const name = r.name ?? r.title ?? r.itemName ?? "Unnamed";

    const currentStockRaw =
      r.currentStock ?? r.current_qty ?? r.current ?? r.qty ?? r.quantity ?? 0;

    const currentStockNum =
      typeof currentStockRaw === "string"
        ? parseFloat(currentStockRaw)
        : Number(currentStockRaw ?? 0);

    const unit = r.unit ?? r.unitName ?? null;
    const reorderLevel = r.reorderLevel ?? r.reorder_level ?? null;

    const normalizedStock = Number.isFinite(currentStockNum)
      ? Math.round(currentStockNum * 10) / 10
      : 0;

    return {
      id,
      name: String(name),
      unit,
      category: r.category ?? r.type ?? null,
      reorderLevel,
      currentStock: normalizedStock,
    };
  });
}

/** Normalize movements response into MovRow[] */
function normalizeMovementsList(
  res: MovementsEnvelope,
  fallbackItemId?: number
): MovRow[] {
  const envelope = res as MovementsEnvelope;

  const raw =
    (envelope as { data?: unknown }).data ??
    (envelope as { rows?: unknown }).rows ??
    (envelope as { items?: unknown }).items ??
    envelope;

  let list: unknown[] = [];

  if (Array.isArray(raw)) {
    list = raw;
  } else if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    const firstArray = Object.values(raw).find((v) => Array.isArray(v)) as
      | unknown[]
      | undefined;
    if (firstArray) list = firstArray;
  }

  return list.map((row) => {
    const m = row as MovementRowApi;

    const idNum = Number(m.id ?? 0);
    const itemIdNum = Number(m.itemId ?? m.item_id ?? m.item?.id ?? fallbackItemId ?? 0);
    const qtyRaw = m.quantity ?? m.qty ?? 0;
    const qtyNum = typeof qtyRaw === "string" ? Number(qtyRaw) : Number(qtyRaw ?? 0);

    const unitCostRaw = m.unitCost ?? m.unit_cost ?? null;
    const unitCost = typeof unitCostRaw === "string" ? Number(unitCostRaw) : unitCostRaw;

    const createdAt = m.createdAt ?? m.created_at ?? new Date().toISOString();

    const directionRaw =
      m.direction && typeof m.direction === "string"
        ? m.direction.toUpperCase()
        : "IN";

    const direction: "IN" | "OUT" = directionRaw === "OUT" ? "OUT" : "IN";

    return {
      id: Number.isFinite(idNum) ? idNum : 0,
      itemId: Number.isFinite(itemIdNum) ? itemIdNum : 0,
      direction,
      quantity: Number.isFinite(qtyNum) ? qtyNum : 0,
      unitCost,
      note: m.note ?? null,
      createdAt,
      item: m.item
        ? {
            name: m.item.name ?? "",
            unit: m.item.unit ?? "",
          }
        : undefined,
    };
  });
}

export default function MovementModal({
  open,
  onClose,
  defaultItemId,
  onCreated,
}: Props) {
  // ---------- hooks (stable order) ----------
  const [itemId, setItemId] = useState<string>(defaultItemId ? String(defaultItemId) : "");
  const [items, setItems] = useState<MaterialItem[]>([]);
  const [loadingItems, setLoadingItems] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [searchTerm, setSearchTerm] = useState<string>("");
  const [showSuggestions, setShowSuggestions] = useState<boolean>(false);
  const suggestionsRef = useRef<HTMLDivElement | null>(null);

  const [direction, setDirection] = useState<"IN" | "OUT">("IN");
  const [quantity, setQuantity] = useState<string>(""); // decimals allowed
  const [unitCost, setUnitCost] = useState<string>(""); // optional
  const [note, setNote] = useState<string>(""); // optional note
  const [saving, setSaving] = useState<boolean>(false);

  // legacy inline messages (we will phase them out slowly)
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  // NEW: modal / banner notice
  const [notice, setNotice] = useState<{
    type: "error" | "success" | "info";
     message: string;
  }    | null>(null);


  const [addingNew, setAddingNew] = useState<boolean>(false);
  const [newName, setNewName] = useState<string>("");
  const [newUnit, setNewUnit] = useState<string>("");
  const [newStartingQty, setNewStartingQty] = useState<string>("");

  // recent movements for selected item (shown in modal)
  const [movements, setMovements] = useState<MovRow[]>([]);
  const [loadingMovements, setLoadingMovements] = useState<boolean>(false);
  const [movementsError, setMovementsError] = useState<string | null>(null);

  // sync defaultItemId
  useEffect(() => {
    setItemId(defaultItemId ? String(defaultItemId) : "");
    if (defaultItemId) {
      const found = items.find((i) => i.id === Number(defaultItemId));
      if (found) setSearchTerm(found.name);
    }
  }, [defaultItemId, items]);

  // load materials when modal opens (no signal in params to satisfy types)
  useEffect(() => {
    let cancelled = false;

    async function loadMaterials() {
      if (!open) return;
      setLoadingItems(true);
      setLoadError(null);

      try {
        const res = await listInventory({
          page: 1,
          limit: 200,
          category: "Materials",
        });

        if (cancelled) return;

        const normalized = normalizeInventoryList(res as InventoryListEnvelope);
        setItems(normalized);

        if (defaultItemId) {
          const found = normalized.find((i) => i.id === Number(defaultItemId));
          if (found) setSearchTerm(found.name);
        }
      } catch (err) {
        if (cancelled) return;
        console.error("Failed to load materials", err ?? {});
        setLoadError(formatServerError(err));
      } finally {
        if (!cancelled) setLoadingItems(false);
      }
    }

    void loadMaterials();

    return () => {
      cancelled = true;
    };
  }, [open, defaultItemId]);

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (!suggestionsRef.current) return;
      if (!suggestionsRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
      }
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  // derived values
  const selectedItem = useMemo(() => {
    const idNum = Number(itemId);
    if (!Number.isFinite(idNum)) return null;
    return items.find((it) => it.id === idNum) ?? null;
  }, [items, itemId]);

  const quantityNum = useMemo(() => {
    const q = parseFloat(quantity);
    return Number.isFinite(q) && q > 0 ? Math.round(q * 10) / 10 : 0;
  }, [quantity]);

  const remainingPreview = useMemo(() => {
    if (!selectedItem) return null;
    const base = selectedItem.currentStock;
    const next = direction === "IN" ? base + quantityNum : base - quantityNum;
    return Math.round(next * 10) / 10;
  }, [selectedItem, direction, quantityNum]);

  const lowStock = useMemo(() => {
    if (!selectedItem || remainingPreview === null) return false;
    if (typeof selectedItem.reorderLevel === "number") {
      return remainingPreview <= selectedItem.reorderLevel;
    }
    return remainingPreview <= 5;
  }, [selectedItem, remainingPreview]);

  const suggestedPurchaseQty = useMemo(() => {
    if (!selectedItem || remainingPreview === null) return null;

    if (typeof selectedItem.reorderLevel === "number") {
      const target = (selectedItem.reorderLevel ?? 0) * 2;
      const want = Math.max(target - remainingPreview, 1);
      return Number.isFinite(want) ? Math.round(want * 10) / 10 : 1;
    }
    const want = Math.max(10 - remainingPreview, 1);
    return Number.isFinite(want) ? Math.round(want * 10) / 10 : 1;
  }, [selectedItem, remainingPreview]);

  const suggestions = useMemo(() => {
    if (!searchTerm) return items.slice(0, 10);
    const q = searchTerm.trim().toLowerCase();
    return items
      .filter((it) => it.name.toLowerCase().includes(q) || String(it.id).includes(q))
      .slice(0, 15);
  }, [items, searchTerm]);

  function chooseSuggestion(it: MaterialItem) {
    setItemId(String(it.id));
    setSearchTerm(it.name);
    setShowSuggestions(false);
  }

  const reloadMovements = useCallback(async (materialId: number) => {
    setMovements([]);
    setLoadingMovements(true);
    setMovementsError(null);
    try {
      const res = await listMovements({
        itemId: materialId,
        page: 1,
        limit: 10,
      });
      const mapped = normalizeMovementsList(res as MovementsEnvelope, materialId);
      setMovements(mapped);
    } catch (err) {
      setMovementsError(formatServerError(err));
    } finally {
      setLoadingMovements(false);
    }
  }, []);

  // fetch recent movements for selected item (compact) – no signal param
  useEffect(() => {
    let cancelled = false;

    async function loadMovementsForSelected() {
      if (!selectedItem) {
        setMovements([]);
        setMovementsError(null);
        return;
      }
      setLoadingMovements(true);
      setMovementsError(null);
      try {
        const res = await listMovements({
          itemId: selectedItem.id,
          page: 1,
          limit: 10,
        });
        if (cancelled) return;
        const mapped = normalizeMovementsList(res as MovementsEnvelope, selectedItem.id);
        setMovements(mapped);
      } catch (err) {
        if (!cancelled) {
          console.error("Failed to load movements", err);
          setMovementsError(formatServerError(err));
        }
      } finally {
        if (!cancelled) {
          setLoadingMovements(false);
        }
      }
    }

    void loadMovementsForSelected();

    return () => {
      cancelled = true;
    };
  }, [selectedItem]);

  // create new material flow (keeps duplicate handling)
  async function createNewMaterial() {
    setError(null);
    setInfoMessage(null);

    if (!newName.trim()) {
      setNotice({ type: "error", message: "Material name is required." });

      return;
    }
    const startingQtyNum = newStartingQty ? parseFloat(newStartingQty) : 0;
    if (newStartingQty && (!Number.isFinite(startingQtyNum) || startingQtyNum < 0)) {
      setError("Starting quantity must be a non-negative number.");
      return;
    }

    setSaving(true);
    try {
      const payload: CreateItemArgs = {
        name: newName.trim(),
        unit: newUnit?.trim() || null,
        category: "Materials",
        startingQty: Number.isFinite(startingQtyNum)
          ? Math.round(startingQtyNum * 10) / 10
          : undefined,
        priceSell: 0,
      } as unknown as CreateItemArgs;

      const created = await createItem(payload);

      const createdEnvelope = created as
        | { id?: number | string }
        | { item?: { id?: number | string } }
        | Record<string, unknown>;

      const createdId =
        (createdEnvelope as { id?: number | string }).id ??
        (createdEnvelope as { item?: { id?: number | string } }).item?.id ??
        null;

      if (!createdId) {
        throw new Error("Unexpected response from createItem");
      }

      const createdRaw = created as {
        name?: string;
        unit?: string | null;
        currentStock?: number | string | null;
        reorderLevel?: number | null;
      };

      const currentStockRaw = createdRaw.currentStock ?? startingQtyNum ?? 0;

      const currentStockNum =
        typeof currentStockRaw === "string"
          ? Number(currentStockRaw)
          : Number(currentStockRaw ?? 0);

      const createdNormalized: MaterialItem = {
        id: Number(createdId),
        name: String(createdRaw.name ?? newName.trim()),
        unit: createdRaw.unit ?? newUnit ?? null,
        currentStock: Number.isFinite(currentStockNum)
          ? Math.round(currentStockNum * 10) / 10
          : 0,
        category: "Materials",
        reorderLevel: createdRaw.reorderLevel ?? null,
      };

      setItems((prev) => [createdNormalized, ...prev]);
      setItemId(String(createdNormalized.id));
      setSearchTerm(createdNormalized.name);
      setAddingNew(false);
      setNewName("");
      setNewUnit("");
      setNewStartingQty("");
      setNotice({
      type: "success",
       message: "Material created. You can now record a movement.",
      });

    } catch (err) {
      const msg = formatServerError(err);

      const errObj = err as {
        message?: string;
        body?: { error?: string; message?: string };
      };

      const isDuplicate =
        errObj?.message === "duplicate_item" ||
        errObj?.message === "validation_failed" ||
        errObj.body?.error === "duplicate_item" ||
        errObj.body?.error === "validation_failed" ||
        errObj.body?.message === "duplicate_item" ||
        errObj.body?.message === "validation_failed" ||
        msg.includes("duplicate") ||
        msg.includes("validation_failed");


      if (isDuplicate) {
        try {
          const q = newName.trim();
          const lookup = await listInventory({
            page: 1,
            limit: 50,
            q,
            category: "Materials",
          });

          const list = normalizeInventoryList(lookup as InventoryListEnvelope);

          const found = list.find((it) => {
            const name = it.name ?? "";
            return name.toLowerCase() === q.toLowerCase() || String(it.id) === q;
          });

          if (found) {
            setItems((prev) => [found, ...prev.filter((p) => p.id !== found.id)]);
            setItemId(String(found.id));
            setSearchTerm(found.name);
            setAddingNew(false);
            setNotice({
              type: "info",
             message: "This material already exists. The existing item has been selected.",
            });

            return;
          }
          setError(
            "Item already exists on the server (duplicate), but we couldn't locate it automatically. Try refreshing the list."
          );
        } catch (lookupErr) {
          console.error("Lookup after duplicate failed", lookupErr);
          setError("Item already exists (duplicate). Refresh and try again.");
        } 
          
      } else {
        setError(msg);
      }
    } finally {
      setSaving(false);
    }
  }

  // submit movement
  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);

    // If user typed an exact name but didn't click suggestion, attempt to auto-resolve
    if (!itemId && searchTerm?.trim()) {
      const q = searchTerm.trim();
      const found = items.find(
        (it) => it.name.toLowerCase() === q.toLowerCase() || String(it.id) === q
      );
      if (found) {
        setItemId(String(found.id));
      }
    }

    const itemIdNum = Number(itemId);
    if (!Number.isFinite(itemIdNum) || String(itemId || "").trim() === "") {
      setError(
        "Please select or create a valid material item (choose from suggestions or create it first)."
      );
      return;
    }
    if (!quantityNum || quantityNum <= 0) {
      setError("Quantity must be a positive number (to 1 decimal place).");
      return;
    }
    if (direction === "OUT" && selectedItem && quantityNum > selectedItem.currentStock) {
      setError(
        `Insufficient stock. Current: ${selectedItem.currentStock}. You attempted to remove ${quantityNum}.`
      );
      return;
    }

    if (note.length > 300) {
      setError("Note must be 300 characters or fewer.");
      return;
    }

    const unitCostNum: number | undefined =
      unitCost === "" ? undefined : Number(unitCost);
    if (unitCostNum !== undefined && (!Number.isFinite(unitCostNum) || unitCostNum < 0)) {
      setError("Unit cost must be a non-negative number.");
      return;
    }

    setSaving(true);
    try {
      const payloadQty = Math.round(quantityNum * 10) / 10;

      const basePayload: {
        itemId: number;
        direction: "IN" | "OUT";
        quantity: number;
        unitCost?: number;
        note?: string;
      } = {
        itemId: itemIdNum,
        direction,
        quantity: payloadQty,
      };

      if (unitCostNum !== undefined) {
        basePayload.unitCost = unitCostNum;
      }
      const noteTrim = note.trim();
      if (noteTrim.length > 0) {
        basePayload.note = noteTrim;
      }

      const payload = basePayload as unknown as CreateMovementArgs;

      await createMovement(payload);

      // Optimistically update local items list
      setItems((prev) =>
        prev.map((it) =>
          it.id === itemIdNum
            ? {
                ...it,
                currentStock: Math.round(
                  (direction === "IN"
                    ? it.currentStock + payloadQty
                    : it.currentStock - payloadQty) * 10
                ) / 10,
              }
            : it
        )
      );

      // refresh recent movements for the selected item
      try {
        await reloadMovements(itemIdNum);
      } catch {
        // ignore refresh failure – movement already saved
      }

      setInfoMessage("Movement created.");
      onCreated?.();

      setQuantity("");
      setUnitCost("");
      setNote("");
      if (!defaultItemId) {
        setItemId("");
        setSearchTerm("");
      }
    } catch (err) {
      console.error("Create movement failed", err);
      const status = (err as { status?: number })?.status;
      if (status === 404) {
        setError(
          "API route not found (404). Ensure the backend is running and /api/stock/movement exists on the server (port 4000). Check server logs."
        );
      } else {
        setError(formatServerError(err));
      }
    } finally {
      setSaving(false);
    }
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center px-4 sm:px-6"
      role="dialog"
      aria-modal="true"
      aria-label="Create stock movement"
    >
      {/* Panel */}
      <div className="relative z-10 w-full max-w-2xl">
        <div className="max-h-[90vh] overflow-hidden rounded-2xl bg-white shadow-xl border border-slate-200 flex flex-col">
          <div className="p-4 sm:p-6 border-b border-slate-200 flex items-start justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                Create Stock Movement (Materials)
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Only raw materials are listed here — not menu items.
              </p>
            </div>

            <button
              onClick={onClose}
              aria-label="Close"
              className="ml-auto inline-flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-700"
            >
              ✕
            </button>
          </div>

          <div className="overflow-y-auto p-4 sm:p-6">
            {notice && (
  <div
    className={`mb-4 rounded-lg border px-4 py-3 text-sm flex justify-between items-start gap-3
      ${
        notice.type === "error"
          ? "border-red-200 bg-red-50 text-red-800"
          : notice.type === "success"
          ? "border-emerald-200 bg-emerald-50 text-emerald-800"
          : "border-blue-200 bg-blue-50 text-blue-800"
      }
    `}
  >
    <span>{notice.message}</span>
    <button
      onClick={() => setNotice(null)}
      className="text-xs opacity-70 hover:opacity-100"
    >
      ✕
    </button>
  </div>
)}

            <form onSubmit={onSubmit} className="space-y-4">
              <div ref={suggestionsRef}>
                <label className="block text-sm font-medium mb-1 text-slate-900">
                  Material
                </label>

                {loadError && (
                  <div className="mb-2 rounded border border-amber-200 bg-amber-50 p-2 text-sm text-amber-800">
                    {loadError}
                  </div>
                )}

                {loadingItems ? (
                  <div className="text-sm text-muted-foreground">
                    Loading materials…
                  </div>
                ) : items.length === 0 && !addingNew ? (
                  <div className="space-y-2">
                    <div className="text-sm text-muted-foreground">
                      No materials found.
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        className="px-3 py-1 rounded-lg bg-blue-600 text-white text-sm hover:bg-blue-700 disabled:opacity-60"
                        onClick={() => setAddingNew(true)}
                        disabled={saving}
                      >
                        Add material
                      </button>
                      <button
                        type="button"
                        className="px-3 py-1 rounded-lg bg-white border border-slate-300 text-sm hover:bg-slate-50 disabled:opacity-60"
                        onClick={() => {
                          setLoadError(null);
                          setLoadingItems(true);
                          setTimeout(() => setLoadingItems(false), 150);
                        }}
                        disabled={saving}
                      >
                        Retry load
                      </button>
                    </div>
                  </div>
                ) : addingNew ? (
                  <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div>
                      <label className="block text-xs font-medium mb-1 text-slate-800">
                        Name
                      </label>
                      <input
                        value={newName}
                        onChange={(e) => setNewName(e.target.value)}
                        className="input w-full"
                        placeholder="e.g. Cooking Oil (Sunflower)"
                        disabled={saving}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1 text-slate-800">
                        Unit (optional)
                      </label>
                      <input
                        value={newUnit}
                        onChange={(e) => setNewUnit(e.target.value)}
                        className="input w-full"
                        placeholder="e.g. litres, kg, pcs"
                        disabled={saving}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1 text-slate-800">
                        Starting quantity (optional)
                      </label>
                      <input
                        value={newStartingQty}
                        onChange={(e) => setNewStartingQty(e.target.value)}
                        className="input w-full"
                        placeholder="e.g. 10 (litres)"
                        disabled={saving}
                      />
                    </div>
                    <div className="flex justify-end gap-2 pt-1">
                      <button
                        type="button"
                        className="px-3 py-1 rounded-lg bg-white border border-slate-300 text-sm hover:bg-slate-50 disabled:opacity-60"
                        onClick={() => {
                          setAddingNew(false);
                          setNewName("");
                          setNewUnit("");
                          setNewStartingQty("");
                        }}
                        disabled={saving}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        className="px-3 py-1 rounded-lg bg-emerald-600 text-white text-sm disabled:opacity-60 disabled:cursor-not-allowed"
                        onClick={() => {
                         if (saving) return;
                         void createNewMaterial();
                        }}
                      >
                        {saving ? "Creating..." : "Create material"}
                      </button>

                    </div>
                  </div>
                ) : (
                  <>
                    <input
                      type="text"
                      value={searchTerm}
                      onChange={(e) => {
                        setSearchTerm(e.target.value);
                        setShowSuggestions(true);
                        if (String(selectedItem?.id) !== e.target.value) {
                          setItemId("");
                        }
                      }}
                      onFocus={() => setShowSuggestions(true)}
                      className="input w-full"
                      placeholder="Search by name or paste id..."
                      aria-autocomplete="list"
                      disabled={saving}
                    />

                    {showSuggestions && suggestions.length > 0 && (
                      <div className="mt-1 max-h-48 overflow-auto rounded-xl border border-slate-200 bg-white shadow-sm z-20">
                        {suggestions.map((it) => (
                          <button
                            key={it.id}
                            type="button"
                            className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-slate-50"
                            onClick={() => {
                              chooseSuggestion(it);
                              setItemId(String(it.id));
                            }}
                            disabled={saving}
                          >
                            <div>
                              <div className="font-medium text-slate-900">{it.name}</div>
                              <div className="text-xs text-muted-foreground">
                                id:{it.id} • {it.unit ?? "unit"} • {it.currentStock}
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        className="px-2 py-1 rounded-lg border border-slate-300 text-xs sm:text-sm hover:bg-slate-50 disabled:opacity-60"
                        onClick={() => setAddingNew(true)}
                        disabled={saving}
                      >
                        Add new material
                      </button>
                      <button
                        type="button"
                        className="px-2 py-1 rounded-lg border border-slate-300 text-xs sm:text-sm hover:bg-slate-50 disabled:opacity-60"
                        onClick={() => {
                          setLoadError(null);
                          setLoadingItems(true);
                          setTimeout(() => setLoadingItems(false), 200);
                        }}
                        disabled={saving}
                      >
                        Retry load
                      </button>
                    </div>
                  </>
                )}

                <div className="mt-1 text-xs text-muted-foreground">
                  Tip: type to search, or paste an item id (e.g.{" "}
                  <code className="rounded bg-slate-100 px-1">12</code>) then Save.
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-sm font-medium mb-1 text-slate-900">
                    Direction
                  </label>
                  <select
                    value={direction}
                    onChange={(e) => setDirection(e.target.value as "IN" | "OUT")}
                    className="input w-full"
                    disabled={saving}
                  >
                    <option value="IN">IN (purchase / stock in)</option>
                    <option value="OUT">OUT (usage / stock out)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium mb-1 text-slate-900">
                    Quantity
                  </label>
                  <input
                    required
                    type="number"
                    min={0}
                    step="0.1"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="input w-full"
                    placeholder="e.g. 5 or 0.5 (litres)"
                    disabled={saving}
                  />
                  {selectedItem && (
                    <div className="mt-1 text-xs text-slate-700">
                      Current:{" "}
                      <strong>{selectedItem.currentStock.toFixed(1)}</strong>{" "}
                      {selectedItem.unit ? <span>({selectedItem.unit})</span> : null}
                      {remainingPreview !== null && (
                        <span className="ml-2">
                          → Remaining:{" "}
                          <strong>{(remainingPreview as number).toFixed(1)}</strong>
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {direction === "IN" && (
                <div>
                  <label className="block text-sm font-medium mb-1 text-slate-900">
                    Unit Cost (optional)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={unitCost}
                    onChange={(e) => setUnitCost(e.target.value)}
                    className="input w-full"
                    placeholder="e.g. 250.00"
                    disabled={saving}
                  />
                  <div className="mt-1 text-xs text-muted-foreground">
                    Unit cost will be stored when provided (useful for valuation).
                  </div>
                </div>
              )}

              <div>
                <label className="block text-sm font-medium mb-1 text-slate-900">
                  Note (optional)
                </label>
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={300}
                  rows={3}
                  className="input w-full resize-none"
                  placeholder="Short description (max 300 chars)"
                  disabled={saving}
                />
                <div className="mt-1 text-xs text-muted-foreground">{note.length}/300</div>
              </div>

              {error && <div className="text-sm text-red-600">{error}</div>}
              {infoMessage && (
                <div className="text-sm text-emerald-700">{infoMessage}</div>
              )}

              {selectedItem && remainingPreview !== null && lowStock && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-2 text-sm text-amber-800">
                  Warning: remaining stock (
                  <strong>{(remainingPreview as number).toFixed(1)}</strong>) is low for{" "}
                  <strong>{selectedItem.name}</strong>.
                  {suggestedPurchaseQty !== null && (
                    <div className="mt-1">
                      Suggested purchase quantity (manual):{" "}
                      <strong>{(suggestedPurchaseQty as number).toFixed(1)}</strong>
                    </div>
                  )}
                  <div className="mt-1 text-xs text-muted-foreground">
                    This is a suggestion only — create a purchase order manually from the
                    Purchases screen.
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                  disabled={saving}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-blue-600 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  {saving ? "Saving..." : "Save movement"}
                </button>
              </div>
            </form>

            {/* Recent movements (compact) */}
            <div className="mt-4">
              <MovementsTable
                rows={movements}
                loading={loadingMovements}
                error={movementsError}
                compact
                onRefresh={() => {
                  if (!selectedItem) return;
                  void reloadMovements(selectedItem.id);
                }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/40"
        onClick={onClose}
        aria-hidden="true"
      />
    </div>
  );
}
