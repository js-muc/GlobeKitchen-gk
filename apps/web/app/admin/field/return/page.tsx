'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { makeApi } from '@/lib/apiClient';
import { ENDPOINTS } from '@/lib/fieldEndpoints';
import { fetchAllEmployees, type EmployeeLite } from '@/lib/employeeClient';

type DispatchLine = {
  id: number; // dispatchId
  date: string;
  waiterId: number;
  itemId: number;
  itemName?: string; // resolved from API or menu map
  qtyDispatched: number;
  priceEach: number;
  createdAt: string;
  returned?: boolean; // if a FieldReturn exists
};

type ReturnInput = {
  qtyReturned: number;
  lossQty: number;
  cashCollected: number | ''; // 👈 allow empty
  note: string;
};

type RawMenuItem = {
  id?: unknown;
  name?: unknown;
  title?: unknown;
  itemName?: unknown;
};

type RawDispatchLine = {
  id?: unknown;
  date?: unknown;
  waiterId?: unknown;
  itemId?: unknown;
  item?: { name?: unknown } | null;
  itemName?: unknown;
  qtyDispatched?: unknown;
  qty?: unknown;
  priceEach?: unknown;
  price?: unknown;
  createdAt?: unknown;
  return?: unknown;
  returned?: unknown;
};

const KES = (n: number) => `KES ${Number(n || 0).toLocaleString()}`;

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
        className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-sm"
      >
        Dispatch
      </Link>
      <Link
        href="/admin/field/return"
        className="px-3 py-1.5 rounded-lg border border-emerald-500/60 bg-emerald-50 text-emerald-900 text-sm"
      >
        Return
      </Link>
    </nav>
  );
}

