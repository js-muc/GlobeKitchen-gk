// apps/api/src/routes/reports.ts
import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { getFinalSales, getDailySalesAdjustments } from "../lib/sales.js";
import { parseBracketsJson, matchBracket, getDefaultPlan } from "../lib/commission.js";

const $ = prisma as any;  // Delegate for dynamic model access
const dailyAdj = $.dailySalesAdjustment as any;  // DailySalesAdjustment

const r = Router();

/* ----------------------- Helpers ----------------------- */
function toInt(v: any, d: number) {
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
}

function getPageParams(q: any) {
  // Only paginate if page OR pageSize/limit is provided (preserve original behavior)
  const hasPaging = q.page !== undefined || q.pageSize !== undefined || q.limit !== undefined;

  const page = Math.max(1, toInt(q.page ?? 1, 1));
  const rawLimit = q.limit ?? q.pageSize ?? 20; // accept alias in INPUT
  const limit = Math.min(100, Math.max(1, toInt(rawLimit, 20)));

  const skip = (page - 1) * limit;
  const take = limit;

  return { hasPaging, page, limit, skip, take };
}

function pageMeta(total: number, page: number, limit: number) {
  const pages = Math.max(1, Math.ceil((total || 0) / (limit || 1)));
  return {
    total,
    page,
    limit, // normalized (no pageSize in meta)
    pages,
    hasNext: page < pages,
    hasPrev: page > 1,
  };
}

/* ----------------------- Type-safe snapshot helpers ----------------------- */
/**
 * Snapshot stored in shift.cashup.snapshot is a JSON column.
 * Its TypeScript type is a JsonValue (union). Accessing properties
 * directly causes TS errors. Use runtime checks first.
 */
function isObject(v: any): v is Record<string, any> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

/** Safely extract commission.amount from a snapshot, or 0 */
function getCommissionFromSnapshot(snapshot: any): number {
  try {
    if (!isObject(snapshot)) return 0;

    // candidate root where commission info might live
    let c: any = snapshot?.commission ?? (isObject(snapshot) ? (snapshot?.cashup?.snapshot?.commission ?? null) : null) ?? snapshot;

    // if it's directly a number
    if (typeof c === "number") return Number.isFinite(c) ? c : 0;
    // if it's string like "120.00"
    if (typeof c === "string") {
      const n = Number(c);
      return Number.isFinite(n) ? n : 0;
    }

    // search for likely numeric fields (shallow first, then one-level recursion)
    const candidates = ["amount","total","commission","value","commissionAmount","gross","sum"];

    function findNumeric(obj: any): number | null {
      if (obj == null) return null;
      if (typeof obj === "number") return Number.isFinite(obj) ? obj : null;
      if (typeof obj === "string") {
        const n = Number(obj);
        return Number.isFinite(n) ? n : null;
      }
      if (typeof obj !== "object") return null;

      // shallow scan for obvious keys
      for (const k of Object.keys(obj)) {
        const lk = k.toLowerCase();
        if (candidates.includes(lk) || candidates.some(x => lk.includes(x))) {
          try {
            const v = obj[k];
            if (typeof v === "number" && Number.isFinite(v)) return v;
            const n = Number(v);
            if (Number.isFinite(n)) return n;
          } catch {}
        }
      }

      // one-level recursive scan (avoid deep recursion / perf cost)
      for (const k of Object.keys(obj)) {
        try {
          const v = obj[k];
          if (v && typeof v === "object") {
            // shallow recursive call
            for (const kk of Object.keys(v)) {
              const lv = kk.toLowerCase();
              if (candidates.includes(lv) || candidates.some(x => lv.includes(x))) {
                const vv = v[kk];
                if (typeof vv === "number" && Number.isFinite(vv)) return vv;
                const nn = Number(vv);
                if (Number.isFinite(nn)) return nn;
              }
            }
            // also try numeric value directly
            if (typeof v === "number" && Number.isFinite(v)) return v;
            const n = Number(v);
            if (Number.isFinite(n)) return n;
          }
        } catch {}
      }

      return null;
    }

    const found = findNumeric(c);
    return found != null ? Number(found) : 0;
  } catch {
    return 0;
  }
}

