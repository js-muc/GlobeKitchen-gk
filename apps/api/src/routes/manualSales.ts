// apps/api/src/routes/manualSales.ts
// Manual sales entry API for backdating sales when power is lost
import { Router, Request, Response } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { Prisma, WaiterType, SaleLineStatus } from "@prisma/client";
import { requireAuth, requireAdmin } from "../middlewares/auth.js";
import { writeLimiter } from "../middlewares/rateLimit.js";
import { broadcast } from "../lib/realtime.js";

const r = Router();

/* ---------- Date helpers (Nairobi) ---------- */
function ymdTodayNairobi(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Nairobi" });
}

function dateOnlyToUtc(ymd: string): Date {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0));
}

function safeStringify(value: any) {
  try {
    return JSON.stringify(value);
  } catch {
    try {
      return String(value);
    } catch {
      return "<unstringifiable>";
    }
  }
}

/* ---------- Schemas ---------- */
// Schema for creating a manual sale line
const zManualSaleLine = z.object({
  shiftId: z.coerce.number().int().positive().optional(),
  employeeId: z.coerce.number().int().positive(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD"),
  itemId: z.coerce.number().int().positive(),
  qty: z.number().positive(),
  unitPrice: z.number().min(0),
  unit: z.string().optional().default("unit"),
  note: z.string().optional().nullable(),
});

// Schema for updating a manual sale line
const zUpdateSaleLine = z.object({
  itemId: z.coerce.number().int().positive().optional(),
  qty: z.number().positive().optional(),
  unitPrice: z.number().min(0).optional(),
  unit: z.string().optional(),
  note: z.string().optional().nullable(),
});

// Schema for bulk manual sales entry
const zBulkManualSale = z.object({
  employeeId: z.coerce.number().int().positive(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD"),
  waiterType: z.enum(["INSIDE", "FIELD"]).default("INSIDE"),
  items: z.array(z.object({
    itemId: z.coerce.number().int().positive(),
    qty: z.number().positive(),
    unitPrice: z.number().min(0),
    unit: z.string().optional().default("unit"),
    note: z.string().optional().nullable(),
  })).min(1),
});

/* ---------- Helper: Get or create shift for past date ---------- */
async function getOrCreateShiftForDate(
  employeeId: number,
  ymd: string,
  waiterType: WaiterType = WaiterType.INSIDE
) {
  const dateOnly = dateOnlyToUtc(ymd);
  
  // Check for existing shift on that date
  const existingShift = await prisma.shift.findFirst({
    where: {
      employeeId,
      date: dateOnly,
    },
    orderBy: { openedAt: "desc" },
  });

  if (existingShift) {
    return existingShift;
  }

  // Create a new shift for the past date
  const created = await prisma.shift.create({
    data: {
      employeeId,
      date: dateOnly,
      waiterType,
      openedAt: dateOnly,
    },
  });

  return created;
}

/* ---------- Helper: Recalculate shift totals ---------- */
async function recalculateShiftTotals(shiftId: number) {
  const agg = await prisma.saleLine.aggregate({
    _sum: { total: true },
    where: { shiftId, status: SaleLineStatus.ACTIVE },
  });

  let sumTotal = 0;
  const maybeSum = (agg as any)?._sum?.total;
  if (maybeSum == null) sumTotal = 0;
  else if (
    typeof maybeSum === "object" &&
    maybeSum !== null &&
    typeof (maybeSum as any).toNumber === "function"
  )
    sumTotal = (maybeSum as any).toNumber();
  else sumTotal = Number(maybeSum) || 0;

  const updatedShift = await prisma.shift.update({
    where: { id: shiftId },
    data: {
      grossSales: sumTotal as any,
      netSales: sumTotal as any,
      cashRemit: sumTotal as any,
      updatedAt: new Date() as any,
    },
  });

  return updatedShift;
}

/* ---------- Helper: Broadcast changes ---------- */
async function broadcastChanges(shiftId: number, dateIso: string) {
  try {
    broadcast("daily-sales:changed", { date: dateIso, shiftId });
    broadcast("commission:changed", { date: dateIso });
  } catch (bErr) {
    console.warn("realtime broadcast failed:", bErr);
  }
}

/* ---------- POST /api/manual-sales - Create manual sale line ---------- */
r.post(
  "/",
  requireAuth,
  requireAdmin,
  writeLimiter,
  async (req: Request, res: Response) => {
    const parsed = zManualSaleLine.safeParse(req.body);
    if (!parsed.success) {
      console.error("[manualSales] invalid body:", safeStringify(req.body), parsed.error.format());
      return res.status(400).json({ error: "invalid_body", detail: parsed.error.flatten() });
    }

    const { shiftId, employeeId, date, itemId, qty, unitPrice, unit, note } = parsed.data;

    try {
      // Validate employee exists
      const employee = await prisma.employee.findUnique({
        where: { id: employeeId },
      });
      if (!employee) {
        return res.status(404).json({ error: "employee_not_found" });
      }

      // Validate item exists
      const item = await prisma.menuItem.findUnique({
        where: { id: itemId },
      });
      if (!item) {
        return res.status(404).json({ error: "menu_item_not_found" });
      }

      // Get or create shift
      let shift;
      if (shiftId) {
        shift = await prisma.shift.findUnique({ where: { id: shiftId } });
        if (!shift) {
          return res.status(404).json({ error: "shift_not_found" });
        }
      } else {
        shift = await getOrCreateShiftForDate(employeeId, date, WaiterType.INSIDE);
      }

      const totalValue = qty * unitPrice;
      const numericTotal = Number(totalValue.toFixed(2));

      // Create the sale line
      const saleLine = await prisma.saleLine.create({
        data: {
          shiftId: shift.id,
          itemId,
          qty,
          unitPrice,
          total: numericTotal,
          date: shift.date,
          unit: unit || "",
          note: note || null,
          status: SaleLineStatus.ACTIVE,
        },
      });

      // Recalculate shift totals
      const updatedShift = await recalculateShiftTotals(shift.id);

      // Broadcast changes
      await broadcastChanges(shift.id, date);

      return res.status(201).json({
        ok: true,
        line: saleLine,
        shift: updatedShift,
      });
    } catch (err) {
      console.error("manualSales/create error:", err);
      return res.status(500).json({ error: "internal_error", detail: String(err) });
    }
  }
);

/* ---------- POST /api/manual-sales/bulk - Bulk create manual sales ---------- */
r.post(
  "/bulk",
  requireAuth,
  requireAdmin,
  writeLimiter,
  async (req: Request, res: Response) => {
    const parsed = zBulkManualSale.safeParse(req.body);
    if (!parsed.success) {
      console.error("[manualSales/bulk] invalid body:", safeStringify(req.body), parsed.error.format());
      return res.status(400).json({ error: "invalid_body", detail: parsed.error.flatten() });
    }

    const { employeeId, date, waiterType, items } = parsed.data;

    try {
      // Validate employee exists
      const employee = await prisma.employee.findUnique({
        where: { id: employeeId },
      });
      if (!employee) {
        return res.status(404).json({ error: "employee_not_found" });
      }

      // Validate all items exist
      const itemIds = items.map(i => i.itemId);
      const dbItems = await prisma.menuItem.findMany({
        where: { id: { in: itemIds } },
        select: { id: true },
      });
      if (dbItems.length !== itemIds.length) {
        return res.status(400).json({ error: "some_menu_items_not_found" });
      }

      // Get or create shift
      const shift = await getOrCreateShiftForDate(employeeId, date, waiterType);

      // Create all sale lines in a transaction
      const createdLines = await prisma.$transaction(
        items.map(item => {
          const totalValue = item.qty * item.unitPrice;
          const numericTotal = Number(totalValue.toFixed(2));
          return prisma.saleLine.create({
            data: {
              shiftId: shift.id,
              itemId: item.itemId,
              qty: item.qty,
              unitPrice: item.unitPrice,
              total: numericTotal,
              date: shift.date,
              unit: item.unit || "unit",
              note: item.note || null,
              status: SaleLineStatus.ACTIVE,
            },
          });
        })
      );

      // Recalculate shift totals
      const updatedShift = await recalculateShiftTotals(shift.id);

      // Broadcast changes
      await broadcastChanges(shift.id, date);

      return res.status(201).json({
        ok: true,
        lines: createdLines,
        shift: updatedShift,
        count: createdLines.length,
      });
    } catch (err) {
      console.error("manualSales/bulk error:", err);
      return res.status(500).json({ error: "internal_error", detail: String(err) });
    }
  }
);

/* ---------- PUT /api/manual-sales/:id - Update sale line ---------- */
r.put(
  "/:id",
  requireAuth,
  requireAdmin,
  writeLimiter,
  async (req: Request, res: Response) => {
    const lineId = Number(req.params.id);
    if (!lineId || Number.isNaN(lineId)) {
      return res.status(400).json({ error: "invalid_line_id" });
    }

    const parsed = zUpdateSaleLine.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "invalid_body", detail: parsed.error.flatten() });
    }

    try {
      // Get existing line
      const existingLine = await prisma.saleLine.findUnique({
        where: { id: lineId },
        include: { shift: true },
      });

      if (!existingLine) {
        return res.status(404).json({ error: "sale_line_not_found" });
      }

      if (existingLine.status === SaleLineStatus.CANCELLED) {
        return res.status(400).json({ error: "cannot_edit_cancelled_line" });
      }

      const { itemId, qty, unitPrice, unit, note } = parsed.data;

      // Validate item if provided
      if (itemId) {
        const item = await prisma.menuItem.findUnique({ where: { id: itemId } });
        if (!item) {
          return res.status(404).json({ error: "menu_item_not_found" });
        }
      }

      // Calculate new total if qty or unitPrice changed
      const newQty = Number(qty ?? existingLine.qty);
      const newUnitPrice = Number(unitPrice ?? existingLine.unitPrice);
      const newTotal = Number((newQty * newUnitPrice).toFixed(2));

      // Build update data
      const updateData: any = {};
      if (itemId !== undefined) updateData.itemId = itemId;
      if (qty !== undefined) updateData.qty = qty;
      if (unitPrice !== undefined) updateData.unitPrice = unitPrice;
      if (unit !== undefined) updateData.unit = unit;
      if (note !== undefined) updateData.note = note;
      updateData.total = newTotal;

      // Update the sale line
      const updatedLine = await prisma.saleLine.update({
        where: { id: lineId },
        data: updateData,
      });

      // Recalculate shift totals
      const updatedShift = await recalculateShiftTotals(existingLine.shiftId);

      // Get date ISO for broadcasting
      const dateIso = existingLine.shift.date instanceof Date
        ? existingLine.shift.date.toISOString().slice(0, 10)
        : String(existingLine.shift.date || "").slice(0, 10);

      // Broadcast changes
      await broadcastChanges(existingLine.shiftId, dateIso);

      return res.json({
        ok: true,
        line: updatedLine,
        shift: updatedShift,
      });
    } catch (err) {
      console.error("manualSales/update error:", err);
      return res.status(500).json({ error: "internal_error", detail: String(err) });
    }
  }
);

