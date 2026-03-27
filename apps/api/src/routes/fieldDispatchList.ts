import { Router, Request, Response } from "express";
import { PrismaClient, CommissionRole } from "@prisma/client";

const router = Router();
const prisma = new PrismaClient();

// Type for commission brackets from database
type Bracket = { min: number; max: number; fixed: number };

/** Parse brackets JSON from commission plan */
function parseBracketsJson(raw: any): Bracket[] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw
      .map((b) => ({
        min: Number((b as any)?.min ?? NaN),
        max: Number((b as any)?.max ?? NaN),
        fixed: Number((b as any)?.fixed ?? NaN),
      }))
      .filter((b) => Number.isFinite(b.min) && Number.isFinite(b.max) && Number.isFinite(b.fixed))
      .sort((a, b) => a.min - b.min);
  }
  try {
    return parseBracketsJson(JSON.parse(String(raw)));
  } catch {
    return [];
  }
}

/** Get default commission plan for FIELD role */
async function getFieldPlan() {
  return prisma.commissionPlan.findFirst({ where: { role: CommissionRole.FIELD, isDefault: true } });
}

/** Match amount against brackets and return fixed commission if found */
function matchBracket(brackets: Bracket[], value: number): Bracket | null {
  for (const b of brackets) {
    if (value >= b.min && value <= b.max) return b;
  }
  return null;
}

/**
 * GET /api/field-dispatch?date=YYYY-MM-DD&waiterId=3
 */
router.get("/", async (req: Request, res: Response) => {
  try {
    const { date, waiterId } = req.query;

    if (!date) {
      return res.status(400).json({ error: "date query param is required (YYYY-MM-DD)" });
    }

    const day = new Date(String(date));
    if (isNaN(day.getTime())) {
      return res.status(400).json({ error: "invalid date format" });
    }

    // Range for the day's entries
    const start = new Date(day);
    start.setHours(0,0,0,0);
    const end = new Date(day);
    end.setHours(23,59,59,999);

    const where: any = {
      date: { gte: start, lte: end }
    };

    if (waiterId) {
      const wid = Number(waiterId);
      if (isNaN(wid)) return res.status(400).json({ error: "waiterId must be a number" });
      where.waiterId = wid;
    }

    const dispatches = await prisma.fieldDispatch.findMany({
      where,
      include: { waiter: true, item: true, return: true },
      orderBy: { id: "desc" }
    });

    // Fetch FIELD commission plan once for the loop
    const fieldPlan = await getFieldPlan();
    if (!fieldPlan) {
      console.warn("No default FIELD commission plan found - commissions will be 0");
    }
    const fieldBrackets = fieldPlan ? parseBracketsJson(fieldPlan.bracketsJson) : [];

    const result = dispatches.map(d => {
      const qty = Number(d.qtyDispatched);
      const price = Number(d.priceEach);
      const gross = qty * price;

      if (!d.return) {
        return {
          ...d,
          computed: {
            grossSales: Number(gross.toFixed(2)),
            hasReturn: false,
            commission: fieldPlan ? 0 : null,
            commissionWarning: fieldPlan ? undefined : "No FIELD commission plan configured"
          }
        };
      }

      const qRet = Number(d.return.qtyReturned);
      const lQty = Number(d.return.lossQty);
      const soldQty = qty - qRet - lQty;
      const soldAmount = Number((soldQty * price).toFixed(2));
      // Use bracket matching with database plan
      const bracket = matchBracket(fieldBrackets, soldAmount);
      const commission = bracket ? bracket.fixed : 0;

      return {
        ...d,
        computed: {
          hasReturn: true,
          grossSales: Number(gross.toFixed(2)),
          qtyReturned: qRet,
          lossQty: lQty,
          soldQty,
          soldAmount,
          cashCollected: Number(d.return.cashCollected),
          commission: fieldPlan ? commission : null,
          commissionWarning: fieldPlan ? undefined : "No FIELD commission plan configured"
        }
      };
    });

    return res.json({ ok: true, dispatches: result });

  } catch (err: any) {
    console.error("field-dispatch:list error", err);
    return res.status(500).json({ error: "internal_server_error", details: err?.message ?? String(err) });
  }
});

export default router;