/* ----------------------- Daily Sales Adjustments Helper (true final model) - imported from shared lib ----------------------- */

/* ----------------------- /reports/overview ----------------------- */
/**
 * GET /api/reports/overview
 * Lightweight dashboard summary:
 * - employeesCount
 * - menuItemsCount
 * - stockMovementsToday / stockMovementsMonth
 * - payroll runs in last 90 days + last run stamp
 * - server time
 *
 * NOTE: Payroll is commission-only; this route stays public as before.
 */
r.get("/overview", async (req, res) => {
  try {
    const now = new Date();
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const ninetyDaysAgo = new Date(now.getTime() - 1000 * 60 * 60 * 24 * 90);

    const [
      employeesCount,
      menuItemsCount,
      stockMovementsToday,
      stockMovementsMonth,
      payrollRunsCount,
      lastPayrollRun
    ] = await Promise.all([
      prisma.employee.count(),
      prisma.menuItem.count(),
      prisma.stockMovement.count({ where: { createdAt: { gte: startOfDay } } }),
      prisma.stockMovement.count({ where: { createdAt: { gte: startOfMonth } } }),
      prisma.payrollRun.count({ where: { createdAt: { gte: ninetyDaysAgo } } }),
      prisma.payrollRun.findFirst({
        orderBy: { createdAt: "desc" },
        select: { id: true, createdAt: true },
      }),
    ]);

    return res.json({
      ok: true,
      now: now.toISOString(),
      employeesCount,
      menuItemsCount,
      stockMovementsToday,
      stockMovementsMonth,
      payroll: {
        runsLast90d: payrollRunsCount,
        lastRun: lastPayrollRun ?? null,
      },
    });
  } catch (e: any) {
    console.error("GET /reports/overview error:", e);
    return res.status(500).json({ error: "failed_to_generate_overview", detail: e?.message });
  }
});

