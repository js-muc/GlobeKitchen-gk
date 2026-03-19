// apps/api/src/services/orders.fromShift.ts
import { PrismaClient, SaleLineStatus } from "@prisma/client";

const prisma = new PrismaClient();
/**
 * Create an immutable Order snapshot from a Shift.
 * Used for receipt printing.
 */
export async function createOrderFromShift(shiftId: number) {
  // 1️⃣ If order already exists, return it
  const existing = await prisma.order.findFirst({
    where: { shiftId },
    include: { items: true },
  });

  if (existing) {
    return {
      ...existing,
      items: existing.items.map((i) => ({
        ...i,
        quantity: Number((i as any).qty),
      })),
    };
  }

  // 2️⃣ Load shift + active sale lines

  // 2️⃣ Load shift + active sale lines
  const shift = await prisma.shift.findUnique({
    where: { id: shiftId },
    include: {
      lines: {
        where: { status: SaleLineStatus.ACTIVE },
        include: { item: true },
      },
    },
  });

  if (!shift) {
    throw new Error("Shift not found");
  }

  if (!shift.lines.length) {
    throw new Error("Shift has no active sale lines");
  }

  // 3️⃣ Calculate totals
  const subtotal = shift.lines.reduce<number>(
    (sum, line) => sum + Number(line.total),
    0,
  );

  // 4️⃣ Create order snapshot
  const order = await prisma.order.create({
    data: {
      shiftId: shift.id,
      employeeId: shift.employeeId,
      waiterType: shift.waiterType,
      subtotal,
      taxTotal: 0,
      discountTotal: 0,
      total: subtotal,
      items: {
        create: shift.lines.map((line) => ({
          itemId: line.itemId,
          name: line.item.name,
          qty: line.qty,
          unit: line.unit,
          unitPrice: line.unitPrice,
          total: line.total,
        })),
      },
    },
    include: { items: true },
  });

  // 🔑 normalize for receipts
  return {
    ...order,
    items: order.items.map((i: { qty: unknown }) => ({
      ...i,
      quantity: Number(i.qty),
    })),
  };
}
