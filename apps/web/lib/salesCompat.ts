// File: apps/web/lib/salesCompat.ts
// LABEL: SALES_COMPAT_V1
import * as Sales from "@/lib/api.sales";

export type Shift = Sales.Shift;

type AddLineBody = {
  shiftId: number;
  itemId: number;
  qty: number;
  unit?: string;
  unitPrice: number;
  note?: string;
  type?: string;
};

type SalesCompatModule = {
  // hard exports – must exist
  listShifts: typeof Sales.listShifts;
  listCashups: typeof Sales.listCashups;
  getShiftSummary: typeof Sales.getShiftSummary;
  createCashup: typeof Sales.createCashup;

  // optional APIs – may or may not exist
  createOrGetShift?: (args: {
    employeeId: number;
    date?: string;
    waiterType?: "INSIDE" | "FIELD";
    tableCode?: string;
  }) => Promise<Shift>;

  closeShift?: (id: number) => Promise<unknown>;

  addShiftLine?: (body: AddLineBody) => Promise<unknown>;
  addSaleLine?: (body: AddLineBody) => Promise<unknown>;
};

const sales: SalesCompatModule = Sales as unknown as SalesCompatModule;

// Hard exports (these exist in your api.sales.ts)
export const listShifts = sales.listShifts;
export const listCashups = sales.listCashups;
export const getShiftSummary = sales.getShiftSummary;
export const createCashup = sales.createCashup;

// Optional (may or may not exist in the service; keep original fallbacks)
export const createOrGetShift = sales.createOrGetShift;

export const closeShift = sales.closeShift;

// Unified add line: use whichever impl exists, preserve original server contract
export async function addShiftLine(
  shiftId: number,
  payload: {
    itemId: number;
    qty: number;
    unit: string;
    unitPrice: number;
    note?: string;
    type?: string;
  },
): Promise<unknown> {
  const fn = sales.addShiftLine ?? sales.addSaleLine;
  if (!fn) throw new Error("Sales API add line function missing.");

  const body: AddLineBody = {
    shiftId,
    itemId: payload.itemId,
    qty: payload.qty,
    unit: payload.unit,
    unitPrice: payload.unitPrice,
    note: payload.note,
    type: payload.type,
  };

  return fn(body);
}

// Optional direct addSaleLine (some code paths expect this name)
export async function addSaleLine(body: {
  shiftId: number;
  itemId: number;
  qty: number;
  unitPrice: number;
  unit?: string;
  note?: string;
}): Promise<unknown> {
  const fn = sales.addSaleLine ?? sales.addShiftLine;
  if (!fn) throw new Error("Sales API add line function missing.");

  const fullBody: AddLineBody = {
    shiftId: body.shiftId,
    itemId: body.itemId,
    qty: body.qty,
    unitPrice: body.unitPrice,
    unit: body.unit,
    note: body.note,
  };

  return fn(fullBody);
}