/* ----------------------- /reports/financial-summary ----------------------- */
r.get("/financial-summary", async (req, res) => {
  const year = Number(req.query.year);
const month = req.query.month ? Number(req.query.month) : null;

if (!year || Number.isNaN(year)) {
  return res.status(400).json({ error: "year_required" });
}

if (month !== null && (month < 1 || month > 12)) {
  return res.status(400).json({ error: "invalid_month" });
}

// Monthly range
const monthStart = month
  ? new Date(Date.UTC(year, month - 1, 1))
  : null;

const monthEnd = month
  ? new Date(Date.UTC(year, month, 1))
  : null;

// Annual range
const yearStart = new Date(Date.UTC(year, 0, 1));
const yearEnd   = new Date(Date.UTC(year + 1, 0, 1));


async function salesBetween(start: Date, end: Date) {
  const employees = await prisma.employee.findMany({
    select: { id: true }
  });

  let total = 0;

  for (const emp of employees) {
    const val = await getFinalSales(emp.id, start, end);
    total += val;
  }

  return total;
}


const monthlySales = month
  ? await salesBetween(monthStart!, monthEnd!)
  : 0;

const annualSales = await salesBetween(yearStart, yearEnd);

async function commissionsBetween(start: Date, end: Date) {
  // Calculate commissions on-the-fly (same as payroll preview APIs)
  // This calculates commissions based on sales and brackets without needing "Apply" step
  
  // Get default commission plans
  const insidePlan = await getDefaultPlan("INSIDE");
  const fieldPlan = await getDefaultPlan("FIELD");

  // Parse brackets using shared utility
  const insideBrackets = parseBracketsJson(insidePlan?.bracketsJson);
  const fieldBrackets = parseBracketsJson(fieldPlan?.bracketsJson);

  // INSIDE: Calculate from closed shifts (same as payroll preview)
  const insideShifts = await prisma.shift.findMany({
    where: {
      waiterType: "INSIDE",
      closedAt: { not: null },
      date: { gte: start, lt: end },
    },
    select: { employeeId: true, date: true, netSales: true },
  });

  // Group netSales per employee per day
  const insideDaily = new Map<string, number>();
  for (const s of insideShifts) {
    if (!s.employeeId || !Number(s.netSales)) continue;
    const day = String(s.date).slice(0, 10);
    const key = `${s.employeeId}:${day}`;
    insideDaily.set(key, (insideDaily.get(key) || 0) + Number(Number(s.netSales)));
  }

  let insideTotal = 0;
  for (const [, dailySales] of insideDaily.entries()) {
    const bracket = matchBracket(insideBrackets, dailySales);
    insideTotal += bracket ? bracket.fixed : 0;
  }

  // FIELD: Calculate from FieldReturn (same as payroll preview)
  const fieldRows = await prisma.$queryRawUnsafe<any[]>(`
    SELECT fd."waiterId" AS "waiterId",
           DATE(fd."date") AS "day",
           COALESCE(SUM(fr."cashCollected"),0) AS "cash"
    FROM "FieldReturn" fr
    JOIN "FieldDispatch" fd ON fd.id = fr."dispatchId"
    WHERE fd."date" >= $1 AND fd."date" < $2
    GROUP BY fd."waiterId", DATE(fd."date")
  `, start, end);

  let fieldTotal = 0;
  const fieldDaily = new Map<string, number>();
  for (const r of fieldRows) {
    const key = `${r.waiterId}:${String(r.day).slice(0, 10)}`;
    fieldDaily.set(key, (fieldDaily.get(key) || 0) + Number(r.cash));
  }
  for (const [, dailyCash] of fieldDaily.entries()) {
    const bracket = matchBracket(fieldBrackets, dailyCash);
    fieldTotal += bracket ? bracket.fixed : 0;
  }

  return insideTotal + fieldTotal;
}

const monthlyCommissions = month
  ? await commissionsBetween(monthStart!, monthEnd!)
  : 0;

const annualCommissions = await commissionsBetween(yearStart, yearEnd);

return res.json({
  period: { year, month },
  monthly: {
    sales: monthlySales,
    commissions: monthlyCommissions,
  },
  annual: {
    sales: annualSales,
    commissions: annualCommissions,
  },
});

});


/* ----------------------- /reports/stock ----------------------- */
/**
 * GET /api/reports/stock
 *   â†’ all items with stockOnHand (optionally paginated with ?page=&limit=; pageSize alias accepted)
 * GET /api/reports/stock?itemId=18
 *   â†’ single item (includes name)
 */
