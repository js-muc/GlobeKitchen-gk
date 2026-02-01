// File: apps/web/components/menu/MenuTable.tsx
// --------------------------------
import React from "react";
import type { MenuItem, MenuListMeta } from "@/lib/types/menu";
import { TableWrap, Th, Td } from "@/components/ui/Table";

type Props = {
  loading: boolean;
  fetching: boolean; // reserved for subtle future loading states
  items: MenuItem[];
  meta?: MenuListMeta;
  page: number;
  onPageChange: (p: number) => void;
  onEdit: (item: MenuItem) => React.ReactNode;
  onDelete: (item: MenuItem) => React.ReactNode;
};

export function MenuTable({
  loading,
  fetching: _fetching, // reserved but unused
  items,
  meta,
  page,
  onPageChange: _onPageChange, // handled in parent; kept for compatibility
  onEdit,
  onDelete,
}: Props) {
  const cols = 6;

  const pageLabel = meta?.page ?? page;
  const pagesLabel = meta?.pages;
  const totalLabel = meta?.total;

  return (
    <TableWrap>
      {/* Keep table *inside* TableWrap to avoid thead/tbody under a div (hydration fix) */}
      <table className="w-full min-w-[720px] border-separate border-spacing-0 text-sm">
        <caption className="sr-only">
          Menu items
          {pageLabel ? `, page ${pageLabel}` : ""}{" "}
          {pagesLabel ? `of ${pagesLabel}` : ""}{" "}
          {typeof totalLabel === "number" ? `(${totalLabel} total)` : ""}
        </caption>

        <thead className="sticky top-0 z-10 bg-muted/60 backdrop-blur">
          <tr>
            <Th className="first:rounded-tl-2xl">Name</Th>
            <Th>Category</Th>
            <Th>Unit</Th>
            <Th>Price</Th>
            <Th>Status</Th>
            <Th className="text-right last:rounded-tr-2xl">Actions</Th>
          </tr>
        </thead>

        <tbody>
          {loading ? (
            // Valid rows during loading (no stray text nodes)
            Array.from({ length: 3 }).map((_, index) => (
              <tr key={`sk-${index}`}>
                <td colSpan={cols} className="p-0">
                  <div className="h-10 w-full animate-pulse rounded-xl bg-muted/60" />
                </td>
              </tr>
            ))
          ) : items.length === 0 ? (
            <tr>
              <td
                colSpan={cols}
                className="py-8 text-center text-sm text-muted-foreground"
              >
                No items found.
              </td>
            </tr>
          ) : (
            items.map((item) => (
              <tr
                key={item.id}
                className="border-b border-border/70 last:border-0 hover:bg-muted/40"
              >
                <Td className="font-medium text-slate-900">
                  <div className="flex flex-col">
                    <span>{item.name}</span>
                    {item.category && (
                      <span className="text-xs text-slate-500 md:hidden">
                        {item.category} • {item.unit}
                      </span>
                    )}
                  </div>
                </Td>
                <Td className="hidden md:table-cell">{item.category}</Td>
                <Td className="hidden md:table-cell">{item.unit}</Td>
                <Td className="whitespace-nowrap">
                  <span className="tabular-nums">
                    KES {Number(item.priceSell).toFixed(2)}
                  </span>
                </Td>
                <Td>
                  <span
                    className={`inline-flex h-6 items-center rounded-full px-2 text-xs font-medium ${
                      item.active
                        ? "bg-emerald-100 text-emerald-700"
                        : "bg-rose-100 text-rose-700"
                    }`}
                  >
                    {item.active ? "Active" : "Inactive"}
                  </span>
                </Td>
                <Td className="text-right">
                  <div className="inline-flex flex-wrap items-center justify-end gap-2">
                    {onEdit(item)}
                    {onDelete(item)}
                  </div>
                </Td>
              </tr>
            ))
          )}

          {/* Divider row (valid HTML) */}
          <tr aria-hidden="true">
            <td colSpan={cols} className="p-0">
              <div className="h-px w-full bg-border" />
            </td>
          </tr>
        </tbody>
      </table>
    </TableWrap>
  );
}
