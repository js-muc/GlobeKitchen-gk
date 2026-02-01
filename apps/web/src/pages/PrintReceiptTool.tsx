// apps/web/src/pages/PrintReceiptTool.tsx
import React, { useState } from "react";
import { printOrderReceipt } from "../services/orders";
import { openHtmlAndPrint } from "../utils/print";

type PrintReceiptResponse = {
  htmlByCopy: Record<string, string>;
  copies: string[];
  printed: boolean;
};

export default function PrintReceiptTool() {
  const [orderId, setOrderId] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErr(null);
    setMsg(null);

    const id = orderId.trim();
    if (!id) {
      setErr("Enter an Order ID");
      return;
    }

    setLoading(true);
    try {
      const data = (await printOrderReceipt(id, {
        copies: "customer",
        sendToPrinter: false,
      })) as PrintReceiptResponse;

      const html =
        data.htmlByCopy.customer ?? Object.values(data.htmlByCopy)[0];

      if (!html) {
        throw new Error("Server did not return receipt HTML.");
      }

      openHtmlAndPrint(html, `Receipt #${id}`);
      setMsg(`Opened print dialog for order ${id}`);
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : "Failed to print";
      setErr(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 flex items-center justify-center">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <header className="mb-4">
          <h1 className="text-xl font-semibold text-slate-900">
            Print Receipt (Quick Tool)
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Enter an order ID to open a printable receipt in a new window.
          </p>
        </header>

        <form
          onSubmit={onSubmit}
          className="flex flex-col gap-3 sm:flex-row sm:items-center"
        >
          <input
            className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10"
            placeholder="Order ID (e.g., 123)"
            value={orderId}
            onChange={(e) => setOrderId(e.target.value)}
          />
          <button
            className="inline-flex items-center justify-center rounded-xl bg-black px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-black/85 disabled:cursor-not-allowed disabled:opacity-50"
            disabled={loading}
            type="submit"
          >
            {loading ? "Printing…" : "Print"}
          </button>
        </form>

        {msg && (
          <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
            {msg}
          </div>
        )}
        {err && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
            {err}
          </div>
        )}

        <p className="mt-6 text-xs text-slate-500">
          Tip: Ensure the backend is running at <code>/api</code> or set{" "}
          <code>NEXT_PUBLIC_CORE_API</code>.
        </p>
      </div>
    </main>
  );
}
