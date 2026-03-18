// apps/api/src/routes/shifts.ts
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import bcrypt from "bcryptjs";

const r = Router();

/* ==============================
   PIN attempt protection
================================ */
const pinAttempts = new Map<number, { count: number; lastFail: number }>();
const MAX_ATTEMPTS = 5;
const WINDOW_MS = 2 * 60 * 1000; // 2 minutes

/* ==============================
   Date helpers (Nairobi)
================================ */
function ymdTodayNairobi(): string {
  return new Date().toLocaleDateString("en-CA", {
    timeZone: "Africa/Nairobi",
  });
}

function dateOnlyToUtc(ymd: string): Date {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0));
}

/* ==============================
   Schemas
================================ */
const zOpen = z.object({
  employeeId: z.coerce.number().int().positive(),
  pin: z
    .string()
    .regex(/^\d{4}$/)
    .optional(),
  waiterType: z
    .enum(["INSIDE", "FIELD", "KITCHEN"])
    .optional()
    .default("INSIDE"),
  notes: z.string().optional().nullable(),
  tableCode: z.string().optional().nullable(),
  // ✅ ADD THIS LINE
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

const zReopen = z.object({
  shiftId: z.coerce.number().int().positive(),
  actorId: z.coerce.number().int().positive(),
  reason: z.string().min(3).optional().nullable(),
});

/* ==============================
   GET current shift (today)
================================ */
r.get("/current", async (req, res) => {
  const employeeId = Number(req.query.employeeId);
  if (!employeeId || Number.isNaN(employeeId)) {
    return res.status(400).json({ error: "employeeId_required" });
  }

  try {
    const today = dateOnlyToUtc(ymdTodayNairobi());

    const openShift = await prisma.shift.findFirst({
      where: { employeeId, date: today, closedAt: null },
      orderBy: { openedAt: "desc" },
    });

    if (openShift) {
      return res.json({ ok: true, shift: { ...openShift, status: "OPEN" } });
    }

    const last = await prisma.shift.findFirst({
      where: { employeeId, date: today },
      orderBy: { openedAt: "desc" },
    });

    return res.json({
      ok: true,
      shift: last
        ? { ...last, status: last.closedAt ? "CLOSED" : "OPEN" }
        : null,
    });
  } catch (err) {
    console.error("shifts/current error:", err);
    return res.status(500).json({ error: "internal" });
  }
});

/* ==============================
   POST open shift
   (ALWAYS creates new shift)
================================ */
r.post("/open", async (req, res) => {
  const isAdmin = !!req.headers.authorization;
  const parsed = zOpen.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "invalid_body" });
  }

  const { employeeId, pin, waiterType, notes, tableCode } = parsed.data;

  try {
    const employee = await prisma.employee.findUnique({
      where: { id: employeeId },
      select: {
        pinHash: true,
        pinSetAt: true,
        active: true,
      },
    });

    if (!employee) {
      return res.status(403).json({ error: "employee_not_found" });
    }

    if (!employee.active) {
      return res.status(403).json({ error: "employee_not_active" });
    }

    if (!isAdmin && (!employee.pinHash || !employee.pinSetAt)) {
      return res.status(403).json({ error: "pin_not_configured" });
    }

    /* ---- rate limit ---- */
    const nowTs = Date.now();
    const attempt = pinAttempts.get(employeeId);

    if (
      attempt &&
      nowTs - attempt.lastFail < WINDOW_MS &&
      attempt.count >= MAX_ATTEMPTS
    ) {
      return res.status(429).json({ error: "too_many_attempts" });
    }


    if (!isAdmin) {
      if (!pin) {
        return res.status(400).json({ error: "pin_required" });
      }

      const pinOk = await bcrypt.compare(pin, employee.pinHash!);

      if (!pinOk) {
        pinAttempts.set(employeeId, {
          count: (attempt?.count ?? 0) + 1,
          lastFail: nowTs,
        });
        return res.status(401).json({ error: "authentication_failed" });
      }

      // success → reset attempts
      pinAttempts.delete(employeeId);
    }

    /* ---- ALWAYS create new shift ---- */
    // 1. Get today (Nairobi)
    const ymd = parsed.data.date ?? ymdTodayNairobi();
    const today = dateOnlyToUtc(ymd);

    // 2. Check if employee already has an open shift today
    const existing = await prisma.shift.findFirst({
      where: {
        employeeId,
        date: today,
        closedAt: null,
      },
      orderBy: { openedAt: "desc" },
    });

    // 3. If exists, return it (DO NOT create new one)
    if (existing) {
      return res.json({ ok: true, shift: existing });
    }

    // 4. Otherwise create a new shift
    const created = await prisma.shift.create({
      data: {
        date: today,
        employeeId,
        waiterType: waiterType as any,
        openedAt: new Date(),
        notes: notes ?? null,
        tableCode: tableCode ?? null,
      },
    });

    return res.json({ ok: true, shift: created });
  } catch (err) {
    console.error("shifts/open error:", err);
    return res.status(500).json({ error: "internal" });
  }
});

/* ==============================
   POST reopen shift (admin only)
================================ */
r.post("/reopen", async (req, res) => {
  const parsed = zReopen.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "invalid_body" });
  }

  const { shiftId, actorId, reason } = parsed.data;

  try {
    const shift = await prisma.shift.findUnique({
      where: { id: shiftId },
    });

    if (!shift) {
      return res.status(404).json({ error: "not_found" });
    }

    const cashupCount =
      (await (prisma as any).shiftCashup?.count?.({
        where: { shiftId },
      })) ?? 0;

    if (cashupCount > 0) {
      return res.status(400).json({ error: "cashup_exists" });
    }

    const updated = await prisma.shift.update({
      where: { id: shiftId },
      data: {
        closedAt: null,
        notes:
          (shift.notes ? `${shift.notes} ` : "") +
          `[REOPEN:${new Date().toISOString()}] actor=${actorId} reason=${reason ?? "n/a"}`,
      },
    });

    return res.json({ ok: true, shift: updated });
  } catch (err) {
    console.error("shifts/reopen error:", err);
    return res.status(500).json({ error: "internal" });
  }
});

export default r;
