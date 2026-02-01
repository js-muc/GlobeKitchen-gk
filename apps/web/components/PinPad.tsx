"use client";

import React from "react";

type PinPadProps = {
  value: string;
  maxLength?: number;
  disabled?: boolean;
  onChange: (pin: string) => void;
  onComplete?: (pin: string) => void;
};

const DIGITS = ["1","2","3","4","5","6","7","8","9","0"];

export default function PinPad({
  value,
  maxLength = 4,
  disabled = false,
  onChange,
  onComplete,
}: PinPadProps) {
  const addDigit = (d: string) => {
    if (disabled) return;
    if (value.length >= maxLength) return;

    const next = value + d;
    onChange(next);

    if (next.length === maxLength) {
      onComplete?.(next);
    }
  };

  const backspace = () => {
    if (disabled) return;
    onChange(value.slice(0, -1));
  };

  const clear = () => {
    if (disabled) return;
    onChange("");
  };

  return (
    <div className="w-full max-w-xs mx-auto">
      {/* PIN DISPLAY */}
      <div className="mb-4">
        <input
          type="password"
          readOnly
          value={value}
          inputMode="none"
          autoComplete="off"
          className="
            w-full text-center text-2xl tracking-widest
            rounded-xl border border-slate-300
            bg-slate-100 px-4 py-3
          "
          placeholder="••••"
        />
      </div>

      {/* KEYPAD */}
      <div className="grid grid-cols-3 gap-3">
        {DIGITS.slice(0, 9).map((d) => (
          <button
            key={d}
            type="button"
            disabled={disabled}
            onClick={() => addDigit(d)}
            className="
              h-14 rounded-xl
              bg-emerald-600 text-white
              text-xl font-semibold
              active:scale-95
              disabled:opacity-50
            "
          >
            {d}
          </button>
        ))}

        {/* CLEAR */}
        <button
          type="button"
          onClick={clear}
          disabled={disabled}
          className="
            h-14 rounded-xl
            bg-red-500 text-white
            font-semibold
            active:scale-95
            disabled:opacity-50
          "
        >
          Clear
        </button>

        {/* ZERO */}
        <button
          type="button"
          onClick={() => addDigit("0")}
          disabled={disabled}
          className="
            h-14 rounded-xl
            bg-emerald-600 text-white
            text-xl font-semibold
            active:scale-95
            disabled:opacity-50
          "
        >
          0
        </button>

        {/* BACKSPACE */}
        <button
          type="button"
          onClick={backspace}
          disabled={disabled}
          className="
            h-14 rounded-xl
            bg-slate-500 text-white
            font-semibold
            active:scale-95
            disabled:opacity-50
          "
        >
          ⌫
        </button>
      </div>
    </div>
  );
}
