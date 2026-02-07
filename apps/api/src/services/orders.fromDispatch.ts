// apps/api/src/services/orders.fromDispatch.ts
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

export async function createOrderFromDispatch(args: {
  waiterId: number;
  items: Array<{
    itemId: number;
    name: string;
    qty: number;
    unitPrice?: number;
  }>;
}) {
  const { waiterId, items } = args;

  if (!items.length) {
    throw new Error("No dispatch items");
  }

  // ✅ 1. Validate waiter INSIDE the function
  const waiter = await prisma.employee.findUnique({
    where: { id: waiterId },
  });

  if (!waiter) {
    throw new Error("Employee not found");
  }

  if (waiter.type !== "FIELD") {
    throw new Error("Only FIELD employees can receive dispatch orders");
  }

  // ✅ 2. Calculate totals
  const subtotal = items.reduce(
    (sum, i) => sum + (i.unitPrice ?? 0) * i.qty,
    0
  );

  // ✅ 3. Create FIELD order (NO SHIFT)
  const order = await prisma.order.create({
    data: {
      employeeId: waiterId,
      waiterType: "FIELD",

      // 🔒 FIELD orders NEVER belong to a shift
      shiftId: null,

      subtotal,
      taxTotal: 0,
      discountTotal: 0,
      total: subtotal,

      items: {
        create: items.map((i) => ({
          itemId: i.itemId,
          name: i.name,
          qty: i.qty,
          unit: "unit",
          unitPrice: i.unitPrice ?? 0,
          total: (i.unitPrice ?? 0) * i.qty,
        })),
      },
    },
    include: { items: true },
  });

  return order;
}
