'use client';



// apps/web/app/admin/employees/page.tsx
// Admin Employees CRUD (protected)
// - Reads/stores JWT from localStorage (key: adminJWT)
// - List employees (GET /api/employees)
// - Create (POST /api/employees)
// - Update inline (PUT /api/employees/:id)
// - Delete (DELETE /api/employees/:id)
// Enums follow backend: role: WAITER | CHEF | CASHIER | MANAGER | KITCHEN
//                        type: INSIDE | FIELD | KITCHEN
// Table codes allowed by API validators: A6 | A7 | A8 | A9 (nullable)
// Notes: salaryMonthly kept optional for legacy; commission is the primary pay.

import React, {
  useCallback,
  useEffect,
  useMemo,
  useState,
  InputHTMLAttributes,
} from 'react';

import AdminNav from '@/src/components/AdminNav';


const RAW_BASE = process.env.NEXT_PUBLIC_CORE_API || 'http://localhost:4000/api';
const API_BASE = /\/api\/?$/.test(RAW_BASE)
  ? RAW_BASE.replace(/\/$/, '')
  : `${RAW_BASE.replace(/\/$/, '')}/api`;

type ApiHeaders = HeadersInit;

// ---- Domain types ----

const ROLES = ['WAITER', 'CHEF', 'CASHIER', 'MANAGER', 'KITCHEN'] as const;
const TYPES = ['INSIDE', 'FIELD', 'KITCHEN'] as const;
const TABLES = [null, 'A6', 'A7', 'A8', 'A9'] as const; // null -> none

type Role = (typeof ROLES)[number];
type TypeT = (typeof TYPES)[number];

type EmployeeRow = {
  id: number;
  name: string;
  role: Role;
  type: TypeT;
  tableCode: string | null;
  phone: string | null;
  active: boolean;
  createdAt: string;
  salaryMonthly?: string | null;
};

type EmployeeCreatePayload = {
  name: string;
  role: Role;
  type: TypeT;
  tableCode: string | null;
  phone: string | null;
  active: boolean;
};

type EmployeeUpdatePayload = Partial<EmployeeCreatePayload>;

// ---- API helper ----