r.get("/stock", async (req, res) => {
  const itemId = req.query.itemId ? Number(req.query.itemId) : undefined;

  try {
    // ----- Single item (preserved behavior) -----
    if (!Number.isNaN(itemId) && itemId !== undefined) {
      const rows = await prisma.$queryRaw<
        { itemId: number; name: string; stockOnHand: number | null }[]
      >`
        WITH
        sm AS (
          SELECT
            SUM(CASE WHEN "direction"='IN'  THEN "quantity" ELSE 0 END) AS in_qty,
            SUM(CASE WHEN "direction"='OUT' THEN "quantity" ELSE 0 END) AS out_qty
          FROM "StockMovement" WHERE "itemId" = ${itemId}
        ),
        ts AS (SELECT SUM("qty") AS sale_qty FROM "TableSale" WHERE "itemId"=${itemId}),
        fd AS (SELECT SUM("qtyDispatched") AS disp_qty FROM "FieldDispatch" WHERE "itemId"=${itemId}),
        fr AS (
          SELECT
            SUM(fr."qtyReturned") AS ret_qty,
            SUM(fr."lossQty")     AS loss_qty
          FROM "FieldReturn" fr
          JOIN "FieldDispatch" fd2 ON fd2.id = fr."dispatchId"
          WHERE fd2."itemId" = ${itemId}
        )
        SELECT mi.id AS "itemId", mi.name,
          COALESCE(sm.in_qty,0)
        - COALESCE(sm.out_qty,0)
        - COALESCE(ts.sale_qty,0)
        - COALESCE(fd.disp_qty,0)
        + COALESCE(fr.ret_qty,0)
        - COALESCE(fr.loss_qty,0) AS "stockOnHand"
        FROM "MenuItem" mi
        LEFT JOIN sm ON TRUE
        LEFT JOIN ts ON TRUE
        LEFT JOIN fd ON TRUE
        LEFT JOIN fr ON TRUE
        WHERE mi.id = ${itemId};
      `;
      const r0 = rows[0] ?? { itemId, name: "", stockOnHand: 0 };
      const n = Number(r0.stockOnHand ?? 0);
      return res.json({
        itemId: r0.itemId,
        name: r0.name,
        stockOnHand: Number.isFinite(n) ? n : 0,
      });
    }

    // ----- All items (with optional pagination) -----
    const { hasPaging, page, limit, skip, take } = getPageParams(req.query);

    if (!hasPaging) {
      const rows = await prisma.$queryRaw<
        { itemId: number; name: string; stockOnHand: number | null }[]
      >`
        WITH sm AS (
          SELECT "itemId",
            SUM(CASE WHEN "direction"='IN'  THEN "quantity" ELSE 0 END) AS in_qty,
            SUM(CASE WHEN "direction"='OUT' THEN "quantity" ELSE 0 END) AS out_qty
          FROM "StockMovement" GROUP BY "itemId"
        ),
        ts AS (SELECT "itemId", SUM("qty") AS sale_qty FROM "TableSale" GROUP BY "itemId"),
        fd AS (SELECT "itemId", SUM("qtyDispatched") AS disp_qty FROM "FieldDispatch" GROUP BY "itemId"),
        fr AS (
          SELECT fd2."itemId",
                 SUM(fr."qtyReturned") AS ret_qty,
                 SUM(fr."lossQty")     AS loss_qty
          FROM "FieldReturn" fr
          JOIN "FieldDispatch" fd2 ON fd2.id = fr."dispatchId"
          GROUP BY fd2."itemId"
        )
        SELECT mi.id AS "itemId", mi.name,
          COALESCE(sm.in_qty,0)
        - COALESCE(sm.out_qty,0)
        - COALESCE(ts.sale_qty,0)
        - COALESCE(fd.disp_qty,0)
        + COALESCE(fr.ret_qty,0)
        - COALESCE(fr.loss_qty,0) AS "stockOnHand"
        FROM "MenuItem" mi
        LEFT JOIN sm ON sm."itemId" = mi.id
        LEFT JOIN ts ON ts."itemId" = mi.id
        LEFT JOIN fd ON fd."itemId" = mi.id
        LEFT JOIN fr ON fr."itemId" = mi.id
        ORDER BY mi.name ASC;
      `;
      return res.json(rows.map((r: { itemId: number; name: string; stockOnHand: number | null }) => ({ ...r, stockOnHand: Number(r.stockOnHand ?? 0) })));
    }

    // Paginated list
    const [rows, total] = await Promise.all([
      prisma.$queryRaw<
        { itemId: number; name: string; stockOnHand: number | null }[]
      >`
        WITH sm AS (
          SELECT "itemId",
            SUM(CASE WHEN "direction"='IN'  THEN "quantity" ELSE 0 END) AS in_qty,
            SUM(CASE WHEN "direction"='OUT' THEN "quantity" ELSE 0 END) AS out_qty
          FROM "StockMovement" GROUP BY "itemId"
        ),
        ts AS (SELECT "itemId", SUM("qty") AS sale_qty FROM "TableSale" GROUP BY "itemId"),
        fd AS (SELECT "itemId", SUM("qtyDispatched") AS disp_qty FROM "FieldDispatch" GROUP BY "itemId"),
        fr AS (
          SELECT fd2."itemId",
                 SUM(fr."qtyReturned") AS ret_qty,
                 SUM(fr."lossQty")     AS loss_qty
          FROM "FieldReturn" fr
          JOIN "FieldDispatch" fd2 ON fd2.id = fr."dispatchId"
          GROUP BY fd2."itemId"
        )
        SELECT mi.id AS "itemId", mi.name,
          COALESCE(sm.in_qty,0)
        - COALESCE(sm.out_qty,0)
        - COALESCE(ts.sale_qty,0)
        - COALESCE(fd.disp_qty,0)
        + COALESCE(fr.ret_qty,0)
        - COALESCE(fr.loss_qty,0) AS "stockOnHand"
        FROM "MenuItem" mi
        LEFT JOIN sm ON sm."itemId" = mi.id
        LEFT JOIN ts ON ts."itemId" = mi.id
        LEFT JOIN fd ON fd."itemId" = mi.id
        LEFT JOIN fr ON fr."itemId" = mi.id
        ORDER BY mi.name ASC
        LIMIT ${take} OFFSET ${skip};
      `,
      prisma.menuItem.count(),
    ]);

    const normalized = rows.map((r: { itemId: number; name: string; stockOnHand: number | null }) => ({ ...r, stockOnHand: Number(r.stockOnHand ?? 0) }));
    return res.json({
      data: normalized,
      meta: pageMeta(total, page, limit),
    });
  } catch (e: any) {
    console.error("GET /reports/stock error:", e);
    return res.status(500).json({ error: "failed_to_generate_stock_report", detail: e?.message });
  }
});

