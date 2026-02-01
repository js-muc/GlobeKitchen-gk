"use client";

import React, { useMemo, useState } from "react";
import { useDailySales } from "@/hooks/useDailySales";

type DailySaleRow = {
  id: number | string;
  createdAt: string;
  itemId: number | string;
  qty: number;
  unitPrice: number;
  total: number;
  note?: string | null;
};

export default function DailySalesView() {
  const [date, setDate] = useState<string>(
    new Date().toISOString().slice(0, 10),
  );

  const { data, isLoading, error, refetch } = useDailySales({
    date,
    limit: 20,
    page: 1,
  });

  // ✅ Memoize rows so its reference is stable
  const rows: DailySaleRow[] = useMemo(
    () => ((data?.data ?? []) as DailySaleRow[]),
    [data],
  );

  const total = useMemo(
    () =>
      rows.reduce<number>(
        (sum, row) => sum + (typeof row.total === "number" ? row.total : 0),
        0,
      ),
    [rows],
  );

  const hasData = rows.length > 0;

  return (
    <section className="w-full px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-4xl space-y-4">
        {/* Header / Filters */}
        <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold sm:text-xl">
              Daily Sales Overview
            </h2>
            <p className="text-sm text-muted-foreground">
              Quick view of all sales lines for a specific day.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-sm">
              <span className="text-muted-foreground">Date</span>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="h-9 rounded-md border bg-background px-2 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </label>
            <button
              type="button"
              onClick={() => refetch()}
              className="inline-flex h-9 items-center rounded-md border px-3 text-sm font-medium shadow-sm hover:bg-muted focus:outline-none focus:ring-2 focus:ring-primary"
            >
              Refresh
            </button>
          </div>
        </header>

        {/* Status badges */}
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <div className="rounded-md border bg-card px-3 py-2 shadow-sm">
            <div className="text-xs uppercase tracking-wide text-muted-foreground">
              Total Amount
            </div>
            <div className="text-base font-semibold">{total.toFixed(2)}</div>
          </div>

          <div className="rounded-md border bg-card px-3 py-2 text-xs text-muted-foreground shadow-sm">
            {isLoading && "Loading sales…"}
            {!isLoading && !error && !hasData && "No sales for this day."}
            {error && "Failed to load daily sales."}
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto rounded-lg border bg-card shadow-sm">
          <table className="min-w-full table-auto text-sm">
            <thead className="bg-muted/60">
              <tr className="text-left">
                <th className="px-3 py-2 font-medium">Time</th>
                <th className="px-3 py-2 font-medium">Item</th>
                <th className="px-3 py-2 text-right font-medium">Qty</th>
                <th className="px-3 py-2 text-right font-medium">
                  Unit Price
                </th>
                <th className="px-3 py-2 text-right font-medium">Total</th>
                <th className="px-3 py-2 font-medium">Note</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-3 py-6 text-center text-sm text-muted-foreground"
                  >
                    Loading…
                  </td>
                </tr>
              ) : error ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-3 py-6 text-center text-sm text-red-600"
                  >
                    Failed to load daily sales
                  </td>
                </tr>
              ) : !hasData ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-3 py-6 text-center text-sm text-muted-foreground"
                  >
                    No sales lines found for this date.
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.id} className="border-t">
                    <td className="px-3 py-2 align-middle">
                      {new Date(r.createdAt).toLocaleTimeString()}
                    </td>
                    <td className="px-3 py-2 align-middle">#{r.itemId}</td>
                    <td className="px-3 py-2 text-right align-middle">
                      {r.qty}
                    </td>
                    <td className="px-3 py-2 text-right align-middle">
                      {r.unitPrice.toFixed(2)}
                    </td>
                    <td className="px-3 py-2 text-right align-middle font-medium">
                      {r.total.toFixed(2)}
                    </td>
                    <td className="px-3 py-2 align-middle">
                      {r.note ?? ""}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            <tfoot>
              <tr className="border-t bg-muted/60">
                <td className="px-3 py-2" colSpan={4}>
                  <span className="text-sm font-medium">Total</span>
                </td>
                <td className="px-3 py-2 text-right text-sm font-semibold">
                  {total.toFixed(2)}
                </td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </section>
  );
}
