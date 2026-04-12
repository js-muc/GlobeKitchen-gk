// apps/api/src/routes/payroll.ts
import { Router } from "express";
import { PrismaClient, WaiterType, CommissionRole } from "@prisma/client";
import { requireAuth, requireAdmin } from "../middlewares/auth.js";
import { writeLimiter } from "../middlewares/rateLimit.js";
import { zPayrollRunParams, zPayrollRerun } from "../schemas/payroll.js";
import { getPageParams, pageMeta, moneyStr } from "./_payroll.util.js";
import { broadcast } from "../lib/realtime.js";
import { parseBracketsJson, matchBracket, getDefaultPlan, Bracket } from "../lib/commission.js";
import { getDailySalesAdjustments } from "../lib/sales.js";

const prisma = new PrismaClient();
const r = Router();

/* ============================================================================
   Dynamic delegates (tolerant to local Prisma type drift)
============================================================================ */
const $ = prisma as any;
const prun = $.payrollRun as any;                 // PayrollRun
const pline = $.payrollLine as any;               // PayrollLine
const sded  = $.salaryDeduction ?? $.deduction;   // unified or legacy table
const emp   = $.employee as any;                  // Employee
const dailyAdj = $.dailySalesAdjustment as any;  // DailySalesAdjustment

if (!prun || !pline || !emp || !dailyAdj) {
  throw new Error("Prisma delegates missing. Run `pnpm prisma generate` in apps/api on the host.");
}

/* ============================================================================
   Shared date helpers (Nairobi-local days)
============================================================================ */
function ymdTodayNairobi(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Nairobi" });
}
function dateOnlyToUtc(ymd: string): Date {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0));
}

/* ============================================================================
   Commission helpers (BRACKETS ONLY) - imported from shared lib
============================================================================ */

/* ============================================================================
   Daily Sales Adjustments (true final model) - imported from shared lib
   When admin edits sales, the edited value becomes the base.
   Formula: finalSales = currentSales + (target - originalSales) = currentSales + offset
   - originalSales: what system calculated when adjustment was made
   - adjustedSales: the target value admin entered
   - currentSales: what system currently has (original + new sales since adjustment)
   - finalSales: currentSales + (adjustedSales - originalSales)
   Example: original=10000, admin edits to 15000, offset=+5000
   - Next day: current=12000 (original + new sales)
   - Final: 12000 + 5000 = 17000 (correct!)
 ============================================================================ */

/**
 * Apply adjustments to a raw sales/cash map using true final model.
 * final = current + (target - original)
 * This ensures new sales are added on top of edited value.
 * 
 * @param rawMap - Map of employeeId -> date -> sales/cash value (current calculated)
 * @param adjustments - Map of adjustments from getDailySalesAdjustments ({ target, original })
 * @param employeeType - 'INSIDE' or 'FIELD' to match adjustment keys
 * @returns New map with adjustments applied (current + offset)
 */
function applyAdjustmentsToMap(
  rawMap: Map<number, Map<string, number>>,
  adjustments: Map<number, Map<string, { target: number; original: number }>>,
  employeeType: 'INSIDE' | 'FIELD'
): Map<number, Map<string, number>> {
  const adjusted = new Map<number, Map<string, number>>();
  for (const [empId, dateMap] of rawMap.entries()) {
    adjusted.set(empId, new Map());
    const adjEmpMap = adjusted.get(empId)!;
    for (const [dateKey, currentValue] of dateMap.entries()) {
      const empAdjustments = adjustments.get(empId);
      if (!empAdjustments) {
        adjEmpMap.set(dateKey, currentValue);
        continue;
      }
      const adj = empAdjustments.get(`${employeeType}:${dateKey}`);
      if (!adj) {
        adjEmpMap.set(dateKey, currentValue);
        continue;
      }
      // Calculate true final: current + (target - original)
      const offset = adj.target - adj.original;
      const finalValue = currentValue + offset;
      adjEmpMap.set(dateKey, finalValue);
    }
  }
  return adjusted;
}

