// apps/api/src/services/fieldDispatch.print.ts
import { buildReceiptBundle } from "./receipt.js";

type FieldPrintInput = {
  waiterName: string;
  items: Array<{
    name: string;
    qty: number;
    unitPrice: number;
  }>;
};

export function buildFieldDispatchReceipt(input: FieldPrintInput) {
  const subtotal = input.items.reduce(
    (s, i) => s + i.qty * i.unitPrice,
    0
  );

    const normalizedOrder = {
       // ✅ REQUIRED by ReceiptOrder
      id: `FIELD-${Date.now()}`,

      waiter: { name: input.waiterName },
      table: null, // FIELD has no tables
      waiterType: "FIELD",

      subtotal,
      taxTotal: 0,
      discountTotal: 0,
      total: subtotal,

      createdAt: new Date(),

        items: input.items.map((i) => ({
           name: i.name,
           quantity: i.qty,
           unitPrice: i.unitPrice,
           total: i.qty * i.unitPrice,
       })),
    };


  return buildReceiptBundle({
    order: normalizedOrder,
    options: {
      copy: "kitchen",
      businessName: "FIELD DISPATCH NOTE",
      currency: "KES",
      taxLabel: "",
      widthChars: 48,
    },
  });
}
