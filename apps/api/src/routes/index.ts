// apps/api/src/routes/index.ts
import { Router, Request, Response, NextFunction } from "express";

// Core / existing
import auth from "./auth.js";
import items from "./item.js";
import employees from "./employees.js";
import reports from "./reports.js";
import stockMovements from "./stockMovements.js";
import tableSales from "./tableSales.js";
import fieldReturn from "./fieldReturn.js";
import fieldDispatch from "./fieldDispatch.js";
import fieldDispatchConfirmShortage from "./fieldDispatchConfirmShortage.js";

// NOTE: dailySalesShiftsCompat was removed — do not import it

// Realtime SSE
import realtimeRouter from "./realtime.js";

// Payroll & deductions
import salaryDeductions from "./salaryDeductions.js";
import payroll from "./payroll.js";

// Shifts & Stock
import shifts from "./shifts.js";
import stock from "./stock.js";

// Field worker split routes (these are separate routers)
import fieldDispatchCreate from "./fieldDispatchCreate.js";
import fieldDispatchList from "./fieldDispatchList.js";
import fieldDispatchReturn from "./fieldDispatchReturn.js";
import fieldDispatchGet from "./fieldDispatchGet.js";
import fieldCommissionDaily from "./fieldCommissionDaily.js";
import fieldCommissionMonthly from "./fieldCommissionMonthly.js";
import fieldSummary from "./fieldSummary.js";
import ordersFromShiftRouter from "./orders.fromShift.js";


// Menu items quick lookup
import menuItemList from "./menuItemList.js";

// Commission / plans
import commissionPlans from "./commissionPlans.js";

// Order receipt print
import ordersPrintRouter from "./orders.print.js";

// Manual sales entry (for backdating when power is lost)
import manualSales from "./manualSales.js";

// Daily sales adjustments (for correcting accidental wrong figures)
import dailySalesAdjustment from "./dailySalesAdjustment.js";

import { requireAdmin, adminForMutations } from "../middlewares/auth.js";

const r = Router({ mergeParams: true });

/**
 * Backwards-compatibility forwarding:
 * Map legacy /field-commission/* -> /commission/field/*
 */
r.use((req: Request, _res: Response, next: NextFunction) => {
  try {
    if (req.url && req.url.startsWith("/field-commission")) {
      req.url = req.url.replace(/^\/field-commission\/daily/, "/commission/field/today");
      req.url = req.url.replace(/^\/field-commission\/monthly/, "/commission/field/monthly");
      req.url = req.url.replace(/^\/field-commission/, "/commission/field");
    }
  } catch (err) {
    // swallow — do not block pipeline
  }
  next();
});

/** For /api/health visibility (list of mounted routers) */
const MOUNTS: string[] = [
  "/auth",
  "/items",
  "/employees",
  "/reports",
  "/stock-movements",
  "/table-sales",
  "/field-dispatch",
  "/field-return",
  "/salary-deductions",
  "/payroll",
  "/stock",
  "/shifts",
  "/daily-sales/shifts",
  "/menu-items",
  "/field-dispatch/create",
  "/field-dispatch/list",
  "/field-dispatch/return",
  "/field-dispatch/get",
  "/field-commission/daily",
  "/field-commission/monthly",
  "/commission",
  "/orders",
  "/manual-sales",

  // ⭐ Added for SSE /health visibility
  "/realtime/stream",
];

// Router-level health for this aggregator
r.get("/health", (_req: Request, res: Response) => {
  res.json({
    ok: true,
    service: "routes",
    mounts: MOUNTS,
    ts: new Date().toISOString(),
  });
});

/* ===== Public/auth ===== */
r.use("/auth", auth);

/* ===== Realtime SSE (events) ===== */
r.use("/realtime", realtimeRouter);

/* ===== Resources with mixed access ===== */
r.use("/items", items);
r.use("/employees", adminForMutations, employees);

/* ===== Admin-protected (back-office only) ===== */
r.use("/reports", reports);
r.use("/table-sales", requireAdmin, tableSales);
r.use("/field-return", requireAdmin, fieldReturn);
r.use("/salary-deductions", requireAdmin, salaryDeductions);
r.use("/payroll", requireAdmin, payroll);
r.use("/shifts", shifts);

// IMPORTANT: allow waiter/field clients to call daily-sales open/get without admin role.
r.use("/daily-sales/shifts", shifts);
// For order and printing logic.
r.use("/orders", ordersFromShiftRouter);


/* ===== Field worker APIs (public) ===== */
r.use("/field-dispatch/create", fieldDispatchCreate);
r.use("/field-dispatch/list", fieldDispatchList);
r.use("/field-dispatch/return", fieldDispatchReturn);
r.use("/field-dispatch/get", fieldDispatchGet);
r.use("/field-commission/daily", fieldCommissionDaily);
r.use("/field-commission/monthly", fieldCommissionMonthly);
// ✅ Public read access (GET /field-dispatch, GET /field-dispatch/today)
r.use("/field-dispatch", fieldDispatch);
r.use("/field-dispatch", fieldDispatchConfirmShortage);



/* ===== Field summary (public) ===== */
r.use("/field", fieldSummary);

/* ===== Public Stock & Movements ===== */
r.use("/stock-movements", stockMovements);
r.use("/stock", stock);

/* ===== Menu items quick list ===== */
r.use("/menu-items", menuItemList);

/* ===== Commission endpoints ===== */
r.use("/commission", commissionPlans);

/* ===== Order receipt print ===== */
r.use("/orders", ordersPrintRouter);

/* ===== Manual sales entry (admin only) ===== */
r.use("/manual-sales", requireAdmin, manualSales);

/* ===== Daily sales adjustments (admin only) ===== */
r.use("/daily-sales-adjustments", requireAdmin, dailySalesAdjustment);

export default r;
