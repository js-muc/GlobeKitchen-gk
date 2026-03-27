// apps/api/src/routes/dailySalesAdjustment.ts
// API endpoints for managing daily sales adjustments
// Allows admin to override calculated daily sales for corrections

import { Router } from "express";
import { z } from "zod";
import { PrismaClient, EmployeeType, WaiterType } from "@prisma/client";

const prisma = new PrismaClient();
const $ = prisma as any;  // Delegate for dynamic model access

// DailySalesAdjustment model may not exist until migration is applied
// Use function to safely access it or return empty/mock for fallback
function getDailyAdj() {
  if (!$.dailySalesAdjustment) {
    throw new Error("DailySalesAdjustment model not found. Please run the migration.");
  }
  return $.dailySalesAdjustment;
}

const r = Router();

/* ---------- Date helpers ---------- */
function ymdTodayNairobi(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Nairobi" });
}

function dateOnlyToUtc(ymd: string): Date {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0));
}

/* ---------- Validation schemas ---------- */
// The adjustedSales field now stores the TARGET value directly (what admin entered as final sales)
// API receives the target value, stores it directly
const zCreateAdjustment = z.object({
  employeeId: z.coerce.number().int().positive(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  // Note: KITCHEN not supported - only INSIDE and FIELD are integrated with payroll
  employeeType: z.enum(["INSIDE", "FIELD"]),
  // This is the TARGET value user wants as final; will be converted to offset
  adjustedSales: z.number().min(0).max(999999999),
  note: z.string().optional().nullable(),
}).refine(
  (data) => data.adjustedSales >= 0,
  { message: "Final sales cannot be negative" }
);

const zUpdateAdjustment = z.object({
  adjustedSales: z.number().min(0).max(999999999),
  note: z.string().optional().nullable(),
});

const zListQuery = z.object({
  dateFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  dateTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  employeeId: z.coerce.number().int().positive().optional(),
  // Note: KITCHEN not supported - only INSIDE and FIELD are integrated with payroll
  employeeType: z.enum(["INSIDE", "FIELD"]).optional(),
});

/* ---------- Helper: calculate original sales for a given employee/date/type ---------- */
/**
 * Calculate the original (system-calculated) sales for an employee on a given date.
 * 
 * NOTE: This function uses UTC midnight boundaries for date comparisons.
 * Around midnight (Kenya timezone UTC+3), there may be edge cases where:
 * - A shift/dispatch created just before midnight (Kenya time) might be stored with UTC date of the next day
 * - Conversely, early morning shifts might be attributed to the previous UTC day
 * 
 * For most use cases (midday to end-of-day sales), this works correctly.
 * If precise midnight handling is needed, consider using Kenya timezone dates consistently.
 */
async function calculateOriginalSalesForAdjustment(employeeId: number, date: Date, employeeType: EmployeeType) {
  const nextDate = new Date(date);
  nextDate.setDate(nextDate.getDate() + 1);

  // Note: KITCHEN not supported - only INSIDE and FIELD are integrated with payroll
  if (employeeType === EmployeeType.INSIDE) {
    // For INSIDE employees, get netSales from closed shifts
    const shifts = await $.shift.findMany({
      where: {
        employeeId,
        date: { gte: date, lt: nextDate },
        waiterType: WaiterType.INSIDE,
        closedAt: { not: null },
      },
      select: { netSales: true },
    });
    return shifts.reduce((sum: number, s: any) => sum + Number(Number(s.netSales) ?? 0), 0);
  } else if (employeeType === EmployeeType.FIELD) {
    // For FIELD employees, get cashCollected from FieldReturn
    const rows = await $.$queryRawUnsafe(
      `
      SELECT COALESCE(SUM(fr."cashCollected"), 0) AS "cash"
      FROM "FieldDispatch" fd
      LEFT JOIN "FieldReturn" fr ON fr."dispatchId" = fd.id
      WHERE fd."waiterId" = $1 AND fd."date" >= $2 AND fd."date" < $3
      `,
      employeeId,
      date,
      nextDate
    ) as any as { cash: number }[];
    return rows.length > 0 ? Number(rows[0].cash || 0) : 0;
  }
  return 0;
}

/* ---------- GET /api/daily-sales-adjustments - list adjustments (with pagination) ---------- */
r.get("/", async (req, res) => {
  const parsed = zListQuery.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json({ error: "invalid_query", detail: parsed.error.flatten() });
  }

  const { dateFrom, dateTo, employeeId, employeeType } = parsed.data;

  // Pagination parameters
  const page = Math.max(1, parseInt(req.query.page as string) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string) || 50));
  const skip = (page - 1) * limit;

  try {
    const where: any = {};
    
    if (dateFrom || dateTo) {
      where.date = {};
      if (dateFrom) where.date.gte = dateOnlyToUtc(dateFrom);
      if (dateTo) where.date.lte = dateOnlyToUtc(dateTo);
    }
    if (employeeId) where.employeeId = employeeId;
    if (employeeType) where.employeeType = employeeType;

    const [adjustments, total] = await Promise.all([
      getDailyAdj().findMany({
        where,
        orderBy: [{ date: "desc" }, { employeeId: "asc" }],
        skip,
        take: limit,
      }),
      getDailyAdj().count({ where }),
    ]);

    // Return adjustments with true final value calculated
    // trueFinal = currentSales + (target - originalSales)
    // This ensures new sales are added on top of the edited value
    const adjustmentsWithFinal = adjustments.map(async (adj: any) => {
      const originalSales = Number(adj.originalSales);
      const targetValue = Number(adj.adjustedSales);
      
      // Calculate current sales from database (original + any new sales)
      const currentSales = await calculateOriginalSalesForAdjustment(
        Number(adj.employeeId), 
        new Date(adj.date), 
        adj.employeeType
      );
      
      // Calculate offset: target - original
      const offset = targetValue - originalSales;
      
      // True final = current + offset
      const trueFinal = currentSales + offset;
      
      return {
        ...adj,
        originalSales,
        adjustedSales: targetValue,  // Stores target value
        finalSales: trueFinal,       // Current + offset = edited value + new sales
      };
    });

    // Resolve all promises
    const resolvedAdjustments = await Promise.all(adjustmentsWithFinal);

    return res.json({
      ok: true,
      adjustments: resolvedAdjustments,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (err) {
    console.error("GET /daily-sales-adjustments error:", err);
    return res.status(500).json({ error: "internal_error", message: err instanceof Error ? err.message : "Unknown error" });
  }
});

/* ---------- GET /api/daily-sales-adjustments/calculate - calculate original sales for preview ---------- */
r.get("/calculate", async (req, res) => {
  const { employeeId, date, employeeType } = req.query;
  
  if (!employeeId || !date || !employeeType) {
    return res.status(400).json({ error: "missing_required_params" });
  }

  const empId = Number(employeeId);
  const empType = String(employeeType).toUpperCase();
  
  // Note: KITCHEN not supported - only INSIDE and FIELD are integrated with payroll
  if (!["INSIDE", "FIELD"].includes(empType)) {
    return res.status(400).json({ error: "invalid_employee_type" });
  }

  try {
    const dateUtc = dateOnlyToUtc(String(date));
    const originalSales = await calculateOriginalSalesForAdjustment(empId, dateUtc, empType as EmployeeType);

    // Check if adjustment already exists
    const existing = await getDailyAdj().findUnique({
      where: {
        unique_daily_adjustment: {
          employeeId: empId,
          date: dateUtc,
          employeeType: empType as EmployeeType,
        },
      },
    });

    return res.json({
      ok: true,
      employeeId: empId,
      date: String(date),
      employeeType: empType,
      originalSales,
      adjustedSales: existing ? Number(existing.adjustedSales) : 0,  // Stores target value
      finalSales: existing ? (originalSales + (Number(existing.adjustedSales) - originalSales)) : originalSales,  // trueFinal = current + offset
      hasAdjustment: !!existing,
      note: existing?.note ?? null,
    });
  } catch (err) {
    console.error("GET /daily-sales-adjustments/calculate error:", err);
    return res.status(500).json({ error: "internal_error", message: err instanceof Error ? err.message : "Unknown error" });
  }
});

/* ---------- POST /api/daily-sales-adjustments - create or update adjustment ---------- */
r.post("/", async (req, res) => {
  try {
    const parsed = zCreateAdjustment.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "invalid_body", detail: parsed.error.flatten() });
    }

    const { employeeId, date, employeeType, adjustedSales, note } = parsed.data;

    // Validate employee exists and matches the requested type
    const employee = await $.employee.findUnique({
      where: { id: employeeId },
    });
    if (!employee) {
      return res.status(400).json({ error: "invalid_employee", message: "Employee not found" });
    }

    // Validate that employee type matches
    if (employee.type !== employeeType) {
      return res.status(400).json({ 
        error: "type_mismatch", 
        message: `Employee is of type ${employee.type}, not ${employeeType}` 
      });
    }

    const dateUtc = dateOnlyToUtc(date);
    
    // For new adjustments, calculate original sales as baseline
    // For existing adjustments, we keep the stored target value
    const existing = await getDailyAdj().findUnique({
      where: {
        unique_daily_adjustment: {
          employeeId,
          date: dateUtc,
          employeeType,
        },
      },
    });

    // If this is a new adjustment, calculate original sales
    // If updating, we keep originalSales as reference only
    const originalSales = existing 
      ? Number(existing.originalSales)  
      : await calculateOriginalSalesForAdjustment(employeeId, dateUtc, employeeType);

    // Store the TARGET value directly - this is the correct value admin entered
    const targetValue = Number(adjustedSales);

    // Extract user ID from request for audit trail
    const createdByUserId = (req as any).user?.id ?? null;

    // Use upsert to avoid race conditions
    // Store the TARGET value directly - this is the correct value admin entered
    const adjustment = await getDailyAdj().upsert({
      where: {
        unique_daily_adjustment: {
          employeeId,
          date: dateUtc,
          employeeType,
        },
      },
      update: {
        originalSales,
        adjustedSales: targetValue,  // Store target (final) value directly
        note,
        updatedAt: new Date(),
        createdByUserId,
      },
      create: {
        employeeId,
        date: dateUtc,
        employeeType,
        originalSales,
        adjustedSales: targetValue,  // Store target (final) value directly
        note,
        createdByUserId,
      },
    });

    // Calculate true final value: current sales + offset
    // This ensures new sales (after adjustment) are added on top of edited value
    const currentSales = await calculateOriginalSalesForAdjustment(employeeId, dateUtc, employeeType);
    const offset = targetValue - originalSales;
    const finalSales = currentSales + offset;

    return res.status(201).json({
      ok: true,
      adjustment: {
        ...adjustment,
        originalSales: Number(adjustment.originalSales),
        adjustedSales: Number(adjustment.adjustedSales),  // This is now target value
        finalSales,  // Current + offset = edited value + new sales
      },
    });
  } catch (err) {
    console.error("POST /daily-sales-adjustments error:", err);
    return res.status(500).json({ error: "internal_error", message: err instanceof Error ? err.message : "Unknown error" });
  }
});

/* ---------- DELETE /api/daily-sales-adjustments/:id - remove adjustment ---------- */
r.delete("/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!id) return res.status(400).json({ error: "id_required" });

  try {
    // Check if adjustment exists first
    const existing = await getDailyAdj().findUnique({
      where: { id },
    });
    
    if (!existing) {
      return res.status(404).json({ error: "not_found" });
    }

    await getDailyAdj().delete({
      where: { id },
    });

    return res.json({ ok: true });
  } catch (err) {
    console.error("DELETE /daily-sales-adjustments/:id error:", err);
    return res.status(500).json({ error: "internal_error", message: err instanceof Error ? err.message : "Unknown error" });
  }
});

export default r;