/* ---------- DELETE /api/manual-sales/:id - Soft delete/cancel sale line ---------- */
r.delete(
  "/:id",
  requireAuth,
  requireAdmin,
  writeLimiter,
  async (req: Request, res: Response) => {
    const lineId = Number(req.params.id);
    if (!lineId || Number.isNaN(lineId)) {
      return res.status(400).json({ error: "invalid_line_id" });
    }

    try {
      const existingLine = await prisma.saleLine.findUnique({
        where: { id: lineId },
        include: { shift: true },
      });

      if (!existingLine) {
        return res.status(404).json({ error: "sale_line_not_found" });
      }

      if (existingLine.status === SaleLineStatus.CANCELLED) {
        return res.status(400).json({ error: "line_already_cancelled" });
      }

      // Soft cancel - set qty and total to 0, mark as CANCELLED
      const cancelledLine = await prisma.saleLine.update({
        where: { id: lineId },
        data: {
          qty: 0 as any,
          total: 0 as any,
          status: SaleLineStatus.CANCELLED,
          note: `[MANUAL_CANCEL] ${existingLine.note || ""}`,
        },
      });

      // Recalculate shift totals
      const updatedShift = await recalculateShiftTotals(existingLine.shiftId);

      // Get date ISO for broadcasting
      const dateIso = existingLine.shift.date instanceof Date
        ? existingLine.shift.date.toISOString().slice(0, 10)
        : String(existingLine.shift.date || "").slice(0, 10);

      // Broadcast changes
      await broadcastChanges(existingLine.shiftId, dateIso);

      return res.json({
        ok: true,
        line: cancelledLine,
        shift: updatedShift,
      });
    } catch (err) {
      console.error("manualSales/delete error:", err);
      return res.status(500).json({ error: "internal_error", detail: String(err) });
    }
  }
);

