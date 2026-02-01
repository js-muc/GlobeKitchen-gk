// apps/web/components/SaleLinesTable.tsx
"use client";

import React, { useState } from "react";
import { cancelSaleLine } from "@/lib/api.sales";
import clsx from "clsx";

type Line = {
  id: number;
  itemId: number;
  qty: string | number;
  unit: string | null;
  unitPrice: string | number;
  total: string | number;
  note?: string | null;
  createdAt?: string | null;
};

export default function SaleLinesTable({
  lines,
  shiftId,
  onRefresh,
}: {
  lines: Line[];
  shiftId: number;
  onRefresh?: () => Promise<void> | void;
}) {
  const [loadingId, setLoadingId] = useState<number | null>(null);

  const handleCancel = async (lineId: number) => {
    if (!confirm("Cancel this sale line? This will mark it CANCELLED and update shift totals.")) return;
    setLoadingId(lineId);
    try {
      await cancelSaleLine(lineId, "Customer rejected order");
      // optionally show small toast here (you can reuse your app's toast)
      // refresh parent list/summary
      if (onRefresh) await onRefresh();
    } catch (err: any) {
      console.error("cancelSaleLine error", err);
      alert(`Failed to cancel line: ${err?.detail ?? err?.message ?? err}`);
    } finally {
      setLoadingId(null);
    }
  };

  return (
    <div className="w-full overflow-x-auto">
      <table className="min-w-full bg-white rounded-lg shadow-sm">
        <thead>
          <tr className="text-left text-sm text-slate-600">
            <th className="p-3">ID</th>
            <th className="p-3">Item</th>
            <th className="p-3">Qty</th>
            <th className="p-3">Unit</th>
            <th className="p-3">Unit Price</th>
            <th className="p-3">Total</th>
            <th className="p-3">Note</th>
            <th className="p-3">Action</th>
          </tr>
        </thead>
        <tbody>
          {Array.isArray(lines) && lines.length ? (
            lines.map((l) => (
              <tr key={l.id} className="border-t">
                <td className="p-3 text-sm">{l.id}</td>
                <td className="p-3 text-sm">{String(l.itemId)}</td>
                <td className="p-3 text-sm">{String(l.qty)}</td>
                <td className="p-3 text-sm">{l.unit ?? "-"}</td>
                <td className="p-3 text-sm">KSh {String(l.unitPrice)}</td>
                <td className="p-3 text-sm">KSh {String(l.total)}</td>
                <td className="p-3 text-sm">{l.note ?? ""}</td>
                <td className="p-3 text-sm">
                  <button
                    onClick={() => handleCancel(l.id)}
                    disabled={loadingId === l.id}
                    className={clsx(
                      "px-3 py-1 rounded-md text-xs font-medium",
                      loadingId === l.id ? "opacity-60 cursor-wait" : "bg-red-600 text-white hover:bg-red-700"
                    )}
                  >
                    {loadingId === l.id ? "Cancelling..." : "Cancel"}
                  </button>
                </td>
              </tr>
            ))
          ) : (
            <tr>
              <td colSpan={8} className="p-4 text-center text-sm text-slate-500">
                No lines
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