function makeApi(token?: string) {
  const baseHeaders: ApiHeaders = token ? { Authorization: `Bearer ${token}` } : {};
  return {
    async get<T>(path: string): Promise<T> {
      const res = await fetch(`${API_BASE}${path}`, {
        headers: baseHeaders,
        cache: 'no-store',
      });
      if (!res.ok) throw new Error(await res.text());
      return (await res.json()) as T;
    },
    async post<T, B = unknown>(path: string, body?: B): Promise<T> {
      const res = await fetch(`${API_BASE}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...baseHeaders },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (!res.ok) throw new Error(await res.text());
      return (await res.json()) as T;
    },
    async put<T, B = unknown>(path: string, body?: B): Promise<T> {
      const res = await fetch(`${API_BASE}${path}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...baseHeaders },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (!res.ok) throw new Error(await res.text());
      return (await res.json()) as T;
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

// ---- Small UI helpers ----

function FormInput(
  props: InputHTMLAttributes<HTMLInputElement> & { label: string },
) {
  const { label, className, ...rest } = props;
  return (
    <label className="flex flex-col gap-1 text-sm w-full">
      <span className="text-xs text-zinc-500">{label}</span>
      <input
        {...rest}
        className={`border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-black/20 ${
          className ?? ''
        }`}
      />
    </label>
  );
}

function Select<T extends string | null>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: readonly T[];
}) {
  return (
    <label className="flex flex-col gap-1 text-sm w-full">
      <span className="text-xs text-zinc-500">{label}</span>
      <select
        value={(value ?? '') as string}
        onChange={(e) =>
          onChange((e.target.value === '' ? null : e.target.value) as T)
        }
        className="border rounded-lg px-3 py-2"
      >
        {options.map((opt, i) => (
          <option key={i} value={(opt ?? '') as string}>
            {opt ?? '— none —'}
          </option>
        ))}
      </select>
    </label>
  );
}

// ---- Page component ----

export default function EmployeesAdminPage() {
  const [token, setToken] = useState<string | null>(null);
  const api = useMemo(() => makeApi(token || undefined), [token]);

  useEffect(() => {
    const t = typeof window !== 'undefined' ? localStorage.getItem('adminJWT') : null;
    if (t) setToken(t);
  }, []);

  const [rows, setRows] = useState<EmployeeRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const [search, setSearch] = useState('');

  const [page, setPage] = useState(1);

  const [showInactive, setShowInactive] = useState(false);


  const PAGE_SIZE = 10;


  const [confirmDelete, setConfirmDelete] = useState<{
  id: number;
  name: string;
} | null>(null);

//Added this today
// ---- PIN modal state ----
const [pinEmployee, setPinEmployee] = useState<{
  id: number;
  name: string;
} | null>(null);

const [pinValue, setPinValue] = useState('');
const [busyPin, setBusyPin] = useState(false);
const [pinMsg, setPinMsg] = useState<string | null>(null);


  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();

    return rows.filter((r) => {
      if (!showInactive && !r.active) return false;

      if (!q) return true;

      return (
        r.name.toLowerCase().includes(q) ||
        r.role.toLowerCase().includes(q) ||
        r.type.toLowerCase().includes(q)
      );
    });
  }, [rows, search, showInactive]);


  const totalPages = Math.max(
   1,
   Math.ceil(filteredRows.length / PAGE_SIZE)
  );

  const pagedRows = useMemo(() => {
   const start = (page - 1) * PAGE_SIZE;
   const end = start + PAGE_SIZE;
   return filteredRows.slice(start, end);
  }, [filteredRows, page]);

  useEffect(() => {
    setPage(1);
  }, [search]);

  useEffect(() => {
    if (page > totalPages) {
      setPage(totalPages);
    }
  }, [page, totalPages]);


  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setErr(null);
    try {
      const list = await api.get<EmployeeRow[]>('/employees');
      setRows(list);
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : 'Failed to load';
      setErr(message);
    } finally {
      setLoading(false);
    }
  }, [api, token]);

  useEffect(() => {
    void load();
  }, [load]);

  // create form state
  const [cName, setCName] = useState('');
  const [cRole, setCRole] = useState<Role>('WAITER');
  const [cType, setCType] = useState<TypeT>('INSIDE');
  const [cTable, setCTable] = useState<string | null>(null);
  const [cPhone, setCPhone] = useState('');
  const [cActive, setCActive] = useState(true);
  const [busyCreate, setBusyCreate] = useState(false);
  const [createMsg, setCreateMsg] = useState<string | null>(null);

  async function createEmployee() {
    if (!token) return;
    setBusyCreate(true);
    setCreateMsg(null);
    try {
      const body: EmployeeCreatePayload = {
        name: cName.trim(),
        role: cRole,
        type: cType,
        tableCode: cTable,
        phone: cPhone.trim() || null,
        active: cActive,
      };
      if (!body.name) throw new Error('Name is required');
      const created = await api.post<EmployeeRow, EmployeeCreatePayload>(
        '/employees',
        body,
      );
      setRows((r) => [...r, created]);
      setCreateMsg('Employee created');
      setCName('');
      setCRole('WAITER');
      setCType('INSIDE');
      setCTable(null);
      setCPhone('');
      setCActive(true);
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : 'Create failed';
      setCreateMsg(message);
    } finally {
      setBusyCreate(false);
    }
  }

  // edit
  const [editingId, setEditingId] = useState<number | null>(null);
  const [edit, setEdit] = useState<Partial<EmployeeRow>>({});

  function startEdit(row: EmployeeRow) {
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
      const payload: EmployeeUpdatePayload = {
        name: edit.name,
        role: edit.role,
        type: edit.type,
        tableCode: edit.tableCode === '' ? null : edit.tableCode ?? null,
        phone: edit.phone ?? null,
        active: edit.active,
      };
      const updated = await api.put<EmployeeRow, EmployeeUpdatePayload>(
        `/employees/${editingId}`,
        payload,
      );
      setRows((r) => r.map((x) => (x.id === editingId ? updated : x)));
      cancelEdit();
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : 'Update failed';
      alert(message);
    }
  }

  

  async function deactivateEmployee(id: number) {
    if (!token) return;
    try {
      const updated = await api.put<EmployeeRow, { active: boolean }>(
        `/employees/${id}`,
        { active: false },
      );

      setRows((r) =>
        r.map((x) => (x.id === id ? updated : x)),
      );
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : 'Action failed';
      alert(message);
    }
  }

  async function reactivateEmployee(id: number) {
    if (!token) return;

    try {
      const updated = await api.put<EmployeeRow, { active: boolean }>(
        `/employees/${id}`,
        { active: true },
      );

      setRows((r) =>
       r.map((x) => (x.id === id ? updated : x)),
      );
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : 'Reactivate failed';
      alert(message);
    }
  }

  //added section today
  async function setEmployeePin() {
    if (!token || !pinEmployee) return;

    if (!/^\d{4}$/.test(pinValue)) {
      setPinMsg('PIN must be exactly 4 digits');
      return;
    }

    setBusyPin(true);
    setPinMsg(null);

    try {
      await api.post(`/employees/${pinEmployee.id}/pin`, {
        pin: pinValue,
      });

      setPinMsg('PIN set successfully');
      setPinValue('');

    // auto-close after success
    setTimeout(() => {
      setPinEmployee(null);
      setPinMsg(null);
    }, 800);
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : 'Failed to set PIN';
    setPinMsg(msg);
  } finally {
    setBusyPin(false);
  }
}

  if (!token) {
    return (
      <div className="min-h-screen p-6 grid place-items-center">
        <div className="text-sm text-zinc-600">
          Please log in at <a className="underline" href="/admin">/admin</a> first.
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
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Employees
        </h1>
        <div className="text-xs text-slate-500 bg-slate-100 px-3 py-1.5 rounded-lg break-all">
          Server: <span className="font-mono">{API_BASE}</span>
        </div>
      </div>

      {/* Create */}
      <div className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-white/80 shadow-sm">
        <div className="font-medium text-slate-900">Add Employee</div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          <FormInput
            label="Name"
            value={cName}
            onChange={(e) => setCName(e.target.value)}
          />

          <Select<Role>
            label="Role"
            value={cRole}
            onChange={(v) => setCRole(v as Role)}
            options={ROLES}
          />

          <Select<TypeT>
            label="Type"
            value={cType}
            onChange={(v) => setCType(v as TypeT)}
            options={TYPES}
          />

          <Select<string | null>
            label="Table Code"
            value={cTable}
            onChange={(v) => setCTable(v)}
            options={TABLES}
          />

          <FormInput
            label="Phone"
            value={cPhone}
            onChange={(e) => setCPhone(e.target.value)}
          />

          <label className="flex items-center gap-2 text-sm mt-2 sm:mt-6">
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
            onClick={createEmployee}
            disabled={busyCreate}
            className="rounded-lg px-4 py-2 bg-slate-900 text-white text-sm font-medium disabled:opacity-50 hover:bg-slate-800"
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
            <div className="font-medium text-slate-900">All Employees</div>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, role, or type…"
              className="border border-slate-300 rounded-lg px-3 py-1.5 text-xs sm:text-sm"
            />
            <label className="flex items-center gap-2 text-xs sm:text-sm text-slate-600">
              <input
                type="checkbox"
                checked={showInactive}
                onChange={(e) => setShowInactive(e.target.checked)}
              />
              Show inactive
            </label>


          </div>

          <button
            onClick={load}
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
                  <th className="p-3 text-left font-semibold text-slate-600">Role</th>
                  <th className="p-3 text-left font-semibold text-slate-600">Type</th>
                  <th className="p-3 text-left font-semibold text-slate-600">Table</th>
                  <th className="p-3 text-left font-semibold text-slate-600">Phone</th>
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
    <select
      value={edit.role ?? r.role}
      onChange={(e) =>
        setEdit({ ...edit, role: e.target.value as Role })
      }
      className="border rounded px-2 py-1 text-sm"
    >
      {ROLES.map((role) => (
        <option key={role} value={role}>
          {role}
        </option>
      ))}
    </select>
  ) : (
    r.role
  )}
