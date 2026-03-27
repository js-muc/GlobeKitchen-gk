// apps/web/src/components/admin/ShiftLinesPanel.tsx
'use client';
import React, { useCallback, useEffect, useState } from 'react';
import AdminCancelButton from './AdminCancelButton';

export default function ShiftLinesPanel({
  shiftId,
  token,
  onClosed,
  apiBase = process.env.NEXT_PUBLIC_CORE_API!,

}: {
  shiftId: number;
  token?: string | null;
  onClosed?: () => void;
  apiBase?: string;
}) {
  const [lines, setLines] = useState<any[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const fetchLines = useCallback(async () => {
    setErr(null);
    setLoading(true);
    try {
      const base = (apiBase || '').replace(/\/$/, '');
      const res = await fetch(
        `${base}/api/daily-sales/shifts/${shiftId}/lines?page=1&limit=500`,
        {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
        }
      );

      const json = await res.json();
      if (!res.ok) {
        setErr(String(json?.error ?? `status ${res.status}`));
        setLines([]);
      } else {
        setLines(Array.isArray(json?.lines) ? json.lines : json?.data?.lines ?? []);
      }
    } catch (e: any) {
      console.error('ShiftLinesPanel fetch error', e);
      setErr(String(e?.message ?? 'Failed to load lines'));
      setLines([]);
    } finally {
      setLoading(false);
    }
  }, [shiftId, apiBase, token]);


  useEffect(() => {
    if (!shiftId) return;
    void fetchLines();
  }, [shiftId, fetchLines]);

  function onLineCancelled(payload: any) {
    try {
      const updated = (lines ?? []).map((l) => (l.id === payload.line.id ? payload.line : l));
      setLines(updated);
    } catch {}
  }

  return (
    <div className="max-w-full">
      <div className="flex items-center justify-between mb-2">
        <div className="text-sm font-semibold text-slate-900">Lines for shift #{shiftId}</div>
        <div className="text-xs text-slate-500">{loading ? 'Loading…' : `${(lines ?? []).length} lines`}</div>
      </div>

      {err ? (
        <div className="rounded-lg border border-rose-100 bg-rose-50 px-3 py-2 text-sm text-rose-700">{err}</div>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-white">
          <table className="min-w-[720px] w-full text-sm">
            <thead className="bg-slate-50">
              <tr className="text-left text-[11px] uppercase tracking-wide text-slate-600">
                <th className="px-3 py-2">Line ID</th>
                <th className="px-3 py-2">Item</th>
                <th className="px-3 py-2">Qty</th>
                <th className="px-3 py-2">Unit</th>
                <th className="px-3 py-2">Price</th>
                <th className="px-3 py-2">Total</th>
                <th className="px-3 py-2">Note</th>
                <th className="px-3 py-2">When</th>
                <th className="px-3 py-2">Action</th>
              </tr>
            </thead>
            <tbody>
              {(lines ?? []).map((l: any) => (
                <tr key={l.id} className="border-t even:bg-slate-50/40">
                  <td className="px-3 py-2 text-slate-700">{l.id}</td>
                  <td className="px-3 py-2">{l.item?.name ?? String(l.itemId)}</td>
                  <td className="px-3 py-2 tabular-nums">{l.qty}</td>
                  <td className="px-3 py-2">{l.unit ?? ''}</td>
                  <td className="px-3 py-2 tabular-nums">{typeof l.unitPrice === 'number' ? l.unitPrice.toFixed(2) : l.unitPrice}</td>
                  <td className="px-3 py-2 tabular-nums">{typeof l.total === 'number' ? l.total.toFixed(2) : l.total}</td>
                  <td className="px-3 py-2 truncate max-w-[14rem]">{l.note ?? ''}</td>
                  <td className="px-3 py-2">{l.createdAt ? new Date(l.createdAt).toLocaleTimeString('en-KE', { timeZone: 'Africa/Nairobi' }) : ''}</td>
                  <td className="px-3 py-2">
                    <div className="flex gap-2">
                      <AdminCancelButton lineId={Number(l.id)} token={token ?? null} onSuccess={(payload) => onLineCancelled(payload)} small />
                    </div>
                  </td>
                </tr>
              ))}

              {(lines ?? []).length === 0 && !loading && (
                <tr>
                  <td colSpan={9} className="px-3 py-3 text-xs text-slate-500 text-center">No lines found for this shift.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-3 flex justify-end gap-2">
        <button onClick={() => void fetchLines()} className="rounded px-3 py-1.5 text-xs bg-white border border-slate-200 hover:bg-slate-50">Refresh</button>
        <button onClick={() => onClosed?.()} className="rounded px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 hover:bg-slate-100">Close</button>
      </div>
    </div>
  );
}
