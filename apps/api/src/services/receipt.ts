// apps/api/src/services/receipt.ts
// Schema-agnostic POS receipt builder (58mm thermal safe)

export type ReceiptCopy = "customer" | "kitchen";

export type ReceiptBuildOptions = {
  copy: ReceiptCopy;
  businessName?: string;
  branchName?: string | null;
  addressLine?: string | null;
  phone?: string | null;
  taxLabel?: string;
  currency?: string;
  widthChars?: number; // default enforced to 32
};

export type BuiltReceipt = {
  html: string;
  text: string;
  escpos: Buffer;
};

export type ReceiptOrder = {
  id: number | string;
  orderNumber?: number | string | null;
  createdAt: string | number | Date;
  closedAt?: string | number | Date | null;

  subtotal?: number | null;
  taxTotal?: number | null;
  discountTotal?: number | null;
  serviceChargeTotal?: number | null;
  total?: number | null;

  waiter?: { name?: string | null } | null;
  table?: { name?: string | null } | null;

  items: Array<{
    name?: string | null;
    quantity: number;
    unitPrice?: number | null;
    total?: number | null;
    item?: { name?: string | null } | null;
  }>;

  branch?: {
    displayName?: string | null;
    name?: string | null;
    address?: string | null;
    phone?: string | null;
  } | null;
};

/* =========================
   Helpers
========================= */

const repeat = (c: string, n: number) => c.repeat(Math.max(0, n));

const lineLR = (left: string, right: string, width: number) => {
  const space = width - left.length - right.length;
  return space >= 1 ? left + repeat(" ", space) + right : left;
};

const center = (s: string, width: number) => {
  if (s.length >= width) return s.slice(0, width);
  const totalPad = width - s.length;
  const left = Math.floor(totalPad / 2);
  const right = totalPad - left;
  return repeat(" ", left) + s + repeat(" ", right);
};


const fmtMoney = (n: number, currency: string) =>
  `${currency} ${n.toFixed(2)}`.padStart(12);


const nl = "\n";


function formatNairobiDateTime(input: string | number | Date) {
  return new Date(input).toLocaleString("en-KE", {
    timeZone: "Africa/Nairobi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}


/* =========================
   TEXT (PRINTER SOURCE)
========================= */

export function buildReceiptText({
  order,
  options,
}: {
  order: ReceiptOrder;
  options: ReceiptBuildOptions;
}): string {
  const width = options.widthChars ?? 48; // 🔒 80mm fixed



  //const width = options.widthChars ?? 32; // 🔒 58mm safe
  const currency = options.currency ?? "KES";
  const taxLabel = options.taxLabel ?? "VAT";

  const business =
    options.businessName ??
    order.branch?.displayName ??
    "Globe Organic Kitchen";

  const createdAt = formatNairobiDateTime(order.createdAt);


  const sep = repeat("-", width);

  const lines: string[] = [];

  // Header
  lines.push(center(business.toUpperCase(), width));

  //Added lines
  if (order.branch?.name) {
    lines.push(center(order.branch.name, width));
  }

  if (order.branch?.address) {
    lines.push(center(order.branch.address, width));
  }


  lines.push(sep);

  lines.push(
    `${"QTY".padEnd(4)}${"ITEM".padEnd(26)}${"PRICE".padStart(18)}`
  );
  lines.push(sep);


  lines.push(`Receipt #: ${order.orderNumber ?? order.id}`);
  lines.push(`Date: ${createdAt}`);
  const waiterName = order.waiter?.name?.trim();
  lines.push(`Waiter: ${waiterName || "—"}`);
  const tableName = order.table?.name?.trim();
  lines.push(`Table: ${tableName || "—"}`);
  lines.push(sep);

  // Items
   for (const oi of order.items ?? []) {
      const name =
       (oi.item?.name ?? oi.name ?? "Item").slice(0, 26);

      const qty = String(oi.quantity).padEnd(4);

      const amount = (oi.total ??
        oi.quantity * (oi.unitPrice ?? 0)).toFixed(2);

      const price = amount.padStart(18);

      lines.push(`${qty}${name.padEnd(26)}${price}`);
    }



  lines.push(sep);

  const subtotal =
    order.subtotal ??
    order.items.reduce(
      (s, i) => s + (i.total ?? i.quantity * (i.unitPrice ?? 0)),
      0
    );

  const tax = order.taxTotal ?? 0;
  const discount = order.discountTotal ?? 0;
  const service = order.serviceChargeTotal ?? 0;
  const grand =
    order.total ?? subtotal + tax + service - discount;

  lines.push(lineLR("Subtotal", fmtMoney(subtotal, currency), width));
  if (discount) {
    const d = discount * -1;
    lines.push(lineLR("Discount", fmtMoney(d, currency), width));
  }

  if (service)
    lines.push(lineLR("Service", fmtMoney(service, currency), width));
  if (tax)
    lines.push(lineLR(taxLabel, fmtMoney(tax, currency), width));

  lines.push(sep);
  lines.push(lineLR("TOTAL", fmtMoney(grand, currency), width));
  lines.push(sep);

  // Footer
  lines.push("Thank you for choosing us.");
  lines.push("Organic food is the way to go.");
  lines.push("");
  lines.push("Powered by:0790472773");
  //lines.push("Hotel Gurus");
  //lines.push("Call 0790472773");
  lines.push("");
  lines.push("");
  lines.push("");


  return lines.join(nl);
}

/* =========================
   HTML (PREVIEW ONLY)
========================= */

export function buildReceiptHTML({
  order,
  options,
}: {
  order: ReceiptOrder;
  options: ReceiptBuildOptions;
}): string {
  const text = buildReceiptText({ order, options });
  const escaped = text.replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8"/>
<title>Receipt</title>
<style>
@page {
  size: 80mm auto;
  margin: 0;
}

body {
  width: 80mm;
  margin: 0;
  padding: 6mm;
  font-family: Consolas, "Courier New", monospace;
  font-size: 12px;
  line-height: 1.3;
  white-space: pre;
}
</style>

</head>
<body>${escaped}</body>
</html>`;
}

/* =========================
   ESC/POS
========================= */

export function buildReceiptEscpos(text: string): Buffer {
  const esc = (...bytes: number[]) => Buffer.from(bytes);

  const INIT = esc(0x1B, 0x40);           // reset
  const FONT_A = esc(0x1B, 0x4D, 0x00);   // Font A
  const NORMAL_SIZE = esc(0x1D, 0x21, 0x00);
  const LINE_SPACE = esc(0x1B, 0x32);
  const ALIGN_LEFT = esc(0x1B, 0x61, 0x00);
  const CODEPAGE_437 = esc(0x1B, 0x74, 0x00); // CP437
  const content = Buffer.from(text.replace(/\n+$/g, "\n"), "ascii");
  const FEED = esc(0x1B, 0x64, 0x03); // feed 3 lines
  const CUT = esc(0x1D, 0x56, 0x01); // cut


  return Buffer.concat([
    INIT,
    FONT_A,
    NORMAL_SIZE,
    LINE_SPACE,
    ALIGN_LEFT,
    CODEPAGE_437,
    content,
    FEED,
    CUT,
  ]);
}

export function buildReceiptBundle(args: {
  order: ReceiptOrder;
  options: ReceiptBuildOptions;
}): BuiltReceipt {
  const text = buildReceiptText(args);
  const escpos = buildReceiptEscpos(text);
  const html = buildReceiptHTML(args);
  return { html, text, escpos };
}