</td>

<td className="p-3">
  {editingId === r.id ? (
    <select
      value={edit.type ?? r.type}
      onChange={(e) =>
        setEdit({ ...edit, type: e.target.value as TypeT })
      }
      className="border rounded px-2 py-1 text-sm"
    >
      {TYPES.map((t) => (
        <option key={t} value={t}>
          {t}
        </option>
      ))}
    </select>
  ) : (
    r.type
  )}
</td>

<td className="p-3">
  {editingId === r.id ? (
    <select
      value={(edit.tableCode ?? '') as string}
      onChange={(e) =>
        setEdit({
          ...edit,
          tableCode: e.target.value || null,
        })
      }
      className="border rounded px-2 py-1 text-sm"
    >
      {TABLES.map((t, i) => (
        <option key={i} value={t ?? ''}>
          {t ?? '— none —'}
        </option>
      ))}
    </select>
  ) : (
    r.tableCode ?? '—'
  )}
</td>

<td className="p-3">
  {editingId === r.id ? (
    <input
      value={edit.phone ?? ''}
      onChange={(e) =>
        setEdit({ ...edit, phone: e.target.value })
      }
      className="border rounded px-2 py-1 text-sm w-full"
    />
  ) : (
    r.phone ?? '—'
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

<td className="p-3">
  {editingId === r.id ? (
    <div className="flex gap-3">
      <button
        type="button"
        onClick={saveEdit}
        className="text-xs text-green-600 hover:underline"
      >
        Save
      </button>
      <button
        type="button"
        onClick={cancelEdit}
        className="text-xs text-slate-500 hover:underline"
      >
        Cancel
      </button>
    </div>
  ) : (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => startEdit(r)}
        className="text-xs font-medium text-blue-600 hover:underline"
      >
        Edit
      </button>

      <button
        type="button"
        onClick={() =>
          setPinEmployee({ id: r.id, name: r.name })
        }
        className="text-xs font-medium text-purple-600 hover:underline"
      >
        Set PIN
      </button>

      {r.active ? (
        <button
          type="button"
          onClick={() =>
            setConfirmDelete({ id: r.id, name: r.name })
          }
          className="text-xs font-medium text-amber-600 hover:underline"
        >
          Deactivate
        </button>
      ) : (
        <button
          type="button"
          onClick={() => reactivateEmployee(r.id)}
          className="text-xs font-medium text-emerald-600 hover:underline"
        >
          Reactivate
        </button>
      )}
    </div>
  )}
</td>

    </tr>
    ))}

    {filteredRows.length === 0 && (
      <tr>
        <td colSpan={8} className="p-4 text-center text-sm text-slate-500">
          No employees found.
        </td>
     </tr>
    )}
    </tbody>
    </table>

    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-4 py-3 border-t text-sm">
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
          onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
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
            Deactivate employee?
          </div>

          <div className="text-sm text-slate-600 mt-1">
            “{confirmDelete.name}” will be deactivated and hidden from active lists.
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
               deactivateEmployee(confirmDelete.id);
               setConfirmDelete(null);
             }}
             className="px-3 py-1.5 text-sm bg-amber-600 text-white rounded"
            >
             Deactivate
            </button>
          </div>
        </div>
      </div>
    )}
      {pinEmployee && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
         <div className="bg-white rounded-xl shadow-lg p-5 w-[90%] max-w-sm">
           <div className="font-semibold text-slate-900">
             Set PIN for {pinEmployee.name}
            </div>

            <div className="mt-3">
             <label className="block text-xs text-slate-500 mb-1">
             4-digit PIN
            </label>
            <input
              type="password"
              inputMode="numeric"
              pattern="\d*"
              maxLength={4}
              value={pinValue}
              onChange={(e) => setPinValue(e.target.value)}
              className="w-full border rounded-lg px-3 py-2 text-sm"
              placeholder="Enter 4 digits"
            />
          </div>

         {pinMsg && (
          <div className="mt-2 text-xs text-slate-600">
           {pinMsg}
          </div>
        )}

        <div className="flex justify-end gap-3 mt-4">
          <button
            type="button"
            onClick={() => {
             setPinEmployee(null);
             setPinValue('');
             setPinMsg(null);
            }}
            className="px-3 py-1.5 text-sm border rounded"
          >
           Cancel
          </button>

          <button
            type="button"
            disabled={busyPin}
            onClick={setEmployeePin}
            className="px-3 py-1.5 text-sm bg-purple-600 text-white rounded disabled:opacity-50"
          >
            {busyPin ? 'Saving…' : 'Save PIN'}
          </button>
        </div>
      </div>
    </div>
  )}
 </div>
);
}