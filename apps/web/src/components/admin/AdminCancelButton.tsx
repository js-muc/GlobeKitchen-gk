// apps/web/src/components/admin/AdminCancelButton.tsx
'use client';
import React, { useState } from 'react';

export default function AdminCancelButton({
  lineId,
  token,
  apiBase = process.env.NEXT_PUBLIC_CORE_API || 'http://localhost:4000',
  reason = 'Customer rejected item',
  onSuccess,
  small = false,
}: {
  lineId: number;
  token?: string | null;
  apiBase?: string;
  reason?: string;
  onSuccess?: (payload: any) => void;
  small?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const btnBase = small ? 'px-2 py-1 text-xs rounded-md' : 'px-3 py-1.5 rounded-lg text-sm';

  async function handleCancel() {
    setErr(null);
    setBusy(true);
    try {
      const base = (apiBase || '').replace(/\/$/, '');
      const adminToken = token ?? (typeof window !== 'undefined' ? localStorage.getItem('adminJWT') : null);
      const res = await fetch(`${base}/api/daily-sales/lines/${lineId}/cancel`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
        },
        body: JSON.stringify({ reason }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        const message = payload?.error ?? `Server returned ${res.status}`;
        setErr(String(message));
        setBusy(false);
        return;
      }
      onSuccess?.(payload);
      setOpen(false);
    } catch (e: any) {
      setErr(String(e?.message ?? 'Cancel failed'));
      console.error('AdminCancelButton:', e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="inline-block">
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={busy}
        className={`inline-flex items-center gap-2 border border-rose-600 text-rose-600 hover:bg-rose-50 focus:outline-none focus:ring-2 focus:ring-rose-300 ${btnBase} ${busy ? 'opacity-60 cursor-not-allowed' : ''}`}
        title="Reject / cancel this sale line (admin)"
      >
        {busy ? <span className="animate-spin h-4 w-4">●</span> : <span className="font-medium">Reject</span>}
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40" onClick={() => !busy && setOpen(false)} />
          <div className="relative z-10 w-full max-w-sm rounded-2xl bg-white p-4 shadow-lg">
            <div className="flex items-start gap-3">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900">Reject this sale line?</div>
                <div className="text-xs text-slate-600 mt-1">This will mark the sale line as cancelled (soft-cancel). Server sets qty=0 and total=0 and appends a note.</div>
                {err && <div className="mt-2 text-xs text-rose-600">{err}</div>}
              </div>
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setOpen(false)} disabled={busy} className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700 text-sm hover:bg-slate-200 disabled:opacity-50">
                Close
              </button>

              <button type="button" onClick={handleCancel} disabled={busy} className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-sm hover:bg-rose-700 disabled:opacity-60">
                {busy ? 'Rejecting…' : 'Reject sale'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
