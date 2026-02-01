// apps/api/src/routes/orders.fromShift.ts
import { Router } from "express";
import { createOrderFromShift } from "../services/orders.fromShift.js";

const router = Router();

/**
 * POST /orders/from-shift/:shiftId
 * Creates an immutable Order snapshot from a Shift
 */
router.post("/from-shift/:shiftId", async (req, res) => {
  try {
    const shiftId = Number(req.params.shiftId);

    if (!Number.isFinite(shiftId)) {
      return res.status(400).json({ error: "Invalid shiftId" });
    }

    const order = await createOrderFromShift(shiftId);

    return res.json(order);
  } catch (err: any) {
    console.error("[orders.fromShift]", err);
    return res.status(500).json({
      error: err?.message ?? "Failed to create order from shift",
    });
  }
});

export default router;
