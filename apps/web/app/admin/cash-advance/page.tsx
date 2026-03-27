'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import AdminNav from '@/src/components/AdminNav';

const RAW_BASE = process.env.NEXT_PUBLIC_CORE_API || 'http://localhost:4000/api';
const API_BASE = /\/api\/?$/.test(RAW_BASE)
  ? RAW_BASE.replace(/\/$/, '')
  : `${RAW_BASE.replace(/\/$/, '')}/api`;

interface Employee {
  id: number;
  name: string;
  role: string;
  type: string;
  active: boolean;
}

interface Advance {
  id: number;
  employeeId: number;
  amount: string;
  reason: string;
  note: string | null;
  date: string;
  createdAt: string;
}

export default function CashAdvancePage() {
  const [token, setToken] = useState<string | null>(null);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [advances, setAdvances] = useState<Advance[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Form state
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<number | null>(null);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    const t = localStorage.getItem('adminJWT');
    if (t) setToken(t);
  }, []);

  const headers = useMemo((): Record<string, string> => {
    return token ? { Authorization: `Bearer ${token}` } : {};
  }, [token]);

  const loadEmployees = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`${API_BASE}/employees`, { headers });
      if (!res.ok) throw new Error('Failed to load employees');
      const data = await res.json();
      setEmployees(data.filter((e: Employee) => e.active));
    } catch (e: any) {
      console.error('Failed to load employees:', e);
    }
  }, [token, headers]);

  const loadAdvances = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/salary-deductions?reason=ADVANCE&limit=100`, { headers });
      if (!res.ok) throw new Error('Failed to load advances');
      const data = await res.json();
      setAdvances(data.data || []);
    } catch (e: any) {
      setError(e?.message || 'Failed to load advances');
    } finally {
      setLoading(false);
    }
  }, [token, headers]);

  useEffect(() => {
    if (token) {
      loadEmployees();
      loadAdvances();
    }
  }, [token, loadEmployees, loadAdvances]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !selectedEmployeeId || !amount) return;

    const amountNum = parseFloat(amount);
    if (isNaN(amountNum) || amountNum <= 0) {
      setError('Please enter a valid amount greater than 0');
      return;
    }

    setSaving(true);
    setError(null);
    setSuccessMsg(null);

    try {
      const res = await fetch(`${API_BASE}/salary-deductions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          employeeId: selectedEmployeeId,
          amount: amountNum.toFixed(2),
          reason: 'ADVANCE',
          note: note.trim() || null,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to save advance');
      }

      setSuccessMsg('Cash advance saved successfully');
      setAmount('');
      setNote('');
      setSelectedEmployeeId(null);
      loadAdvances();
    } catch (e: any) {
      setError(e?.message || 'Failed to save advance');
    } finally {
      setSaving(false);
    }
  };

  const getEmployeeName = (employeeId: number) => {
    const emp = employees.find((e) => e.id === employeeId);
    return emp?.name || `Employee #${employeeId}`;
  };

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

      <div className="mx-auto max-w-4xl space-y-6 px-4 pb-6 pt-4 sm:px-6 sm:pt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Cash Advance
          </h1>
          <div className="text-xs text-slate-500 bg-slate-100 px-3 py-1.5 rounded-lg">
            Deducted from monthly payroll
          </div>
        </div>

        {/* Form */}
        <div className="rounded-2xl border border-slate-200 p-4 space-y-4 bg-white/80 shadow-sm">
          <div className="font-medium text-slate-900">Add Cash Advance</div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="flex flex-col gap-1 text-sm">
                <span className="text-xs text-slate-500">Employee</span>
                <select
                  value={selectedEmployeeId ?? ''}
                  onChange={(e) => setSelectedEmployeeId(e.target.value ? Number(e.target.value) : null)}
                  className="border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-emerald-500/60"
                  required
                >
                  <option value="">Select employee...</option>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name} ({emp.role})
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1 text-sm">
                <span className="text-xs text-slate-500">Amount (KSH)</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0.00"
                  className="border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-emerald-500/60"
                  required
                />
              </label>
            </div>

            <label className="flex flex-col gap-1 text-sm">
              <span className="text-xs text-slate-500">Note (optional)</span>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g., Advance for transport"
                className="border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-emerald-500/60"
              />
            </label>

            {error && (
              <div className="rounded-lg border border-rose-100 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                {error}
              </div>
            )}

            {successMsg && (
              <div className="rounded-lg border border-emerald-100 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
                {successMsg}
              </div>
            )}

            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={saving || !selectedEmployeeId || !amount}
                className="rounded-lg px-4 py-2 bg-emerald-600 text-white text-sm font-medium disabled:opacity-50 hover:bg-emerald-700"
              >
                {saving ? 'Saving...' : 'Save Advance'}
              </button>
            </div>
          </form>
        </div>

        {/* Recent Advances */}
        <div className="rounded-2xl border border-slate-200 overflow-hidden bg-white/80 shadow-sm">
          <div className="p-4 border-b border-slate-200 bg-slate-50">
            <div className="font-medium text-slate-900">Recent Advances</div>
          </div>

          {loading && (
            <div className="p-4 text-sm text-slate-500">Loading...</div>
          )}

          {!loading && advances.length === 0 && (
            <div className="p-4 text-sm text-slate-500 text-center">
              No cash advances recorded yet.
            </div>
          )}

          {!loading && advances.length > 0 && (
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead className="bg-slate-50">
                  <tr className="text-left text-[11px] uppercase tracking-wide text-slate-600">
                    <th className="px-4 py-2">Employee</th>
                    <th className="px-4 py-2 text-right">Amount (KSH)</th>
                    <th className="px-4 py-2">Note</th>
                    <th className="px-4 py-2">Date</th>
                  </tr>
                </thead>
                <tbody>
                  {advances.map((adv) => (
                    <tr key={adv.id} className="border-t even:bg-slate-50/40">
                      <td className="px-4 py-2 text-slate-700">
                        {getEmployeeName(adv.employeeId)}
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums font-medium">
                        {Number(adv.amount).toLocaleString('en-KE', {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}
                      </td>
                      <td className="px-4 py-2 text-slate-600">
                        {adv.note || '—'}
                      </td>
                      <td className="px-4 py-2 text-slate-500">
                        {new Date(adv.date).toLocaleDateString('en-KE', {
                          timeZone: 'Africa/Nairobi',
                        })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