/* ---------- GET /api/manual-sales - List sale lines with filters ---------- */
r.get(
  "/",
  requireAuth,
  async (req: Request, res: Response) => {
    const { dateFrom, dateTo, employeeId, shiftId, page = "1", limit = "100" } = req.query;

    try {
      const where: any = {};

      // Filter by date range
      if (dateFrom || dateTo) {
        where.date = {};
        if (dateFrom) where.date.gte = dateOnlyToUtc(String(dateFrom));
        if (dateTo) where.date.lte = dateOnlyToUtc(String(dateTo));
      }

      // Filter by employee
      if (employeeId) {
        where.shift = { employeeId: Number(employeeId) };
      }

      // Filter by shift
      if (shiftId) {
        where.shiftId = Number(shiftId);
      }

      const pageNum = Math.max(1, Number(page) || 1);
      const limitNum = Math.min(100, Math.max(1, Number(limit) || 100));
      const skip = (pageNum - 1) * limitNum;

      const [lines, total] = await Promise.all([
        prisma.saleLine.findMany({
          where,
          include: {
            item: { select: { id: true, name: true, priceSell: true } },
            shift: { select: { id: true, employeeId: true, date: true, waiterType: true } },
          },
          orderBy: { createdAt: "desc" },
          skip: skip,
          take: limitNum,
        }),
        prisma.saleLine.count({ where }),
      ]);

      return res.json({
        ok: true,
        data: lines,
        meta: {
          total,
          page: pageNum,
          limit: limitNum,
          pages: Math.ceil(total / limitNum),
        },
      });
    } catch (err) {
      console.error("manualSales/list error:", err);
      return res.status(500).json({ error: "internal_error", detail: String(err) });
    }
  }
);

