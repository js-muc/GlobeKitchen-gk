"use client";

import React from "react";
import { X } from "lucide-react";

type EmployeeLite = {
  id: number;
  name: string;
};

interface Props {
  employees: EmployeeLite[];
  onPick: (emp: EmployeeLite) => void;
  onClose: () => void;
}

export default function EmployeePickerPad({ employees, onPick, onClose }: Props) {
  return (
    <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-end sm:items-center justify-center">
      <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl shadow-xl max-h-[85vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b">
          <h3 className="text-sm font-semibold text-slate-800">
            Select Employee
          </h3>
          <button
            onClick={onClose}
            className="p-2 rounded-full hover:bg-slate-100"
          >
            <X className="h-4 w-4 text-slate-600" />
          </button>
        </div>

        {/* Grid */}
        <div className="p-4 overflow-y-auto">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {employees.map((e) => (
              <button
                key={e.id}
                onClick={() => onPick(e)}
                className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-3 py-4 text-center hover:bg-emerald-50 hover:border-emerald-300 active:scale-[0.98] transition"
              >
                <div className="h-10 w-10 rounded-full bg-emerald-100 flex items-center justify-center text-emerald-700 font-semibold">
                  {e.name.charAt(0).toUpperCase()}
                </div>
                <div className="mt-2 text-sm font-medium text-slate-900 leading-tight">
                  {e.name}
                </div>
                <div className="text-[11px] text-slate-500">#{e.id}</div>
              </button>
            ))}
          </div>

          {employees.length === 0 && (
            <div className="text-center text-sm text-slate-500 py-8">
              No active employees
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