/* ----------------------- /reports/sales ----------------------- */
/**
 * GET /api/reports/sales?date=YYYY-MM-DD
 * Optionally filter by waiterId: /api/reports/sales?date=...&waiterId=1
 * Returns aggregate totals for the day (table sales + field ops).
 * NOTE: Payroll is commission-only; these figures are sales inputs to commission, not fixed salaries.
 */
r.get("/sales", async (req, res) => {
  try {
    const day = req.query.date ? new Date(String(req.query.date)) : new Date();
    const start = new Date(day); start.setHours(0, 0, 0, 0);
    const end   = new Date(day); end.setHours(23, 59, 59, 999);

    const waiterId = req.query.waiterId ? Number(req.query.waiterId) : undefined;

    // ----- TABLE SALES (accurate sums) -----
    const tableSqlBase = `
      SELECT
        COALESCE(SUM("qty"), 0)                                   AS "qty",
        COALESCE(SUM("qty" * "priceEach"), 0)                     AS "gross",
        COALESCE(SUM("discount"), 0)                              AS "discount",
        COALESCE(SUM("lossQty"), 0)                               AS "lossQty"
      FROM "TableSale"
      WHERE "date" >= $1 AND "date" <= $2
    `;
    const tableSql = waiterId
      ? tableSqlBase + ` AND "waiterId" = $3`
      : tableSqlBase;

    const tableParams = waiterId ? [start, end, waiterId] : [start, end];
    const [tableAgg] = await prisma.$queryRawUnsafe<any[]>(tableSql, ...tableParams);

    // ----- FIELD DISPATCH (accurate sums) -----
    const fdSqlBase = `
      SELECT
        COALESCE(SUM("qtyDispatched"), 0)                         AS "dispatchedQty",
        COALESCE(SUM("qtyDispatched" * COALESCE("priceEach",0)), 0) AS "dispatchedValue"
      FROM "FieldDispatch"
      WHERE "date" >= $1 AND "date" <= $2
    `;
    const fdSql = waiterId
      ? fdSqlBase + ` AND "waiterId" = $3`
      : fdSqlBase;

    const fdParams = waiterId ? [start, end, waiterId] : [start, end];
    const [dispatchAgg] = await prisma.$queryRawUnsafe<any[]>(fdSql, ...fdParams);

    // ----- FIELD RETURN (not filtered by waiter; totals for the day) -----
    const [returnAgg] = await prisma.$queryRawUnsafe<any[]>(`
      SELECT
        COALESCE(SUM("qtyReturned"), 0)                           AS "returnedQty",
        COALESCE(SUM("cashCollected"), 0)                         AS "cashCollected",
        COALESCE(SUM("lossQty"), 0)                               AS "returnLossQty"
      FROM "FieldReturn"
      WHERE "createdAt" >= $1 AND "createdAt" <= $2;
    `, start, end);

    // Normalize numbers
    const tableQty        = Number(tableAgg?.qty ?? 0);
    const tableGross      = Number(tableAgg?.gross ?? 0);
    const tableDiscount   = Number(tableAgg?.discount ?? 0);
    const tableLoss       = Number(tableAgg?.lossQty ?? 0);

    const dispatchedQty   = Number(dispatchAgg?.dispatchedQty ?? 0);
    const dispatchedValue = Number(dispatchAgg?.dispatchedValue ?? 0);

    const returnedQty     = Number(returnAgg?.returnedQty ?? 0);
    const cashCollected   = Number(returnAgg?.cashCollected ?? 0);
    const returnLossQty   = Number(returnAgg?.returnLossQty ?? 0);

    return res.json({
      date: start.toISOString().slice(0, 10),
      ...(waiterId ? { waiterId } : {}),
      table: {
        qty: tableQty,
        gross: tableGross,
        discount: tableDiscount,
        lossQty: tableLoss,
        net: Math.max(tableGross - tableDiscount, 0),
      },
      field: {
        dispatchedQty,
        dispatchedValue,
        returnedQty,
        returnLossQty,
        cashCollected,
      },
    });
  } catch (e: any) {
    console.error("GET /reports/sales error:", e);
    return res.status(500).json({ error: "failed_to_generate_sales_report", detail: e?.message });
  }
});

