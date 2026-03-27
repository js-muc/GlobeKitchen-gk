// apps/web/src/components/AdminNav.tsx
// Pure server-friendly AdminNav — deterministic output to avoid hydration mismatches.
import React, { JSX } from "react";
import Link from "next/link";

export default function AdminNav(): JSX.Element {
  const docsUrl = "/api/docs";

  const baseBtn =
    "px-3 py-1.5 rounded-lg border text-sm hover:bg-gray-100 transition-colors";

  return (
    <nav className="sticky top-0 z-10 mb-6 bg-white/70 backdrop-blur border rounded-2xl p-2 flex flex-wrap items-center gap-2">
      <Link href="/admin" prefetch={false} className={baseBtn}>
        Dashboard
      </Link>

      <Link href="/admin/employees" prefetch={false} className={baseBtn}>
        Employees
      </Link>
      <Link href="/admin/menu" prefetch={false} className={baseBtn}>
        Menu Items
      </Link>

      <Link href="/admin/payroll" prefetch={false} className={baseBtn}>
        Payroll
      </Link>

      <Link href="/admin/field/dispatch" prefetch={false} className={baseBtn}>
        Field Dispatch
      </Link>

      <Link href="/admin/field/return" prefetch={false} className={baseBtn}>
        Field Return
      </Link>

      {/* ✅ FIXED: correct route + consistent styling */}
      <Link href="/admin/salary-deductions" prefetch={false} className={baseBtn}>
        Deductions
      </Link>

      <Link href="/admin/cash-advance" prefetch={false} className={baseBtn}>
        Cash Advance
      </Link>

      {/* Docs */}
      <a
        href={docsUrl}
        target="_blank"
        rel="noreferrer noopener"
        className={`${baseBtn} ml-auto`}
      >
        Open API Docs
      </a>
    </nav>
  );
}
