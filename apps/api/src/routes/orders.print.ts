// apps/api/src/routes/orders.print.ts
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { PrismaClient } from '@prisma/client';
import { buildReceiptBundle } from '../services/receipt.js';
import type { ReceiptCopy } from '../services/receipt.js';
import { getPrinterFromEnv } from '../services/printer.js';
import { createOrderFromShift } from '../services/orders.fromShift.js';
import { createOrderFromDispatch } from "../services/orders.fromDispatch.js";


// Be flexible with whatever your auth file exports
import { requireAdmin } from '../middlewares/auth.js';


const prisma = new PrismaClient();
const router = Router();

const publicAccess: RequestHandler = (_req, _res, next) => next();

/** If your Prisma model is named differently, set it here. */
const MODEL_NAME = 'order' as const;

const BodySchema = z.object({
  copies: z.enum(['customer', 'kitchen', 'both']).optional().default('customer'),
  sendToPrinter: z.boolean().optional().default(false),
});


/* ============================================================
   CREATE ORDER FROM SHIFT
============================================================ */
router.post('/from-shift/:shiftId', requireAdmin, async (req, res) => {

  try {
    const shiftId = Number(req.params.shiftId);
    if (!Number.isFinite(shiftId)) {
      return res.status(400).json({ error: 'Invalid shiftId' });
    }

    const order = await createOrderFromShift(shiftId);

    return res.json({
      ok: true,
      orderId: order.id,
    });
  } catch (err: any) {
    console.error('[orders.from-shift]', err);
    return res.status(400).json({
      error: err?.message ?? 'Failed to create order',
    });
  }
});

/* ============================================================
   CREATE ORDER FROM FIELD DISPATCH
============================================================ */
router.post("/from-dispatch", publicAccess, async (req, res) => {
  try {
    const { waiterId, items } = req.body ?? {};

    if (!waiterId || !Array.isArray(items) || !items.length) {
      return res.status(400).json({ error: "Invalid dispatch payload" });
    }

    const order = await createOrderFromDispatch({
      waiterId: Number(waiterId),
      items,
    });

    return res.json({
      ok: true,
      orderId: order.id,
    });
  } catch (err: any) {
    console.error("[orders.from-dispatch]", err);
    return res.status(400).json({
      error: err?.message ?? "Failed to create dispatch order",
    });
  }
});


/* ============================================================
   PRINT ORDER RECEIPT (ORDER-BASED)
============================================================ */
router.post('/:id/print', publicAccess, async (req, res) => {

  console.log('[orders.print] ROUTE HIT', req.body);

  try {
    const { id } = req.params;

    const parsed = BodySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Invalid body',
        details: parsed.error.flatten(),
      });
    }

    const { copies, sendToPrinter } = parsed.data;

    // Support numeric or string IDs
    const numericId = Number(id);
    const where =
      Number.isFinite(numericId) && !Number.isNaN(numericId)
        ? { id: numericId }
        : ({ id } as any);

    const anyPrisma = prisma as any;
    const model = anyPrisma[MODEL_NAME];
    if (!model || typeof model.findUnique !== 'function') {
      return res.status(500).json({
        error: `Prisma model '${MODEL_NAME}' not found on PrismaClient`,
        hint: `If your model is named differently, update MODEL_NAME in routes/orders.print.ts`,
      });
    }

    const order = await model.findUnique({
      where,
      include: {
        employee: true,
        shift: true,
        items: {
          include: {
            item: true,
          },
        },
      },
    });

    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    // ✅ Clean + normalize items BEFORE receipt building
    const normalizedOrder = {
      ...order,

      // 👇 ADD THIS BLOCK
      waiter: order.employee
        ? {
           name: order.employee.name ?? null,
          }
        : null,

        // 👇 ADD THIS BLOCK
        table: order.shift?.tableCode
          ? {
              name: String(order.shift.tableCode),
            }
          : null,
      items: order.items
        .map((i: any) => ({
          name: i.item?.name ?? i.name ?? null,
          quantity: Number(i.qty),
          unitPrice: i.unitPrice ?? null,
          total: i.total ?? null,
        }))
        .filter(
          (i: any) =>
            Number.isFinite(i.quantity) &&
            i.quantity > 0 &&
            typeof i.name === "string" &&
            i.name.trim().length > 0
        ),
    };


    
    const copyList: ReceiptCopy[] =
      copies === 'both' ? ['customer', 'kitchen'] : [copies];

    const printedCopies: string[] = [];
    const htmlByCopy: Record<string, string> = {};
    const textByCopy: Record<string, string> = {};
    const escposByCopyBase64: Record<string, string> = {};

    for (const copy of copyList) {
        const bundle = buildReceiptBundle({
  order: normalizedOrder,
  options: {
    copy,
    businessName:
      order.waiterType === "FIELD"
        ? "FIELD DISPATCH NOTE"
        : "GLOBE ORGANIC KITCHEN",
           currency: 'KES',
           taxLabel: 'VAT',
           widthChars: 48,
          },
       });


       htmlByCopy[copy] = bundle.html;
       textByCopy[copy] = bundle.text;
       escposByCopyBase64[copy] = bundle.escpos.toString('base64');

      /* ======================================================
         NON-BLOCKING PRINT (SAFE)
      ====================================================== */
      if (sendToPrinter) {
        console.log('[orders.print] attempting print →', copy);

        try {
          const printer = getPrinterFromEnv();

          await printer.print({
            escpos: bundle.escpos.toString("base64"),
          });



          printedCopies.push(copy);
          console.log(`[orders.print] PRINT OK → ${copy}`);
        } catch (err) {
          console.error(`[orders.print] PRINT FAILED → ${copy}`, err);
        }
      }
    }
   // Always succeed
    return res.json({
      printed: printedCopies.length > 0,
      printedCopies,
      copies: copyList,
      htmlByCopy,
      textByCopy,
      escposByCopyBase64,
    });
  } catch (err: any) {
    console.error('[orders.print] error', err);
    return res.status(500).json({
      error: 'Failed to print receipt',
      details: err?.message ?? String(err),
    });
  }
});

export default router;