/* ----------------------- /reports/employee/daily ----------------------- */
/**
 * GET /api/reports/employee/daily?date=YYYY-MM-DD
 * Returns per-employee snapshot for the given date (or today by default).
 * Each entry contains:
 *  - employeeId, name, type, role
 *  - inside: dailySales, commission (preview)
 *  - field: cashCollected, commission (preview)
 *  - shiftSnapshot: snapshot object from shiftCashup (if any) â€” preserves original stored snapshot
 *
 * Implementation note: this aggregates using existing queries and shift/cashup snapshots.
 * It is intentionally conservative to preserve storage semantics of your system.
 */
r.get("/employee/daily", async (req, res) => {
  try {
    const dateISO = req.query.date ? String(req.query.date) : undefined;
    const day = dateISO ? new Date(dateISO) : new Date();
    const start = new Date(day); start.setHours(0, 0, 0, 0);
    const end   = new Date(day); end.setHours(23, 59, 59, 999);

    // load employees (small set; acceptable for admin auditing)
    const employees = await prisma.employee.findMany({
      select: { id: true, name: true, role: true, type: true, phone: true },
      orderBy: { name: 'asc' }
    });

    // read date from query (string like "2025-12-01"); default to today if missing
// read date from query (string like "2025-12-01"); default to today if missing
const dateParam = String(req.query?.date ?? new Date().toISOString().slice(0, 10));
if (!/^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
  return res.status(400).json({ error: 'invalid date format; expected YYYY-MM-DD' });
}


    // fetch shifts and their cashup snapshots for the day
    // Note: we select cashup.snapshot which is a JSON column
     // treat the requested date as Nairobi local day (UTC+3)
const startLocal = new Date(Date.parse(`${dateParam}T00:00:00+03:00`));
const endLocal   = new Date(Date.parse(`${dateParam}T23:59:59.999+03:00`));

const shiftRows = await prisma.shift.findMany({
  where: {
    date: { gte: startLocal, lt: endLocal },
    closedAt: { not: null },
  },
  select: { id: true, employeeId: true, waiterType: true, netSales: true, cashup: { select: { id: true, snapshot: true } } }
});

   
    // compute field cash per waiter using dispatch date and returns (use dispatch.date window)
    const fieldRows = await prisma.$queryRawUnsafe<any[]>(`
      SELECT fd."waiterId" AS "waiterId",
             COALESCE(SUM(fr."cashCollected"),0) AS "cashCollected"
      FROM "FieldDispatch" fd
      LEFT JOIN "FieldReturn" fr ON fr."dispatchId" = fd.id
      WHERE fd."date" >= $1 AND fd."date" < $2
      GROUP BY fd."waiterId"
    `, startLocal, endLocal);

    const fieldMap = new Map<number, number>();
    (fieldRows || []).forEach((r: any) => { fieldMap.set(Number(r.waiterId), Number(r.cashCollected || 0)); });

    // Fetch daily sales adjustments for this date range
    const adjustments = await getDailySalesAdjustments(startLocal, endLocal);

    // prepare per-employee response
    const rows = employees.map((e: any) => {
      // find inside shift (if any)
      const insideShifts = shiftRows.filter((s: any) => s.employeeId === e.id && s.waiterType === 'INSIDE');
      
        let insideSales = insideShifts.reduce(
          (sum: number, s: any) => sum + Number(s.netSales || 0),
          0
       ); 
        
      
      // Apply true final adjustment: current + (target - original)
      // This ensures new sales are added on top of edited value
      const empAdj = adjustments.get(e.id);
      const insideAdjKey = `INSIDE:${dateParam}`;
      const insideAdj = empAdj?.get(insideAdjKey);
      if (insideAdj) {
        const offset = insideAdj.target - insideAdj.original;
        insideSales = insideSales + offset;
      }

      const insideCommission = insideShifts.reduce(
        (sum: number, s: any) => sum + getCommissionFromSnapshot(s?.cashup?.snapshot),
        0
      );

      // find field shift (if any) to get field commission snapshot
      const fieldShifts = shiftRows.filter((s: any) => s.employeeId === e.id && s.waiterType === 'FIELD');

      const fieldCommission = fieldShifts.reduce(
        (sum: number, s: any) => sum + getCommissionFromSnapshot(s?.cashup?.snapshot),
        0
      );
      let fieldCash = fieldMap.get(e.id) ?? 0;
      // Apply true final adjustment for FIELD: current + (target - original)
      const fieldAdjKey = `FIELD:${dateParam}`;
      const fieldAdj = empAdj?.get(fieldAdjKey);
      if (fieldAdj) {
        const fieldOffset = fieldAdj.target - fieldAdj.original;
        fieldCash = fieldCash + fieldOffset;
      }

      const shiftSnapshot = insideShifts.length > 0
        ? insideShifts[insideShifts.length - 1]?.cashup?.snapshot
        : null;

      return {
        employeeId: e.id,
        name: e.name,
        role: e.role,
        type: e.type,
        inside: { dailySales: insideSales, commission: insideCommission },
        field: { cashCollected: fieldCash, commission: fieldCommission },
        shiftSnapshot,
      };
    });

    return res.json({ date: start.toISOString().slice(0,10), items: rows });
  } catch (e: any) {
    console.error('GET /reports/employee/daily error:', e);
    return res.status(500).json({ error: 'failed_to_generate_employee_daily', detail: e?.message });
  }
});

