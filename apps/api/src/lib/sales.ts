import { prisma } from "./prisma.js";

// ✅ Unified sales calculator (INSIDE + FIELD + adjustments)
export async function getFinalSales(
  employeeId: number,
  start: Date,
  end: Date
) {
  // 1. INSIDE sales (Shift.netSales)
  const insideShifts = await prisma.shift.findMany({
    where: {
      employeeId,
      date: { gte: start, lte: end },
      waiterType: "INSIDE",
      closedAt: { not: null },
    },
    select: { netSales: true },
  });

  const insideSales = insideShifts.reduce(
  (sum: number, s: any) => sum + Number(Number(s.netSales) || 0),
  0
);

  // 2. FIELD sales (cashCollected)
  const fieldRows: {total: number}[] = await prisma.$queryRawUnsafe<{total: number}[]>(
    `SELECT COALESCE(SUM(fr."cashCollected"), 0) AS total
     FROM "FieldDispatch" fd
     LEFT JOIN "FieldReturn" fr ON fr."dispatchId" = fd.id
     WHERE fd."waiterId" = $1
       AND fd."date" >= $2
       AND fd."date" <= $3`,
    employeeId,
    start,
    end
  );

  const fieldSales = Number(fieldRows?.[0]?.total || 0);

  const baseSales = insideSales + fieldSales;

  // 3. Adjustments (with guard for missing model)
  let delta = 0;
  try {
    const adjustments = await prisma.dailySalesAdjustment.findMany({
      where: {
        employeeId,
        date: { gte: start, lte: end },
      },
    });

    for (const adj of adjustments) {
      delta += Number(adj.adjustedSales) - Number(adj.originalSales);
    }
  } catch (err) {
    // Model may not exist if migration hasn't been applied yet
    // Silently skip adjustments in this case
    console.warn("DailySalesAdjustment model not available, skipping adjustments:", err);
  }

  // 4. Final
  return baseSales + delta;
}

/** Get daily sales adjustments for a date range
 * Returns: employeeId -> employeeType:date -> { target, original }
 * We need both to calculate: final = current + (target - original)
 */
export async function getDailySalesAdjustments(start: Date, end: Date) {
  try {
    const adjustments = await prisma.dailySalesAdjustment.findMany({
      where: {
        date: { gte: start, lt: end },
      },
      select: {
        employeeId: true,
        date: true,
        employeeType: true,
        originalSales: true,
        adjustedSales: true,  // Stores target value
      },
    });

    // Create a map: employeeId -> employeeType:date -> { target, original }
    const map = new Map<number, Map<string, { target: number; original: number }>>();
    for (const adj of adjustments) {
      const empId = Number(adj.employeeId);
      const dateKey = new Date(adj.date).toISOString().slice(0, 10);
      if (!map.has(empId)) map.set(empId, new Map());
      const inner = map.get(empId)!;
      inner.set(`${adj.employeeType}:${dateKey}`, {
        target: Number(adj.adjustedSales),
        original: Number(adj.originalSales)
      });
    }
    return map;
  } catch (err) {
    // Model may not exist if migration hasn't been applied yet
    console.warn("DailySalesAdjustment model not available, returning empty map:", err);
    return new Map();
  }
}