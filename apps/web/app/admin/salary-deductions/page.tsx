'use client';

import { useEffect, useMemo, useState } from 'react';
import { makeApi } from '@/src/lib/apiClient';
import AdminNav from '@/src/components/AdminNav';

interface Deduction {
  id: number;
  employeeId: number;
  date: string;
  amount: string;
  reason: string;
  note: string | null;
}

export default function SalaryDeductionsPage() {
  const [token, setToken] = useState<string | null>(null);
  const [data, setData] = useState<Deduction[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = localStorage.getItem('adminJWT');
    if (t) setToken(t);
  }, []);

  const api = useMemo(() => makeApi(token || undefined), [token]);

  useEffect(() => {
    if (!token) return;

    async function load() {
      setLoading(true);
      setError(null);
      try {
        const res = await api.get<{ data: Deduction[] }>('/salary-deductions');
        setData(res.data);
      } catch (e: any) {
        setError(e?.message || 'Failed to load deductions');
      } finally {
        setLoading(false);
      }
    }

    load();
  }, [api, token]);

  if (!token) {
    return <div className="p-6">Please log in.</div>;
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <AdminNav />

      <div className="mx-auto max-w-6xl p-6 space-y-4">
        <h1 className="text-2xl font-bold">Salary Deductions</h1>

        {loading && <div>Loading…</div>}
        {error && <div className="text-red-600">{error}</div>}

        {!loading && !error && (
          <table className="min-w-full text-sm border">
            <thead className="bg-slate-100">
              <tr>
                <th className="p-2 text-left">Employee</th>
                <th className="p-2 text-right">Amount</th>
                <th className="p-2 text-left">Reason</th>
                <th className="p-2 text-left">Note</th>
                <th className="p-2 text-left">Date</th>
              </tr>
            </thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.id} className="border-t">
                  <td className="p-2">#{d.employeeId}</td>
                  <td className="p-2 text-right">{Number(d.amount).toLocaleString()}</td>
                  <td className="p-2">{d.reason}</td>
                  <td className="p-2">{d.note ?? '—'}</td>
                  <td className="p-2">
                    {new Date(d.date).toLocaleDateString()}
                  </td>
                </tr>
              ))}
              {data.length === 0 && (
                <tr>
                  <td colSpan={5} className="p-4 text-center text-slate-500">
                    No deductions found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
