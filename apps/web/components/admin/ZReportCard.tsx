'use client';

import React from "react";

const formatKES = (v: number) =>
  new Intl.NumberFormat('en-KE', {
    style: 'currency',
    currency: 'KES',
    maximumFractionDigits: 0,
  }).format(v);

export default function ZReportCard({
  inside,
  field,
  total,
}: {
  inside: number;
  field: number;
  total: number;
}) {
  return (
    <div className="rounded-2xl border border-emerald-200 bg-emerald-50 shadow-sm p-4 sm:p-5">

      <div className="flex items-center justify-between mb-4">
        <h2 className="text-sm font-semibold text-emerald-700">
          Hotel Z-Report (Today)
        </h2>
        <span className="text-xs text-emerald-600">
          Cash Summary
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">

        <div className="rounded-lg border border-slate-200 bg-white p-3">
          <div className="text-xs text-slate-500">
            Inside Waiters Sales
          </div>
          <div className="text-xl font-bold text-slate-900 mt-1">
            {formatKES(inside)}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-3">
          <div className="text-xs text-slate-500">
            Field Waiters Cash
          </div>
          <div className="text-xl font-bold text-slate-900 mt-1">
            {formatKES(field)}
          </div>
        </div>

        <div className="rounded-lg border border-emerald-300 bg-emerald-100 p-3">
          <div className="text-xs text-emerald-700">
            Total Hotel Cash
          </div>
          <div className="text-2xl font-bold text-emerald-800 mt-1">
            {formatKES(total)}
          </div>
        </div>

      </div>

    </div>
  );
}