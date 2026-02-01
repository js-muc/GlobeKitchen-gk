// File: apps/web/components/menu/MenuDrawer.tsx
"use client";

import React, { useEffect, useState } from "react";
import { useForm, type SubmitHandler } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { menuItemSchema, type MenuItemForm } from "@/lib/validators/menu";
import type { MenuItem } from "@/lib/types/menu";
import { X, UtensilsCrossed } from "lucide-react";

type MenuDrawerMode = "create" | "edit";

interface MenuDrawerProps {
  mode: MenuDrawerMode;
  initial?: MenuItem;
  onSubmit: (payload: MenuItemForm) => Promise<void> | void;
  trigger?: React.ReactNode;
}

export function MenuDrawer({
  mode,
  initial,
  onSubmit,
  trigger,
}: MenuDrawerProps) {
  const [open, setOpen] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    reset,
  } = useForm<MenuItemForm>({
    resolver: zodResolver(menuItemSchema),
    defaultValues: initial
      ? {
          name: initial.name,
          category: initial.category,
          unit: initial.unit,
          priceSell: initial.priceSell,
          costUnit: initial.costUnit ?? undefined,
          active: initial.active,
        }
      : {
          name: "",
          category: "",
          unit: "plate",
          priceSell: 0,
          costUnit: undefined,
          active: true,
        },
  });

  // Preserve original edit behavior
  useEffect(() => {
    if (open && initial) {
      reset({
        name: initial.name,
        category: initial.category,
        unit: initial.unit,
        priceSell: initial.priceSell,
        costUnit: initial.costUnit ?? undefined,
        active: initial.active,
      });
    }
  }, [open, initial, reset]);

  // UX: lock body scroll + ESC to close
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Strongly typed handler to satisfy RHF's SubmitHandler<T>
  const onValid: SubmitHandler<MenuItemForm> = async (values) => {
    await onSubmit({
      ...values,
      // ensure numeric payload for backend
      priceSell: Number(values.priceSell),
      costUnit: values.costUnit == null ? null : Number(values.costUnit),
    });
    setOpen(false);
  };

  return (
    <>
      {trigger ? (
        <span
          onClick={() => setOpen(true)}
          className="inline-flex"
          role="button"
          tabIndex={0}
          onKeyDown={(e) =>
            (e.key === "Enter" || e.key === " ") && setOpen(true)
          }
        >
          {trigger}
        </span>
      ) : (
        <button
          onClick={() => setOpen(true)}
          className="rounded-xl border border-slate-200 px-3 py-1 text-sm hover:bg-slate-50"
        >
          {mode === "create" ? "Add Item" : "Edit"}
        </button>
      )}

      {open && (
        <div className="fixed inset-0 z-[10000] flex">
          {/* Backdrop */}
          <div
            className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />

          {/* Drawer panel */}
          <div className="relative z-[10001] ml-auto flex h-full w-full max-w-md flex-col bg-white p-4 shadow-2xl ring-1 ring-black/5 md:p-6">
            <header className="mb-4 flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[color:var(--color-brand)]/10">
                  <UtensilsCrossed className="h-4 w-4 text-[color:var(--color-brand)]" />
                </div>
                <div>
                  <h2
                    id="menu-drawer-title"
                    className="text-base font-semibold text-slate-900"
                  >
                    {mode === "create" ? "Add Menu Item" : "Edit Menu Item"}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Define name, category, unit, and pricing for a dish.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 text-slate-500 hover:bg-slate-50"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </header>

            <form
              onSubmit={handleSubmit(onValid)}
              className="flex flex-1 flex-col gap-4"
              aria-labelledby="menu-drawer-title"
            >
              {/* Name */}
              <div className="grid gap-1.5">
                <label className="text-sm font-medium text-slate-800">
                  Name
                </label>
                <input
                  autoFocus
                  {...register("name")}
                  className="w-full rounded-xl border border-slate-200 bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[color:var(--color-brand)]/60"
                />
                {errors.name && (
                  <p className="mt-0.5 text-xs text-rose-600">
                    {errors.name.message}
                  </p>
                )}
              </div>

              {/* Category */}
              <div className="grid gap-1.5">
                <label className="text-sm font-medium text-slate-800">
                  Category
                </label>
                <input
                  {...register("category")}
                  className="w-full rounded-xl border border-slate-200 bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[color:var(--color-brand)]/60"
                />
                {errors.category && (
                  <p className="mt-0.5 text-xs text-rose-600">
                    {errors.category.message}
                  </p>
                )}
              </div>

              {/* Unit / Price / Cost */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="grid gap-1.5">
                  <label className="text-sm font-medium text-slate-800">
                    Unit
                  </label>
                  <input
                    {...register("unit")}
                    className="w-full rounded-xl border border-slate-200 bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[color:var(--color-brand)]/60"
                  />
                  {errors.unit && (
                    <p className="mt-0.5 text-xs text-rose-600">
                      {errors.unit.message}
                    </p>
                  )}
                </div>

                <div className="grid gap-1.5">
                  <label className="text-sm font-medium text-slate-800">
                    Price (KES)
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    {...register("priceSell", { valueAsNumber: true })}
                    className="w-full rounded-xl border border-slate-200 bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[color:var(--color-brand)]/60"
                  />
                  {errors.priceSell && (
                    <p className="mt-0.5 text-xs text-rose-600">
                      {errors.priceSell.message}
                    </p>
                  )}
                </div>

                <div className="grid gap-1.5">
                  <label className="text-sm font-medium text-slate-800">
                    Cost (KES)
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    {...register("costUnit", {
                      setValueAs: (v) =>
                        v === "" || v === null || typeof v === "undefined"
                          ? undefined
                          : Number(v),
                    })}
                    className="w-full rounded-xl border border-slate-200 bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[color:var(--color-brand)]/60"
                  />
                  {errors.costUnit && (
                    <p className="mt-0.5 text-xs text-rose-600">
                      {errors.costUnit.message}
                    </p>
                  )}
                </div>
              </div>

              {/* Active toggle */}
              <div className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2">
                <input
                  id="active"
                  type="checkbox"
                  {...register("active")}
                  className="h-4 w-4 rounded border-slate-300 text-[color:var(--color-brand)]"
                />
                <label
                  htmlFor="active"
                  className="text-sm text-slate-700 select-none"
                >
                  Active item (visible in menu lists)
                </label>
              </div>

              {/* Actions */}
              <div className="mt-2 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm hover:bg-slate-50"
                  disabled={isSubmitting}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="rounded-xl bg-[color:var(--color-brand)] px-5 py-2 text-sm font-medium text-white shadow-sm hover:brightness-110 disabled:opacity-60"
                >
                  {isSubmitting
                    ? mode === "create"
                      ? "Creating…"
                      : "Saving…"
                    : mode === "create"
                    ? "Create"
                    : "Save"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
