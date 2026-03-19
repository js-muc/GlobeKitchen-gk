//GlobeKitchen\apps\web\app\admin\page.tsx
"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { makeApi } from "@/src/lib/apiClient";
import AdminNav from "@/src/components/AdminNav";
import AdminApp from "@/src/components/AdminApp.client"; // wrapper to avoid SSR/CSR mismatch
import { InsideCell, FieldCell } from "@/src/components/PreviewCells";
import ZReportCard from "@/components/admin/ZReportCard";
import ShiftLinesPanel from "@/src/components/admin/ShiftLinesPanel";

// (Types unchanged)
interface Overview {
  ok: boolean;
  now: string;
  employeesCount: number;
  menuItemsCount: number;
  stockMovementsToday: number;
  stockMovementsMonth: number;
  payroll: {
    runsLast90d: number;
    lastRun: { id: number; createdAt: string } | null;
  };
}
interface EmployeeRow {
  id: number;
  name: string;
  role: string;
  type: string;
  tableCode: string | null;
  phone: string | null;
  active: boolean;
  createdAt: string;
}
interface PayrollRunResponse {
  id: number;
  lines?: unknown[];
}

interface FinancialSummary {
  period: {
    year: number;
    month?: number;
  };
  monthly: {
    sales: number;
    commissions: number;
  };
  annual: {
    sales: number;
    commissions: number;
  };
}

if (!process.env.NEXT_PUBLIC_CORE_API) {
  throw new Error("NEXT_PUBLIC_CORE_API is not defined");
}

/* currency formatter helper */
const formatKES = (v: number) =>
  new Intl.NumberFormat("en-KE", {
    style: "currency",
    currency: "KES",
    maximumFractionDigits: 0,
  }).format(v);

/* ---------------------- LoginCard (diagnostic + robust) ---------------------- */
function LoginCard({ onLoggedIn }: { onLoggedIn: (token: string) => void }) {
  const [email, setEmail] = useState("admin@example.com");
  const [password, setPassword] = useState("Admin#123");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [lastDebug, setLastDebug] = useState<string | null>(null); // visible debug

  async function submit() {
    console.debug("[LoginCard] submit start", { email, busy });
    setLastDebug("submit:start");
    if (busy) {
      console.debug("[LoginCard] submit aborted: busy");
      setLastDebug("submit:aborted-busy");
      return;
    }

    setBusy(true);
    setErr(null);
    try {
      const base = process.env.NEXT_PUBLIC_CORE_API!;
      const url = `${base.replace(/\/$/, "")}/api/auth/login`;
      console.debug("[LoginCard] request url", url);
      setLastDebug("fetching");

      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      console.debug("[LoginCard] response status", res.status, res.statusText);
      setLastDebug(`response:${res.status}`);

      if (!res.ok) {
        const text = await res.text().catch(() => `${res.status}`);
        console.warn("[LoginCard] login failed response", {
          status: res.status,
          text,
        });
        throw new Error(text || `status ${res.status}`);
      }

      const json = (await res.json()) as { token?: string };
      const token = json?.token;
      if (!token) {
        console.warn("[LoginCard] no token in response", json);
        throw new Error("No token returned");
      }

      localStorage.setItem("adminJWT", token);
      console.debug("[LoginCard] login success, token saved");
      setLastDebug("login:success");
      onLoggedIn(token);
    } catch (e: unknown) {
      console.warn("[LoginCard] submit error", e);

      // ✅ User-safe message
      setErr("Wrong email or password. Please try again.");

      // keep debug internally only
      setLastDebug("error:invalid_credentials");
    } finally {
      setBusy(false);
    }
  }

  // Extra: attach a global click logger (temporary debug) so we know clicks reach the document.
  React.useEffect(() => {
    function onDocClick(e: MouseEvent) {
      console.debug(
        "[LoginCard] doc click at",
        e.clientX,
        e.clientY,
        "target=",
        (e.target as any)?.tagName,
      );
    }
    document.addEventListener("click", onDocClick, { capture: true });
    return () =>
      document.removeEventListener("click", onDocClick, { capture: true });
  }, []);

  return (
    <div className="max-w-md mx-auto rounded-2xl border border-slate-200 p-6 bg-white/80 shadow-sm space-y-4 relative">
      <div className="text-lg font-semibold text-slate-900">Admin Login</div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          console.debug("[LoginCard] form onSubmit fired");
          setLastDebug("form:onSubmit");
          void submit();
        }}
        className="space-y-3"
        style={{ zIndex: 9999, position: "relative" }}
      >
        <label className="flex flex-col gap-1">
          <span className="text-xs text-slate-500">Email</span>
          <input
            className="border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/60"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="username"
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-xs text-slate-500">Password</span>
          <input
            type="password"
            className="border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/60"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />
        </label>

        {err ? <div className="text-sm text-red-600">{err}</div> : null}

        <button
          type="submit"
          disabled={busy}
          className="rounded-lg px-4 py-2 bg-emerald-600 text-white text-sm font-medium disabled:opacity-50 w-full hover:bg-emerald-700"
        >
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>

      {/* Visible tiny debug panel — remove after you confirm the login works */}
    </div>
  );
}