/** Fetch adjustments once and apply to both inside and field calculations */
async function getDailySalesWithAdjustments(
  start: Date,
  end: Date,
  fetchInside: (start: Date, end: Date) => Promise<Map<number, Map<string, number>>>,
  fetchField: (start: Date, end: Date) => Promise<Map<number, Map<string, number>>>
): Promise<[Map<number, Map<string, number>>, Map<number, Map<string, number>>]> {
  // Fetch adjustments once
  const adjustments = await getDailySalesAdjustments(start, end);

  // Fetch raw data
  const [insideRaw, fieldRaw] = await Promise.all([
    fetchInside(start, end),
    fetchField(start, end),
  ]);

  // Apply adjustments using the pure function
  const adjustedInside = applyAdjustmentsToMap(insideRaw, adjustments, 'INSIDE');
  const adjustedField = applyAdjustmentsToMap(fieldRaw, adjustments, 'FIELD');

  return [adjustedInside, adjustedField];
}

/** Apply adjustment if exists, otherwise return original value.
 * Uses true final model: final = currentSales + (target - originalSales)
 * This ensures new sales are added on top of edited value.
 * 
 * @param currentValue - The current calculated sales from system
 * @param targetValue - The target value admin entered
 * @param originalValue - The original value when adjustment was made
 */
function applyTrueFinalAdjustment(
  currentValue: number,
  targetValue: number,
  originalValue: number
): number {
  // If no adjustment exists, return current value
  if (targetValue === undefined) return currentValue;
  
  // Calculate offset from original
  const offset = targetValue - originalValue;
  
  // True final = current + offset
  return currentValue + offset;
}

/* ============================================================================
   Data aggregation (per-day)
============================================================================ */

/** Inside daily net per waiter.
 *  Primary: Shift (waiterType=INSIDE, netSales).
 *  Fallback: TableSale aggregate per waiter per date (gross - discount).
 */
async function getInsideDailyNet(start: Date, end: Date) {
  // PRIMARY: Shift
  const shifts = await prisma.shift.findMany({
    where: {
      waiterType: WaiterType.INSIDE,
      date: { gte: start, lt: end },
    },
    select: { employeeId: true, date: true, netSales: true },
  });

  const byEmpDay = new Map<number, Map<string, number>>();
  for (const r of shifts) {
    const id = Number(r.employeeId);
    const d = new Date(r.date);
    const key = d.toLocaleDateString("en-CA", {
      timeZone: "Africa/Nairobi"
    });// UTC date for consistency
    const amt = Number(r.netSales ?? 0);
    if (!byEmpDay.has(id)) byEmpDay.set(id, new Map());
    const m = byEmpDay.get(id)!;
    m.set(key, (m.get(key) ?? 0) + amt);
  }

  // If we already have data from Shift, return it.
  let hasAny = false;
  for (const m of byEmpDay.values()) { if (m.size) { hasAny = true; break; } }
  if (hasAny) return byEmpDay;

  // FALLBACK: TableSale → sum per waiter per date: (qty*priceEach) - discount
  const rows = await prisma.$queryRawUnsafe<any[]>(
    `
    SELECT
      "waiterId"                                        AS "employeeId",
      DATE("date")                                      AS "d",
      COALESCE(SUM("qty" * COALESCE("priceEach",0)),0)  AS "gross",
      COALESCE(SUM(COALESCE("discount",0)),0)           AS "discount"
    FROM "TableSale"
    WHERE "date" >= $1 AND "date" < $2
    GROUP BY "waiterId", DATE("date")
    ORDER BY "waiterId", DATE("date");
    `,
    start,
    end
  );

  for (const r of rows) {
    const id = Number(r.employeeId);
    const key = String(r.d);
    const net = Math.max(Number(r.gross || 0) - Number(r.discount || 0), 0);
    if (!byEmpDay.has(id)) byEmpDay.set(id, new Map());
    const m = byEmpDay.get(id)!;
    m.set(key, (m.get(key) ?? 0) + net);
  }

  // Note: Adjustments are applied by the caller (getDailySalesWithAdjustments)
  // to avoid redundant DB queries
  return byEmpDay; // Map<empId, Map<dateISO, net>>
}

