// apps/web/src/components/ClientLogoutButton.tsx
"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { logout } from "@/lib/api";

/**
 * Small client-only logout button.
 * Keeps AdminNav server-deterministic (or at least stable) by isolating interactive code here.
 * Preserves original behaviour: calls the same logout() API you had and navigates to the admin login.
 */

export default function ClientLogoutButton() {
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  const handleLogout = async () => {
    setLoading(true);
    try {
      await logout();
      // Redirect to admin login or root of admin area
      router.push("/admin/login");
    } catch (err) {
      // keep it simple: log and stop loading so user can try again
      // you may add a toast here if you have UI feedback
      // (preserve original logic)
      // eslint-disable-next-line no-console
      console.error("Logout failed", err);
      setLoading(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleLogout}
      disabled={loading}
      className="px-3 py-1.5 rounded-lg border bg-white text-sm"
      aria-label="Sign out"
    >
      {loading ? "Signing out…" : "Sign out"}
    </button>
  );
}
