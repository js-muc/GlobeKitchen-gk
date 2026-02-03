'use client';

import React, { useState } from 'react';

type Props = {
  value: number;
  onConfirm: (qty: number) => void;
  onClose: () => void;
};

export default function QtyPad({ value, onConfirm, onClose }: Props) {
  const [input, setInput] = useState(String(value || ''));

  function press(n: string) {
    setInput((prev) => (prev === '0' ? n : prev + n));
  }

  function clear() {
    setInput('');
  }

  function backspace() {
    setInput((prev) => prev.slice(0, -1));
  }

  function confirm() {
    const qty = Number(input);
    if (Number.isFinite(qty) && qty > 0) {
      onConfirm(qty);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center">
      <div className="w-full sm:w-[360px] bg-white rounded-t-2xl sm:rounded-2xl p-4">
        <div className="text-center text-lg font-semibold mb-3">
          Enter Quantity
        </div>

        <div className="mb-3 text-center text-2xl font-bold border rounded-lg py-2">
          {input || '0'}
        </div>

        <div className="grid grid-cols-3 gap-3">
          {['1','2','3','4','5','6','7','8','9'].map((n) => (
            <button
              key={n}
              onClick={() => press(n)}
              className="py-4 rounded-xl bg-slate-100 text-xl font-bold active:bg-slate-200"
            >
              {n}
            </button>
          ))}

          <button
            onClick={clear}
            className="py-4 rounded-xl bg-amber-100 font-semibold"
          >
            C
          </button>

          <button
            onClick={() => press('0')}
            className="py-4 rounded-xl bg-slate-100 text-xl font-bold"
          >
            0
          </button>

          <button
            onClick={backspace}
            className="py-4 rounded-xl bg-rose-100 font-semibold"
          >
            ⌫
          </button>
        </div>

        <div className="mt-4 flex gap-3">
          <button
            onClick={onClose}
            className="flex-1 py-3 rounded-xl border"
          >
            Cancel
          </button>

          <button
            onClick={confirm}
            className="flex-1 py-3 rounded-xl bg-emerald-600 text-white font-semibold"
          >
            OK
          </button>
        </div>
      </div>
    </div>
  );
}
