import { Router, Request, Response } from "express";

import { prisma } from "../lib/prisma.js";
import { getFinalSales } from "../lib/sales.js";
import { parseBracketsJson, matchBracket, getDefaultPlan } from "../lib/commission.js";

const router = Router();

function monthRange(year: number, month1to12: number) {
  const start = new Date(year, month1to12 - 1, 1, 0, 0, 0, 0);
  const end   = new Date(year, month1to12, 0, 23, 59, 59, 999); // last day of month
  return { start, end };
}

/**
 * POST /api/payroll/run?year=YYYY&month=MM[&overwrite=true]
 *
 * Strategy
 * - Gather all FIELD dispatches in month that have a return.
 * - For each dispatch: soldQty = qtyDispatched - qtyReturned - lossQty
 *   soldAmount = soldQty * priceEach
 *   commission = bracket(soldAmount)
 * - Sum commission per employee => gross
 * - Sum SalaryDeductions per employee in the month => deductionsApplied
 * - carryForward = max(0, deductionsApplied - gross)
 * - netPay = max(0, gross - deductionsApplied)
 * - Create a unique PayrollRun(periodYear, periodMonth) with PayrollLine rows.
 *   If run exists:
 *     - if overwrite=true, delete it then recreate.
 *     - else 409 with existing run.
 */
router.post("/run", async (req: Request, res: Response) => {
  try {
    const year = Number(req.query.year);
    const month = Number(req.query.month);
    // accept either ?overwrite=true or ?rerun=true (backwards-compatibility)
    const qOverwrite = String(req.query.overwrite ?? "").toLowerCase();
    const qRerun = String(req.query.rerun ?? "").toLowerCase();
    const overwrite = qOverwrite === "true" || qRerun === "true";


    if (!year || !month || Number.isNaN(year) || Number.isNaN(month) || month < 1 || month > 12) {
      return res.status(400).json({ error: "year and month are required (month 1..12)" });
    }

    

    const { start, end } = monthRange(year, month);

    // 1) Get FIELD dispatches with returns in the month
    const dispatches = await prisma.fieldDispatch.findMany({
      where: { date: { gte: start, lte: end } },
      include: {
        return: true,
        waiter: { select: { id: true, name: true, type: true, active: true } },
      },
    });

    // Fetch FIELD commission plan once for the loop
    const fieldPlan = await getDefaultPlan("FIELD");
    if (!fieldPlan) {
      console.warn("No default FIELD commission plan found - commissions will be 0");
    }
    const fieldBrackets = fieldPlan ? parseBracketsJson(fieldPlan.bracketsJson) : [];

 
    // 2) Sum salary deductions per employee in the month
    const deductionsRaw = await prisma.salaryDeduction.findMany({
      where: { date: { gte: start, lte: end } },
      select: { employeeId: true, amount: true },
    });
    const deductionsByEmployee = new Map<number, number>();
    for (const r of deductionsRaw) {
      const amt = Number(r.amount);
      const prev = deductionsByEmployee.get(r.employeeId) ?? 0;
      deductionsByEmployee.set(r.employeeId, prev + amt);
    }

 // 3) Determine employees from dispatch + deductions
const employeeIds = new Set<number>();

for (const d of dispatches) {
  if (d.waiter?.type === "FIELD") {
    employeeIds.add(d.waiterId);
  }
}

for (const empId of deductionsByEmployee.keys()) {
  employeeIds.add(empId);
}

// ✅ NOW compute commission using FINAL SALES
const commissionByEmployee = new Map<number, number>();

for (const empId of employeeIds) {

  const finalSales = await getFinalSales(empId, start, end);

  console.log("EMP", empId, "FINAL SALES =", finalSales);

  const bracket = matchBracket(fieldBrackets, finalSales);
  const comm = bracket ? bracket.fixed : 0;

  commissionByEmployee.set(empId, comm);
}
if (employeeIds.size === 0) {
  const run = await prisma.payrollRun.create({
    data: { periodYear: year, periodMonth: month },
  });
  return res.status(201).json({ ok: true, run: { ...run, lines: [] } });
}

// Fetch employees to ensure they exist, including INSIDE and FIELD
const employees = await prisma.employee.findMany({
  where: {
    id: { in: Array.from(employeeIds) },
    type: { in: ["FIELD", "INSIDE"] as any },
  },
  select: { id: true },
});
const validIds = new Set(employees.map((e: any) => e.id));

    // 4) Create (or overwrite) run + lines atomically
    const created = await prisma.$transaction(async (tx: any) => {
      // 🔥 MOVE existing check INSIDE transaction
const existing = await tx.payrollRun.findUnique({
  where: { unique_period: { periodYear: year, periodMonth: month } },
  include: { lines: true },
});

if (existing && !overwrite) {
  throw new Error("RUN_EXISTS");
}
      // Overwrite behavior
      if (existing && overwrite) {
  // 🔥 First delete child records
  await tx.payrollLine.deleteMany({
    where: { payrollRunId: existing.id },
  });

  // Then delete parent
  await tx.payrollRun.delete({
    where: { id: existing.id },
  });
}

      const run = await tx.payrollRun.create({
        data: { periodYear: year, periodMonth: month },
      });

      // Insert lines
      for (const empId of employeeIds) {
        if (!validIds.has(empId)) continue; // ignore non-FIELD or deleted employees

        const gross = Number((commissionByEmployee.get(empId) ?? 0).toFixed(2));
        const deductionsApplied = Number((deductionsByEmployee.get(empId) ?? 0).toFixed(2));
        const carryForward = Math.max(0, deductionsApplied - gross);
        const netPay = Math.max(0, gross - deductionsApplied);

        await tx.payrollLine.create({
          data: {
            payrollRunId: run.id,
            employeeId: empId,
            gross: gross.toFixed(2),
            deductionsApplied: deductionsApplied.toFixed(2),
            carryForward: carryForward.toFixed(2),
            netPay: netPay.toFixed(2),
            note: null,
          },
        });
      }

      // Return run with lines
      const full = await tx.payrollRun.findUnique({
        where: { id: run.id },
        include: { lines: true },
      });

      return full!;
    });

    return res.status(201).json({
  ok: true,
  run: created,
  commissionWarning: fieldPlan ? undefined : "No default FIELD commission plan configured - commissions are 0"
});
  } catch (err: any) {
  console.error("payroll:run error", err);

  if (err.message === "RUN_EXISTS") {
    return res.status(409).json({ error: "run_exists" });
  }

  return res.status(500).json({
    error: "internal_server_error",
    details: err?.message ?? String(err),
  });
}
});

export default router;
