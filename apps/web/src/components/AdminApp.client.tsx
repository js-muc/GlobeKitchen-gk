'use client';
import React from 'react';

/**
 * AdminApp client wrapper
 *
 * - Renders a stable server-like placeholder until client mount to avoid hydration mismatch.
 * - After mount, always render children (page handles whether to show login or admin).
 *
 * Usage:
 * import AdminApp from '@/src/components/AdminApp.client';
 * <AdminApp token={token} onLogout={...}>
 *   <YourDashboardChildren />
 * </AdminApp>
 */

type Props = {
  token?: string | null;
  onLogout?: () => void;
  children?: React.ReactNode;
};

export default function AdminApp({ children }: Props) {
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  const ServerLikePlaceholder = (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-slate-100 p-4 sm:p-6 grid place-items-center">
      <div className="max-w-md mx-auto rounded-2xl border border-slate-200 p-6 bg-white/80 shadow-sm space-y-4">
        <div className="text-lg font-semibold text-slate-900">Admin Login</div>

        <label className="flex flex-col gap-1">
          <span className="text-xs text-slate-500">Email</span>
          <input
            className="border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/60"
            defaultValue="admin@example.com"
            readOnly
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-xs text-slate-500">Password</span>
          <input
            type="password"
            className="border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/60"
            defaultValue="Admin#123"
            readOnly
          />
        </label>

        <button
          className="rounded-lg px-4 py-2 bg-emerald-600 text-white text-sm font-medium disabled:opacity-50 w-full hover:bg-emerald-700"
          type="button"
          disabled
        >
          Sign in
        </button>

        <div className="text-xs text-slate-500">
          API: <span className="font-mono break-all">http://localhost:4000/api</span>
        </div>
      </div>
    </div>
  );

  // If we haven't mounted yet, return the placeholder so server and client markup match.
  if (!mounted) return ServerLikePlaceholder;

  // After mount, render children (page decides to show login or admin).
  return <>{children}</>;
}
