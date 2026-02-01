// apps/web/app/stock/movements/page.tsx
"use client";

import React, { useEffect, useState, Suspense } from "react";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import { listMovements } from "@/lib/stockApi";
import MovementsTable, { MovRow } from "@/components/MovementsTable";

type RawMovement = {
  id?: unknown;
  itemId?: unknown;
  item_id?: unknown;
  item?: {
    id?: unknown;
    name?: string | null;
    unit?: string | null;
  } | null;
  direction?: unknown;
  quantity?: unknown;
  qty?: unknown;
  unitCost?: unknown;
  unit_cost?: unknown;
  note?: unknown;
  createdAt?: unknown;
  created_at?: unknown;
};

type MovementsResponseShape =
  | RawMovement[]
  | {
      data?: RawMovement[] | unknown;
      rows?: RawMovement[] | unknown;
    };

function toNumber(value: unknown, fallback = 0): number {
  if (typeof value === "number") return value;
  if (typeof value === "string") {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  }
  return fallback;
}

function toStringOrNull(value: unknown): string | null {
  if (typeof value === "string" && value.trim() !== "") return value;
  return null;
}

function MovementsPageInner() {
  const search = useSearchParams();
  const router = useRouter();
  // usePathname() can be null on the server; normalise to a safe default string
  const pathname = usePathname() ?? "/stock/movements";

  const itemIdParam = search?.get("itemId") ?? "";
  const itemId = itemIdParam ? Number(itemIdParam) : NaN;

  const [rows, setRows] = useState<MovRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!Number.isFinite(itemId)) {
      setError("Missing or invalid itemId in query string.");
      setRows([]);
      return;
    }

    let cancelled = false;

    async function load() {
      setLoading(true);
      setError(null);

      try {
        const res = (await listMovements({
          itemId,
          page: 1,
          limit: 200,
        })) as MovementsResponseShape;

        let list: RawMovement[] = [];

        if (Array.isArray(res)) {
          list = res;
        } else if (res && typeof res === "object") {
          const fromData = (res as { data?: unknown }).data;
          const fromRows = (res as { rows?: unknown }).rows;

          if (Array.isArray(fromData)) {
            list = fromData as RawMovement[];
          } else if (Array.isArray(fromRows)) {
            list = fromRows as RawMovement[];
          }
        }

        if (cancelled) return;

        const mapped: MovRow[] = list.map((m) => {
          const createdAtRaw =
            typeof m.createdAt === "string"
              ? m.createdAt
              : typeof m.created_at === "string"
              ? m.created_at
              : new Date().toISOString();

          const directionRaw = m.direction;
          const direction: "IN" | "OUT" =
            directionRaw === "OUT" ? "OUT" : "IN";

          const itemIdResolved =
            m.itemId ?? m.item_id ?? (m.item?.id as unknown);

          return {
            id: toNumber(m.id),
            itemId: toNumber(itemIdResolved),
            direction,
            quantity: toNumber(m.quantity ?? m.qty),
            unitCost:
              typeof m.unitCost === "number"
                ? m.unitCost
                : typeof m.unit_cost === "number"
                ? m.unit_cost
                : null,
            note: toStringOrNull(m.note),
            createdAt: createdAtRaw,
            item: m.item
              ? {
                  name: m.item.name ?? "",
                  unit: m.item.unit ?? "",
                }
              : undefined,
          };
        });

        setRows(mapped);
      } catch (err) {
        if ((err as { name?: string } | null)?.name === "AbortError") {
          // aborted due to unmount or dependency change; ignore
          return;
        }

        console.error("Failed to load movements", err);
        const message =
          (err as { body?: { message?: string }; message?: string })?.body
            ?.message ??
          (err as { message?: string })?.message ??
          "Failed to load movements.";
        setError(String(message));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();

    return () => {
      cancelled = true;
    };
  }, [itemId]);

  // Refresh uses pathname + search params to rebuild URL correctly in App Router
  function handleRefresh() {
    const qs = search?.toString() ?? "";
    const href: string = qs ? `${pathname}?${qs}` : pathname;
    router.replace(href);
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Stock Movements
          </h1>
          <div className="mt-1 text-sm text-muted-foreground">
            Item ID:{" "}
            <span className="font-mono text-xs sm:text-sm">
              {itemIdParam || "—"}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => router.back()}
            className="inline-flex items-center justify-center rounded-full border border-border px-3 py-1.5 text-sm font-medium shadow-sm transition hover:bg-accent hover:text-accent-foreground"
          >
            ⬅ Back
          </button>
          <button
            type="button"
            onClick={handleRefresh}
            className="inline-flex items-center justify-center rounded-full bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground shadow-sm transition hover:bg-primary/90"
          >
            ⟳ Refresh
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card p-3 shadow-sm sm:p-4 lg:p-5">
        <MovementsTable
          rows={rows}
          loading={loading}
          error={error}
          onRefresh={handleRefresh}
          showHeader={false}
          emptyMessage="No movements for this item."
        />
      </div>
    </div>
  );
}

// Default export wrapped in Suspense to satisfy Next.js requirements
export default function MovementsPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
          <div className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
            Loading movements…
          </div>
        </div>
      }
    >
      <MovementsPageInner />
    </Suspense>
  );
}
