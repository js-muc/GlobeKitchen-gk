// apps/web/src/components/PrintReceiptButton.tsx
"use client";

import React, { useMemo, useState } from "react";
import { printOrderReceipt, type PrintCopies } from "@/services/orders";
import { openHtmlAndPrint } from "@/utils/print";

type Variant = "primary" | "secondary" | "ghost";
type Size = "sm" | "md" | "lg";

export interface PrintReceiptButtonProps {
  orderId: number | string;

  /** customer | kitchen | both */
  copies?: PrintCopies;

  /** Send ESC/POS to backend printer */
  sendToPrinter?: boolean;

  disabled?: boolean;
  variant?: Variant;
  size?: Size;
  className?: string;

  onPrinted?: (args: {
    orderId: number | string;
    printed: boolean;
    copies: string[];
  }) => void;

  onError?: (message: string) => void;

  children?: React.ReactNode;
}

type PrintResponse = {
  printed: boolean;
  printedCopies: string[];
  copies: string[];
  htmlByCopy: Record<string, string>;
};

export default function PrintReceiptButton({
  orderId,
  copies = "customer",
  sendToPrinter = false,
  disabled = false,
  variant = "primary",
  size = "md",
  className,
  onPrinted,
  onError,
  children,
}: PrintReceiptButtonProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const btnClass = useMemo(() => {
    const base =
      "inline-flex items-center justify-center rounded-xl font-semibold transition " +
      "focus:outline-none focus:ring-2 focus:ring-offset-2 disabled:opacity-50 " +
      "disabled:cursor-not-allowed";

    const byVariant: Record<Variant, string> = {
      primary: "bg-emerald-600 text-white hover:bg-emerald-700 focus:ring-emerald-500",
      secondary: "bg-slate-200 text-slate-800 hover:bg-slate-300 focus:ring-slate-400",
      ghost: "bg-transparent text-slate-700 hover:bg-slate-100 focus:ring-slate-300",
    };

    const bySize: Record<Size, string> = {
      sm: "h-9 px-3 text-sm",
      md: "h-11 px-4 text-sm",
      lg: "h-12 px-5 text-base",
    };

    return [base, byVariant[variant], bySize[size], className]
      .filter(Boolean)
      .join(" ");
  }, [variant, size, className]);

  async function handlePrint() {
    if (!orderId || loading || disabled) return;

    setLoading(true);
    setError(null);

    try {
      const res: PrintResponse = await printOrderReceipt(orderId, {
        copies,
        sendToPrinter,
      });

      // Browser print always uses CUSTOMER copy if available
      const html =
        res.htmlByCopy.customer ??
        res.htmlByCopy.kitchen ??
        Object.values(res.htmlByCopy)[0];

      if (!html) {
        throw new Error("Server did not return printable HTML.");
      }

      openHtmlAndPrint(html, `Receipt #${orderId}`);

      onPrinted?.({
        orderId,
        printed: res.printed,
        copies: res.copies,
      });
    } catch (e: any) {
      const msg = e?.message || "Failed to print receipt.";
      setError(msg);
      onError?.(msg);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={handlePrint}
        disabled={disabled || loading || !orderId}
        className={btnClass}
      >
        {loading ? "Printing…" : children ?? "Print Receipt"}
      </button>

      {error && (
        <div className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </div>
      )}
    </div>
  );
}
