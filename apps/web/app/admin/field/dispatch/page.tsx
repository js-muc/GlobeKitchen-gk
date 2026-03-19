//Users\Administrator\Desktop\GlobeKitchen-gk\apps\web\app\admin\field\dispatch\page.tsx
'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { makeApi } from '@/lib/apiClient';
import { ENDPOINTS } from '@/lib/fieldEndpoints';
import { fetchAllEmployees, type EmployeeLite } from '@/lib/employeeClient';
import ItemPickerPad from "@/components/ItemPickerPad";
import QtyPad from "@/components/QtyPad";



type MenuItemLite = { id: number; name: string; price?: number | null };

type Row = { key: string; itemId: number; priceEach: number; qty: number };

type DispatchCreateBodySingle = {
  waiterId: number;
  itemId: number;
  qtyDispatched: number;
  priceEach: number;
  note?: string | null;
  date?: string;
};

type RawMenuItem = {
  id?: unknown;
  name?: unknown;
  title?: unknown;
  label?: unknown;
  itemName?: unknown;
  priceSell?: unknown;
  price?: unknown;
  priceEach?: unknown;
};

const fmtKES = (n: number) => `KES ${Number(n || 0).toLocaleString()}`;

//Added lines to make all devices browse

// Safe ID generator (works on mobile + desktop)
function makeId() {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return Math.random().toString(36).slice(2);
}


function AdminNav() {
  return (
    <nav className="sticky top-0 z-10 mb-6 bg-white/80 backdrop-blur border border-slate-200 rounded-2xl p-2 flex flex-wrap items-center gap-2 shadow-sm">
      <Link
        href="/admin"
        className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-sm"
      >
        Dashboard
      </Link>
      <Link
        href="/admin/field"
        className="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-900 text-white text-sm"
      >
        Field Sales
      </Link>
      <Link
        href="/admin/field/dispatch"
        className="px-3 py-1.5 rounded-lg border border-emerald-500/60 bg-emerald-50 text-emerald-900 text-sm"
      >
        Dispatch
      </Link>
      <Link
        href="/admin/field/return"
        className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-sm"
      >
        Return
      </Link>
    </nav>
  );
}