/** Field daily cash per waiter by joining FieldReturn→FieldDispatch(waiterId).
 *  Your DB has NO fr.date column → use createdAt only.
 *  NOTE: Uses DailySalesAdjustment if present for the given employee/date.
 */

  async function getFieldDailyCash(start: Date, end: Date) {
  // 1. Dispatch days (ALL worked days)
  const dispatchRows = await prisma.$queryRawUnsafe<any[]>(`
    SELECT
      "waiterId" AS "employeeId",
      DATE("date") AS "d"
    FROM "FieldDispatch"
    WHERE "date" >= $1 AND "date" < $2
    GROUP BY "waiterId", DATE("date")
  `, start, end);

  // 2. Returns (actual cash)
  const returnRows = await prisma.$queryRawUnsafe<any[]>(`
    SELECT
      fd."waiterId" AS "employeeId",
      DATE(fr."createdAt") AS "d",
      SUM(fr."cashCollected") AS cash
    FROM "FieldReturn" fr
    JOIN "FieldDispatch" fd ON fd.id = fr."dispatchId"
    WHERE fr."createdAt" >= $1 AND fr."createdAt" < $2
    GROUP BY fd."waiterId", DATE(fr."createdAt")
  `, start, end);

  const result = new Map<number, Map<string, number>>();

  // STEP A: Initialize ALL dispatch days with 0
  for (const r of dispatchRows) {
    const emp = Number(r.employeeId);
    const day = new Date(r.d).toISOString().slice(0, 10);

    if (!result.has(emp)) result.set(emp, new Map());
    result.get(emp)!.set(day, 0);
  }

  // STEP B: Fill return cash
  for (const r of returnRows) {
    const emp = Number(r.employeeId);
    const day = new Date(r.d).toISOString().slice(0, 10);
    const cash = Number(r.cash || 0);

    if (!result.has(emp)) result.set(emp, new Map());
    result.get(emp)!.set(day, cash);
  }

  return result;
}

async function getFieldDispatchDays(start: Date, end: Date) {
  const rows = await prisma.$queryRawUnsafe<any[]>(`
    SELECT
      "waiterId" AS "employeeId",
      DATE("date") AS "d"
    FROM "FieldDispatch"
    WHERE "date" >= $1 AND "date" < $2
    GROUP BY "waiterId", DATE("date")
    ORDER BY "waiterId", DATE("date");
  `, start, end);

  const map = new Map<number, Set<string>>();

  for (const r of rows) {
    const id = Number(r.employeeId);
    const key = new Date(r.d).toISOString().slice(0, 10);

    if (!map.has(id)) map.set(id, new Set());
    map.get(id)!.add(key);
  }

  return map; // Map<employeeId, Set<date>>
}

/* ============================================================================
   Serializers
============================================================================ */
function serializeLine(row: any) {
  return {
    id: row.id,
    employeeId: row.employeeId,
    gross: moneyStr(row.gross),
    deductionsApplied: moneyStr(row.deductionsApplied),
    carryForward: moneyStr(row.carryForward),
    netPay: moneyStr(row.netPay),
    note: row.note ?? null,
    createdAt: row.createdAt,
  };
}

function serializeRun(run: any, lines: any[] = []) {
  return {
    id: run.id,
    periodYear: run.periodYear,
    periodMonth: run.periodMonth,
    runAt: run.runAt,
    createdAt: run.createdAt,
    lines: lines.map(serializeLine),
  };
}

/** Fetch lines by run id.
 *  Try modern FK (`payrollRunId`). If none found, raw-query legacy `runId`.
 */