/* ---------------------- AdminMain (kept logic & structure) ---------------------- */

function AdminMain({
  token,
  onLogout,
}: {
  token: string;
  onLogout: () => void;
}) {
  const api = useMemo(() => makeApi(token), [token]);

  const [selectedDate, setSelectedDate] = useState(
    new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Nairobi" }),
  );

  // ✅ Manual Entry State
  const [manualEmployeeId, setManualEmployeeId] = useState<number | null>(null);
  const [manualShiftId, setManualShiftId] = useState<number | null>(null);
  const [manualItemId, setManualItemId] = useState<number | null>(null);
  const [manualQty, setManualQty] = useState<number>(1);
  const [manualPrice, setManualPrice] = useState<number>(0);
  const [manualLoading, setManualLoading] = useState(false);
  const [manualMsg, setManualMsg] = useState<string | null>(null);
  const [items, setItems] = useState<any[]>([]);
  const [selectedItem, setSelectedItem] = useState<any | null>(null);

  // data
  const [overview, setOverview] = useState<Overview | null>(null);
  const [employees, setEmployees] = useState<EmployeeRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // financial summary (monthly + annual)
  const [financial, setFinancial] = useState<FinancialSummary | null>(null);

  // preview refresh tick for child cells
  const [tick, setTick] = useState(0);

  // aggregated totals per employee for today
  const [employeeTotals, setEmployeeTotals] = useState<Record<number, number>>(
    {},
  );
  
  // Employee view toggle state
  const [employeeView, setEmployeeView] = useState<"all" | "inside" | "field">("all");
  // ===== Daily Reporting State =====
  const [dailySummary, setDailySummary] = useState<any | null>(null);
  const [dailyHistory, setDailyHistory] = useState<any[]>([]);
  const [dailyLoading, setDailyLoading] = useState(false);
  const [employeeDaily, setEmployeeDaily] = useState<any[]>([]);

  const loadTop = useCallback(async () => {
    setLoading(true);
    setError(null);

    // compute today's date in en-CA (yyyy-mm-dd)
    const today = selectedDate;

    try {
      // Fetch overview + employees in parallel
      const now = new Date();
      const y = now.getUTCFullYear();
      const m = now.getUTCMonth() + 1;

      const [ov, emps, fin, summary, history, empDaily, itemsRes] =
        await Promise.all([
          api.get<Overview>("/reports/overview"),
          api.get<EmployeeRow[]>("/employees"),
          api.get<FinancialSummary>(
            `/reports/financial-summary?year=${y}&month=${m}`,
          ),
          api.get<any>(`/reports/daily-summary?date=${today}`),
          api.get<any[]>(`/reports/daily-history?from=${today}&to=${today}`),
          api.get<any>(`/reports/employee/daily?date=${today}`),
          api.get<any>("/items?limit=5000"),
        ]);

      setFinancial(fin);
      setOverview(ov);
      setEmployees(emps.filter((e) => e.active === true));
      let normalizedItems: any[] = [];

      if (Array.isArray(itemsRes)) {
        normalizedItems = itemsRes;
      } else if (Array.isArray(itemsRes?.data)) {
        normalizedItems = itemsRes.data;
      } else {
        normalizedItems = [];
      }

      setItems(normalizedItems);

      setDailySummary(summary);
      setDailyHistory(Array.isArray(history) ? history : []);

      const rawItems = Array.isArray(empDaily?.items) ? empDaily.items : [];

      const totals: Record<number, any> = {};

      for (const row of rawItems) {
        const empId = row.employeeId;

        if (!totals[empId]) {
          totals[empId] = {
            employeeId: empId,
            name: row.name,
            role: row.role,
            type: row.type,
            insideSales: 0,
            fieldSales: 0,
            totalSales: 0,
          };
        }

        const inside = Number(row?.inside?.dailySales ?? 0);
        const field = Number(row?.field?.cashCollected ?? 0);

        totals[empId].insideSales += inside;
        totals[empId].fieldSales += field;
        totals[empId].totalSales =
          totals[empId].insideSales + totals[empId].fieldSales;
      }

      setEmployeeDaily(Object.values(totals));

      // Best-effort: fetch today's shifts and aggregate totals per employee
      try {
        // endpoint: /daily-sales/shifts?dateFrom=YYYY-MM-DD&dateTo=YYYY-MM-DD&limit=1000
        const shiftsPath = `/daily-sales/shifts?dateFrom=${encodeURIComponent(today)}&dateTo=${encodeURIComponent(today)}&page=1&limit=1000`;
        const shiftsResp: any = await api.get(shiftsPath).catch(() => null);

        // normalize where shifts live (API may return { shifts: [...] } or { data: { shifts: [...] } })
        const rawShifts = Array.isArray(shiftsResp?.shifts)
          ? shiftsResp.shifts
          : Array.isArray(shiftsResp?.data?.shifts)
            ? shiftsResp.data.shifts
            : Array.isArray(shiftsResp?.data)
              ? shiftsResp.data
              : [];

        if (Array.isArray(rawShifts)) {
          const totalsMap: Record<number, number> = {};
          for (const s of rawShifts) {
            // check common numeric fields
            const value =
              (s && (s.grossSales ?? s.total ?? s.netSales ?? s.amount ?? 0)) ||
              0;
            const empId = Number(
              s.employeeId ??
                s.employee_id ??
                s.employee?.id ??
                s.waiterId ??
                s.waiter_id ??
                0,
            );
            if (!empId || isNaN(empId)) continue;
            totalsMap[empId] = (totalsMap[empId] || 0) + Number(value || 0);
          }
          setEmployeeTotals(totalsMap);
          console.debug("[AdminMain] aggregated employee totals", totalsMap);
        } else {
          // if no shifts array, clear totals to avoid stale values
          setEmployeeTotals({});
        }
      } catch (innerErr) {
        console.warn(
          "[AdminMain] failed to fetch/aggregate shifts (non-fatal)",
          innerErr,
        );
        setEmployeeTotals({});
      }
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : "Failed to load";
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [api, selectedDate]);

  useEffect(() => {
    void loadTop();
  }, [loadTop]);

  // listen for cross-tab (or same-tab) commission updates
  useEffect(() => {
    function onCommissionChanged() {
      void loadTop();
      setTick((t) => t + 1);
    }
    window.addEventListener("commission:changed", onCommissionChanged);
    return () =>
      window.removeEventListener("commission:changed", onCommissionChanged);
  }, [loadTop]);

  // payroll controls
  const now = useMemo(() => new Date(), []);
  const [year, setYear] = useState(now.getUTCFullYear());
  const [month, setMonth] = useState(now.getUTCMonth() + 1); // 1–12
  const [running, setRunning] = useState(false);
  const [runMsg, setRunMsg] = useState<string | null>(null);

  async function runPayroll() {
    setRunMsg(null);
    setRunning(true);
    try {
      const qs = new URLSearchParams({
        year: String(year),
        month: String(month),
        rerun: "true",
      }).toString();

      const r = await api.post<PayrollRunResponse>(`/payroll/run?${qs}`);
      const count = Array.isArray(r.lines) ? r.lines.length : 0;
      setRunMsg(
        `Run #${r.id} created with ${count} line${count === 1 ? "" : "s"}.`,
      );
      await loadTop();
      window.dispatchEvent(new Event("commission:changed"));
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : "Run failed";
      setRunMsg(message);
    } finally {
      setRunning(false);
    }
  }

  function logout() {
    localStorage.removeItem("adminJWT");
    onLogout();
  }

  const insideEmployees = employees.filter(
    (e) => (e.type || "").toUpperCase() === "INSIDE",
  );
  const fieldEmployees = employees.filter(
    (e) => (e.type || "").toUpperCase() === "FIELD",
  );

  const apiBase = process.env.NEXT_PUBLIC_CORE_API!;

  /* ------------------- SSE wiring (hardened) ------------------- */
  useEffect(() => {
    if (!token) return;
    const base = apiBase.replace(/\/$/, "");
    const url = `${base}/api/realtime/stream?access_token=${encodeURIComponent(token)}`;

    let es: EventSource | null = null;
    let shouldStop = false;
    let backoff = 1000; // start 1s, exponential up to 30s
    const maxBackoff = 30_000;

    function safeHandleEvent(ev: MessageEvent) {
      let payload: any = null;
      try {
        payload = ev.data ? JSON.parse(String(ev.data)) : null;
      } catch {
        payload = ev.data ?? null;
      }

      const eventName =
        (ev as any).type ||
        (payload &&
          (payload.event ||
            payload.name ||
            payload.finalTopic ||
            payload.topic)) ||
        "message";

      if (eventName === "commission:changed") {
        window.dispatchEvent(new Event("commission:changed"));
        return;
      }

      if (
        eventName === "daily-sales:changed" ||
        eventName === "daily-sales:active-shift-changed" ||
        eventName === "stock:changed" ||
        eventName === "employees:changed" ||
        eventName === "message" ||
        String(eventName).startsWith("daily-sales") ||
        String(payload?.finalTopic ?? payload?.topic ?? "")
          .toString()
          .includes("daily-sales")
      ) {
        // refresh top-level data + totals aggregator
        void loadTop();
        setTick((t) => t + 1);
        return;
      }

      setTick((t) => t + 1);
    }

    function scheduleReconnect() {
      if (shouldStop) return;
      const wait = Math.min(maxBackoff, backoff);
      backoff = Math.min(maxBackoff, Math.floor(backoff * 1.8));
      setTimeout(() => {
        if (shouldStop) return;
        connect();
      }, wait);
    }

    function cleanup() {
      if (es) {
        try {
          es.close();
        } catch {}
        es = null;
      }
    }

    function connect() {
      if (shouldStop) return;
      try {
        es = new EventSource(url, { withCredentials: false } as any);
      } catch (err) {
        console.warn("[SSE] EventSource constructor error", err);
        scheduleReconnect();
        return;
      }

      es.onopen = () => {
        backoff = 1000; // reset backoff
      };

      es.onerror = (err) => {
        cleanup();
        scheduleReconnect();
      };

      es.onmessage = (ev) => {
        safeHandleEvent(ev);
      };

      const eventNames = [
        "daily-sales:changed",
        "daily-sales:active-shift-changed",
        "commission:changed",
        "stock:changed",
        "employees:changed",
      ];
      for (const name of eventNames) {
        try {
          es.addEventListener(name, (evt: MessageEvent) =>
            safeHandleEvent(evt),
          );
        } catch {
          // ignore
        }
      }
    }

    connect();

    return () => {
      shouldStop = true;
      cleanup();
    };
  }, [token, apiBase, loadTop]);

  /* ---------- New: lines modal state + helper ---------- */
  const [selectedShiftId, setSelectedShiftId] = useState<number | null>(null);
  const [linesModalOpen, setLinesModalOpen] = useState(false);
  const [linesModalLoading, setLinesModalLoading] = useState(false);
  const [linesModalError, setLinesModalError] = useState<string | null>(null);

  async function openLinesForEmployee(empId: number) {
    setLinesModalError(null);
    setLinesModalLoading(true);
    try {
      const today = selectedDate;
      const base = (apiBase || "").replace(/\/$/, "");
      const url = `${base}/api/daily-sales/shifts?dateFrom=${today}&dateTo=${today}&employeeId=${empId}&page=1&limit=10`;
      const res = await fetch(url, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setLinesModalError(String(json?.error ?? `status ${res.status}`));
        setLinesModalOpen(true);
        setSelectedShiftId(null);
        return;
      }
      const shifts = Array.isArray(json?.shifts)
        ? json.shifts
        : (json?.data?.shifts ?? []);
      if (!shifts.length) {
        setLinesModalError("No shifts found for this employee today.");
        setSelectedShiftId(null);
        setLinesModalOpen(true);
        return;
      }
      // prefer open shift; otherwise latest by openedAt
      let pick = shifts.find((s: any) => !s.closedAt) ?? shifts[0];
      if (shifts.length > 1) {
        shifts.sort((a: any, b: any) => {
          const ta = a.openedAt ? new Date(a.openedAt).getTime() : 0;
          const tb = b.openedAt ? new Date(b.openedAt).getTime() : 0;
          return tb - ta;
        });
        pick = shifts[0] ?? pick;
      }
      setSelectedShiftId(Number(pick.id));
      setLinesModalOpen(true);
    } catch (e: any) {
      console.error("openLinesForEmployee err", e);
      setLinesModalError(String(e?.message ?? "Failed to load shifts"));
      setSelectedShiftId(null);
      setLinesModalOpen(true);
    } finally {
      setLinesModalLoading(false);
    }
  }

  function closeLinesModal() {
    setLinesModalOpen(false);
    setSelectedShiftId(null);
    setLinesModalError(null);
  }

  async function openManualShift() {
    if (!manualEmployeeId) {
      setManualMsg("Select employee first");
      return;
    }

    setManualLoading(true);
    setManualMsg(null);

    try {
      const res = await api.post<any>("/shifts/open", {
        employeeId: manualEmployeeId,
        pin: "1234", // ⚠️ TEMP (we fix later properly)
        date: selectedDate,
      });

      const shiftId = res?.shift?.id ?? res?.data?.shift?.id ?? res?.id ?? null;

      if (!shiftId) {
        throw new Error("Shift creation failed (no id)");
      }

      setManualShiftId(shiftId);
      setManualMsg(`Shift opened (#${shiftId})`);
    } catch (e: any) {
      setManualMsg(e?.message || "Failed to open shift");
    } finally {
      setManualLoading(false);
    }
  }

  async function addManualLine() {
    if (!manualShiftId || !manualItemId || manualQty <= 0) {
      setManualMsg("Enter valid qty, select item, and open shift");
      return;
    }

    setManualLoading(true);
    setManualMsg(null);

    try {
      await api.post("/daily-sales/lines", {
        shiftId: manualShiftId,
        itemId: manualItemId,
        qty: manualQty,
        unitPrice: manualPrice,
        unit: selectedItem?.unit ?? selectedItem?.measurement ?? "pcs",
        //unit: selectedItem?.unit ?? "unit", // ✅ IMPORTANT
      });

      setManualMsg("Item added");
      setSelectedItem(null);
      setManualItemId(null);
      setManualQty(1);
      setManualPrice(0);
      setTick((t) => t + 1);
    } catch (e: any) {
      setManualMsg(e?.message || "Failed to add line");
    } finally {
      setManualLoading(false);
    }
  }

  // Close manual shift - uses same API as POS daily-sales page
  async function closeManualShift() {
    if (!manualShiftId) {
      setManualMsg("No shift to close");
      return;
    }

    if (!confirm("Are you sure you want to close this shift? This will finalize the sales for the day.")) {
      return;
    }

    setManualLoading(true);
    setManualMsg(null);

    try {
      // Use the same API endpoint as POS daily-sales page: POST /daily-sales/shifts/:id/close
      await api.post(`/daily-sales/shifts/${manualShiftId}/close`, {
        note: "Closed from Admin Manual Entry",
      });

      setManualMsg("Shift closed successfully");
      setManualShiftId(null);
      setTick((t) => t + 1);
      void loadTop();
    } catch (e: any) {
      setManualMsg(e?.message || "Failed to close shift");
    } finally {
      setManualLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-slate-100 p-4 sm:p-6 space-y-6">
      <AdminNav />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Admin Dashboard
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Live overview of employees, menu, stock movements, and payroll.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <button
            onClick={() => {
              void loadTop();
              setTick((t) => t + 1);
            }}
            className="rounded-lg px-3 py-1.5 border border-slate-300 text-xs sm:text-sm bg-white hover:bg-slate-50"
          >
            Refresh Previews
          </button>
          <button
            onClick={logout}
            className="rounded-lg px-3 py-1.5 border border-slate-300 text-xs sm:text-sm bg-white hover:bg-slate-50"
          >
            Logout
          </button>
        </div>
      </div>

      {/* KPIs + Payroll card */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-9 gap-4">
        {loading ? (
          <div className="rounded-2xl border border-slate-200 p-4 shadow-sm bg-white/80 min-w-[160px]">
            Loading…
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-slate-200 p-4 shadow-sm bg-white/80 text-red-600">
            {error}
          </div>
        ) : overview ? (
          <>
            <div className="rounded-2xl border border-slate-200 p-4 shadow-sm bg-white/80 min-w-[160px]">
              <div className="text-xs text-slate-500">Employees</div>
              <div className="text-2xl font-semibold mt-1 text-slate-900">
                {overview.employeesCount}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 p-4 shadow-sm bg-white/80 min-w-[160px]">
              <div className="text-xs text-slate-500">Menu Items</div>
              <div className="text-2xl font-semibold mt-1 text-slate-900">
                {overview.menuItemsCount}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 p-4 shadow-sm bg-white/80 min-w-[160px]">
              <div className="text-xs text-slate-500">Stock Moves (Today)</div>
              <div className="text-2xl font-semibold mt-1 text-slate-900">
                {overview.stockMovementsToday}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                Month to date:{" "}
                <span className="font-medium">
                  {overview.stockMovementsMonth}
                </span>
              </div>
            </div>

            {/* Monthly Sales */}
            <div className="rounded-2xl border border-slate-200 p-4 shadow-sm bg-white/80 min-w-[160px]">
              <div className="text-xs text-slate-500">Monthly Sales</div>
              <div className="text-2xl font-semibold mt-1 text-slate-900">
                {formatKES(financial?.monthly.sales ?? 0)}
              </div>
            </div>

            {/* Monthly Commissions */}
            <div className="rounded-2xl border border-slate-200 p-4 shadow-sm bg-white/80 min-w-[160px]">
              <div className="text-xs text-slate-500">Monthly Commissions</div>
              <div className="text-2xl font-semibold mt-1 text-emerald-700">
                {formatKES(financial?.monthly.commissions ?? 0)}
              </div>
            </div>

            {/* Annual Sales */}
            <div className="rounded-2xl border border-slate-200 p-4 shadow-sm bg-white/80 min-w-[160px]">
              <div className="text-xs text-slate-500">Annual Sales</div>
              <div className="text-2xl font-semibold mt-1 text-slate-900">
                {formatKES(financial?.annual.sales ?? 0)}
              </div>
            </div>

            {/* Annual Commissions */}
            <div className="rounded-2xl border border-slate-200 p-4 shadow-sm bg-white/80 min-w-[160px]">
              <div className="text-xs text-slate-500">Annual Commissions</div>
              <div className="text-2xl font-semibold mt-1 text-emerald-700">
                {formatKES(financial?.annual.commissions ?? 0)}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 p-4 shadow-sm bg-white/80 min-w-[160px]">
              <div className="text-xs text-slate-500">
                Payroll Runs (90 days)
              </div>
              <div className="text-2xl font-semibold mt-1 text-slate-900">
                {overview.payroll.runsLast90d}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                {overview.payroll.lastRun
                  ? `Last: ${new Date(
                      overview.payroll.lastRun.createdAt,
                    ).toLocaleString()}`
                  : "No recent run"}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 p-4 shadow-sm bg-white/80 flex flex-col gap-2">
              <div className="text-xs text-slate-500 mb-1">Payroll Control</div>
              <div className="flex flex-wrap gap-2 items-center">
                <select
                  className="border border-slate-200 rounded-lg px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/60"
                  value={month}
                  onChange={(e) => setMonth(Number(e.target.value))}
                >
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                    <option key={m} value={m}>
                      Month {m}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  className="border border-slate-200 rounded-lg px-2 py-1 text-xs w-20 focus:outline-none focus:ring-2 focus:ring-emerald-500/60"
                  value={year}
                  onChange={(e) => setYear(Number(e.target.value) || year)}
                />
                <button
                  type="button"
                  onClick={() => void runPayroll()}
                  disabled={running}
                  className="rounded-lg px-3 py-1.5 bg-emerald-600 text-white text-xs font-medium disabled:opacity-50 hover:bg-emerald-700"
                >
                  {running ? "Running…" : "Run Payroll"}
                </button>
              </div>
              {runMsg && (
                <div className="text-[11px] text-slate-600 mt-1">{runMsg}</div>
              )}
            </div>
          </>
        ) : (
          <div className="rounded-2xl border border-slate-200 p-4 shadow-sm bg-white/80 min-w-[160px]">
            No data
          </div>
        )}
      </div>

      {/* ================= DAILY REPORTING ================= */}
      <ZReportCard
        inside={dailySummary?.overall?.insideSales ?? 0}
        field={dailySummary?.overall?.fieldSales ?? 0}
        total={dailySummary?.overall?.totalSales ?? 0}
      />
      <div className="rounded-2xl border border-slate-200 bg-white/90 shadow-sm p-4 sm:p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-lg sm:text-xl font-semibold text-slate-900">
              Daily Sales Summary
            </h2>
            <p className="text-xs text-slate-500">
              Consolidated inside and field totals
            </p>
          </div>
          {/* Date Picke */}
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="border border-slate-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/60"
          />
        </div>

        {/* ================= MANUAL ENTRY ================= */}
        
        <div className="rounded-2xl border border-emerald-200 bg-white shadow-sm p-4 space-y-4">
          <div className="text-sm font-semibold text-emerald-700">
            Manual Sales Entry (Power Loss Recovery)
          </div>

          {/* Employee select */}
          <div className="flex gap-2 flex-wrap">
            <select
              className="border rounded px-2 py-1 text-sm"
              value={manualEmployeeId ?? ""}
              onChange={(e) => setManualEmployeeId(Number(e.target.value))}
            >
              <option value="">Select Employee</option>
              {insideEmployees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>

            <button
              onClick={openManualShift}
              className="bg-emerald-600 text-white px-3 py-1 rounded text-sm"
            >
              Open Shift
            </button>
          </div>

          {/* Add line - Search by price to filter items */}
          <div className="flex gap-2 flex-wrap items-center">
            {/* Step 1: Enter price to filter items */}
            <input
              type="number"
              placeholder="Enter price to filter..."
              className="border px-2 py-1 rounded text-sm w-32"
              value={manualPrice || ""}
              onChange={(e) => {
                const priceVal = Number(e.target.value) || 0;
                setManualPrice(priceVal);
              }}
              onWheel={(e) => e.currentTarget.blur()}
            />

            {/* Step 2: Select from filtered items (by price if entered, otherwise all) */}
            <select
              className="border px-2 py-1 rounded text-sm w-56"
              value={selectedItem?.id ?? ""}
              onChange={(e) => {
                const id = Number(e.target.value);
                const item = items.find((i) => Number(i.id) === id);
                setSelectedItem(item || null);

                if (item) {
                  setManualItemId(item.id);
                  setManualPrice(
                    Number(
                      item.priceSell ?? item.price ?? item.sellingPrice ?? 0,
                    ),
                  );
                }
              }}
            >
              <option value="">
                {manualPrice > 0 ? `Items at KES ${manualPrice}` : "Select item"}
              </option>
              {items
                .filter((i) => {
                  const itemPrice = Number(i.priceSell ?? i.price ?? i.sellingPrice ?? 0);
                  // Show all items if no price entered, otherwise filter by exact price match
                  return manualPrice <= 0 || itemPrice === manualPrice;
                })
                .map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name} - KES {Number(i.priceSell ?? i.price ?? i.sellingPrice ?? 0)}
                  </option>
                ))}
            </select>

            <input
              type="number"
              placeholder="Qty"
              min="1"
              value={manualQty}
              onChange={(e) => setManualQty(Number(e.target.value))}
              onWheel={(e) => e.currentTarget.blur()}
              className="border px-2 py-1 rounded text-sm w-16"
            />

            <input
              type="number"
              placeholder="Price"
              value={manualPrice}
              onChange={(e) => setManualPrice(Number(e.target.value))}
              onWheel={(e) => e.currentTarget.blur()}
              className="border px-2 py-1 rounded text-sm w-20"
            />

            {/* Show calculated total */}
            <div className="text-sm font-semibold text-slate-700 bg-slate-100 px-2 py-1 rounded">
              Total: KES {(manualPrice * manualQty).toLocaleString()}
            </div>

            <button
              onClick={addManualLine}
              disabled={!selectedItem || manualQty <= 0}
              className="bg-blue-600 text-white px-3 py-1 rounded text-sm disabled:opacity-50"
            >
              Add Item
            </button>

            <button
              onClick={closeManualShift}
              disabled={!manualShiftId || manualLoading}
              className="bg-purple-600 text-white px-3 py-1 rounded text-sm disabled:opacity-50"
            >
              Close Shift
            </button>
          </div>

          {/* ✅ Status INSIDE the same parent */}
          {manualMsg && (
            <div className="text-xs text-slate-600">{manualMsg}</div>
          )}
        </div>

        {/* History Table */}
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm border border-slate-200 rounded-lg overflow-hidden">
            <thead className="bg-slate-100 text-slate-600 text-xs uppercase tracking-wide">
              <tr>
                <th className="text-left p-3">Date</th>
                <th className="text-left p-3">Inside</th>
                <th className="text-left p-3">Field</th>
                <th className="text-left p-3">Total</th>
              </tr>
            </thead>
            <tbody>
              {dailyHistory.length > 0 ? (
                dailyHistory.map((row, idx) => (
                  <tr key={idx} className="border-t border-slate-200">
                    <td className="p-3 text-slate-700">{row.date}</td>
                    <td className="p-3">{formatKES(row.insideSales ?? 0)}</td>
                    <td className="p-3">{formatKES(row.fieldSales ?? 0)}</td>
                    <td className="p-3 font-semibold">
                      {formatKES(row.totalSales ?? 0)}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td
                    colSpan={4}
                    className="p-4 text-center text-xs text-slate-500"
                  >
                    No historical data available.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Employee Daily Breakdown */}
      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-slate-800">
          Employee Daily Breakdown
        </h3>

        <div className="overflow-x-auto">
          <table className="min-w-full text-sm border border-slate-200 rounded-lg overflow-hidden">
            <thead className="bg-slate-100 text-slate-600 text-xs uppercase tracking-wide">
              <tr>
                <th className="text-left p-3">Employee</th>
                <th className="text-left p-3">Type</th>
                <th className="text-left p-3">Inside Sales</th>
                <th className="text-left p-3">Field Sales</th>
                <th className="text-left p-3">Total</th>
              </tr>
            </thead>
            <tbody>
              {employeeDaily.length > 0 ? (
                employeeDaily.map((row, idx) => (
                  <tr key={idx} className="border-t border-slate-200">
                    <td className="p-3 text-slate-700">{row.name}</td>
                    <td className="p-3 text-slate-500">{row.type}</td>
                    <td className="p-3">{formatKES(row.insideSales ?? 0)}</td>
                    <td className="p-3">{formatKES(row.fieldSales ?? 0)}</td>
                    <td className="p-3 font-semibold">
                      {formatKES(row.totalSales ?? 0)}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td
                    colSpan={5}
                    className="p-4 text-center text-xs text-slate-500"
                  >
                    No employee daily sales found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Employees lists with modern toggle */}
      <div className="space-y-4">
        {/* Modern View Toggle */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-lg sm:text-xl font-semibold text-slate-900">
              Employee Sales Preview
            </h2>
            <p className="text-xs text-slate-500">
              Live sales preview by employee
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500">View:</span>
            <div className="flex rounded-lg border border-slate-200 overflow-hidden">
              <button
                onClick={() => setEmployeeView("all")}
                className={`px-3 py-1.5 text-xs font-medium transition-colors ${
                  employeeView === "all"
                    ? "bg-emerald-600 text-white"
                    : "bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                All ({insideEmployees.length + fieldEmployees.length})
              </button>
              <button
                onClick={() => setEmployeeView("inside")}
                className={`px-3 py-1.5 text-xs font-medium transition-colors border-l border-slate-200 ${
                  employeeView === "inside"
                    ? "bg-emerald-600 text-white"
                    : "bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                Inside ({insideEmployees.length})
              </button>
              <button
                onClick={() => setEmployeeView("field")}
                className={`px-3 py-1.5 text-xs font-medium transition-colors border-l border-slate-200 ${
                  employeeView === "field"
                    ? "bg-emerald-600 text-white"
                    : "bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                Field ({fieldEmployees.length})
              </button>
            </div>
          </div>
        </div>

        {/* Employee cards grid - responsive */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {/* Modern Card Grid for Employees */}
          {(employeeView === "all" || employeeView === "inside") && (
            <div className="rounded-2xl border border-emerald-200 overflow-hidden bg-white/80 shadow-sm">
              <div className="p-4 border-b border-emerald-200 bg-emerald-50/50 flex items-center justify-between">
                <div className="font-medium text-emerald-800 flex items-center gap-2">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                  </svg>
                  Inside Employees
                </div>
                <span className="text-xs bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-full">
                  {insideEmployees.length}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead className="bg-emerald-50/50">
                    <tr>
                      <th className="text-left p-3 text-emerald-700 text-xs font-medium">ID</th>
                      <th className="text-left p-3 text-emerald-700 text-xs font-medium">Name</th>
                      <th className="text-left p-3 text-emerald-700 text-xs font-medium">Role</th>
                      <th className="text-left p-3 text-emerald-700 text-xs font-medium">Table</th>
                      <th className="text-left p-3 text-emerald-700 text-xs font-medium">Today</th>
                      <th className="text-left p-3 text-emerald-700 text-xs font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {insideEmployees.map((e) => (
                      <tr key={e.id} className="odd:bg-white even:bg-emerald-50/30 hover:bg-emerald-50 transition-colors">
                        <td className="p-3 align-top text-slate-700">{e.id}</td>
                        <td className="p-3 align-top font-medium text-slate-800">{e.name}</td>
                        <td className="p-3 align-top text-slate-700">{e.role}</td>
                        <td className="p-3 align-top text-slate-700">{e.tableCode ?? "—"}</td>
                        <td className="p-3 align-top">
                          <InsideCell dateISO={selectedDate} id={e.id} api={api} tick={tick} />
                          <div className="text-[12px] text-emerald-600 mt-1 font-medium">
                            {formatKES(employeeTotals[e.id] ?? 0)}
                          </div>
                        </td>
                        <td className="p-3 align-top">
                          <button
                            onClick={() => void openLinesForEmployee(e.id)}
                            className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 px-3 py-1.5 text-xs bg-white text-emerald-700 hover:bg-emerald-50 transition-colors"
                          >
                            <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                            </svg>
                            View
                          </button>
                        </td>
                      </tr>
                    ))}
                    {insideEmployees.length === 0 && (
                      <tr>
                        <td colSpan={6} className="p-4 text-xs text-slate-500 text-center">
                          No inside employees.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {(employeeView === "all" || employeeView === "field") && (
            <div className="rounded-2xl border border-blue-200 overflow-hidden bg-white/80 shadow-sm">
              <div className="p-4 border-b border-blue-200 bg-blue-50/50 flex items-center justify-between">
                <div className="font-medium text-blue-800 flex items-center gap-2">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                  </svg>
                  Field Employees
                </div>
                <span className="text-xs bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full">
                  {fieldEmployees.length}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead className="bg-blue-50/50">
                    <tr>
                      <th className="text-left p-3 text-blue-700 text-xs font-medium">ID</th>
                      <th className="text-left p-3 text-blue-700 text-xs font-medium">Name</th>
                      <th className="text-left p-3 text-blue-700 text-xs font-medium">Role</th>
                      <th className="text-left p-3 text-blue-700 text-xs font-medium">Phone</th>
                      <th className="text-left p-3 text-blue-700 text-xs font-medium">Today</th>
                      <th className="text-left p-3 text-blue-700 text-xs font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {fieldEmployees.map((e) => (
                      <tr key={e.id} className="odd:bg-white even:bg-blue-50/30 hover:bg-blue-50 transition-colors">
                        <td className="p-3 align-top text-slate-700">{e.id}</td>
                        <td className="p-3 align-top font-medium text-slate-800">{e.name}</td>
                        <td className="p-3 align-top text-slate-700">{e.role}</td>
                        <td className="p-3 align-top text-slate-700">{e.phone ?? "—"}</td>
                        <td className="p-3 align-top">
                          <FieldCell dateISO={selectedDate} id={e.id} api={api} tick={tick} />
                          <div className="text-[12px] text-blue-600 mt-1 font-medium">
                            {formatKES(employeeTotals[e.id] ?? 0)}
                          </div>
                        </td>
                        <td className="p-3 align-top">
                          <button
                            onClick={() => void openLinesForEmployee(e.id)}
                            className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 px-3 py-1.5 text-xs bg-white text-blue-700 hover:bg-blue-50 transition-colors"
                          >
                            <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                            </svg>
                            View
                          </button>
                        </td>
                      </tr>
                    ))}
                    {fieldEmployees.length === 0 && (
                      <tr>
                        <td colSpan={6} className="p-4 text-xs text-slate-500 text-center">
                          No field employees.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {employeeView === "all" && insideEmployees.length === 0 && fieldEmployees.length === 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
              <svg className="w-12 h-12 mx-auto text-slate-300 mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
              </svg>
              <p className="text-slate-500 text-sm">No employees found.</p>
            </div>
          )}
        </div>
      </div>

      <div className="text-xs text-slate-500">
        Server: <span className="font-mono break-all">{apiBase}</span>
      </div>

      {/* Lines modal (shows ShiftLinesPanel) */}
      {linesModalOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-12">
          <div
            className="absolute inset-0 bg-black/40"
            onClick={() => closeLinesModal()}
          />
          <div className="relative z-10 w-full max-w-6xl rounded-2xl bg-white p-4 shadow-lg">
            <div className="flex items-center justify-between mb-3">
              <div className="text-sm font-semibold text-slate-900">
                Shift Lines
              </div>
              <div className="flex items-center gap-2">
                {linesModalLoading && (
                  <div className="text-xs text-slate-500">Loading…</div>
                )}
                <button
                  onClick={() => closeLinesModal()}
                  className="rounded px-3 py-1.5 text-xs bg-white border border-slate-200 hover:bg-slate-50"
                >
                  Close
                </button>
              </div>
            </div>

            {linesModalError ? (
              <div className="rounded-lg border border-rose-100 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                {linesModalError}
              </div>
            ) : selectedShiftId ? (
              <ShiftLinesPanel
                shiftId={selectedShiftId}
                token={token}
                onClosed={() => closeLinesModal()}
              />
            ) : (
              <div className="text-sm text-slate-500">No shift selected.</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------------- Top-level Page component (wrapper) ---------------------- */

export default function AdminDashboardPage() {
  // START: do not read localStorage during render to avoid hydration mismatch
  const [token, setToken] = useState<string | null>(null);

  useEffect(() => {
    // read token only after mount (client-only)
    try {
      const t = localStorage.getItem("adminJWT");
      if (t) setToken(t);
    } catch {
      // ignore
    }

    // Keep storage listener to update token across tabs
    function onStorage(e: StorageEvent) {
      if (e.key === "adminJWT") setToken(e.newValue);
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  // ALWAYS render AdminApp so server and client initial markup match.
  return (
    <AdminApp token={token} onLogout={() => setToken(null)}>
      {token ? (
        <AdminMain token={token} onLogout={() => setToken(null)} />
      ) : (
        <div className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-slate-100 p-4 sm:p-6 grid place-items-center">
          <LoginCard onLoggedIn={(t) => setToken(t)} />
        </div>
      )}
    </AdminApp>
  );
}