export default function FieldReturnPage() {
  /* -------------------- auth + api -------------------- */
const [token, setToken] = React.useState<string | null>(null);

React.useEffect(() => {
  if (typeof window === 'undefined') return;
  const t = localStorage.getItem('adminJWT');
  setToken(t);
}, []);

  /* -------------------- employees (FIELD only) -------------------- */
  const [emps, setEmps] = useState<EmployeeLite[]>([]);
  const [busyEmps, setBusyEmps] = useState(false);
  const [errEmps, setErrEmps] = useState<string | null>(null);
  const [empQuery, setEmpQuery] = useState('');
  const [waiterId, setWaiterId] = useState<number | ''>('');

  useEffect(() => {
  if (!token) return;

  async function loadEmployees() {
    setBusyEmps(true);
    setErrEmps(null);
    try {
      const api = makeApi(token);
      const list = await fetchAllEmployees(api, { type: 'FIELD' });
      const normalized = list.map((e) => ({
        ...e,
        type: e.type ?? undefined,
      })) as EmployeeLite[];
      setEmps(normalized);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Failed to load employees';
      setErrEmps(msg);
    } finally {
      setBusyEmps(false);
    }
  }

  void loadEmployees();
}, [token]); // ✅ ONLY token

  const filteredEmps = empQuery
    ? emps.filter((e) =>
        e.name.toLowerCase().includes(empQuery.toLowerCase().trim()),
      )
    : emps;

  /* -------------------- menu items map (id -> name) -------------------- */
  const [menuNameById, setMenuNameById] = useState<Record<number, string>>({});

  useEffect(() => {
    async function loadMenuNames() {
      if (!token) return;
      try {
        const api = makeApi(token);
        const resp = await api.get<unknown>(ENDPOINTS.menuItemsQuick);
        const arr: RawMenuItem[] = Array.isArray(resp)
          ? (resp as RawMenuItem[])
          : Array.isArray((resp as { items?: unknown })?.items)
          ? ((resp as { items: RawMenuItem[] }).items ?? [])
          : [];

        const map: Record<number, string> = {};
        for (const x of arr) {
          const idSource =
            typeof x.id === 'number' || typeof x.id === 'string' ? x.id : null;
          if (idSource == null) continue;
          const id = Number(idSource);
          const name =
            (typeof x.name === 'string' && x.name) ||
            (typeof x.title === 'string' && x.title) ||
            (typeof x.itemName === 'string' && x.itemName) ||
            `#${id}`;
          map[id] = name;
        }
        setMenuNameById(map);
      } catch {
        // soft-fail; UI will show #id if name missing
      }
    }
    void loadMenuNames();
  }, [token]);

  /* -------------------- today’s dispatch lines for this waiter -------------------- */
  const [lines, setLines] = useState<DispatchLine[]>([]);
  const [busyLines, setBusyLines] = useState(false);
  const [errLines, setErrLines] = useState<string | null>(null);

  const [form, setForm] = useState<Record<number, ReturnInput>>({});
  const [returnDate, setReturnDate] = useState<string>(new Date().toISOString().slice(0, 10));

  function computeShortfall(line: DispatchLine, f: ReturnInput) {
    const expected = expectedCash(line, f);
    const collected = Number(f.cashCollected || 0);
    const diff = expected - collected;
    return diff > 0 ? diff : 0;
  }

  function todayISO(d = new Date()) {
    const dt = new Date(d);
    dt.setHours(0, 0, 0, 0);
    return dt.toISOString().slice(0, 10);
  }

  async function refreshLines(forWaiterId: number) {
    setBusyLines(true);
    setErrLines(null);
    try {
      const api = makeApi(token);
      const resp = await api.get<unknown>(
        ENDPOINTS.dispatchListToday(Number(forWaiterId), returnDate),
      );

      const raw: RawDispatchLine[] = Array.isArray(resp)
        ? (resp as RawDispatchLine[])
        : Array.isArray((resp as { data?: unknown })?.data)
        ? ((resp as { data: RawDispatchLine[] }).data ?? [])
        : [];

      const normalized: DispatchLine[] = raw.map((x) => {
        const id = Number(
          typeof x.id === 'number' || typeof x.id === 'string' ? x.id : 0,
        );
        const itemId = Number(
          typeof x.itemId === 'number' || typeof x.itemId === 'string'
            ? x.itemId
            : 0,
        );
        const nameFromApi =
          (x.item && typeof x.item.name === 'string' && x.item.name) ||
          (typeof x.itemName === 'string' && x.itemName) ||
          menuNameById[itemId];

        const qtyDispatchedSource =
          typeof x.qtyDispatched === 'number' || typeof x.qtyDispatched === 'string'
            ? x.qtyDispatched
            : typeof x.qty === 'number' || typeof x.qty === 'string'
            ? x.qty
            : 0;

        const priceEachSource =
          typeof x.priceEach === 'number' || typeof x.priceEach === 'string'
            ? x.priceEach
            : typeof x.price === 'number' || typeof x.price === 'string'
            ? x.price
            : 0;

        const returnedFlag =
          Boolean(x.return != null) ||
          (typeof x.returned === 'boolean' ? x.returned : false);

        return {
          id,
          date:
            typeof x.date === 'string'
              ? x.date
              : todayISO(),
          waiterId: Number(
            typeof x.waiterId === 'number' || typeof x.waiterId === 'string'
              ? x.waiterId
              : 0,
          ),
          itemId,
          itemName: nameFromApi,
          qtyDispatched: Number(qtyDispatchedSource),
          priceEach: Number(priceEachSource),
          createdAt:
            typeof x.createdAt === 'string'
              ? x.createdAt
              : new Date().toISOString(),
          returned: returnedFlag,
        };
      });

      setLines(normalized);
      setForm((prev) => {
        const n: Record<number, ReturnInput> = { ...prev };
        for (const l of normalized) {
          if (!n[l.id]) {
            n[l.id] = {
              qtyReturned: 0,
              lossQty: 0,
              cashCollected: 0,
              note: '',
            };
          }
        }
        return n;
      });
    } catch (e: unknown) {
      const msg =
        e instanceof Error ? e.message : 'Failed to load today’s dispatches';
      setErrLines(msg);
    } finally {
      setBusyLines(false);
    }
  }

  useEffect(() => {
    setLines([]);
    setErrLines(null);
    if (!token || !waiterId) return;
    void refreshLines(Number(waiterId));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, waiterId, returnDate]); // re-map names when menu map arrives

  /* -------------------- helpers -------------------- */
  function computeQtySold(line: DispatchLine, f: ReturnInput) {
    const sold =
      Number(line.qtyDispatched) -
      Number(f.qtyReturned || 0) -
      Number(f.lossQty || 0);
    return sold < 0 ? 0 : sold;
  }

  function computeLineSales(line: DispatchLine, f: ReturnInput) {
    return computeQtySold(line, f) * Number(line.priceEach || 0);
  }

  function expectedCash(line: DispatchLine, f: ReturnInput) {
    return computeLineSales(line, f);
  }

  async function confirmCashShortage(line: DispatchLine) {
    try {
      await makeApi(token).post(
        `/field-dispatch/${line.id}/confirm-shortage`
      );
      alert('Cash shortage recorded.');
    } catch (e: unknown) {
      const msg =
        e instanceof Error ? e.message : 'Failed to confirm cash shortage';
      alert(msg);
    }
  }

  

  async function saveReturn(line: DispatchLine) {
    const scrollY = window.scrollY;
    const f = form[line.id];
    if (!f) return;

    // if already has a return: only allow short-cash-only helper
    if (line.returned) {
      alert('Return already recorded for this item.');
      return;
    }

    // basic validation
    if (
      f.qtyReturned < 0 ||
      f.lossQty < 0 ||
      Number(f.cashCollected || 0) < 0
    ) {
      alert('Values cannot be negative.');
      return;
    }
    const totalQty = Number(f.qtyReturned || 0) + Number(f.lossQty || 0);
    if (totalQty > line.qtyDispatched) {
      alert('Returned + Loss cannot exceed dispatched quantity.');
      return;
    }

    try {
      // 1) Create FieldReturn
      const api = makeApi(token);

      await api.post(ENDPOINTS.returnCreateForDispatch(line.id), {
        qtyReturned: Number(f.qtyReturned || 0),
        lossQty: Number(f.lossQty || 0),
        cashCollected: Number(f.cashCollected || 0),
        note: f.note || null,
      });

      

      requestAnimationFrame(() => {
        window.scrollTo({ top: scrollY, behavior: 'auto' });
      });

      setLines((prev) =>
        prev.map((l) =>
          l.id === line.id
           ? { ...l, returned: true }
            : l
        )
      );

    } catch (e: unknown) {
      const msgStr = e instanceof Error ? e.message : '';
      if (msgStr.includes('duplicate_return')) {
        // mark as returned and continue
        setLines((prev) =>
          prev.map((l) =>
            l.id === line.id ? { ...l, returned: true } : l,
          ),
        );
        alert('Return already exists. Marked as returned.');
        return;
      }
      const msg = e instanceof Error ? e.message : 'Failed to save return';
      alert(msg);
    }
  }

  if (!token) {
    return (
      <div className="min-h-screen p-6 grid place-items-center bg-slate-50">
        <div className="text-sm text-slate-600">
          Please log in at{' '}
          <Link className="underline font-medium" href="/admin">
            /admin
          </Link>{' '}
          first.
        </div>
      </div>
    );
  }

  /* -------------------- render -------------------- */
  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-slate-100 p-4 sm:p-6 space-y-6">
      <AdminNav />

      <div className="flex flex-wrap items-center gap-3 justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Field Return
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Record returns, losses, and short cash per dispatch line.
          </p>
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-xs text-slate-500">Select Date (for backdating)</label>
          <input
            type="date"
            className="border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/60"
            value={returnDate}
            max={new Date().toISOString().slice(0, 10)}
            onChange={(e) => setReturnDate(e.target.value)}
          />
        </div>
      </div>

      {/* Waiter selection (by name) */}
      <div className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-white/80 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-medium text-slate-900">Select Waiter</div>
          <div className="text-xs text-slate-500">
            FIELD employees only · required to load today’s dispatches
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-6 gap-3 items-end">
          <label className="flex flex-col md:col-span-2">
            <span className="text-xs text-slate-500 mb-1">Search</span>
            <input
              className="border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/60"
              placeholder="Type to filter…"
              value={empQuery}
              onChange={(e) => setEmpQuery(e.target.value)}
              disabled={busyEmps}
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
              disabled={busyEmps}
            >
              <option value="">Select employee…</option>
              {(empQuery ? filteredEmps : emps).map((e) => (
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

      {/* Dispatch lines */}
      <div className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-white/80 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-medium text-slate-900">
            Today’s Dispatches (per item)
          </div>
          <div className="text-xs text-slate-500">
            Sold = Dispatched − (Returned + Loss)
          </div>
        </div>

        {busyLines ? (
          <div className="text-sm text-slate-500">Loading dispatch lines…</div>
        ) : errLines ? (
          <div className="text-sm text-red-600">{errLines}</div>
        ) : lines.length === 0 ? (
          <div className="text-sm text-slate-500">No dispatches for today.</div>
        ) : (
          <div className="space-y-2">
            {lines.map((ln) => {
              const f: ReturnInput =
                form[ln.id] ?? {
                  qtyReturned: 0,
                  lossQty: 0,
                  cashCollected: 0,
                  note: '',
                };
              const sold = computeQtySold(ln, f);
              const sales = computeLineSales(ln, f);
              const expCash = expectedCash(ln, f);
              const disabled = Boolean(ln.returned);

              return (
                <div
                  key={ln.id}
                  className="grid grid-cols-1 md:grid-cols-12 gap-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3"
                >
                  <div className="md:col-span-3">
                    <div className="text-xs text-slate-500">Item</div>
                    <div className="font-medium text-slate-900">
                      {ln.itemName || `#${ln.itemId}`}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Dispatched: {ln.qtyDispatched}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Dispatch #{ln.id}
                    </div>
                  </div>

                  <div className="md:col-span-2">
                    <div className="text-xs text-slate-500">Price Each</div>
                    <div className="font-medium text-slate-900">
                      {KES(ln.priceEach)}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1">
                      Line Sales (computed):{' '}
                      <span className="font-semibold">{KES(sales)}</span>
                    </div>
                  </div>

                  <div className="md:col-span-2">
                    <label className="text-xs text-slate-500 mb-1 block">
                      Qty Returned
                    </label>
                    <input
                      type="number"
                      className="border border-slate-200 rounded-lg px-3 py-2 w-full text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/60"
                      min={0}
                      max={ln.qtyDispatched}
                      value={f.qtyReturned}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          [ln.id]: {
                            ...p[ln.id],
                            qtyReturned: Number(e.target.value),
                          },
                        }))
                      }
                      disabled={disabled}
                      onWheel={(e) => e.currentTarget.blur()}
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="text-xs text-slate-500 mb-1 block">
                      Loss Qty
                    </label>
                    <input
                      type="number"
                      className="border border-slate-200 rounded-lg px-3 py-2 w-full text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/60"
                      min={0}
                      max={ln.qtyDispatched}
                      value={f.lossQty}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          [ln.id]: {
                            ...p[ln.id],
                            lossQty: Number(e.target.value),
                          },
                        }))
                      }
                      disabled={disabled}
                      onWheel={(e) => e.currentTarget.blur()}
                    />
                  </div>

                  <div className="md:col-span-3">
                    <label className="text-xs text-slate-500 mb-1 block">
                      Cash Collected (KES)
                    </label>
                    <input
                      type="number"
                      inputMode="decimal"
                      className="border border-slate-200 rounded-lg px-3 py-2 w-full text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/60"
                      min={0}
                      value={f.cashCollected === 0 ? '' : f.cashCollected}
                      onChange={(e) => {
                        const v = e.target.value;
                        setForm((p) => ({
                          ...p,
                          [ln.id]: {
                            ...p[ln.id],
                            cashCollected: v === '' ? '' : Number(v),
                          },
                        }));
                      }}
                      placeholder="0"
                      disabled={disabled}
                      onWheel={(e) => e.currentTarget.blur()}
                    />

                  </div>

                  <div className="md:col-span-3">
                    <div className="text-xs text-slate-500 mb-1">
                      Cash Shortfall (KES)
                    </div>

                    <div
                      className={`border rounded-lg px-3 py-2 w-full text-sm ${
                        computeShortfall(ln, f) > 0
                          ? 'border-amber-400 bg-amber-50 text-amber-800 font-semibold'
                          : 'border-slate-200 bg-slate-50 text-slate-600'
                       }`}
                  >
                    {KES(computeShortfall(ln, f))}
                  </div>

                  <div className="text-[11px] text-slate-500 mt-1">
                    Auto-calculated: Expected Cash − Cash Collected
                  </div>
                </div>

                  <div className="md:col-span-5">
                    <label className="text-xs text-slate-500 mb-1 block">
                      Note
                    </label>
                    <input
                      className="border border-slate-200 rounded-lg px-3 py-2 w-full text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/60"
                      value={f.note}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          [ln.id]: {
                            ...p[ln.id],
                            note: e.target.value,
                          },
                        }))
                      }
                      disabled={disabled}
                      onWheel={(e) => e.currentTarget.blur()}
                      placeholder="Optional: e.g. breakage reason, remarks, route info…"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <div className="text-xs text-slate-500">Qty Sold</div>
                    <div className="font-medium text-slate-900">{sold}</div>
                  </div>

                  <div className="md:col-span-2">
                    <div className="text-xs text-slate-500">Expected Cash</div>
                    <div className="font-semibold text-slate-900">
                      {KES(expCash)}
                    </div>
                  </div>

                  <div className="md:col-span-3 grid grid-cols-2 gap-2 content-end">
                    <button
                      type="button"
                      className="rounded-lg px-4 py-2 bg-emerald-600 text-white text-xs sm:text-sm font-medium disabled:opacity-50 hover:bg-emerald-700"
                      onClick={() => void saveReturn(ln)}
                      disabled={!waiterId || disabled}
                    >
                      {disabled ? 'Returned' : 'Save Return'}
                    </button>
                    <button
                      type="button"
                      className="rounded-lg px-4 py-2 border border-amber-400 text-amber-800 bg-amber-50 hover:bg-amber-100 disabled:opacity-50 text-xs sm:text-sm"
                      onClick={() => confirmCashShortage(ln)}
                      disabled={computeShortfall(ln, f) <= 0}

                    >
                      Confirm Cash Shortage
                    </button>


                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}