async function getLinesForRun(runId: number): Promise<any[]> {
  try {
    const modern = await (pline as any).findMany({
      where: { payrollRunId: runId },
      orderBy: { id: "asc" },
    });
    if (modern && modern.length) return modern;
  } catch {
    // ignore and try legacy
  }

  try {
    const legacy = await prisma.$queryRawUnsafe<any[]>(
      `SELECT * FROM "PayrollLine" WHERE "runId" = $1 ORDER BY "id" ASC;`,
      runId
    );
    return legacy;
  } catch (e) {
    console.error("getLinesForRun legacy raw query failed:", e);
    return [];
  }
}

/* ============================================================================
   GET /api/payroll — list (paged)
============================================================================ */
r.get("/", async (req, res) => {
  try {
    const year = req.query.year !== undefined ? Number(req.query.year) : undefined;
    const month = req.query.month !== undefined ? Number(req.query.month) : undefined;

    const where: any = {};
    if (Number.isFinite(year)) where.periodYear = year;
    if (Number.isFinite(month)) where.periodMonth = month;

    const { page, limit, skip, take } = getPageParams(req.query);

    const [rows, total] = await Promise.all([
      prun.findMany({
        where,
        orderBy: [{ periodYear: "desc" }, { periodMonth: "desc" }],
        skip,
        take,
      }),
      prun.count({ where }),
    ]);

    return res.json({ data: rows, meta: pageMeta(total, page, limit) });
  } catch (e) {
    console.error("GET /api/payroll error:", e);
    return res.status(500).json({ error: "internal_error" });
  }
});

/* ============================================================================
   GET /api/payroll/:ym — fetch a run + lines (path YYYY-M)
============================================================================ */
r.get("/:ym", async (req, res) => {
  try {
    const [yRaw, mRaw] = String(req.params.ym).split("-");
    const y = Number(yRaw);
    const m = Number(mRaw);
    if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) {
      return res.status(400).json({ error: "bad_ym_param" });
    }

    const run = await prun.findFirst({ where: { periodYear: y, periodMonth: m } });
    if (!run) return res.status(404).json({ error: "payroll_run_not_found" });

    const lines = await getLinesForRun(run.id);
    return res.json(serializeRun(run, lines));
  } catch (e) {
    console.error("GET /api/payroll/:ym error:", e);
    return res.status(500).json({ error: "internal_error" });
  }
});

