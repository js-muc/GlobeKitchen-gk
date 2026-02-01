import { Router, Request, Response } from "express";
import { PrismaClient, EmployeeType } from "@prisma/client";

const router = Router();
const prisma = new PrismaClient();

// GET /api/employees/:id
router.get("/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) return res.status(400).json({ error: "bad_id" });

    const employee = await prisma.employee.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        phone: true,
        type: true,
        role: true,
        active: true,
        tableCode: true,
        createdAt: true,
      },
    });
    if (!employee) return res.status(404).json({ error: "not_found" });
    return res.json({ ok: true, data: employee });
  } catch (err) {
    console.error("employees:getById error", err);
    return res.status(500).json({ error: "internal", details: String(err) });
  }
});

/**
 * GET /api/employees?type=FIELD&active=true&q=ma&limit=50
 * - type: INSIDE | FIELD | KITCHEN (default FIELD)
 * - active: true | false (default true)
 * - q: optional search in name/phone (case-insensitive)
 * - limit: optional (default 50, max 200)
 * - ids: optional comma-separated list "1,2,3" to fetch specific ids (bulk lookup)
 *
 * Additional support:
 * - scope=daily_sales  -> server-side override: returns only INSIDE employees (for Daily Sales dropdown)
 */
router.get("/", async (req: Request, res: Response) => {
  try {
    // support ids=1,2,3 for bulk lookups (useful for client batching)
    const idsParam = (req.query.ids as string | undefined)?.trim();
    if (idsParam && idsParam.length > 0) {
      const ids = idsParam
        .split(",")
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isFinite(n) && n > 0);
      if (!ids.length) {
        return res.status(400).json({ error: "invalid_ids" });
      }
      const rows = await prisma.employee.findMany({
        where: { id: { in: ids } },
        select: { id: true, name: true, phone: true, type: true, role: true, active: true },
        orderBy: [{ name: "asc" }, { id: "asc" }],
      });
      return res.json({ ok: true, employees: rows });
    }

    // If client asks for server-side scope for Daily Sales, override the type filter
    const scope = String(req.query.scope ?? "").toLowerCase();
    const typeParam = String(req.query.type ?? "FIELD").toUpperCase();
    const activeParam = String(req.query.active ?? "true").toLowerCase();
    const q = (req.query.q as string | undefined)?.trim();
    const limit = Math.min(200, Math.max(1, Number(req.query.limit ?? 50) || 50));

    const allowedTypes = new Set<keyof typeof EmployeeType>(["INSIDE", "FIELD", "KITCHEN"]);
    // if scope indicates daily_sales, we force INSIDE (server-side authoritative)
    const effectiveType = scope === "daily_sales" ? "INSIDE" : typeParam;

    if (!allowedTypes.has(effectiveType as any)) {
      return res.status(400).json({
        error: "invalid_type",
        details: { allowed: Array.from(allowedTypes) },
      });
    }

    const where: any = {
      type: effectiveType as EmployeeType,
      active: activeParam === "true",
    };

    if (q && q.length > 0) {
      where.OR = [
        { name: { contains: q, mode: "insensitive" } },
        { phone: { contains: q, mode: "insensitive" } },
      ];
    }

    const employees = await prisma.employee.findMany({
      where,
      select: {
        id: true,
        name: true,
        phone: true,
        type: true,
        role: true,
        active: true,
      },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      take: limit,
    });

    return res.json({ ok: true, employees });
  } catch (err: any) {
    console.error("employees:list error", err);
    return res
      .status(500)
      .json({ error: "internal_server_error", details: err?.message ?? String(err) });
  }
});

export default router;
