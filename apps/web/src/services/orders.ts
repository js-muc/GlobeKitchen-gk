// apps/web/src/services/orders.ts

const API_BASE = (() => {
  try {
    // Support Vite-style env in browser if present
    type ViteEnv = { VITE_API_BASE_URL?: string };
    type WindowWithVite = Window & {
      import?: { meta?: { env?: ViteEnv } };
    };

    if (typeof window !== "undefined") {
      const w = window as WindowWithVite;
      const viteEnv = w.import?.meta?.env;
      if (viteEnv?.VITE_API_BASE_URL) {
        return viteEnv.VITE_API_BASE_URL;
      }
    }
  } catch {
    // ignore
  }
  // Fallback for SSR / no env
  return "/api";
})();

function getAuthHeader(): Record<string, string> {
  try {
    if (typeof window === "undefined") return {};
    const token = localStorage.getItem("token");
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

export type PrintCopies = "customer" | "both";

export interface PrintReceiptResponse {
  printed: boolean;
  printedCopies: string[];
  copies: string[];
  htmlByCopy: Record<string, string>;
  textByCopy: Record<string, string>;
  escposByCopyBase64: Record<string, string>;
}

type ReceiptJson = {
  printed?: boolean;
  printedCopies?: unknown;
  copies?: unknown;
  htmlByCopy?: unknown;
  textByCopy?: unknown;
  escposByCopyBase64?: unknown;
  error?: string;
  message?: string;
};

async function safeParseJson<T = unknown>(res: Response): Promise<T | null> {
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export async function printOrderReceipt(
  orderId: number | string,
  opts: { copies?: PrintCopies; sendToPrinter?: boolean } = {}
): Promise<PrintReceiptResponse> {
  if (orderId === null || orderId === undefined || orderId === "") {
    throw new Error("orderId is required");
  }

  const body = {
    copies: opts.copies ?? "customer",
    sendToPrinter: Boolean(opts.sendToPrinter),
  };

  const res = await fetch(
    `${API_BASE}/orders/${encodeURIComponent(String(orderId))}/print`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeader(),
      },
      body: JSON.stringify(body),
    }
  );

  const data = await safeParseJson<ReceiptJson>(res);

  if (!res.ok) {
    const message =
      (data && typeof data.error === "string" && data.error) ||
      (data && typeof data.message === "string" && data.message) ||
      `Print failed (${res.status})`;

    throw new Error(message);
  }

  const printed = Boolean(data?.printed);

  const printedCopies = Array.isArray(data?.printedCopies)
    ? (data.printedCopies as string[])
    : [];

  const copies = Array.isArray(data?.copies)
    ? (data.copies as string[])
    : [];

  const htmlByCopy =
    data?.htmlByCopy && typeof data.htmlByCopy === "object"
      ? (data.htmlByCopy as Record<string, string>)
      : {};

  const textByCopy =
    data?.textByCopy && typeof data.textByCopy === "object"
      ? (data.textByCopy as Record<string, string>)
      : {};

  const escposByCopyBase64 =
    data?.escposByCopyBase64 &&
    typeof data.escposByCopyBase64 === "object"
      ? (data.escposByCopyBase64 as Record<string, string>)
      : {};

  return {
    printed,
    printedCopies,
    copies,
    htmlByCopy,
    textByCopy,
    escposByCopyBase64,
  };
}
