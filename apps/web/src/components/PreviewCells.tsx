// apps/web/src/components/PreviewCells.tsx
"use client";

import React, { useEffect, useState } from "react";
import type { ApiClient } from "@/src/lib/apiClient";

// Light preview types used throughout the UI
export type InsidePreview = {
  shiftId: number | null;
  dailySales: number;
  commission: number;
  nextTarget: null | { target: number; earns: number };
};

export type FieldPreview = {
  dateISO: string;
  waiterId: number;
  cashCollected: number;
  commission: number;
  nextTarget: null | { target: number; earns: number };
};

function money(n: number | string | null | undefined): string {
  const v = Number(n ?? 0);
  return v.toLocaleString(undefined, {
    style: "currency",
    currency: "KES",
    maximumFractionDigits: 2,
  });
}

function getErrorMessage(error: unknown, fallback: string): string {
  if (error && typeof error === "object" && "message" in error) {
    const msg = (error as { message?: unknown }).message;
    if (typeof msg === "string") return msg;
  }
  return fallback;
}

/**
 * InsideCell — small, fast preview used in the Admin Dashboard rows
 */
export function InsideCell({
  dateISO,
  id,
  api,
  tick,
}: {
  dateISO?: string;
  id: number;
  api: ApiClient;
  tick: number;
}) {
  const [data, setData] = useState<InsidePreview | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let cancel = false;

    (async () => {
      try {
        const url = `/commission/inside/today/${id}${dateISO ? "?dateISO=" + dateISO : ""}`;
        const r = await api.get<InsidePreview>(url);
        if (!cancel) {
          setData(r);
          setErr(null);
        }
      } catch (e: unknown) {
        if (!cancel) setErr(getErrorMessage(e, "Failed"));
      }
    })();

    return () => {
      cancel = true;
    };
  }, [id, api, tick, dateISO]);

  if (err) {
    return <span className="text-[10px] font-medium text-rose-600">•</span>;
  }
  if (!data) {
    return <span className="text-[10px] text-zinc-400">…</span>;
  }

  const hint = data.nextTarget
    ? `Next: ${money(data.nextTarget.target)} → earn ${money(data.nextTarget.earns)}`
    : "—";

  return (
    <div className="text-xs sm:text-sm leading-tight">
      <div className="font-semibold text-emerald-700">{money(data.commission)}</div>
      <div className="mt-0.5 text-[11px] text-zinc-500">
        Sales: <span className="font-medium">{money(data.dailySales)}</span>{" "}
        <span className="hidden sm:inline">•</span>{" "}
        <span className="block sm:inline">{hint}</span>
      </div>
    </div>
  );
}

/**
 * FieldCell — small preview for field cash
 */
export function FieldCell({
  dateISO,
  id,
  api,
  tick,
}: {
  dateISO?: string;
  id: number;
  api: ApiClient;
  tick: number;
}) {
  const [data, setData] = useState<FieldPreview | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let cancel = false;

    (async () => {
      try {
        const url = `/commission/field/today/${id}${dateISO ? "?dateISO=" + dateISO : ""}`;
        const r = await api.get<FieldPreview>(url);
        if (!cancel) {
          setData(r);
          setErr(null);
        }
      } catch (e: unknown) {
        if (!cancel) setErr(getErrorMessage(e, "Failed"));
      }
    })();

    return () => {
      cancel = true;
    };
  }, [id, api, tick, dateISO]);

  if (err) {
    return <span className="text-[10px] font-medium text-rose-600">•</span>;
  }
  if (!data) {
    return <span className="text-[10px] text-zinc-400">…</span>;
  }

  const hint = data.nextTarget
    ? `Next: ${money(data.nextTarget.target)} → earn ${money(data.nextTarget.earns)}`
    : "—";

  return (
    <div className="text-xs sm:text-sm leading-tight">
      <div className="font-semibold text-emerald-700">{money(data.commission)}</div>
      <div className="mt-0.5 text-[11px] text-zinc-500">
        Cash: <span className="font-medium">{money(data.cashCollected)}</span>{" "}
        <span className="hidden sm:inline">•</span>{" "}
        <span className="block sm:inline">{hint}</span>
      </div>
    </div>
  );
}