/* ============================================================================
   POST /api/payroll/run?year=YYYY&month=MM[&rerun=true] — ADMIN ONLY
   COMMISSION-ONLY (BRACKETS): sum of **daily** bracket payouts per employee.
============================================================================ */
r.post("/run", writeLimiter, requireAuth, requireAdmin, async (req, res) => {
  try {
    const parsed = zPayrollRunParams.safeParse({
      year: req.query.year,
      month: req.query.month,
    });
    if (!parsed.success) {
      return res.status(400).json({ error: "validation_error", detail: parsed.error.message });
    }
    const { year, month } = parsed.data;

    const { rerun = false } = zPayrollRerun.parse({ rerun: req.query.rerun });
    const userId: number | undefined = (req as any).user?.id;

    // Period range: [start, end)
    const start = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0));
    const end   = new Date(Date.UTC(month === 12 ? year + 1 : year, month === 12 ? 0 : month, 1, 0, 0, 0));

    const capPct = Number(process.env.PAYROLL_DEDUCTION_CAP_PCT ?? "100");

    const result = await prisma.$transaction(async (tx) => {
    
       // Idempotency
if (rerun) {
  // 1. Find existing runs for this period
  const runs = await tx.payrollRun.findMany({
    where: { periodYear: year, periodMonth: month },
    select: { id: true },
  });

  const runIds = runs.map(r => r.id);

  if (runIds.length > 0) {
    // 2. Delete payroll lines first (FK-safe)
    await tx.payrollLine.deleteMany({
      where: { payrollRunId: { in: runIds } },
    });

    // 3. Delete payroll runs
    await tx.payrollRun.deleteMany({
      where: { id: { in: runIds } },
    });
  }
} else {
  let already: any = null;
  try {
    already = await tx.payrollRun.findUnique({
      where: { unique_period: { periodYear: year, periodMonth: month } },
      select: { id: true },
    });
  } catch {
    already = await tx.payrollRun.findFirst({
      where: { periodYear: year, periodMonth: month },
      select: { id: true },
    });
  }
  if (already) {
    const err: any = new Error("RUN_EXISTS");
    err.code = "RUN_EXISTS";
    throw err;
  }
}



      // Active employees
      const employees = await tx.employee.findMany({
        where: { active: true },
        orderBy: { id: "asc" },
        select: { id: true },
      });

      if (!sded) throw new Error("No deduction table (salaryDeduction or deduction) present.");

      // Load default bracket plans
      const [insidePlan, fieldPlan] = await Promise.all([
        getDefaultPlan(CommissionRole.INSIDE),
        getDefaultPlan(CommissionRole.FIELD),
      ]);
      const insideBr = parseBracketsJson(insidePlan?.bracketsJson);
      const fieldBr  = parseBracketsJson(fieldPlan?.bracketsJson);

      // Aggregate daily data (with adjustments applied)
      const [insideMap, fieldMap] = await getDailySalesWithAdjustments(
        start,
        end,
        getInsideDailyNet,
        getFieldDailyCash
      );

      const fieldDispatchDays = await getFieldDispatchDays(start, end);

      // Total deductions up to end
      const grouped = await (sded as any).groupBy({
        by: ["employeeId"],
        _sum: { amount: true },
        where: { date: { lt: end } },
      } as any);
      const byEmpDeductions: Record<number, number> = Object.create(null);
      grouped.forEach((g: any) => (byEmpDeductions[g.employeeId] = Number(g._sum.amount || 0)));

      // Sum already applied in prior runs
      const prevRuns = await tx.payrollRun.findMany({
        where: {
          OR: [{ periodYear: { lt: year } }, { periodYear: year, periodMonth: { lt: month } }],
        },
        select: { id: true },
      });
      const prevIds = prevRuns.map((r: any) => r.id);

      const byEmpApplied: Record<number, number> = Object.create(null);
      if (prevIds.length) {
        let prevLines: any[] = [];
        try {
          prevLines = await (tx as any).payrollLine.groupBy({
            by: ["employeeId"],
            _sum: { deductionsApplied: true },
            where: { payrollRunId: { in: prevIds } },
          } as any);
        } catch {
          prevLines = await (tx as any).payrollLine.groupBy({
            by: ["employeeId"],
            _sum: { deductionsApplied: true },
            where: { runId: { in: prevIds } },
          } as any);
        }
        prevLines.forEach((l: any) => (byEmpApplied[l.employeeId] = Number(l._sum.deductionsApplied || 0)));
      }

      // Create run
      const runData: any = { periodYear: year, periodMonth: month, runAt: new Date() };
      if (userId !== undefined && userId !== null) runData.createdByUserId = userId;
      const run = await tx.payrollRun.create({ data: runData });

      // Compute lines: SUM of **daily bracket payouts** (inside + field)
      const toCreate = employees.map((e: any) => {
        const perDayInside = insideMap.get(e.id) ?? new Map<string, number>();
        const perDayField  = fieldMap.get(e.id)  ?? new Map<string, number>();

        let insideTotal = 0;
        for (const amt of perDayInside.values()) {
          const b = matchBracket(insideBr, Number(amt) || 0);
          if (b) insideTotal += b.fixed;
        }

        let fieldTotal = 0;
        for (const amt of perDayField.values()) {
          const b = matchBracket(fieldBr, Number(amt) || 0);
          if (b) fieldTotal += b.fixed;
        }

        const gross = insideTotal + fieldTotal;

        const totalDed = byEmpDeductions[e.id] || 0;
        const applied  = byEmpApplied[e.id] || 0;
        const outstanding = Math.max(0, totalDed - applied);

        const capAbs = capPct >= 100 ? Number.POSITIVE_INFINITY : Math.floor((capPct / 100) * gross);
        const cappedOutstanding = Math.min(outstanding, isFinite(capAbs) ? capAbs : outstanding);

        const deductionsApplied = Math.min(cappedOutstanding, gross);
        const netPay = Math.max(0, gross - deductionsApplied);
        const carryForward = Math.max(0, outstanding - deductionsApplied);

        const noteBits: string[] = [];
        noteBits.push("commission-only:daily-brackets");
        if (insideTotal > 0) noteBits.push("inside:fixed-brackets");
        if (fieldTotal  > 0) noteBits.push("field:fixed-brackets");
        if (carryForward > 0) noteBits.push("carryForward");

        return {
          payrollRunId: run.id,
          employeeId: e.id,
          gross,
          deductionsApplied,
          netPay,
          carryForward,
          note: noteBits.join(","),
        };
      });

      // Insert lines (typed path then legacy FK)
      if (toCreate.length) {
        try {
          await tx.payrollLine.createMany({
            data: toCreate.map((l) => ({
              payrollRunId: l.payrollRunId,
              employeeId: l.employeeId,
              gross: l.gross as any,
              deductionsApplied: l.deductionsApplied as any,
              netPay: l.netPay as any,
              carryForward: l.carryForward as any,
              note: l.note,
            })),
          });
        } catch {
          await (tx as any).payrollLine.createMany({
            data: toCreate.map((l) => ({
              runId: l.payrollRunId,       // legacy FK path
              employeeId: l.employeeId,
              gross: l.gross,
              deductionsApplied: l.deductionsApplied,
              netPay: l.netPay,
              carryForward: l.carryForward,
              note: l.note,
            })),
          } as any);
        }
      }

      const createdLines = await getLinesForRun(run.id);
      return serializeRun(run, createdLines);
    });

    // notify clients that commission data changed
    try { broadcast("commission:changed", { year, month, runId: result.id }); } catch {}

    return res.status(201).json(result);
  } catch (e: any) {
    if (e?.code === "RUN_EXISTS") return res.status(409).json({ error: "payroll_already_exists" });
    if (e?.code === "P2002") return res.status(409).json({ error: "payroll_already_exists" });
    if (e?.name === "ZodError") {
      return res.status(400).json({ error: "validation_error", detail: e.message });
    }
    console.error("POST /api/payroll/run error:", e);
    return res.status(500).json({ error: "internal_error" });
  }
});