export default function FieldDispatchPage() {
  /* -------------------- auth + api -------------------- */
  const [token, setToken] = useState<string | null>(null);

  const api = useMemo(() => makeApi(token), [token]);
  useEffect(() => {
    const t =
      typeof window !== 'undefined' ? localStorage.getItem('adminJWT') : null;
    if (t) setToken(t);
  }, []);

  /* -------------------- employees -------------------- */
  const [emps, setEmps] = useState<EmployeeLite[]>([]);
  const [busyEmps, setBusyEmps] = useState(false);
  const [errEmps, setErrEmps] = useState<string | null>(null);
  const [empQuery, setEmpQuery] = useState('');

  /* -------------------- items -------------------- */
  const [menuItems, setMenuItems] = useState<MenuItemLite[]>([]);
  const [busyItems, setBusyItems] = useState(false);
  const [errItems, setErrItems] = useState<string | null>(null);
  const [itemQuery, setItemQuery] = useState('');
  const [showItemPad, setShowItemPad] = useState(false);

  const [busyPrint, setBusyPrint] = useState(false);
  const [msgPrint, setMsgPrint] = useState<string | null>(null);


  /* -------------------- form -------------------- */
  const [waiterId, setWaiterId] = useState<number | ''>('');
  const [note, setNote] = useState<string>('');
  const [dispatchDate, setDispatchDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [rows, setRows] = useState<Row[]>([]);
  const [editingQtyKey, setEditingQtyKey] = useState<string | null>(null);

  const [busyCreate, setBusyCreate] = useState(false);
  const [msgCreate, setMsgCreate] = useState<string | null>(null);

  /* ==================== LOADERS ==================== */

  // Employees (FIELD only)
  useEffect(() => {
    async function loadEmployees() {
      setBusyEmps(true);
      setErrEmps(null);
      try {
        if (!token) return;
        const list = await fetchAllEmployees(api, { type: 'FIELD' });
        const normalized = list.map((e) => ({
          ...e,
          type: e.type ?? undefined,
        })) as EmployeeLite[];
        setEmps(normalized);
      } catch (e: unknown) {
        const message = e instanceof Error ? e.message : 'Failed to load employees';
        setErrEmps(message);
      } finally {
        setBusyEmps(false);
      }
    }
    void loadEmployees();
  }, [api, token]);

  // Menu items: use /menu-items → { items: [{ id, name, priceSell, ... }] }
  useEffect(() => {
    async function loadMenuItems() {
      setBusyItems(true);
      setErrItems(null);
      try {
        if (!token) return;
        const resp = await api.get("/items?limit=1000");

        const body = resp as any;

        const raw: RawMenuItem[] =
          Array.isArray(body)
            ? body
            : Array.isArray(body?.data)
            ? body.data
            : [];

        // First map into a stricter intermediate shape
        const mapped: ({ id: number; name: string; price: number | null } | null)[] =
          raw.map((x) => {
            const idSource =
              typeof x.id === 'number' || typeof x.id === 'string'
                ? x.id
                : undefined;

            if (idSource == null) return null;

            const nameSource =
              typeof x.name === 'string'
                ? x.name
                : typeof x.title === 'string'
                ? x.title
                : typeof x.label === 'string'
                ? x.label
                : typeof x.itemName === 'string'
                ? x.itemName
                : `#${idSource}`;

            const priceSource =
              typeof x.priceSell === 'number' || typeof x.priceSell === 'string'
                ? x.priceSell
                : typeof x.price === 'number' || typeof x.price === 'string'
                ? x.price
                : typeof x.priceEach === 'number' ||
                  typeof x.priceEach === 'string'
                ? x.priceEach
                : null;

            return {
              id: Number(idSource),
              name: String(nameSource),
              price: priceSource != null ? Number(priceSource) : null,
            };
          });

        const filtered = mapped.filter(
          (x): x is { id: number; name: string; price: number | null } => x !== null,
        );

        const normalized: MenuItemLite[] = filtered
          .map((x) => ({
            id: x.id,
            name: x.name,
            price: x.price,
          }))
          .sort((a, b) => a.name.localeCompare(b.name));

        setMenuItems(normalized);
      } catch (e: unknown) {
        const message = e instanceof Error ? e.message : 'Failed to load items';
        setErrItems(message);
      } finally {
        setBusyItems(false);
      }
    }
    void loadMenuItems();
  }, [api, token]);

  const filteredItems = itemQuery
    ? menuItems.filter((m) =>
        m.name.toLowerCase().includes(itemQuery.toLowerCase().trim()),
      )
    : menuItems;


  /* ==================== HELPERS ==================== */

  const filteredEmps = empQuery
    ? emps.filter((e) =>
        e.name.toLowerCase().includes(empQuery.toLowerCase().trim()),
      )
    : emps;

  function addLine() {
    setShowItemPad(true);
  }

  function removeLine(key: string) {
    setRows((prev) => (prev.length <= 1 ? prev : prev.filter((r) => r.key !== key)));
  }

  const lineTotal = (r: Row) =>
    Number(r.qty || 0) * Number(r.priceEach || 0);

  const grandTotal = rows.reduce((sum, r) => sum + lineTotal(r), 0);

  const validRows = rows
    .map((r) => ({
      itemId: Number(r.itemId),
      qty: Number(r.qty),
      priceEach: Number(r.priceEach),
    }))
    .filter(
      (r) =>
        r.itemId > 0 &&
        r.qty > 0 &&
        Number.isFinite(r.priceEach) &&
        r.priceEach >= 0,
    );

  const canSubmit = !!waiterId && validRows.length > 0;

  // Add item quickly (used by search + item pad)
  function addItemById(itemId: number) {
    const found = menuItems.find((m) => m.id === itemId);
    if (!found) return;

    setRows((prev) => {
      // If item already exists, increment qty
      const existing = prev.find((r) => r.itemId === itemId);
      if (existing) {
        return prev.map((r) =>
          r.itemId === itemId ? { ...r, qty: r.qty + 1 } : r,
        );
      }

      // Otherwise add new row
      return [
        ...prev,
        {
          key: makeId(),
          itemId,
          priceEach: Number(found.price ?? 0),
          qty: 1,
        },
      ];
    });
  }

  type DispatchOrderResponse = {
    orderId: number;
  };


  async function printDispatchReceipt(orderId: number) {
    setBusyPrint(true);
    setMsgPrint(null);

    try {
      await api.post(`/orders/${orderId}/print`, {
        copies: "customer",
        sendToPrinter: true,
      });

    setMsgPrint("Receipt sent to printer ✅");
  } catch (err) {
    setMsgPrint(
      err instanceof Error ? err.message : "Failed to print receipt"
    );
  } finally {
    setBusyPrint(false);
  }
}



  /* ==================== SUBMIT ==================== */

  async function createDispatch() {
    if (!token) {
      setMsgCreate('Please log in first.');
      return;
    }

    // keep only valid rows
    const valid = rows
      .map((r) => ({
        itemId: Number(r.itemId),
        qty: Number(r.qty),
        price: Number(r.priceEach),
        key: r.key,
      }))
      .filter(
        (r) =>
          Number.isFinite(r.itemId) &&
          r.itemId > 0 &&
          Number.isFinite(r.qty) &&
          r.qty > 0 &&
          Number.isFinite(r.price) &&
          r.price >= 0,
      );

    if (valid.length === 0 || !waiterId) {
      setMsgCreate('Please choose a waiter and add at least one valid line.');
      return;
    }

    setBusyCreate(true);
    setMsgCreate(null);

    try {
      // The API expects ONE dispatch row per call → fire them sequentially
      const createdIds: number[] = [];

      for (const v of valid) {
        const payload: DispatchCreateBodySingle = {
          waiterId: Number(waiterId),
          itemId: v.itemId,
          qtyDispatched: v.qty,
          priceEach: v.price,
          note: note || null,
          date: dispatchDate,
        };

        const resp = await api.post<{ id?: number | string }>(
          ENDPOINTS.dispatchCreate,
          payload,
        );

        if (resp && resp.id != null) {
          createdIds.push(Number(resp.id));
        }
      }

      // ✅ STEP 2: PRINT RECEIPT (only after success)
      // 🔑 STEP 2: CREATE ORDER SNAPSHOT FOR PRINTING
      const payloadItems = valid.map((v) => ({
        itemId: v.itemId,
        name: menuItems.find((m) => m.id === v.itemId)?.name ?? "Item",
        qty: v.qty,
        unitPrice: v.price,
      }));

      await api.post("/field-dispatch/print", {
        waiterId,
       items: payloadItems,
      });

      setMsgPrint("Dispatch note printed ✅");

      setMsgCreate(
        createdIds.length
          ? `Dispatch created: ${createdIds.length} line(s) (IDs: ${createdIds.join(
              ', ',
            )})`
          : 'Dispatch created.',
      );

       
      // reset form (keep selected waiter)
      setRows([
        { key: makeId(), itemId: 0, priceEach: 0, qty: 1 },
      ]);

      setNote('');
    } catch (e: unknown) {
      const raw = e instanceof Error ? e.message : '';
      setMsgCreate(raw || 'Failed to create dispatch');
    } finally {
      setBusyCreate(false);
    }
  }

  /* ==================== RENDER ==================== */

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-slate-100 p-4 sm:p-6 space-y-6">
      <AdminNav />

      <div className="flex flex-wrap items-center gap-3 justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Field Dispatch
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Dispatch stock to field waiters and track line-level cash exposure.
          </p>
        </div>
        {!token && (
          <div className="text-xs text-amber-700 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-lg">
            Please log in at{' '}
            <Link className="underline font-medium" href="/admin">
              /admin
            </Link>
            .
          </div>
        )}
      </div>

      {/* Waiter */}
      <div className="rounded-2xl border border-slate-200 bg-white/80 shadow-sm p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-medium text-slate-900">Select Waiter</div>
          <div className="text-xs text-slate-500">
            FIELD employees only · required before dispatch
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-6 gap-3 items-end">
          <label className="flex flex-col md:col-span-2">
            <span className="text-xs text-slate-500 mb-1">Search</span>
            <input
              className="border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/60"
              placeholder="Type to filter employees…"
              value={empQuery}
              onChange={(e) => setEmpQuery(e.target.value)}
              disabled={!token || busyEmps}
            />
          </label>
          <label className="flex flex-col md:col-span-3">
            <span className="text-xs text-slate-500 mb-1">Employee (FIELD)</span>
            <select
              className="border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/60"
              value={waiterId === '' ? '' : String(waiterId)}
              onChange={(e) =>
                setWaiterId(e.target.value ? Number(e.target.value) : '')
              }
              disabled={!token || busyEmps}
            >
              <option value="">Select employee…</option>
              {filteredEmps.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name} (#{e.id})
                </option>
              ))}
            </select>
          </label>
          <div className="text-xs text-slate-500 md:col-span-1">
            {busyEmps ? 'Loading…' : errEmps}
          </div>
        </div>
      </div>

      {/* Items */}
      <div className="rounded-2xl border border-slate-200 bg-white/80 shadow-sm p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-medium text-slate-900">Items to Dispatch</div>
          <div className="text-xs text-slate-500">
            Prices default from menu; you can override per line.
          </div>
        </div>

        <div className="space-y-2">

        {/* Touch Item Picker */}
        <div>
          <label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
            Item
          </label>

          <button
            type="button"
            disabled={!waiterId}
            onClick={() => setShowItemPad(true)}
            className={`mt-1 w-full rounded-xl border px-4 py-4 text-left text-base font-medium
              ${
                !waiterId
                  ? 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
                  : 'border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
             }`}
          >
           Tap to pick item
          </button>

          {showItemPad && (
            <ItemPickerPad
              items={menuItems.map((m) => ({
                id: m.id,
                name: m.name,
                unit: 'unit',          // ✅ REQUIRED by ItemLite
                priceSell: m.price ?? 0,
              }))}
              onPick={(item) => {
                addItemById(item.id);
                setShowItemPad(false);
              }}
              onClose={() => setShowItemPad(false)}
            />
          )}
        </div>


          {rows.length === 0 ? (
            <div className="text-sm text-slate-400 italic py-4 text-center">
              No items added yet. Tap above to pick an item.
            </div>
          ) : (
            rows.map((r) => (
              <div
                key={r.key}
                className="grid grid-cols-1 md:grid-cols-12 gap-2 rounded-xl border border-slate-200 bg-white p-2"
              >
                {/* Item (selected via pad) */}
                <div className="md:col-span-6">
                  <div className="text-xs text-slate-500 mb-1">Item</div>
                  <div className="border border-slate-200 rounded-lg px-3 py-2 text-sm bg-slate-50">
                    {r.itemId
                      ? menuItems.find((m) => m.id === r.itemId)?.name ??
                        `Item #${r.itemId}`
                      : 'Tap above to pick item'}
                  </div>
                </div>

                {/* PriceEach */}
                <div className="md:col-span-2">
                  <div className="text-xs text-slate-500 mb-1">Price</div>
                  <input
                    type="number"
                    className="border border-slate-200 rounded-lg px-3 py-2 w-full text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/60"
                    placeholder="0"
                    value={Number.isFinite(r.priceEach) ? r.priceEach : 0}
                    min={0}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setRows((prev) =>
                        prev.map((p) =>
                          p.key === r.key ? { ...p, priceEach: v } : p
                        )
                      );
                    }}
                  />
               </div>

               {/* Qty */}
                <div className="md:col-span-2">
                  <div className="text-xs text-slate-500 mb-1">Qty</div>
                  <button
                    type="button"
                    onClick={() => setEditingQtyKey(r.key)}
                    className="w-full border border-slate-200 rounded-lg px-3 py-3 text-lg font-semibold bg-slate-50 hover:bg-slate-100"
                  >
                    {r.qty}
                  </button>
                </div>

               {/* Line total */}
                <div className="md:col-span-1 grid content-end">
                  <div className="text-xs text-slate-500">Total</div>
                  <div className="font-semibold text-slate-900">
                    {fmtKES(lineTotal(r))}
                  </div>
                </div>

                {/* Remove */}
                <div className="md:col-span-1 grid content-end">
                  <button
                    type="button"
                    className="rounded-lg border border-slate-300 px-3 py-2 w-full text-xs sm:text-sm hover:bg-slate-50 disabled:opacity-50"
                    onClick={() => removeLine(r.key)}
                    disabled={rows.length === 1}
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              className="rounded-lg border border-emerald-500/70 px-3 py-2 text-xs sm:text-sm font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100"
              onClick={addLine}
            >
              Add Line
            </button>
            <div className="text-right">
              <div className="text-xs text-slate-500">Grand Total</div>
              <div className="text-lg font-semibold text-slate-900">
                {fmtKES(grandTotal)}
              </div>
            </div>
          </div>
        </div>

        <label className="flex flex-col gap-1">
          <span className="text-xs text-slate-500">Dispatch Date (for backdating)</span>
          <input
            type="date"
            className="border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/60"
            value={dispatchDate}
            max={new Date().toISOString().slice(0, 10)}
            onChange={(e) => setDispatchDate(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-slate-500">Note</span>
          <textarea
            className="border border-slate-200 rounded-lg px-3 py-2 text-sm min-h-[72px] resize-y focus:outline-none focus:ring-2 focus:ring-emerald-500/60"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Optional: e.g. Event name, route notes, etc."
          />
        </label>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={createDispatch}
            disabled={!token || busyCreate || !canSubmit}
            className="rounded-lg px-4 py-2 bg-emerald-600 text-white text-sm font-medium disabled:opacity-50 hover:bg-emerald-700"
          >
            {busyCreate ? 'Saving…' : 'Create Dispatch'}
          </button>

          {msgPrint && (
            <div className="text-sm text-slate-600 max-w-xl break-words">
              {msgPrint}
            </div>
          )}


          {msgCreate && (
            <div className="text-sm text-slate-600 max-w-xl break-words">
              {msgCreate}
            </div>
          )}
          <div className="text-xs text-slate-500">
            {busyItems ? 'Loading items…' : errItems}
          </div>
        </div>
      </div>
      {editingQtyKey && (
        <QtyPad
          value={rows.find((r) => r.key === editingQtyKey)?.qty ?? 1}
          onConfirm={(qty) => {
            setRows((prev) =>
              prev.map((r) =>
                r.key === editingQtyKey ? { ...r, qty } : r
              )
             );
             setEditingQtyKey(null);
            }}
            onClose={() => setEditingQtyKey(null)}
          />
        )}
    </div>
  );
}
