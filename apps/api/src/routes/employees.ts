import { Router } from "express";
import { PrismaClient, EmployeeType } from "@prisma/client";
import { validateBody } from "../utils/validate.js";
import { zEmployeeCreate, zEmployeeUpdate } from "../schemas/index.js";
import { writeLimiter } from "../middlewares/rateLimit.js";
import { requireAuth, requireAdmin } from "../middlewares/auth.js";
import { moneyStr } from "./_payroll.util.js";
import bcrypt from "bcryptjs";
import { z } from "zod";



const prisma = new PrismaClient();
const r = Router();

/* ============================================================================ */
const $ = prisma as any;
const sded = ($["salaryDeduction"] ?? $["deduction"]) as any | undefined;
const pline = ($["payrollLine"] ?? $["payroll_line"]) as any | undefined;
/* -------------------------------------------------------------------------- */

function toInt(v: any, d: number) {
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
}

function getPageParams(q: any) {
  const hasPaging =
    q.page !== undefined || q.pageSize !== undefined || q.limit !== undefined;

  const page = Math.max(1, toInt(q.page ?? 1, 1));
  const rawLimit = q.limit ?? q.pageSize ?? 20;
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
    limit,
    pages,
    hasNext: page < pages,
    hasPrev: page > 1,
  };
}

function coerceTypeAlias(val: unknown): unknown {
  return val === "OUTSIDE" ? "FIELD" : val;
}

function mapTypeAlias(
  req: Parameters<Parameters<typeof r.post>[1]>[0],
  _res: Parameters<Parameters<typeof r.post>[1]>[1],
  next: Parameters<Parameters<typeof r.post>[1]>[2]
) {
  if (req?.body && typeof req.body.type === "string") {
    req.body.type = coerceTypeAlias(req.body.type);
  }
  next();
}

function serializeEmployeePublic(e: any) {
  return {
    id: e.id,
    name: e.name,
    role: e.role,
    type: e.type,
    tableCode: e.tableCode ?? null,
    phone: e.phone ?? null,
    active: e.active,
    createdAt: e.createdAt,
    // salaryMonthly intentionally omitted
  };
}

function serializeEmployeeWithLegacy(e: any) {
  return {
    ...serializeEmployeePublic(e),
    salaryMonthly: moneyStr(e.salaryMonthly ?? "0"),
  };
}

function normalizeIncomingSalary(v: unknown): string | undefined {
  if (v === null || v === undefined || v === "") return undefined;
  if (typeof v === "number" && Number.isFinite(v)) return v.toFixed(2);
  if (typeof v === "string") {
    const n = Number(v);
    if (Number.isFinite(n)) return n.toFixed(2);
  }
  return undefined;
}

const zSetPin = z.object({
  pin: z.string().regex(/^\d{4}$/, "pin_must_be_4_digits"),
});


/* ---------------------- NEW: GET /:id ----------------------
   Single-employee lookup used by the frontend lazy-name fetch.
   Returns 404 when not found, 400 for bad id.
----------------------------------------------------------- */
r.get("/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: "bad_id" });

  try {
    const row = await prisma.employee.findUnique({ where: { id } });
    if (!row) return res.status(404).json({ error: "not_found" });
    return res.json({ ok: true, data: serializeEmployeePublic(row) });
  } catch (e: any) {
    console.error("GET /employees/:id error:", e);
    return res.status(500).json({ error: "failed_to_fetch_employee", detail: e?.message });
  }
});

/* ----------------------- Routes: list / create / update / delete ----------------------- */
r.get("/", async (req, res) => {
  const { hasPaging, page, limit, skip, take } = getPageParams(req.query);

  try {
    const revealLegacy = String(req.query.debugSalary ?? "") === "1";

    // Support server-side scope for specific use-cases (e.g. daily_sales -> INSIDE only)
    // Support server-side scope for specific use-cases (e.g. daily_sales -> INSIDE only)
const scope = String(req.query.scope ?? "").toLowerCase();
const typeQuery = (req.query.type as string | undefined) ?? undefined;

// explicit type so Prisma accepts it
const effectiveType: EmployeeType | undefined =
  scope === "daily_sales"
    ? ("INSIDE" as EmployeeType)
    : (typeQuery ? (typeQuery.toUpperCase() as EmployeeType) : undefined);


    if (!hasPaging) {
      // If a scope/type filter was provided, honor it even in non-paged calls
      if (effectiveType) {
        const rows = await prisma.employee.findMany({
          where: { type: effectiveType },
          orderBy: { id: "asc" },
        });
        return res.json(
          rows.map((e) => (revealLegacy ? serializeEmployeeWithLegacy(e) : serializeEmployeePublic(e)))
        );
      }

      const rows = await prisma.employee.findMany({ orderBy: { id: "asc" } });
      return res.json(
        rows.map((e) => (revealLegacy ? serializeEmployeeWithLegacy(e) : serializeEmployeePublic(e)))
      );
    }

    // Paged result: if scope/type provided, apply where clause
    const where: any = {};
    if (effectiveType) {
      where.type = effectiveType;
    }

    const [rows, total] = await Promise.all([
      prisma.employee.findMany({ orderBy: { id: "asc" }, skip, take, where }),
      prisma.employee.count({ where }),
    ]);



    return res.json({
      data: rows.map((e) => (revealLegacy ? serializeEmployeeWithLegacy(e) : serializeEmployeePublic(e))),
      meta: pageMeta(total, page, limit),
    });
  } catch (e: any) {
    console.error("GET /employees error:", e);
    return res
      .status(500)
      .json({ error: "failed_to_fetch_employees", detail: e?.message });
  }
});