/* ============================================================================
   NEW: GET /api/payroll/preview/inside-daily
   - Commission preview for one INSIDE waiter for a single day
   - Aggregates ALL shifts that day (not just one shift)
   - Params: employeeId (required), date=YYYY-MM-DD (optional, defaults to Nairobi today)
============================================================================ */
r.get("/preview/inside-daily", async (req, res) => {
  try {
    const employeeId = Number(req.query.employeeId);
    if (!employeeId) {
      return res.status(400).json({ error: "employee_id_required" });
    }

    const rawDate = typeof req.query.date === "string" ? req.query.date : "";
    const ymd =
      rawDate && /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
        ? rawDate
        : ymdTodayNairobi();

    // Build [start, end) range for that calendar day
    const start = dateOnlyToUtc(ymd);
    const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);

    // Inside daily net - fetch raw data and apply adjustments if present
    const insideMap = await getInsideDailyNet(start, end); // Map<empId, Map<dateISO, net>>
    
    // Apply adjustments for this specific employee/date
    const adjustments = await getDailySalesAdjustments(start, end);
    const empAdjustments = adjustments.get(employeeId);
    const adjustmentKey = `INSIDE:${ymd}`;
    const adjustment = empAdjustments?.get(adjustmentKey);
    
    const perDayMap = insideMap.get(employeeId) ?? new Map<string, number>();
    const rawNet = perDayMap.get(ymd) ?? 0;
    
    // Calculate true final: rawNet + (target - original)
    // This ensures new sales are added on top of edited value
    let dailyNet = Number(rawNet);
    if (adjustment) {
      const offset = adjustment.target - adjustment.original;
      dailyNet = dailyNet + offset;
    }

    // Load INSIDE commission plan and brackets
    const plan = await getDefaultPlan(CommissionRole.INSIDE);
    const brackets = parseBracketsJson(plan?.bracketsJson);

    const bracket = matchBracket(brackets, dailyNet);
    const commission = bracket ? bracket.fixed : 0;

    // Find "next target" bracket above current dailyNet (if any)
    let nextTarget: { atSales: number; commission: number } | null = null;
    if (brackets.length) {
      const sorted = [...brackets].sort((a, b) => a.min - b.min);
      const next = sorted.find((b) => dailyNet < b.min);
      if (next) {
        nextTarget = { atSales: next.min, commission: next.fixed };
      }
    }

    return res.json({
      ok: true,
      date: ymd,
      employeeId,
      dailyNet,
      // alias for any older frontend that treated this as "sales"
      sales: dailyNet,
      commission,
      bracket,
      nextTarget,
    });
  } catch (e) {
    console.error("GET /api/payroll/preview/inside-daily error:", e);
    return res.status(500).json({ error: "internal_error" });
  }
});


