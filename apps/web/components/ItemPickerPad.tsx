//GlobeKitchen\apps\web\components\ItemPickerPad.tsx
"use client";

import React, { useMemo, useState } from "react";
import { X } from "lucide-react";
import type { ItemLite } from "@/lib/hooks/useMenuItemsSearch";

function getItemColor(item: ItemLite) {
  const name = item.name.toLowerCase();
  const price = Number(item.priceSell ?? 0);

  if (name.includes("tea") || name.includes("coffee")) {
    return "bg-emerald-50 border-emerald-300 hover:bg-emerald-100";
  }

  if (name.includes("special")) {
    return "bg-amber-50 border-amber-300 hover:bg-amber-100";
  }

  if (price >= 1000) {
    return "bg-red-50 border-red-300 hover:bg-red-100";
  }

  return "bg-slate-50 border-slate-200 hover:bg-slate-100";
}


type Props = {
  items: ItemLite[];
  onPick: (item: ItemLite) => void;
  onClose: () => void;
};

export default function ItemPickerPad({ items, onPick, onClose }: Props) {
  const [q, setQ] = useState("");
  const [category, setCategory] = useState<string>("ALL");

  const [letter, setLetter] = useState<string | null>(null);

  const categories = useMemo(() => {
  const set = new Set<string>();
  items.forEach((i) => {
    if (i.category && i.category.trim()) {
      set.add(i.category.trim());
    }
  });
  return ["ALL", ...Array.from(set).sort()];
}, [items]);


  const filtered = useMemo(() => {
    let list = items;

  if (category !== "ALL") {
    list = list.filter((i) => i.category === category);
  }

    if (q.trim()) {
      const needle = q.toLowerCase();
      list = list.filter((i) =>
        i.name.toLowerCase().includes(needle)
      );
    }

    return list.slice(0, 24); // always cap for speed
  }, [q, letter, category, items]);


  return (
    <div className="fixed inset-0 z-50 bg-black/30 flex items-end sm:items-center justify-center">
        <div className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl border border-slate-200 bg-white shadow-xl">

         {/* Header */}
           <div className="flex items-center justify-between px-3 py-2 border-b">
             <input
               autoFocus
               placeholder="Search item..."
               value={q}
               onChange={(e) => setQ(e.target.value)}
               className="w-full rounded-lg border px-2 py-1 text-sm"
           />
            <button
              onClick={() => {
                setQ("");
                setLetter(null);
                onClose();
              }}
              className="ml-2 text-slate-500"
            >
             <X size={16} />
           </button>
        </div>

        {/* Category Tabs */}
        <div className="flex gap-2 px-2 py-2 border-b overflow-x-auto">
          {categories.map((c) => (

            <button
              key={c}
              type="button"
              onClick={() => {
                setCategory(c);
                setLetter(null);
                setQ("");
              }}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition
                ${
                   category === c
                      ? "bg-emerald-600 text-white border-emerald-600"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                    }`}
              >
               {c}
             </button>
            ))}
        </div>

        {/* A–Z Quick Filter */}
        <div className="flex flex-wrap gap-1 px-2 py-2 border-b">
        <button
          type="button"
          onClick={() => {
            setQ((prev) => prev.slice(0, -1));
          }}
          className="min-w-[28px] rounded-md px-2 py-1 text-xs font-semibold
                     bg-rose-100 text-rose-700 hover:bg-rose-200"
        >
         ⌫
        </button>
          {"ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").map((ch) => (
            <button
              key={ch}
              type="button"
              onClick={() => {
                setLetter(ch);
                setQ((prev) => prev + ch);
              }}
              className={`min-w-[28px] rounded-md px-2 py-1 text-xs font-semibold
                ${letter === ch
                  ? "bg-emerald-600 text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
            >
              {ch}
            </button>
          ))}
        </div>

      {/* Grid */}
      <div className="grid grid-cols-3 gap-2 p-2 max-h-64 overflow-y-auto">
        {filtered.map((item) => (
        <button
            key={item.id}
            onClick={() => onPick(item)}
            className={`rounded-xl border px-2 py-3 text-xs text-center transition
               ${getItemColor(item)}`}

        >

            <div className="font-semibold truncate text-slate-900">
              {item.name}
            </div>
            <div className="text-[11px] font-medium text-slate-600">
             KSh {item.priceSell}
            </div>

          </button>
        ))}

        {filtered.length === 0 && (
          <div className="col-span-3 text-center text-xs text-slate-500 py-4">
            No items found
          </div>
        )}
      </div>
      </div>
    </div>
  );
}
