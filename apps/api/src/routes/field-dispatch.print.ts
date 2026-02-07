import { Router } from "express";
import { PrismaClient } from "@prisma/client";
import { buildFieldDispatchReceipt } from "../services/fieldDispatch.print.js";
import { getPrinterFromEnv } from "../services/printer.js";

const prisma = new PrismaClient();
const router = Router();

router.post("/print", async (req, res) => {
  try {
    const { waiterId, items } = req.body ?? {};

    if (!waiterId || !Array.isArray(items) || !items.length) {
      return res.status(400).json({ error: "Invalid payload" });
    }

    const waiter = await prisma.employee.findUnique({
      where: { id: Number(waiterId) },
    });

    if (!waiter || waiter.type !== "FIELD") {
      return res.status(400).json({ error: "Invalid FIELD waiter" });
    }

    const bundle = buildFieldDispatchReceipt({
      waiterName: waiter.name,
      items,
    });

    const printer = getPrinterFromEnv();
    await printer.print({
      escpos: bundle.escpos.toString("base64"),
    });

    return res.json({ ok: true });
  } catch (err: any) {
    console.error("[field-dispatch.print]", err);
    return res.status(500).json({
      error: err?.message ?? "Failed to print dispatch",
    });
  }
});

export default router;
