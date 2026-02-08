import { Router, Request, Response } from "express";
import { PrismaClient } from "@prisma/client";

const router = Router();
const prisma = new PrismaClient();

/**
 * POST /api/field-dispatch/:id/confirm-shortage
 *
 * Confirms and records cash shortage for a dispatch.
 * Safe against double deductions.
 */
router.post("/:id/confirm-shortage", async (req: Request, res: Response) => {
  try {
    const dispatchId = Number(req.params.id);
    if (!dispatchId || Number.isNaN(dispatchId)) {
      return res.status(400).json({ error: "invalid dispatch id" });
    }

    const dispatch = await prisma.fieldDispatch.findUnique({
      where: { id: dispatchId },
      include: { item: true },
    });

    if (!dispatch) {
      return res.status(404).json({ error: "dispatch not found" });
    }

    const qtyDispatched = Number(dispatch.qtyDispatched);
    const priceEach = Number(dispatch.priceEach);

    const fieldReturn = await prisma.fieldReturn.findUnique({
      where: { dispatchId },
    });

    if (!fieldReturn) {
      return res.status(400).json({
        error: "return must be recorded before confirming shortage",
      });
    }

    const soldQty =
      qtyDispatched -
      Number(fieldReturn.qtyReturned) -
      Number(fieldReturn.lossQty);

    const expectedCash = Number((soldQty * priceEach).toFixed(2));
    const cashCollected = Number(fieldReturn.cashCollected);
    const shortage = Number(
      Math.max(0, expectedCash - cashCollected).toFixed(2)
    );

    if (shortage <= 0) {
      return res.json({ ok: true, message: "no shortage detected" });
    }

    const employeeId = dispatch.waiterId;
    if (!employeeId) {
      return res.status(400).json({ error: "employee missing on dispatch" });
    }

    // 🔒 Prevent double deduction
    const existing = await prisma.salaryDeduction.findFirst({
      where: {
        employeeId,
        reason: "LOSS",
        meta: {
          path: ["dispatchId"],
          equals: dispatchId,
        },
      },
    });

    if (existing) {
      return res.json({ ok: true, skipped: true });
    }

    await prisma.salaryDeduction.create({
      data: {
        employeeId,
        amount: shortage,
        reason: "LOSS",
        note: `Cash shortage for dispatch #${dispatchId}`,
        meta: { dispatchId },
        date: new Date(),
      },
    });

    return res.status(201).json({
      ok: true,
      shortage,
    });
  } catch (err: any) {
    console.error("confirm-shortage error", err);
    return res.status(500).json({ error: "internal_server_error" });
  }
});

export default router;