/* ---------- GET /api/manual-sales/shifts - List shifts for manual sales ---------- */
r.get(
  "/shifts",
  requireAuth,
  async (req: Request, res: Response) => {
    const { dateFrom, dateTo, employeeId, page = "1", limit = "50" } = req.query;

    try {
      const where: any = {};

      if (dateFrom || dateTo) {
        where.date = {};
        if (dateFrom) where.date.gte = dateOnlyToUtc(String(dateFrom));
        if (dateTo) where.date.lte = dateOnlyToUtc(String(dateTo));
      }

      if (employeeId) {
        where.employeeId = Number(employeeId);
      }

      const pageNum = Math.max(1, Number(page) || 1);
      const limitNum = Math.min(100, Math.max(1, Number(limit) || 50));
      const skip = (pageNum - 1) * limitNum;

      const $ = prisma as any;
      const shift = $.shift;

      const [shifts, total] = await Promise.all([
        shift.findMany({
          where,
          include: {
            employee: { select: { id: true, name: true } },
            _count: { select: { lines: true } },
          },
          orderBy: { openedAt: "desc" },
          skip: skip,
          take: limitNum,
        }),
        prisma.shift.count({ where }),
      ]);

      return res.json({
        ok: true,
        data: shifts,
        meta: {
          total,
          page: pageNum,
          limit: limitNum,
          pages: Math.ceil(total / limitNum),
        },
      });
    } catch (err) {
      console.error("manualSales/shifts error:", err);
      return res.status(500).json({ error: "internal_error", detail: String(err) });
    }
  }
);

export default r;