r.post(
  "/",
  requireAuth,
  requireAdmin,
  writeLimiter,
  mapTypeAlias,
  validateBody(zEmployeeCreate),
  async (req, res) => {
    try {
      const {
        name,
        role = "WAITER",
        type = "INSIDE",
        tableCode = null,
        phone = null,
        active = true,
        salaryMonthly,
      } = req.body;

      const normalizedSalary = normalizeIncomingSalary(salaryMonthly);
      const data: any = { name, role, type, tableCode, phone, active };
      if (normalizedSalary !== undefined) data.salaryMonthly = normalizedSalary;

      const row = await prisma.employee.create({ data });
      return res.status(201).json(serializeEmployeePublic(row));
    } catch (e: any) {
      console.error("POST /employees error:", e);
      return res
        .status(500)
        .json({ error: "failed_to_create_employee", detail: e?.message });
    }
  }
);

r.put(
  "/:id",
  requireAuth,
  requireAdmin,
  writeLimiter,
  mapTypeAlias,
  validateBody(zEmployeeUpdate),
  async (req, res) => {
    try {
      const id = Number(req.params.id);
      const { name, role, type, tableCode, phone, active, salaryMonthly } = req.body;

      const normalizedSalary = normalizeIncomingSalary(salaryMonthly);
      const data: any = { name, role, type, tableCode, phone, active };
      if (normalizedSalary !== undefined) data.salaryMonthly = normalizedSalary;

      const row = await prisma.employee.update({ where: { id }, data });
      return res.json(serializeEmployeePublic(row));
    } catch (e: any) {
      if ((e as any)?.code === "P2025") {
        return res.status(404).json({ error: "not_found" });
      }
      console.error("PUT /employees/:id error:", e);
      return res
        .status(500)
        .json({ error: "failed_to_update_employee", detail: e?.message });
    }
  }
);


//added

/**
 * POST /api/employees/:id/pin
 * Admin-only: set or reset employee POS PIN
 */
r.post(
  "/:id/pin",
  requireAuth,
  requireAdmin,
  writeLimiter,
  validateBody(zSetPin),
  async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      return res.status(400).json({ error: "bad_id" });
    }

    try {
      const { pin } = req.body;

      // Hash PIN (bcrypt handles salt internally)
      const pinHash = await bcrypt.hash(pin, 10);

      await prisma.employee.update({
        where: { id },
        data: { 
          pinHash,
          pinSetAt: new Date(), // 👈 NEW 
        },
      });

      // Important: never return the hash
      return res.json({ ok: true });
    } catch (e: any) {
      if ((e as any)?.code === "P2025") {
        return res.status(404).json({ error: "not_found" });
      }
      console.error("POST /employees/:id/pin error:", e);
      return res.status(500).json({
        error: "failed_to_set_pin",
        detail: e?.message,
      });
    }
  }
);


r.delete("/:id", requireAuth, requireAdmin, writeLimiter, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) return res.status(400).json({ error: "bad_id" });

  try {
    await (prisma as any).$transaction(async (txAny: any) => {
      const txPline = txAny["payrollLine"] ?? txAny["payroll_line"] ?? undefined;
      if (txPline?.deleteMany) {
        try {
          await txPline.deleteMany({ where: { employeeId: id } });
        } catch (e) {
          console.warn("Delete payroll lines failed (continuing):", e);
        }
      }

      const txSded = txAny["salaryDeduction"] ?? txAny["deduction"] ?? undefined;
      if (txSded?.deleteMany) {
        try {
          await txSded.deleteMany({ where: { employeeId: id } });
        } catch (e) {
          console.warn("Delete salary deductions failed (continuing):", e);
        }
      }

      await txAny.employee.delete({ where: { id } });
    });

    return res.status(204).end();
  } catch (e: any) {
    if ((e as any)?.code === "P2025") {
      return res.status(404).json({ error: "not_found" });
    }
    console.error("DELETE /employees/:id error:", e);
    return res
      .status(500)
      .json({ error: "failed_to_delete_employee", detail: e?.message });
  }
});

export default r;

/**
 * @openapi
 * components:
 *   schemas:
 *     Employee:
 *       type: object
 *       properties:
 *         id: { type: integer, example: 1 }
 *         name: { type: string, example: "Default Waiter" }
 *         role:
 *           type: string
 *           enum: [WAITER, CHEF, CASHIER, MANAGER, KITCHEN]
 *           example: "WAITER"
 *         type:
 *           type: string
 *           enum: [INSIDE, FIELD, KITCHEN]
 *           example: "FIELD"
 *         tableCode: { type: string, nullable: true, example: null }
 *         phone: { type: string, nullable: true, example: null }
 *         active: { type: boolean, example: true }
 *         createdAt: { type: string, format: date-time }
 *       description: >
 *         Public responses intentionally omit salary fields. Payroll is commission-only.
 */