/* ----------------------- /reports/daily-summary ----------------------- */
/**
 * GET /api/reports/daily-summary?date=YYYY-MM-DD
 * Returns authoritative daily totals:
 *  - INSIDE from Shift.netSales (closed shifts only)
 *  - FIELD from FieldReturn.cashCollected
 */
r.get("/daily-summary", async (req, res) => {
  try {
    const dateParam = String(
      req.query?.date ?? new Date().toISOString().slice(0, 10)
    );

    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
      return res.status(400).json({ error: "invalid_date_format" });
    }

    const start = new Date(Date.parse(`${dateParam}T00:00:00+03:00`));
    const end = new Date(Date.parse(`${dateParam}T23:59:59.999+03:00`));

    const employees = await prisma.employee.findMany({
      select: { id: true, name: true, type: true }
    });

    const inside: any[] = [];
    const field: any[] = [];
    let insideTotal = 0;
    let fieldTotal = 0;

    for (const emp of employees) {
      // Calculate INSIDE and FIELD separately using getFinalSales
      const total = await getFinalSales(emp.id, start, end);

      if (total === 0) continue;

      // Classify by employee type (INSIDE employees have inside sales, FIELD have field sales)
      if (emp.type === 'INSIDE') {
        inside.push({
          employeeId: emp.id,
          name: emp.name,
          netSales: total,
        });
        insideTotal += total;
      } else if (emp.type === 'FIELD') {
        field.push({
          employeeId: emp.id,
          name: emp.name,
          cashCollected: total,
        });
        fieldTotal += total;
      }
    }

    return res.json({
      date: dateParam,
      overall: {
        insideSales: insideTotal,
        fieldSales: fieldTotal,
        totalSales: insideTotal + fieldTotal,
      },
      inside,
      field,
    });

  } catch (e: any) {
    console.error("GET /reports/daily-summary error:", e);
    return res.status(500).json({
      error: "failed_to_generate_daily_summary",
      detail: e?.message,
    });
  }
});

