'use client';

// apps/web/app/admin/menu/page.tsx
// Admin Menu Items CRUD (protected)
// - GET /api/items
// - POST /api/items { name, category, unit, priceSell, costUnit?, active? }
// - PUT  /api/items/:id
// - DELETE /api/items/:id
// Mirrors API field names exactly (priceSell is required by backend).

import React, {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';

import AdminNav from '@/src/components/AdminNav';


const RAW_BASE =
  process.env.NEXT_PUBLIC_CORE_API || 'http://localhost:4000/api';
const API_BASE = /\/api\/?$/.test(RAW_BASE)
  ? RAW_BASE.replace(/\/$/, '')
  : `${RAW_BASE.replace(/\/$/, '')}/api`;

function makeApi(token?: string) {
  const baseHeaders: HeadersInit = token
    ? { Authorization: `Bearer ${token}` }
    : {};
  return {
    async get<T>(path: string): Promise<T> {
      const res = await fetch(`${API_BASE}${path}`, {
        headers: baseHeaders,
        cache: 'no-store',
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    async post<T>(path: string, body?: unknown): Promise<T> {
      const res = await fetch(`${API_BASE}${path}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...baseHeaders,
        },
        body: body != null ? JSON.stringify(body) : undefined,
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    async put<T>(path: string, body?: unknown): Promise<T> {
      const res = await fetch(`${API_BASE}${path}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...baseHeaders,
        },
        body: body != null ? JSON.stringify(body) : undefined,
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    async del(path: string): Promise<void> {
      const res = await fetch(`${API_BASE}${path}`, {
        method: 'DELETE',
        headers: baseHeaders,
      });
      if (!res.ok) throw new Error(await res.text());
    },
  };
}

// Light types aligned to API response
interface ItemRow {
  id: number;
  name: string;
  category: string; // e.g. "Hot Beverages", "Food", "snacks", "Materials", etc.
  unit: string; // display unit (e.g. "1 Cup", "plate", "kg")
  priceSell: number; // required by API
  costUnit?: number | null;
  active: boolean;
  createdAt: string;
}

type ItemCreateBody = {
  name: string;
  category: string;
  unit: string;
  priceSell: number;
  active: boolean;
  costUnit?: number;
};

type ItemUpdateBody = {
  name?: string;
  category?: string;
  unit?: string;
  priceSell?: number;
  active?: boolean;
  costUnit?: number;
};

function FormInput(
  props: React.InputHTMLAttributes<HTMLInputElement> & { label: string },
) {
  const { label, className, ...rest } = props;
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="text-xs text-slate-500">{label}</span>
      <input
        {...rest}
        className={`border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/60 ${className || ''}`}
      />
    </label>
  );
}

export default function MenuAdminPage() {
  // auth
  const [token, setToken] = useState<string | null>(null);
  const api = useMemo(() => makeApi(token || undefined), [token]);

  

  useEffect(() => {
    const t =
      typeof window !== 'undefined'
        ? localStorage.getItem('adminJWT')
        : null;
    if (t) setToken(t);
  }, []);

  // data
  const [rows, setRows] = useState<ItemRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const [search, setSearch] = useState('');

  const PAGE_SIZE = 10;
  const [page, setPage] = useState(1);
  
  const categories = useMemo(() => {
  const set = new Set<string>();
  rows.forEach((r) => {
    if (r.category && r.category.trim()) {
      set.add(r.category.trim());
    }
  });
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}, [rows]);

const filteredRows = useMemo(() => {
  const q = search.trim().toLowerCase();
  if (!q) return rows;

  return rows.filter(
    (r) =>
      r.name.toLowerCase().includes(q) ||
      r.category.toLowerCase().includes(q),
  );
}, [rows, search]);


  useEffect(() => {
   setPage(1);
  }, [search]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredRows.length / PAGE_SIZE),
  );

  const pagedRows = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filteredRows.slice(start, start + PAGE_SIZE);
  }, [filteredRows, page]);




  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setErr(null);
    try {
      const list = await api.get<ItemRow[]>('/items');
      setRows(list);
    } catch (e: unknown) {
      const message =
        e instanceof Error ? e.message : 'Failed to load';
      setErr(message);
    } finally {
      setLoading(false);
    }
  }, [api, token]);

  useEffect(() => {
    void load();
  }, [load]);

  // create form
  const [cName, setCName] = useState('');
  const [cCategory, setCCategory] = useState('Hot Beverages');
  const [cUnit, setCUnit] = useState('1 Cup');
  const [cPriceSell, setCPriceSell] = useState<string>('0');
  const [cCostUnit, setCCostUnit] = useState<string>('');
  const [cActive, setCActive] = useState(true);
  const [busyCreate, setBusyCreate] = useState(false);
  const [createMsg, setCreateMsg] = useState<string | null>(null);

  function numOrNull(s: string): number | null {
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }

  async function createItem() {
    if (!token) return;
    setBusyCreate(true);
    setCreateMsg(null);
    try {
      if (!cName.trim()) throw new Error('Name is required');
      const price = Number(cPriceSell);
      if (!Number.isFinite(price) || price < 0) {
        throw new Error('priceSell must be a non-negative number');
      }

      const body: ItemCreateBody = {
        name: cName.trim(),
        category: cCategory.trim(),
        unit: cUnit.trim(),
        priceSell: price,
        active: cActive,
      };

      const cu = numOrNull(cCostUnit);
      if (cu !== null) body.costUnit = cu;

      const created = await api.post<ItemRow>('/items', body);
      setRows((r) => [...r, created]);
      setCreateMsg('Item created');
      setCName('');
      setCCategory('Hot Beverages');
      setCUnit('1 Cup');
      setCPriceSell('0');
      setCCostUnit('');
      setCActive(true);
    } catch (e: unknown) {
      const message =
        e instanceof Error ? e.message : 'Create failed';
      setCreateMsg(message);
    } finally {
      setBusyCreate(false);
    }
  }

  // edit
  const [editingId, setEditingId] = useState<number | null>(null);
  const [edit, setEdit] = useState<Partial<ItemRow>>({});

  const [confirmDelete, setConfirmDelete] = useState<{
    id: number;
    name: string;
  } | null>(null);


  function startEdit(row: ItemRow) {
    setEditingId(row.id);
    setEdit({ ...row });
  }

  function cancelEdit() {
    setEditingId(null);
    setEdit({});
  }

  async function saveEdit() {
    if (!token || editingId == null) return;
    try {
      const payload: ItemUpdateBody = {
        name: edit.name?.trim(),
        category: edit.category?.trim(),
        unit: edit.unit?.trim(),
        priceSell:
          edit.priceSell !== undefined
            ? Number(edit.priceSell)
            : undefined,
        active:
          typeof edit.active === 'boolean' ? edit.active : undefined,
      };

      if (
        payload.priceSell === undefined ||
        !Number.isFinite(payload.priceSell)
      ) {
        throw new Error('priceSell must be a number');
      }

      if (edit.costUnit !== undefined) {
        const cu = Number(edit.costUnit);
        if (Number.isFinite(cu)) {
          payload.costUnit = cu;
        }
      }

      const updated = await api.put<ItemRow>(
        `/items/${editingId}`,
        payload,
      );
      setRows((r) =>
        r.map((x) => (x.id === editingId ? updated : x)),
      );
      cancelEdit();
    } catch (e: unknown) {
      const message =
        e instanceof Error ? e.message : 'Update failed';
      alert(message);
    }
  }

  async function removeConfirmed(id: number) {
    if (!token) return;
    try {
      await api.del(`/items/${id}`);
      setRows((r) => r.filter((x) => x.id !== id));
    } catch (e: unknown) {
      const message =
        e instanceof Error ? e.message : 'Delete failed';
      alert(message);
    }
  }


  if (!token) {
    return (
      <div className="min-h-screen bg-slate-50 p-6 grid place-items-center">
        <div className="text-sm text-slate-600">
          Please log in at{' '}
          <a className="underline font-medium" href="/admin">
            /admin
          </a>{' '}
          first.
        </div>
      </div>
    );
  }

  return (
  <div className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-slate-100">
    <AdminNav />

    <div className="mx-auto max-w-7xl space-y-6 px-4 pb-6 pt-4 sm:px-6 sm:pt-6">

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Menu Items
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Manage all items used in POS, field dispatch, and stock reports.
          </p>
        </div>
        <div className="text-xs text-slate-500 bg-slate-100 px-3 py-1.5 rounded-lg">
          Server: <span className="font-mono">{API_BASE}</span>
        </div>
      </div>

      {/* Create */}
      <div className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-white/80 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-medium text-slate-900">Add Item</div>
          <div className="text-xs text-slate-500">
            <span className="font-semibold">priceSell</span> is required by the backend.
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-3">
          <FormInput
            label="Name"
            value={cName}
            onChange={(e) => setCName(e.target.value)}
            placeholder="e.g. Cappuccino"
          />
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-xs text-slate-500">Category</span>
            <input
              list="category-list"
              value={cCategory}
              onChange={(e) => setCCategory(e.target.value)}
              placeholder="e.g. Hot Beverages"
              className="border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/60"
            />
            <datalist id="category-list">
              {categories.map((c) => (
                <option key={c} value={c} />
             ))}
          </datalist>
       </label>

          <FormInput
            label="Unit"
            value={cUnit}
            onChange={(e) => setCUnit(e.target.value)}
            placeholder="1 Cup / Plate / Kg"
          />
          <FormInput
            label="Sell Price (priceSell)"
            type="number"
            value={cPriceSell}
            onChange={(e) => setCPriceSell(e.target.value)}
          />
          <FormInput
            label="Cost (optional)"
            type="number"
            value={cCostUnit}
            onChange={(e) => setCCostUnit(e.target.value)}
          />
          <label className="flex items-center gap-2 text-sm mt-2 md:mt-6">
            <input
              type="checkbox"
              checked={cActive}
              onChange={(e) => setCActive(e.target.checked)}
            />
            <span className="text-slate-700">Active</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={createItem}
            disabled={busyCreate}
            className="rounded-lg px-4 py-2 bg-emerald-600 text-white text-sm font-medium disabled:opacity-50 hover:bg-emerald-700"
          >
            {busyCreate ? 'Saving…' : 'Create'}
          </button>
          {createMsg && (
            <div className="text-sm text-slate-600">{createMsg}</div>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="rounded-2xl border border-slate-200 overflow-hidden bg-white/80 shadow-sm">
        <div className="p-4 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-3">
           <div className="font-medium text-slate-900">All Items</div>
            <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name or category…"
            className="border border-slate-300 rounded-lg px-3 py-1.5 text-xs sm:text-sm"
           />
          </div>

          <button
            onClick={() => void load()}
            className="border border-slate-300 rounded-lg px-3 py-1.5 text-xs sm:text-sm hover:bg-slate-100"
          >
            Refresh
          </button>
        </div>

        {loading ? (
          <div className="p-6 text-sm text-slate-500">Loading…</div>
        ) : err ? (
          <div className="p-6 text-sm text-red-600">{err}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="p-3 text-left font-semibold text-slate-600">ID</th>
                  <th className="p-3 text-left font-semibold text-slate-600">Name</th>
                  <th className="p-3 text-left font-semibold text-slate-600">Category</th>
                  <th className="p-3 text-left font-semibold text-slate-600">Unit</th>
                  <th className="p-3 text-left font-semibold text-slate-600">Sell Price</th>
                  <th className="p-3 text-left font-semibold text-slate-600">Cost</th>
                  <th className="p-3 text-left font-semibold text-slate-600">Active</th>
                  <th className="p-3 text-left font-semibold text-slate-600">Actions</th>
                </tr>
              </thead>
              <tbody>
                {pagedRows.map((r) => (
                  <tr key={r.id} className="odd:bg-white even:bg-slate-50/70">
                    <td className="p-3">{r.id}</td>

                    <td className="p-3">
                      {editingId === r.id ? (
                        <input
                          value={edit.name ?? ''}
                          onChange={(e) => setEdit({ ...edit, name: e.target.value })}
                          className="border rounded px-2 py-1 text-sm w-full"
                        />
                      ) : (
                        r.name
                      )}
                    </td>

                    <td className="p-3">
                      {editingId === r.id ? (
                        <input
                          value={edit.category ?? ''}
                          onChange={(e) =>
                            setEdit({ ...edit, category: e.target.value })
                          }
                          className="border rounded px-2 py-1 text-sm w-full"
                        />
                      ) : (
                        r.category
                      )}
                    </td>

                    <td className="p-3">
                      {editingId === r.id ? (
                        <input
                          value={edit.unit ?? ''}
                          onChange={(e) =>
                            setEdit({ ...edit, unit: e.target.value })
                          }
                          className="border rounded px-2 py-1 text-sm w-full"
                        />
                      ) : (
                        r.unit
                      )}
                    </td>

                    <td className="p-3">
                      {editingId === r.id ? (
                        <input
                          type="number"
                          value={edit.priceSell ?? 0}
                          onChange={(e) =>
                            setEdit({ ...edit, priceSell: Number(e.target.value) })
                          }
                          className="border rounded px-2 py-1 text-sm w-full"
                       />
                     ) : (
                       r.priceSell
                      )}
                    </td>

                    <td className="p-3">
                      {editingId === r.id ? (
                        <input
                          type="number"
                          value={edit.costUnit ?? ''}
                          onChange={(e) =>
                            setEdit({
                              ...edit,
                              costUnit:
                               e.target.value === ''
                                 ? undefined
                                 : Number(e.target.value),
                            })
                          }
                          className="border rounded px-2 py-1 text-sm w-full"
                       />
                      ) : (
                       r.costUnit ?? '—'
                      )}
                     </td>

                     <td className="p-3">
                       {editingId === r.id ? (
                          <input
                            type="checkbox"
                            checked={!!edit.active}
                            onChange={(e) =>
                              setEdit({ ...edit, active: e.target.checked })
                            }
                          />
                        ) : r.active ? (
                          'Yes'
                        ) : (
                          'No'
                          )}
                        </td>

                        <td className="p-3 flex gap-3">
                          {editingId === r.id ? (
                            <>
                             <button
                               onClick={saveEdit}
                               className="text-xs text-emerald-600 hover:underline"
                              >
                                Save
                              </button>
                              <button
                                onClick={cancelEdit}
                                className="text-xs text-slate-500 hover:underline"
                              >
                               Cancel
                              </button>
                            </>
                           ) : (
                            <>
                              <button
                                onClick={() => startEdit(r)}
                                className="text-xs text-blue-600 hover:underline"
                              >
                                Edit
                              </button>
                              <button
                                onClick={() =>
                                 setConfirmDelete({ id: r.id, name: r.name })
                                }
                                className="text-xs text-red-600 hover:underline"
                              >
                               Delete
                              </button>

                             </>
                            )}
                          </td>
                        </tr>
                ))}
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={8} className="p-4 text-center text-sm text-slate-500">
                      No items found. Add your first item above.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            <div className="flex items-center justify-between px-4 py-3 border-t text-sm">
              <div className="text-slate-500">
               Page {page} of {totalPages}
              </div>

              <div className="flex gap-2">
                <button
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1 border rounded disabled:opacity-50"
                >
                 Prev
                </button>

                <button
                  disabled={page >= totalPages}
                  onClick={() =>
                    setPage((p) => Math.min(totalPages, p + 1))
                  }
                  className="px-3 py-1 border rounded disabled:opacity-50"
                >
                 Next
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

    </div>
      {confirmDelete && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50">
         <div className="bg-white rounded-xl shadow-lg p-5 w-[90%] max-w-sm">
          <div className="font-semibold text-slate-900">
           Delete item?
          </div>

          <div className="text-sm text-slate-600 mt-1">
            “{confirmDelete.name}” will be permanently deleted.
          </div>

          <div className="flex justify-end gap-3 mt-4">
            <button
              onClick={() => setConfirmDelete(null)}
              className="px-3 py-1.5 text-sm border rounded"
            >
             Cancel
            </button>

            <button
              onClick={() => {
               removeConfirmed(confirmDelete.id);
               setConfirmDelete(null);
              }}
              className="px-3 py-1.5 text-sm bg-red-600 text-white rounded"
            >
             Delete
            </button>
          </div>
        </div>
      </div>
    )}
  </div>
);
}