/* ============================================================================
   NEW: GET /api/payroll/preview/inside-monthly
   - Monthly payroll preview for INSIDE employees
   - Read-only, mirrors payroll run logic
============================================================================ */
r.get("/preview/inside-monthly", async (req, res) => {
  try {
    const year = Number(req.query.year);
    const month = Number(req.query.month);

    if (!year || !month || month < 1 || month > 12) {
      return res.status(400).json({ error: "bad_ym_param" });
    }

    // Nairobi month boundaries
    const periodStart = new Date(Date.UTC(year, month - 1, 1));
    const periodEnd = new Date(Date.UTC(year, month, 0, 23, 59, 59));

    // Load default INSIDE commission plan
    const insidePlan = await prisma.commissionPlan.findFirst({
      where: { role: "INSIDE", isDefault: true },
    });

    if (!insidePlan) {
      return res.status(500).json({ error: "no_inside_plan" });
    }

    const brackets = insidePlan.bracketsJson as {
      min: number;
      max: number;
      fixed: number;
    }[];

    function commissionFor(amount: number): number {
      for (const b of brackets) {
        if (amount >= b.min && amount <= b.max) return b.fixed;
      }
      return 0;
    }

    // 1. Fetch all CLOSED INSIDE shifts in month
    const shifts = await prisma.shift.findMany({
      where: {
        waiterType: "INSIDE",
        closedAt: { not: null },
        date: { gte: periodStart, lte: periodEnd },
      },
      select: {
        employeeId: true,
        date: true,
        netSales: true,
      },
    });

    // Group netSales per employee per day
    const dailySales = new Map<string, number>();

    for (const s of shifts) {
      if (!s.employeeId || !Number(s.netSales)) continue;
      const day = new Date(s.date).toLocaleDateString("en-CA", {
        timeZone: "Africa/Nairobi"
      });
      const key = `${s.employeeId}:${day}`;
      dailySales.set(key, (dailySales.get(key) ?? 0) + Number(Number(s.netSales)));
    }


    const commissionByEmployee = new Map<number, number>();
    const daysWorkedByEmployee = new Map<number, number>();

   const allKeys = new Set<string>(dailySales.keys());

for (const key of allKeys) {
  const [employeeIdStr, day] = key.split(":");
  const employeeId = Number(employeeIdStr);

  const totalSales = dailySales.get(key) ?? 0;
  const adjustedSales = totalSales;

  const commission = commissionFor(adjustedSales);
  if (commission <= 0) continue;

  commissionByEmployee.set(
    employeeId,
    (commissionByEmployee.get(employeeId) ?? 0) + commission
  );

  daysWorkedByEmployee.set(
    employeeId,
    (daysWorkedByEmployee.get(employeeId) ?? 0) + 1
  );
}

    // 3. Load employees
    const employees = await prisma.employee.findMany({
      where: { id: { in: [...commissionByEmployee.keys()] } },
      select: { id: true, name: true, type: true },
    });

    const lines = employees.map(e => {
      const gross = Number((commissionByEmployee.get(e.id) ?? 0).toFixed(2));
      return {
        employeeId: e.id,
        name: e.name,
        role: e.type,
        gross,
        deductions: 0,
        net: gross,
        days: daysWorkedByEmployee.get(e.id) ?? 0,
      };
    });

    return res.json({
      period: `${year}-${String(month).padStart(2, "0")}`,
      employees: lines,
      totalGross: lines.reduce((s, l) => s + l.gross, 0),
    });
  } catch (e) {
    console.error("GET /api/payroll/preview/inside-monthly error:", e);
    return res.status(500).json({ error: "internal_error" });
  }
});