/* ----------------------- /reports/daily-history ----------------------- */
/**
 * GET /api/reports/daily-history?from=YYYY-MM-DD&to=YYYY-MM-DD
 * Returns combined INSIDE + FIELD totals per day.
 */
r.get("/daily-history", async (req, res) => {
  try {
    const from = String(req.query.from);
    const to = String(req.query.to);

    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(from) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(to)
    ) {
      return res.status(400).json({ error: "invalid_date_range" });
    }

    const start = new Date(Date.parse(`${from}T00:00:00+03:00`));
    const end = new Date(Date.parse(`${to}T23:59:59.999+03:00`));

    const employees = await prisma.employee.findMany({
  select: { id: true, name: true }
});

const inside: any[] = [];
const field: any[] = [];

let insideTotal = 0;
let fieldTotal = 0;

for (const emp of employees) {
  const total = await getFinalSales(emp.id, start, end);

  if (total === 0) continue;

  // you can classify later if needed, for now treat as combined
  inside.push({
    employeeId: emp.id,
    name: emp.name,
    netSales: total,
  });

  insideTotal += total;
}

    // Query daily inside sales grouped by day
    const insideRows = await prisma.$queryRawUnsafe<any[]>(`
      SELECT DATE(s.date) AS day,
             COALESCE(SUM(s."netSales"), 0) AS insideTotal
      FROM "Shift" s
      WHERE s."waiterType" = 'INSIDE'
        AND s."closedAt" IS NOT NULL
        AND s.date >= $1 AND s.date < $2
      GROUP BY DATE(s.date)
      ORDER BY day
    `, start, end);

    // Query daily field sales grouped by day
    const fieldRows = await prisma.$queryRawUnsafe<any[]>(`
      SELECT DATE(fd."date") AS day,
             COALESCE(SUM(fr."cashCollected"), 0) AS fieldTotal
      FROM "FieldDispatch" fd
      LEFT JOIN "FieldReturn" fr ON fr."dispatchId" = fd.id
      WHERE fd."date" >= $1 AND fd."date" < $2
      GROUP BY DATE(fd."date")
      ORDER BY day
    `, start, end);

    // Merge results safely
    const map = new Map<string, { inside: number; field: number }>();

    insideRows.forEach((r: any) => {
      const key = r.day.toISOString().slice(0, 10);
      map.set(key, {
        inside: Number(r.insideTotal || 0),
        field: 0,
      });
    });

    fieldRows.forEach((r: any) => {
      const key = r.day.toISOString().slice(0, 10);
      const existing = map.get(key);
      if (existing) {
        existing.field = Number(r.fieldTotal || 0);
      } else {
        map.set(key, {
          inside: 0,
          field: Number(r.fieldTotal || 0),
        });
      }
    });

    const result = Array.from(map.entries())
      .map(([date, v]) => ({
        date,
        insideSales: v.inside,
        fieldSales: v.field,
        totalSales: v.inside + v.field,
      }))
      .sort((a, b) => a.date.localeCompare(b.date));

    return res.json(result);

  } catch (e: any) {
    console.error("GET /reports/daily-history error:", e);
    return res.status(500).json({
      error: "failed_to_generate_daily_history",
      detail: e?.message,
    });
  }
});

export default r;