/* ============================================================================
   NEW: GET /api/payroll/preview/field-monthly
   - Monthly payroll preview for FIELD employees
   - Read-only, mirrors payroll run logic
============================================================================ */
r.get("/preview/field-monthly", async (req, res) => {
  try {
    const year = Number(req.query.year);
    const month = Number(req.query.month);

    if (!year || !month || month < 1 || month > 12) {
      return res.status(400).json({ error: "bad_ym_param" });
    }

    // Period range [start, end)
    const start = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0));
    const end   = new Date(Date.UTC(month === 12 ? year + 1 : year, month === 12 ? 0 : month, 1, 0, 0, 0));

    // Load FIELD commission plan (same as payroll run)
    const plan = await getDefaultPlan(CommissionRole.FIELD);
    if (!plan) {
      return res.status(500).json({ error: "no_field_plan" });
    }

    const brackets = parseBracketsJson(plan.bracketsJson);

    // Aggregate FIELD daily cash (REUSED LOGIC)
    const fieldMap = await getFieldDailyCash(start, end);

    const fieldDispatchDays = await getFieldDispatchDays(start, end);
    // Map<empId, Map<dateISO, cash>>

    // Fetch and apply adjustments for FIELD employees
    const adjustments = await getDailySalesAdjustments(start, end);

    const commissionByEmployee = new Map<number, number>();
    const daysWorkedByEmployee = new Map<number, number>();

   

    const allEmployeeIds = new Set([
  ...fieldDispatchDays.keys(),
  ...fieldMap.keys()
]);

for (const employeeId of allEmployeeIds) {

  const dispatchDaysSet = fieldDispatchDays.get(employeeId) ?? new Set<string>();

  // ✅ correct days worked
  const daysWorked = dispatchDaysSet.size;
  daysWorkedByEmployee.set(employeeId, daysWorked);

  // commission logic stays same
  const perDay = fieldMap.get(employeeId) ?? new Map<string, number>();

  for (const [dateKey, cash] of perDay.entries()) {
    const empAdjustments = adjustments.get(employeeId);
    const adjustmentKey = `FIELD:${dateKey}`;
    const adj = empAdjustments?.get(adjustmentKey);

    let adjustedCash = cash;
    if (adj) {
      const offset = adj.target - adj.original;
      adjustedCash = cash + offset;
    }

    const b = matchBracket(brackets, Number(adjustedCash) || 0);
    if (!b) continue;

    commissionByEmployee.set(
      employeeId,
      (commissionByEmployee.get(employeeId) ?? 0) + b.fixed
    );
  }
}

    // Load employees
    const employees = await prisma.employee.findMany({
      where: { id: { in: [...commissionByEmployee.keys()] } },
      select: { id: true, name: true, type: true },
    });

    const lines = employees.map(e => {
      const gross = Number((commissionByEmployee.get(e.id) ?? 0).toFixed(2));
      return {
        employeeId: e.id,
        name: e.name,
        role: e.type,
        gross,
        deductions: 0,
        net: gross,
        days: daysWorkedByEmployee.get(e.id) ?? 0,
      };
    });

    return res.json({
      period: `${year}-${String(month).padStart(2, "0")}`,
      employees: lines,
      totalGross: lines.reduce((s, l) => s + l.gross, 0),
    });
  } catch (e) {
    console.error("GET /api/payroll/preview/field-monthly error:", e);
    return res.status(500).json({ error: "internal_error" });
  }
});



export default r;
