//GlobeKitchen\apps\web\app\(pos)\daily-sales\page.tsx
// LABEL: PAGE_DAILY_SALES_V19 (touch-optimized, hydration-safe, same logic)
"use client";

/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable react-hooks/exhaustive-deps */

import React from "react";
import DashboardShell from "@/components/layout/DashboardShell";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch, getApiUrl } from "@/lib/api"; // correct path
import EmployeePickerPad from "@/components/EmployeePickerPad";
import PinPad from "@/components/PinPad";
import ItemPickerPad from "@/components/ItemPickerPad";
import QtyPad from "@/components/QtyPad";
import { Lock } from "lucide-react";

import PrintReceiptButton from "@/components/PrintReceiptButton";
import { printOrderReceipt } from "@/services/orders";

//import { openHtmlAndPrint } from "@/utils/openHtmlAndPrint";

// Namespace import to avoid TS named-export issues and allow runtime resolution.
import * as SalesApi from "@/lib/api.sales";

import {
  Search,
  Save,
  Printer,
  XCircle,
  History,
  CircleDashed,
  ChevronDown,
  Trash2,
  User2,
  Clock3,
} from "lucide-react";

import { useEmployeesLite } from "@/lib/hooks/useEmployeesLite";
import { useMenuItemsSearch, type ItemLite } from "@/lib/hooks/useMenuItemsSearch";
import { api } from "@/lib/api";

/* ===== Robust numeric helpers ===== */
const toNum = (v: unknown) =>
  typeof v === "number" ? (Number.isFinite(v) ? v : 0) : Number(v ?? 0) || 0;

const fmtMoney = (v: unknown) => toNum(v).toFixed(2);
const fmtKsh = (v: unknown) => `KSh ${fmtMoney(v)}`;

// IMPORTANT: use Nairobi local date
const todayStr = () =>
  new Date().toLocaleDateString("en-CA", {
    timeZone: "Africa/Nairobi",
  }); // YYYY-MM-DD (Nairobi)

/* ===== Nairobi time helper ===== */
function formatNairobiNow() {
  return new Date().toLocaleString("en-KE", {
    timeZone: "Africa/Nairobi",
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

/* ===== Types (from SalesApi) ===== */
type Shift = SalesApi.Shift;

/* ===== Summary types (defensive) ===== */
type SummaryRow = {
  itemId: number | string;
  unit: string | null | undefined;
  price: number | string | null | undefined;
  issued: number | string | null | undefined;
  added: number | string | null | undefined;
  returned: number | string | null | undefined;
  sold: number | string | null | undefined;
  remaining: number | string | null | undefined;
  cashDue: number | string | null | undefined;
};
type ShiftSummary = {
  byItem: SummaryRow[];
  totals: { cashDue: number | string; lines: number | string };
};

/* ===== Stable Inventory Catalog (independent of search) ===== */
function useItemsCatalog() {
  return useQuery<ItemLite[]>({
    queryKey: ["items", "catalog"],
    queryFn: async () => {
      const res = await api.get("/items", { params: { limit: 5000 } });
      const rows = Array.isArray(res.data?.data) ? res.data.data : res.data;
      return (rows ?? []).map((it: any) => ({
        id: Number(it.id),
        name: it.name ?? it.title ?? `Item #${it.id}`,
        unit: it.unit ?? it.defaultUnit ?? "",
        priceSell:
          typeof it?.priceSell === "number"
            ? it.priceSell
            : it?.priceSell != null
            ? Number(it.priceSell)
            : 0,
      }));
    },
    staleTime: 5 * 60 * 1000,
  });
}

/* ===== Fuzzy match utility for datalist-free typing ===== */
function fuzzyPick<T extends { name?: string | null; id: number }>(list: T[], query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return null;
  const exact = list.find((x) => (x.name || "").toLowerCase() === q);
  if (exact) return exact;
  const starts = list.find((x) => (x.name || "").toLowerCase().startsWith(q));
  if (starts) return starts;
  const contains = list.find((x) => (x.name || "").toLowerCase().includes(q));
  return contains ?? null;
}

/* ===== Add-line resolver: supports addSaleLine and legacy addShiftLine ===== */
type AddLineFn = (args: {
  shiftId: number;
  itemId: number;
  qty: number;
  unitPrice: number;
  unit?: string;
  type?: string;
  note?: string;
}) => Promise<{ ok: boolean; line: any; shift?: any }>;

const addLine: AddLineFn = async (args) => {
  const fn =
    (SalesApi as any).addSaleLine ?? (SalesApi as any).addShiftLine; // both may exist
  if (typeof fn !== "function") throw new Error("Sales API add-line function not found.");
  const res = await fn(args);
  return res as { ok: boolean; line: any; shift?: any };
};

/* ===== Summary panel component (logic preserved, just styled) ===== */
interface PrintSummaryProps {
  summary: ShiftSummary | null;
  shift: Shift | (Shift & { closedAt?: string | null }) | null;
  employeeId: number;
  resolveItemName: (id: number | string) => string;
}


function SummaryPanel({ summary, shift, employeeId, resolveItemName }: PrintSummaryProps) {
  return (
    <div className="mt-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-2">
        <h2 className="text-lg font-semibold text-slate-900">Summary</h2>
        {summary && (
          <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
            <span>
              Lines:{" "}
              <strong className="font-semibold text-slate-900">
                {toNum(summary.totals?.lines ?? 0)}
              </strong>
            </span>
            <span className="hidden sm:inline text-slate-300">•</span>
            <span>
              Cash Due:{" "}
              <strong className="font-semibold text-emerald-700">
                {fmtKsh(summary.totals?.cashDue ?? 0)}
              </strong>
            </span>
          </div>
        )}
      </div>

      {!shift ? (
        <p className="text-sm text-slate-500">Get a shift to see totals.</p>
      ) : !summary || summary.byItem.length === 0 ? (
        <p className="text-sm text-slate-500">No lines yet.</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-emerald-100 bg-white shadow-sm">
          <table className="min-w-[720px] w-full text-sm">
            <thead className="bg-emerald-50 border-b border-emerald-100">
              <tr className="[&>th]:px-3 [&>th]:py-3 text-left text-[11px] font-semibold text-emerald-900 uppercase tracking-wide">
                <th className="sticky left-0 bg-emerald-50/95 backdrop-blur-sm">Item</th>
                <th>Unit</th>
                <th>Price</th>
                <th>Issued</th>
                <th>Added</th>
                <th>Returned</th>
                <th>Sold</th>
                <th>Cash Due</th>
              </tr>
            </thead>
            <tbody>
              {summary.byItem.map((r, idx) => (
                <tr
                  key={idx}
                  className="border-t border-slate-100 even:bg-slate-50/40 hover:bg-emerald-50/60 transition-colors"
                >
                  <td className="px-3 py-2 text-[13px] font-medium text-slate-900">
                    {resolveItemName(r.itemId)}
                  </td>

                  <td className="px-3 py-2 text-[13px]">{r.unit ?? ""}</td>
                  <td className="px-3 py-2 text-[13px] tabular-nums">{fmtKsh(r.price)}</td>
                  <td className="px-3 py-2 text-[13px] tabular-nums">{toNum(r.issued)}</td>
                  <td className="px-3 py-2 text-[13px] tabular-nums">{toNum(r.added)}</td>
                  <td className="px-3 py-2 text-[13px] tabular-nums">{toNum(r.returned)}</td>
                  <td className="px-3 py-2 text-[13px] tabular-nums">{toNum(r.sold)}</td>
                  <td className="px-3 py-2 text-[13px] tabular-nums">
                    {toNum(r.remaining)}
                  </td>
                  <td className="px-3 py-2 text-[13px] font-semibold text-emerald-700 tabular-nums">
                    {fmtKsh(r.cashDue)}
                  </td>
                </tr>
              ))}
              <tr className="border-t border-emerald-200 bg-emerald-50/90">
                <td
                  colSpan={8}
                  className="px-3 py-2 text-right text-[11px] font-semibold text-emerald-900 uppercase tracking-wide"
                >
                  Total
                </td>
                <td className="px-3 py-2 text-sm font-bold text-emerald-800 tabular-nums">
                  {fmtKsh(summary.totals?.cashDue ?? 0)}
                </td>
              </tr>
            </tbody>
          </table>

          <div className="mt-3 px-4 pb-3 text-xs text-slate-500">
            Shift #{shift?.id} • {String((shift as any)?.date ?? todayStr()).slice(0, 10)} • Employee ID:{" "}
            {employeeId || "—"}
          </div>
        </div>
      )}
    </div>
  );
}

/* ===== Main page ===== */
export default function DailySalesPage() {
    // ✅ FORCE KIOSK MODE ON POS TERMINAL
    React.useEffect(() => {
      localStorage.setItem("kioskMode", "true");
    }, []);
    const qc = useQueryClient();

  /* ===== DATA REFRESH =====*/
  const handleSoftRefresh = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["daily-sales", "shifts", todayStr()] }),
      qc.invalidateQueries({ queryKey: ["daily-sales", "summary"] }),
      qc.invalidateQueries({ queryKey: ["daily-sales", "summary", shift?.id] }),
      qc.invalidateQueries({ queryKey: ["daily-sales", "summary", "daily", todayStr()] }),
    ]);
  };


  /* ---------- state ---------- */
  const [employeeId, setEmployeeId] = React.useState<number>(0);
  const [employeeQuery, setEmployeeQuery] = React.useState<string>("");
  const [showEmployeePad, setShowEmployeePad] = React.useState(false);
  const [pin, setPin] = React.useState<string>("");
  const [showPinPad, setShowPinPad] = React.useState<boolean>(false);
  const [showItemPad, setShowItemPad] = React.useState(false);
  const [waiterType, setWaiterType] = React.useState<"INSIDE" | "FIELD">("INSIDE");
  const [shift, setShift] = React.useState<Shift | (Shift & { closedAt?: string | null }) | null>(
    null
  );
  const [closingShift, setClosingShift] = React.useState(false);


  const [itemId, setItemId] = React.useState<number>(0);
  const [itemQuery, setItemQuery] = React.useState<string>("");
  const [qty, setQty] = React.useState<number>(1);
  const [showQtyPad, setShowQtyPad] = React.useState(false);

  const [unitPrice, setUnitPrice] = React.useState<number>(0);
  const [unit, setUnit] = React.useState<string>("unit"); // default 'unit'
  const [tableCode, setTableCode] = React.useState<string>("");

  const [showDaily, setShowDaily] = React.useState<boolean>(false);
  const [showCashup, setShowCashup] = React.useState<boolean>(false);
  const [showByEmployee, setShowByEmployee] = React.useState<boolean>(false);
  const [expandedEmp, setExpandedEmp] = React.useState<number | null>(null);

  // Hydration-safe Nairobi clock (only set after mount)
  const [nairobiNow, setNairobiNow] = React.useState<string | null>(null);

  React.useEffect(() => {
    setNairobiNow(formatNairobiNow());
    const id = setInterval(() => setNairobiNow(formatNairobiNow()), 30_000);
    return () => clearInterval(id);
  }, []);

  /* Live line total */
  const lineTotal = React.useMemo(() => toNum(qty) * toNum(unitPrice), [qty, unitPrice]);

  /* ---------- data ---------- */
  const { data: employeesRaw = [] } = useEmployeesLite(employeeQuery);

  const employees = React.useMemo(
    () => employeesRaw.filter((e) => e.active === true),
    [employeesRaw]
  );

  const { data: menuItems = [] } = useMenuItemsSearch(itemQuery);
  const { data: itemsCatalog = [] } = useItemsCatalog();

  // Today's shifts (history strip)
  const SERVER_MAX_LIMIT = 100;

  const { data: todaysShifts } = useQuery({
    queryKey: ["daily-sales", "shifts", todayStr()],
    queryFn: () =>
      SalesApi.listShifts({
        dateFrom: todayStr(),
        dateTo: todayStr(),
        page: 1,
        limit: Math.min(200, SERVER_MAX_LIMIT),
      }),
    staleTime: 30_000,
  });

  const todaysShiftsList: any[] = React.useMemo(() => {
  if (!todaysShifts) return [];

  // common backend shapes
  if (Array.isArray((todaysShifts as any).data)) {
    return (todaysShifts as any).data;
  }

  if (Array.isArray((todaysShifts as any).data?.data)) {
    return (todaysShifts as any).data.data;
  }

  if (Array.isArray(todaysShifts)) {
    return todaysShifts;
  }

  return [];
}, [todaysShifts]);


  // Daily rollup (whole day)
  const qDaily = useQuery<ShiftSummary | null>({
    enabled: showDaily,
    queryKey: ["daily-sales", "summary", "daily", todayStr()],
    queryFn: async () => {
      try {
        const r = await SalesApi.getDailyRollup(todayStr());
        return r as unknown as ShiftSummary;
      } catch (e: any) {
        const status = e?.response?.status ?? e?.status;
        if (status === 404) return null;
        throw e;
      }
    },
  });

  // Cash-up snapshot viewer (current shift)
  const qCashup = useQuery<any>({
    enabled: showCashup && !!shift?.id,
    queryKey: ["daily-sales", "cashup", shift?.id],
    queryFn: () => SalesApi.getShiftCashup(Number(shift?.id ?? 0)),
  });

  /* ---------- Name resolution strategy ---------- */
  const catalogNameById = React.useMemo(() => {
    const m = new Map<number, string>();
    for (const it of itemsCatalog) m.set(it.id, it.name!);
    return m;
  }, [itemsCatalog]);

  const [selectedNameById, setSelectedNameById] = React.useState<Map<number, string>>(
    () => new Map()
  );
  const [lazyNames, setLazyNames] = React.useState<Map<number, string>>(() => new Map());

  const resolveItemName = React.useCallback(
    (id: number | string): string => {
      const nid = Number(id);
      return selectedNameById.get(nid) || catalogNameById.get(nid) || lazyNames.get(nid) || `Item #${nid}`;
    },
    [catalogNameById, selectedNameById, lazyNames]
  );

  /* ---------- EMPLOYEE NAME MAP FOR TODAY'S SHIFTS ---------- */
  const [empNameById, setEmpNameById] = React.useState<Map<number, string>>(() => new Map());

  React.useEffect(() => {
    (async () => {
      const list: any[] = todaysShiftsList
 ?? [];
      const ids: number[] = list.map((s) => Number(s.employeeId)).filter(Boolean);
      const unique = Array.from(new Set(ids)).filter((id) => !empNameById.has(id));
      if (!unique.length) return;
      const results = await Promise.all(
        unique.map(async (id) => {
          try {
            const res = await api.get(`/employees/${id}`);
            const row = res.data?.data ?? res.data;
            return row?.name ?? `#${id}`;
          } catch {
            return `#${id}`;
          }
        })
      );
      setEmpNameById((prev) => {
        const next = new Map(prev);
        for (let i = 0; i < unique.length; i++) next.set(unique[i], results[i]);
        return next;
      });
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todaysShiftsList]);


  /* ---------- PER-SHIFT TOTALS + PER-EMPLOYEE TOTALS ---------- */
  const [shiftTotalById, setShiftTotalById] = React.useState<Map<number, number>>(
    () => new Map()
  );

  React.useEffect(() => {
    (async () => {
      const list: any[] = todaysShiftsList
      ?? [];
      const missing: number[] = list
        .map((s: any) => Number(s.id))
        .filter((id: number) => Number.isFinite(id) && id > 0 && !shiftTotalById.has(id));
      if (!missing.length) return;

      const fetched = await Promise.all(
        missing.map(async (id: number) => {
          try {
            const s = await SalesApi.getShiftSummary(id);
            const maybe = (s as any)?.summary ?? (s as any)?.data ?? s;
            const total = Number(maybe?.totals?.cashDue ?? 0);
            return { id, total };
          } catch {
            return { id, total: 0 };
          }
        })
      );
      setShiftTotalById((prev) => {
        const next = new Map(prev);
        for (const f of fetched) next.set(f.id, f.total);
        return next;
      });
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todaysShiftsList]);


  const totalsByEmployee = React.useMemo(() => {
    const acc = new Map<number, number>();
    for (const s of (todaysShiftsList
 ?? []) as any[]) {
      const t = shiftTotalById.get(Number(s.id)) ?? 0;
      const empId = Number(s.employeeId);
      if (Number.isFinite(empId)) {
        acc.set(empId, (acc.get(empId) ?? 0) + t);
      }
    }
    return acc;
  }, [todaysShifts, shiftTotalById]);

  /* ---------- small helper: normalize employee id ---------- */
  const normEmpId = React.useCallback((raw: any) => {
    if (!raw && raw !== 0) return 0;
    if (typeof raw === "object") {
      if (raw.id != null) return Number(raw.id);
      if (raw.employeeId != null) return Number(raw.employeeId);
      return 0;
    }
    return Number(raw) || 0;
  }, []);

  /* ---------- Keep page in sync with AddSaleLineForm's shift-change event ---------- */
  React.useEffect(() => {
    const onChange = async (ev: Event) => {
      const detail = (ev as CustomEvent).detail || {};
      const newId = Number(detail.shiftId);
      if (!newId || !employeeId) return;
      try {
        const cur = await SalesApi.getCurrentShiftForEmployee(normEmpId(employeeId));
        if ((cur as any)?.id) setShift(cur as any);
      } catch {
        // ignore
      }
    };
    if (typeof window !== "undefined") {
      window.addEventListener("daily-sales:active-shift-changed", onChange as any);
      return () => window.removeEventListener("daily-sales:active-shift-changed", onChange as any);
    }
  }, [employeeId, normEmpId]);

  /* ---------- Lightweight polling to keep UI fresh (SSE removed) ---------- */
  React.useEffect(() => {
    let mounted = true;
    let t: number | null = null;

    type DailyPollResponse = {
       date?: string;
      items?: unknown[];
    };


    async function tick() {
      try {
        // quick health-check endpoint; adapt if your server exposes a better lightweight endpoint
        const respJson = await apiFetch<DailyPollResponse>(
          `/api/reports/employee/daily?date=${todayStr()}`
        );

        if (!mounted) return;
        if (respJson && (respJson.date || Array.isArray(respJson.items))) {
          qc.invalidateQueries({ queryKey: ["daily-sales", "shifts", todayStr()] });
          qc.invalidateQueries({ queryKey: ["daily-sales", "summary", "daily", todayStr()] });
        }
      } catch (err) {
        // intentionally quiet; don't spam logs in production
        // console.warn("daily poll failed", err);
      } finally {
        if (!mounted) return;
        t = window.setTimeout(tick, 4000);
      }
    }

    tick();

    return () => {
      mounted = false;
      if (t) window.clearTimeout(t);
    };
  }, [qc]);

  /* ---------- mutations / queries ---------- */

  // Get or Open shift — deterministic: never return a closed shift
  const mGetOrOpen = useMutation({
    mutationFn: async () => {
      const match = employees.find(
       (e) =>
         employeeId === e.id ||
         `${e.name} (#${e.id})` === employeeQuery ||
         e.name === employeeQuery
      );

      if (!match) {
        throw new Error("employee_not_active");
      }

      const id = match.id;
      if (!id) throw new Error("Pick an employee from the list.");

      // Try to fetch existing current shift
      let cur: any = null;
      try {
       cur = await SalesApi.getCurrentShiftForEmployee(id);

      } catch {
        // ignore — we'll try to open a new one
      }

      if (cur && !cur.closedAt) return cur;

      if (!pin || pin.length !== 4) {
        throw new Error("pin_required");
      }

      

      const res = await SalesApi.openShift({
        employeeId: id,
        pin,
        waiterType,
        tableCode: tableCode || undefined,
      });

      if (!res || res.closedAt) {
        throw new Error("open_failed");
      }

     return res;
    },
      
    onSuccess: (s: any) => {
      setShift(s);
      if (s?.employeeId) setEmployeeId(Number(s.employeeId));
      qc.invalidateQueries({ queryKey: ["daily-sales", "shifts", todayStr()] });
    },

    onError: (err: any) => {
      const apiErr =
       err?.response?.data?.error ??
       err?.error ??
       err?.message ??
       "";

     switch (apiErr) {
       case "pin_required":
         alert("Enter the 4-digit PIN.");
         break;

        case "authentication_failed":
          alert("Wrong PIN. Try again.");
          setPin("");
          break;

        case "employee_not_active":
          alert("This employee is inactive. Contact admin.");
          setPin("");
          break;

        case "too_many_attempts":
          alert("Too many failed PIN attempts. Please wait a few minutes.");
          setPin("");
          break;

        default:
          alert("Failed to open shift. Check employee and PIN.");
      }
    },


  });

  // Shift summary
  const {
    data: summary,
    refetch: refetchSummary,
    isFetching,
  } = useQuery<ShiftSummary | null>({
    enabled: !!shift?.id,
    queryKey: ["daily-sales", "summary", shift?.id],
    queryFn: async () => {
      try {
        const res: any = await SalesApi.getShiftSummary(Number(shift!.id));
        if (!res) return null;
        if (res.ok && res.summary) return res.summary as ShiftSummary;
        if (res.data && res.data.summary) return res.data.summary as ShiftSummary;
        if (res.data && (res.data.byItem || res.data.totals || res.data.summary)) {
          return (res.data.summary ?? res.data) as ShiftSummary;
        }
        if (res.byItem || res.totals) return res as ShiftSummary;
        if (res.summary && (res.summary.byItem || res.summary.totals)) return res.summary as ShiftSummary;
        return null;
      } catch (e: any) {
        const status = e?.response?.status ?? e?.status;
        if (status === 404) return null;
        throw e;
      }
    },
  });
  //derived
  const isClosed = (shift as any)?.status === "CLOSED" || !!(shift as any)?.closedAt;
  const hasOpenShift = !!shift && !isClosed;

  // Sale lines for current shift (for cancel UI)
const qSaleLines = useQuery<any[]>({
  enabled: !!shift?.id && !isClosed,
  queryKey: ["daily-sales", "lines", shift?.id],
  queryFn: async () => {
    const res = await api.get(`/daily-sales/shifts/${shift!.id}/lines`);
    const payload = res.data;

    // backend may return: { lines }, { data }, or array directly
    if (Array.isArray(payload?.lines)) return payload.lines;
    if (Array.isArray(payload?.data)) return payload.data;
    if (Array.isArray(payload)) return payload;

    return [];

  },
});


  const mAddSale = useMutation({
    mutationFn: async () => {
      if (!shift?.id) throw new Error("No open shift.");
      return addLine({
        shiftId: Number(shift.id),
        itemId,
        qty,
        unit,
        unitPrice,
        type: "SALE",
      });
    },
    onSuccess: (res: any) => {
      const serverShift = res?.shift;
      if (serverShift?.id && Number(serverShift.id) !== Number(shift!.id)) {
        setShift({
          id: Number(serverShift.id),
          date: String(serverShift.date ?? todayStr()).slice(0, 10),
          employeeId: Number(serverShift.employeeId),
          status: serverShift.closedAt ? "CLOSED" : "OPEN",
          closedAt: serverShift.closedAt ?? null,
          cashExpected: Number(serverShift.netSales ?? serverShift.grossSales ?? 0),
          cashReceived: Number(serverShift.cashRemit ?? 0),
          shortOver: 0,
          lines: [],
        } as any);
        if (serverShift.employeeId) setEmployeeId(Number(serverShift.employeeId));
      }

      qc.invalidateQueries({ queryKey: ["daily-sales", "shifts", todayStr()] });
      refetchSummary();

      qc.invalidateQueries({
        queryKey: ["daily-sales", "lines", shift?.id],
      });

      setItemId(0);
      setItemQuery("");
      setUnit("unit");
      setUnitPrice(0);
      setQty(1);
      setTableCode("");

      setShiftTotalById((prev) => {
        const next = new Map(prev);
        next.delete(Number(serverShift?.id ?? shift!.id));
        return next;
      });

      // notify other UI parts (keeps parity with previous event approach)
      try {
        const id = Number(serverShift?.id ?? shift?.id ?? 0);
        if (id) {
          window.dispatchEvent(new CustomEvent("daily-sales:active-shift-changed", { detail: { shiftId: id } }));
        }
      } catch {}
    },
  });

  // POS-safe cancel sale line (open shift only)
const mCancelSaleLine = useMutation({
  mutationFn: async (lineId: number) => {
    if (!shift?.id) throw new Error("No active shift");
    return api.post(`/daily-sales/lines/${lineId}/cancel-pos`);
  },
  onSuccess: () => {
    qc.invalidateQueries({ queryKey: ["daily-sales", "lines", shift?.id] });
    qc.invalidateQueries({ queryKey: ["daily-sales", "summary", shift?.id] });
    qc.invalidateQueries({ queryKey: ["daily-sales", "shifts", todayStr()] });

    setShiftTotalById((prev) => {
      const next = new Map(prev);
      if (shift?.id) next.delete(Number(shift.id));
      return next;
    });
  },
});


  const mCloseShift = useMutation({
    mutationFn: async () => {
      if (!shift?.id) throw new Error("No shift to close.");
      return SalesApi.closeShift(Number(shift.id), { note: "Closed from UI" });
    },
    onSuccess: async () => {
      try {
        setShift(null);
        setItemId(0);
        setItemQuery("");
        setQty(1);
        setUnitPrice(0);
        setUnit("unit");
        setTableCode("");
        setPin("");
        await qc.invalidateQueries({ queryKey: ["daily-sales", "shifts", todayStr()] });
        await qc.invalidateQueries({ queryKey: ["daily-sales", "summary"] });
        setShiftTotalById(new Map());
        try {
          localStorage.removeItem("currentShift");
        } catch {}
      } catch (e) {
        console.warn("mCloseShift.onSuccess: cache invalidation failed", e);
      }
      // HARD RESET — correct POS behavior
      setClosingShift(true);

      setTimeout(() => {
        window.location.reload();
      }, 600);
    },
  });

  const mSaveCashup = useMutation({
    mutationFn: async () => {
      if (!shift?.id) throw new Error("No shift to save.");
      if (!summary) throw new Error("No summary to save.");
      return SalesApi.createCashup(Number(shift.id), {
        submittedBy: normEmpId(employeeId) || undefined,
      });
    },
    onSuccess: () => {
      if (showCashup) qc.invalidateQueries({ queryKey: ["daily-sales", "cashup", shift?.id] });
    },
  });

  const qEmpCashups = useQuery({
    enabled: expandedEmp != null,
    queryKey: ["daily-sales", "cashups", todayStr(), expandedEmp],
    queryFn: () =>
      SalesApi.listCashups({
        date: todayStr(),
        employeeId: expandedEmp ?? undefined,
        page: 1,
        limit: 50,
      }),
  });

  const mDeleteCashup = useMutation({
    mutationFn: async (id: number) => {
      try {
        const res = await api.delete(`/daily-sales/cashups/${id}`);
        return res.data ?? { ok: true };
      } catch (e: any) {
        const status = e?.response?.status ?? e?.status;
        if (status === 404 || status === 501) {
          throw new Error("Delete not supported on server.");
        }
        throw e;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({
        queryKey: ["daily-sales", "cashups", todayStr(), expandedEmp],
      });
    },
  });


    const mCreateOrderFromShift = useMutation({
      mutationFn: async () => {
        if (!shift?.id) throw new Error("No shift");

        const res = await api.post(`/orders/from-shift/${shift.id}`, {
          employeeId: shift.employeeId,
        });


        const orderId = res.data?.id;

          if (!orderId) {
            throw new Error("Order ID missing from server response");
          }

           return { orderId };
      },
   });

   const mPrintOrder = useMutation({
      mutationFn: async (orderId: number) => {
        const res = await api.post(`/orders/${orderId}/print`, {
          copies: "customer",
          sendToPrinter: true,
       });
       return res.data;
      },
      onError: (err) => {
        console.error("Order print failed", err);
        alert("Failed to print receipt");
      },
    });

    async function handlePrintBeforeClose() {
      const { orderId } = await mCreateOrderFromShift.mutateAsync();
      await mPrintOrder.mutateAsync(orderId);
    }



  /* ---------- derived ---------- */
  const canGetShift =
 !hasOpenShift &&
 (employeeQuery.trim().length > 0 || employeeId > 0) &&
 !mGetOrOpen.isPending;


  const isUiLocked = closingShift;

  const canAddSale =
    !!shift &&
    !mAddSale.isPending &&
    itemId > 0 &&
    qty > 0 &&
    unitPrice >= 0 &&
    unit.trim().length > 0 &&
    !isClosed;

  const canCloseShift = !!shift && !isClosed && !mCloseShift.isPending;

  const applyItemDefaultsFrom = React.useCallback((it: Partial<ItemLite> | null | undefined) => {
    if (!it) return;
    if (it.priceSell != null) setUnitPrice(Number(it.priceSell));
    if (it.unit) setUnit(it.unit);
  }, []);

  const handleItemPicked = React.useCallback(
    (picked: ItemLite | null) => {
      if (!picked) return;
      setItemId(picked.id);
      setSelectedNameById((prev) => {
        const next = new Map(prev);
        next.set(picked.id, picked.name || `Item #${picked.id}`);
        return next;
      });
      applyItemDefaultsFrom(picked);
    },
    [applyItemDefaultsFrom]
  );

  const finalizeTypedItem = React.useCallback(() => {
    if (itemId) return;
    const picked = fuzzyPick(menuItems, itemQuery);
    if (picked) {
      handleItemPicked(picked as ItemLite);
      setItemQuery(`${picked.name} (#${picked.id})`);
    }
  }, [itemId, itemQuery, menuItems, handleItemPicked]);

  React.useEffect(() => {
    (async () => {
      if (!summary?.byItem?.length) return;
      const missingIds: number[] = [];
      for (const row of summary.byItem) {
        const id = Number(row.itemId);
        if (
          Number.isFinite(id) &&
          !selectedNameById.has(id) &&
          !catalogNameById.has(id) &&
          !lazyNames.has(id)
        ) {
          missingIds.push(id);
        }
      }
      if (!missingIds.length) return;
      const fetched = await Promise.all(
        missingIds.map(async (id) => {
          try {
            const res = await api.get(`/items/${id}`);
            const it = res.data?.data ?? res.data;
            const name = it?.name ?? it?.title ?? `Item #${id}`;
            return { id, name: String(name) };
          } catch {
            return { id, name: `Item #${id}` };
          }
        })
      );
      setLazyNames((prev) => {
        const next = new Map(prev);
        for (const f of fetched) next.set(f.id, f.name);
        return next;
      });
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [summary]);

  

  const currentEmployeeName = React.useMemo(() => {
    const id = Number(shift?.employeeId ?? employeeId);
    if (!id) return "";
    const fromMap = empNameById.get(id);
    const fromHook = employees.find((e) => e.id === id)?.name;
    return fromMap ?? fromHook ?? `Employee #${id}`;
  }, [shift?.employeeId, employeeId, empNameById, employees]);

  /* ---------- UI ---------- */
  return (
    <DashboardShell>
      {/* Header / top bar */}
      <div className="mb-4 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">

          {/* LEFT: Title */}
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 shadow-sm">
              <Search className="h-5 w-5" />
            </div>

            <div>
              <h1 className="text-2xl font-bold text-slate-900">
                Inside POS — Daily Sales
              </h1>
              <p className="text-sm text-slate-500">
                Open a shift, post sales in real time, and view totals for the waiter.
              </p>
            </div>
          </div>
          {/* RIGHT: Controls */}
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3 lg:mt-0 lg:border-t-0 lg:pt-0">

            <div className="flex items-center gap-2 rounded-full border border-emerald-100 bg-white px-3 py-2 text-xs text-slate-600 shadow-sm">
              <Clock3 className="h-3.5 w-3.5 text-emerald-600" />
              <span>Nairobi, Kenya</span>
              <span className="font-semibold text-slate-900 tabular-nums">
                {nairobiNow ?? "..."}
              </span>
            </div>
        

          <button
            type="button"
            onClick={() => setShowByEmployee((s) => !s)}
            className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-sm hover:bg-slate-50"
          >
           <User2 className="h-4 w-4" />
           <span>By Employee</span>
           <ChevronDown className={`h-4 w-4 transition-transform ${showByEmployee ? "rotate-180" : ""}`} />
          </button>

          <button
            type="button"
            onClick={() => setShowDaily((s) => !s)}
            className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-sm hover:bg-slate-50"
          >
            <History className="h-4 w-4" />
            <span>Daily Rollup</span>
            <ChevronDown className={`h-4 w-4 transition-transform ${showDaily ? "rotate-180" : ""}`} />
          </button>

          {shift && (
            <button
              type="button"
              onClick={() => setShowCashup((s) => !s)}
              className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-sm hover:bg-slate-50"
            >
              <CircleDashed className="h-4 w-4" />
              <span>Cash-up Snapshot</span>
              <ChevronDown className={`h-4 w-4 transition-transform ${showCashup ? "rotate-180" : ""}`} />
            </button>
          )}

          <button
            type="button"
            onClick={handleSoftRefresh}
            className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-sm hover:bg-slate-50"
         >
          
           <CircleDashed className="h-4 w-4" />
           <span>Refresh</span>
          </button>
          
          <button
            type="button"
            onClick={() => mSaveCashup.mutate()}
            disabled={!shift || !summary || mSaveCashup.isPending}
            className="inline-flex items-center gap-2 rounded-full border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800 shadow-sm hover:bg-emerald-100 disabled:opacity-60"
         >
            <Save className="h-4 w-4" />
            <span>{mSaveCashup.isPending ? "Saving…" : "Save for Cashier"}</span>
          </button>
        </div>
      </div>
    </div>
      {/* Main grid: left = current shift / today by employee, right = POS form */}
      <div className="grid gap-4 lg:grid-cols-[minmax(260px,320px)_minmax(0,1fr)] h-full">
        {/* LEFT COLUMN */}
        <div className="space-y-4 h-full overflow-y-auto pr-1">
          {/* Current shift card */}
          <div className="rounded-2xl border border-emerald-100 bg-gradient-to-b from-emerald-50 to-white shadow-sm">
            <div className="border-b border-emerald-100 bg-emerald-600 px-4 py-2 rounded-t-2xl flex items-center justify-between text-xs text-emerald-50">
              <span className="font-semibold tracking-wide">Current Shift</span>
              {shift ? (
                <span className="font-medium flex items-center gap-2">
                  <span className="hidden sm:inline">{currentEmployeeName || `Employee #${shift.employeeId}`}</span>
                  <span className="text-emerald-200">•</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                      isClosed
                        ? "bg-red-100 text-red-700"
                        : "bg-emerald-100 text-emerald-800"
                    }`}
                  >
                    #{shift.id} • {isClosed ? "CLOSED" : "OPEN"}
                  </span>

                </span>
              ) : (
                <span>No active shift</span>
              )}
            </div>

            <div className="space-y-3 px-4 py-3 text-sm">
              {shift ? (
                <>
                  <div className="flex flex-col gap-1 text-xs text-slate-600 sm:flex-row sm:items-center sm:justify-between">
                    <span>
                      Employee: <span className="font-semibold text-slate-900">{currentEmployeeName || `#${shift.employeeId}`}</span>
                    </span>
                    <span>
                      Date: <span className="font-medium text-slate-900">{String((shift as any)?.date ?? todayStr()).slice(0, 10)}</span>
                    </span>
                  </div>
                  <div className="rounded-2xl bg-gradient-to-b from-emerald-100 to-emerald-50 px-4 py-4 border-2 border-emerald-300 flex flex-col gap-1">
                    <span className="text-xs uppercase tracking-widest text-emerald-700">
                      Cash Due
                    </span>
                    <span className="text-5xl md:text-6xl font-extrabold text-emerald-800 tabular-nums">
                      {fmtKsh(summary?.totals?.cashDue ?? 0)}
                    </span>
                  </div>
                </>
              ) : (
                <p className="text-sm text-slate-500">Get or open a shift on the right to start selling.</p>
              )}

              <div className="mt-1 grid grid-cols-1 gap-2">
                <button
                  type="button"
                  onClick={() => mSaveCashup.mutate()}
                  disabled={!shift || !summary || mSaveCashup.isPending}
                  className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 py-4 text-base font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
                >
                  <Save className="h-4 w-4" />
                  <span>{mSaveCashup.isPending ? "Saving…" : "Save Cash-up"}</span>
                </button>

              <div className="rounded-2xl border-2 border-red-200 bg-red-50 p-3 space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wide text-red-700">
                  Shift Controls
                </div>
                
                {shift && !isClosed && (
                  <button
                    type="button"
                    onClick={handlePrintBeforeClose}
                    disabled={!shift || isClosed || mCreateOrderFromShift.isPending || isUiLocked}
                    className="
                      inline-flex
                      min-h-[48px]
                      items-center
                      justify-center
                      gap-2
                      rounded-xl
                      border border-slate-300
                      bg-white
                      px-4 py-2.5
                      text-sm font-medium
                      text-slate-800
                      shadow-sm
                      hover:bg-slate-50
                      disabled:opacity-60
                    "
                  >
                    <Printer className="h-4 w-4" />
                    {mCreateOrderFromShift.isPending ? "Printing…" : "Print Receipt"}
                  </button>

               )}

                <button
                  type="button"
                  onClick={() => mCloseShift.mutate()}
                  disabled={!canCloseShift || isUiLocked}
                  className="
                    inline-flex
                    min-h-[52px]
                    items-center
                    justify-center
                    gap-2
                    rounded-2xl
                    bg-red-600
                    px-6 py-4
                    text-base font-extrabold
                    text-white
                    shadow-md
                    hover:bg-red-700
                    ring-2 ring-red-200
                    disabled:opacity-60
                  "
                >
                  <XCircle className="h-4 w-4" />
                  <span>{mCloseShift.isPending ? "Closing…" : "Close Shift"}</span>
                </button>
               </div>
              </div>
            </div>
          </div>

          {/* Today by Employee */}
          {showByEmployee && (
            <div className="rounded-2xl border border-slate-200 bg-white shadow-sm flex flex-col max-h-[65vh]">
              <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/80 px-4 py-2 rounded-t-2xl">
                <div className="text-sm font-semibold text-slate-800">Today by Employee</div>
                <div className="text-xs text-slate-500">{(todaysShiftsList
                  ?.length ?? 0)} shifts</div>
              </div>

              {!(todaysShiftsList
                 ?.length ?? 0) ? (
                <div className="px-4 py-3 text-sm text-slate-500">No shifts yet today.</div>
              ) : (
                <div className="space-y-3 px-3 py-3">
                  {Array.from(new Map(((todaysShiftsList
                    ?? []) as any[]).map((s) => [Number(s.employeeId), true] as const)).keys())
                    .sort((a, b) => {
                      const an = empNameById.get(a) ?? `#${a}`;
                      const bn = empNameById.get(b) ?? `#${b}`;
                      return an.localeCompare(bn);
                    })
                    .map((empId) => {
                      const name = empNameById.get(empId) ?? `Employee #${empId}`;
                      const shifts = ((todaysShiftsList
                       ?? []) as any[]).filter((s) => Number(s.employeeId) === empId);
                      const empTotal = totalsByEmployee.get(empId) ?? 0;

                      return (
                        <div key={empId} className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50/60">
                          <button
                            type="button"
                            onClick={() => setExpandedEmp((cur) => (cur === empId ? null : empId))}
                            className="flex w-full items-center justify-between gap-2 bg-white px-3 py-2.5 text-left hover:bg-slate-50"
                          >
                            <div className="flex items-center gap-2">
                              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
                                <User2 className="h-4 w-4" />
                              </div>
                              <div>
                                <div className="text-sm font-medium text-slate-900">{name}</div>
                                <div className="text-[11px] text-slate-500">{shifts.length} {shifts.length === 1 ? "shift" : "shifts"}</div>
                              </div>
                            </div>
                            <div className="text-sm font-semibold text-emerald-700 tabular-nums">{fmtKsh(empTotal)}</div>
                          </button>

                          <div className="px-3 pb-2">
                            <div className="flex flex-wrap gap-1.5">
                              {shifts.map((s: any) => {
                                const total = shiftTotalById.get(Number(s.id)) ?? 0;
                                const closed = !!s.closedAt;
                                return (
                                  <button
                                    key={s.id}
                                    onClick={() => {
                                      setShift({
                                        id: Number(s.id),
                                        date: String(s.date).slice(0, 10),
                                        employeeId: Number(s.employeeId),
                                        status: closed ? "CLOSED" : "OPEN",
                                        closedAt: s.closedAt ?? null,
                                        cashExpected: 0,
                                        cashReceived: 0,
                                        shortOver: 0,
                                        lines: [],
                                      } as any);
                                      setEmployeeId(Number(s.employeeId) || empId || 0);
                                    }}
                                    className={`inline-flex min-h-[32px] items-center gap-1 rounded-full border px-3 py-1.5 text-xs ${shift?.id === s.id ? "border-emerald-500 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}
                                  >
                                    <span>#{s.id}</span>
                                    <span>• {closed ? "CLOSED" : "OPEN"}</span>
                                    <span className="tabular-nums">• {fmtKsh(total)}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          {expandedEmp === empId && (
                            <div className="border-t border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                              {qEmpCashups.isFetching ? (
                                <div className="text-slate-500">Loading snapshots…</div>
                              ) : (qEmpCashups.data?.data?.length ?? 0) === 0 ? (
                                <div className="text-slate-500">No snapshots for today.</div>
                              ) : (
                                <div className="space-y-2">
                                  {qEmpCashups.data!.data.map((row: any) => (
                                    <div key={row.id} className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 bg-white px-2 py-2">
                                      <div className="min-w-0">
                                        <div className="text-[11px] text-slate-500">
                                          Cashup #{row.id} • Shift #{row.shiftId} • {new Date(row.createdAt).toLocaleTimeString("en-KE", { timeZone: "Africa/Nairobi" })}
                                        </div>
                                        <pre className="mt-1 max-h-40 whitespace-pre-wrap break-words text-[11px] text-slate-700">
                                          {JSON.stringify(row.snapshot?.summary ?? row.snapshot, null, 2)}
                                        </pre>
                                      </div>
                                      <div className="flex shrink-0 flex-col gap-1">
                                        <button
                                          type="button"
                                          className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                                          onClick={() => mDeleteCashup.mutate(row.id)}
                                          disabled={mDeleteCashup.isPending}
                                        >
                                          <Trash2 className="h-3 w-3" />
                                          {mDeleteCashup.isPending ? "Deleting…" : "Delete"}
                                        </button>
                                        {mDeleteCashup.isError && (
                                          <div className="max-w-[10rem] text-[10px] text-red-600">
                                            {(mDeleteCashup.error as any)?.message || "Failed to delete."}
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: POS form */}
        <div className="space-y-4 h-full overflow-y-auto pl-1">

          {/* Recent sale lines (cancelable while shift is open) */}
          {shift && !isClosed && qSaleLines.data && (
            <div className="mt-4 rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="border-b border-slate-100 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-slate-600">
                Recent Sales (Tap to cancel)
              </div>

              <div className="divide-y">
                {qSaleLines.data
                  .filter((l: any) => l.status === "ACTIVE")
                  .slice(-10)
                  .reverse()
                  .map((line: any) => (
                    <div
                      key={line.id}
                      className="flex items-center justify-between gap-3 px-4 py-3 text-sm"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-slate-900 truncate">
                          {resolveItemName(line.itemId)}
                        </div>
                        <div className="text-xs text-slate-500">
                          {line.qty} × {fmtKsh(line.unitPrice)} ={" "}
                          <span className="font-semibold text-emerald-700">
                            {fmtKsh(line.total)}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          const ok = window.confirm(
                            `Cancel this sale?\n\n${resolveItemName(line.itemId)}\n${line.qty} × ${fmtKsh(line.unitPrice)}`
                          );
                          if (!ok) return;
                          mCancelSaleLine.mutate(line.id);
                        }}
                        disabled={mCancelSaleLine.isPending}
                        className="
                          inline-flex items-center gap-1 rounded-lg
                          border border-red-300 bg-red-50
                          px-3 py-1.5 text-xs font-semibold
                          text-red-700 hover:bg-red-100
                          disabled:opacity-60
                        "
                      >
                        Cancel
                      </button>
                    </div>
                  ))}

                {qSaleLines.data.length === 0 && (
                  <div className="px-4 py-3 text-sm text-slate-500">
                    No sale lines yet.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Today's shifts flat chips (quick picker) */}
          <div className="rounded-2xl border border-slate-200 bg-gradient-to-b from-slate-50 to-white px-4 py-4 shadow-sm">
            <div className="mb-3 flex items-center justify-between gap-3 border-b border-slate-200 pb-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 tracking-wide">
                  Today’s Shifts
                </h3>
                <p className="text-[11px] text-slate-500">
                  Quick switch between active and closed shifts
                </p>
              </div>

              <div className="text-xs font-medium text-slate-500">
                {(todaysShiftsList
                  ?.length ?? 0)} total
              </div>
            </div>

            <div className="flex gap-2 overflow-x-auto pb-2 pt-1 scrollbar-thin scrollbar-thumb-slate-300 scrollbar-track-transparent">

              {(todaysShiftsList
                ?.length ?? 0) ? (
                (todaysShiftsList ?? []).map((s) => (
                  <button
                    key={s.id}
                    onClick={() => {
                     if (hasOpenShift) return; // 🔒 POS safety lock
                     if (s.closedAt) return;

                     setShift({
                        id: Number(s.id),
                        date: String(s.date).slice(0, 10),
                        employeeId: Number(s.employeeId),
                        status: s.closedAt ? "CLOSED" : "OPEN",
                        closedAt: s.closedAt ?? null,
                        cashExpected: 0,
                        cashReceived: 0,
                        shortOver: 0,
                        lines: [],
                      } as any);

                      setEmployeeId(Number(s.employeeId) || 0);
                    }}

                    className={`
                      inline-flex min-h-[44px] items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition
                      ${
                        hasOpenShift && shift?.id !== s.id
                          ? "border border-slate-300 bg-slate-100 text-slate-400 cursor-not-allowed opacity-60"
                          : shift?.id === s.id
                            ? "border-2 border-emerald-600 bg-emerald-100 text-emerald-900 ring-2 ring-emerald-300"
                            : s.closedAt
                              ? "border border-slate-300 bg-slate-100 text-slate-500 cursor-not-allowed"
                              : "border border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-50"
                      }
                  `}

                    title={`Shift #${s.id} • ${s.closedAt ? "CLOSED" : "OPEN"}`}
                  >
                    <span>#{s.id}</span>

                    <span>• {empNameById.get(Number(s.employeeId)) ?? s.employeeId}</span>

                    {!s.closedAt && (
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-700">
                        Open
                      </span>
                    )}

                    {s.closedAt && (
                      <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-600">
                        Closed
                     </span>
                    )}
                  </button>
                ))
              ) : (
                <span className="text-xs text-slate-500">No shifts yet today.</span>
              )}
            </div>
          </div>

          {/* Get/Open shift + POS entry */}
          <div
            className={`
              relative
              rounded-2xl border border-slate-200 bg-white px-4 py-4 shadow-sm
              transition-opacity
              ${isUiLocked || isClosed
                ? "opacity-40 grayscale-[0.2] pointer-events-none select-none"
                : ""
              }
           `}
          >
          {(isUiLocked || isClosed) && (
            <div className="absolute inset-0 z-10 flex items-center justify-center rounded-2xl bg-white/60 backdrop-blur-[1px] pointer-events-auto">
              <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-center shadow-sm">
                <div className="text-sm font-semibold text-slate-800">
                  POS temporarily locked
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  Finishing shift operation…
                </div>
              </div>
            </div>
         )}

            {/* Get/Open shift row */}
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-[2fr_1fr_1fr] items-end mb-3">
              <div className="w-full">
                <label htmlFor="employeeName" className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                  Employee
                </label>
                <button
                  type="button"
                  onClick={() => setShowEmployeePad(true)}
                  disabled={isUiLocked || (!!shift && (shift as any)?.closedAt == null)}
                  className="
                    mt-1 w-full
                    rounded-xl
                    border border-emerald-300
                    bg-white
                    px-4 py-3
                    text-left
                    text-sm md:text-base
                    font-medium text-slate-900
                    shadow-sm
                    hover:bg-emerald-50
                    active:scale-[0.99]
                    disabled:opacity-50
                  "
                >

                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2">
                      {employeeId
                        ? employees.find((e) => e.id === employeeId)?.name ?? `Employee #${employeeId}`
                        : "Select employee"}

                      {!!shift && !(shift as any)?.closedAt && (
                        <Lock className="h-4 w-4 text-slate-400" />
                      )}
                    </span>

                    <ChevronDown className="h-4 w-4 text-slate-400" />
                  </div>
                </button>
                <p className="mt-1 text-xs text-slate-500">
                  Employee is locked while shift is open
                </p>

              </div>

              <div className="w-full">
                <label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                  PIN
                </label>

                <button
                  type="button"
                  onClick={() => setShowPinPad((s) => !s)}
                  disabled={isUiLocked}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-3 text-left text-sm text-slate-700 hover:bg-slate-100"
                >
                 {pin ? "••••" : "Tap to enter PIN"}
                </button>

                {showPinPad && (
                  <div className="mt-2">
                    <PinPad
                      value={pin}
                      disabled={mGetOrOpen.isPending}
                      onChange={setPin}
                      onComplete={() => {
                        setShowPinPad(false);
                        mGetOrOpen.mutate();
                      }}
                    />
                  </div>
                )}

              </div>

              <div className="w-full">
                <label htmlFor="waiterType" className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Waiter Type</label>
                <select
                  id="waiterType"
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-3 text-sm md:text-base text-slate-900 shadow-inner focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
                  value={waiterType}
                  onChange={(e) => setWaiterType(e.target.value as "INSIDE" | "FIELD")}
                  disabled={!!shift && (shift as any)?.closedAt == null}
                >
                  <option value="INSIDE">INSIDE</option>
                  <option value="FIELD">FIELD</option>
                </select>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
                <button
                  onClick={() => mGetOrOpen.mutate()}
                  disabled={!canGetShift}
                  className="inline-flex min-h-[52px] flex-1 items-center justify-center rounded-xl bg-emerald-600 px-4 py-3 text-sm md:text-base font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
                >
                  {mGetOrOpen.isPending
                    ? "Opening shift…"
                    : hasOpenShift
                    ? "Close current shift first"
                    : "Open Shift"}
                </button>

                {shift && (
                  <span className="text-xs text-slate-600 sm:self-center sm:text-right">
                    <strong className="font-semibold text-slate-900">Shift #{shift.id}</strong> • {isClosed ? "CLOSED" : "OPEN"} • {String((shift as any)?.date ?? todayStr()).slice(0, 10)}
                  </span>
                )}
              </div>
            </div>

            <hr className="my-4 border-slate-200" />


            {/* Quick SALE entry form */}
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (!itemId && itemQuery) finalizeTypedItem();
                if (canAddSale) mAddSale.mutate();
              }}
            >
              <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(220px,1.4fr)_repeat(3,minmax(0,0.7fr))_minmax(180px,0.9fr)]">
                {/* Item search */}
                <div>
                  <label htmlFor="itemName" className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Item</label>
                  <input
                    id="itemName"
                    list="menu-items-list"
                    className="mt-1 w-full rounded-2xl border-2 border-slate-300 bg-white px-4 py-4 text-sm md:text-base text-slate-900 shadow-inner focus:border-emerald-500 focus:ring-4 focus:ring-emerald-200 focus:outline-none"
                    placeholder="type to search…"
                    value={itemQuery}
                    onChange={(e) => {
                      const v = e.target.value;

                      // store query
                     setItemQuery(v);

                     // clear selected item if user is typing again
                     setItemId(0);

                    // fuzzy search immediately
                    const match = menuItems.find((it: any) =>
                      it.name?.toLowerCase().includes(v.toLowerCase())
                    );

                    if (match) {
                      handleItemPicked(match as ItemLite);
                    }
                  }}
                    onBlur={finalizeTypedItem}
                    disabled={!shift || isClosed || isUiLocked}
                    inputMode="search"
                    onFocus={() => {
                      if (isUiLocked) return;
                      setShowItemPad(true);
                    }}

                    readOnly={!shift || isClosed || isUiLocked}
                  />

                  {/*Added lines today */}
                  {showItemPad && !isUiLocked && (
                    <ItemPickerPad
                      items={itemsCatalog}
                      onPick={(item) => {
                       handleItemPicked(item);
                       setItemQuery(`${item.name} (#${item.id})`);
                       setShowItemPad(false);
                      }}
                      onClose={() => setShowItemPad(false)}
                    />
                  )}

                  <p className="mt-1 text-xs text-slate-500">{itemId ? `Selected: ${resolveItemName(itemId)} (#${itemId})` : "Pick an item"}</p>
                </div>

                {/* Qty */}
                <div>
                  <label htmlFor="qty" className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Qty</label>
                  <button
                    type="button"
                    onClick={() => {
                      if (isUiLocked) return;
                      setShowQtyPad(true);
                    }}
                    disabled={!shift || isClosed || isUiLocked}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-4 text-xl font-bold text-slate-900 shadow-inner hover:bg-slate-100 disabled:opacity-60"
                  >
                    {qty}
                  </button>

                </div>

                {/* Unit */}
                <div>
                  <label htmlFor="unit" className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Unit</label>
                  <input
                    id="unit"
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="mt-1 w-full rounded-2xl border-2 border-slate-300 bg-white px-4 py-4 text-sm md:text-base text-slate-900 shadow-inner focus:border-emerald-500 focus:ring-4 focus:ring-emerald-200 focus:outline-none"
                    placeholder="plate / bottle / glass"
                    disabled={!shift || isClosed || isUiLocked}
                    inputMode="text"
                  />
                </div>

                {/* Unit Price */}
                <div>
                  <label htmlFor="unitPrice" className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Unit Price (KSh)</label>
                  <input
                    id="unitPrice"
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min={0}
                    value={unitPrice || ""}
                    onChange={(e) => setUnitPrice(Number(e.target.value))}
                    className="mt-1 w-full rounded-2xl border-2 border-slate-300 bg-white px-4 py-4 text-sm md:text-base text-slate-900 shadow-inner focus:border-emerald-500 focus:ring-4 focus:ring-emerald-200 focus:outline-none"
                    placeholder="e.g. 80"
                    disabled={!shift || isClosed || isUiLocked}
                  />
                  <p className="mt-1 text-xs text-slate-500">Auto-filled from menu when you pick an item.</p>
                </div>

                {/* Line total */}
                <div className="flex items-stretch min-w-0">
                  <div className="flex w-full flex-col justify-center rounded-2xl border border-emerald-200 bg-gradient-to-b from-emerald-50 to-emerald-100 px-4 py-3">
                    <div className="text-xs font-semibold uppercase tracking-wide text-emerald-700">Line Total (KSh)</div>
                    <div className="truncate text-3xl sm:text-4xl md:text-5xl font-extrabold text-emerald-800 tabular-nums">{fmtMoney(lineTotal)}</div>
                  </div>
                </div>
              </div>

              {/* Table + Add button */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,0.8fr)]">
                <div>
                  <label htmlFor="tableCode" className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Table (inside only)</label>
                  <input
                    id="tableCode"
                    value={tableCode}
                    onChange={(e) => setTableCode(e.target.value)}
                    className="mt-1 w-full rounded-2xl border-2 border-slate-300 bg-white px-4 py-4 text-sm md:text-base text-slate-900 shadow-inner focus:border-emerald-500 focus:ring-4 focus:ring-emerald-200 focus:outline-none"
                    placeholder="A6 / A7…"
                    disabled={!shift || isClosed || isUiLocked}
                    inputMode="text"
                  />
                </div>
                <div className="flex items-end">
                  <button
                    type="submit"
                    disabled={!canAddSale || isUiLocked}
                    className="
                      w-full
                      min-h-[80px]
                      rounded-3xl
                      bg-emerald-700
                      px-6 py-6
                      text-2xl font-extrabold tracking-wide
                      text-white
                      shadow-lg
                      hover:bg-emerald-800
                      active:scale-[0.98]
                      disabled:opacity-40
                    "
                  >
                    {mAddSale.isPending ? "Adding sale…" : "Add SALE"}
                  </button>
                </div>
              </div>

              {/* Inline feedback */}
              <div className="min-h-[1.5rem] pt-1 text-sm">
              {!shift && (
                <span className="text-slate-500">
                  Open a shift to start adding sales.
                </span>
              )}

              {shift && !itemId && (
                <span className="text-slate-500">
                  Select an item to continue.
                </span>
              )}
                {mAddSale.isError && <span className="text-red-600">Failed to add line. Check values and try again.</span>}
                {mAddSale.isSuccess && <span className="text-emerald-700">Line added.</span>}
                {mSaveCashup.isError && <span className="ml-3 text-red-600">Failed to save cash-up. Please try again.</span>}
                {mSaveCashup.isSuccess && <span className="ml-3 text-emerald-700">Cash-up snapshot saved.</span>}
                {mCloseShift.isError && <span className="ml-3 text-red-600">Failed to close shift. Please try again.</span>}
                {closingShift && (
                  <span className="ml-3 text-emerald-700 font-medium">
                    Shift closed. Refreshing…
                  </span>
                )}
                {mGetOrOpen.isError && <span className="ml-3 text-red-600">Couldn't get/open a shift. Pick an employee from the list and try again.</span>}
              </div>
            </form>
          </div>

          {/* Daily rollup */}
          {showDaily && (
            <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
              <div className="mb-2 flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-slate-900">Daily Rollup ({todayStr()})</h2>
                {qDaily.data && (
                  <div className="text-xs text-slate-600">
                    Lines: <strong className="font-semibold text-slate-900">{toNum(qDaily.data.totals.lines)}</strong> • Cash Due: <strong className="font-semibold text-emerald-700">{fmtKsh(qDaily.data.totals.cashDue)}</strong>
                  </div>
                )}
              </div>
              {!qDaily.isFetching && qDaily.data === null ? (
                <p className="text-sm text-slate-500">Daily rollup endpoint not available yet on the server.</p>
              ) : qDaily.isFetching ? (
                <p className="text-sm text-slate-500">Loading…</p>
              ) : qDaily.data?.byItem?.length ? (
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="min-w-[720px] w-full text-sm">
                    <thead className="bg-slate-50 border-b border-slate-200">
                      <tr className="[&>th]:px-3 [&>th]:py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-700">
                        <th>Item</th>
                        <th>Unit</th>
                        <th>Price</th>
                        <th>Sold</th>
                        <th>Cash Due</th>
                      </tr>
                    </thead>
                    <tbody>
                      {qDaily.data.byItem.map((r, idx) => (
                        <tr key={idx} className="border-t border-slate-100 even:bg-slate-50/60 hover:bg-slate-50 transition-colors">
                          <td className="px-3 py-2 text-[13px]">{resolveItemName(r.itemId)}</td>
                          <td className="px-3 py-2 text-[13px]">{r.unit ?? ""}</td>
                          <td className="px-3 py-2 text-[13px] tabular-nums">{fmtKsh(r.price)}</td>
                          <td className="px-3 py-2 text-[13px] tabular-nums">{toNum((r as any).sold)}</td>
                          <td className="px-3 py-2 text-[13px] font-medium text-emerald-700 tabular-nums">{fmtKsh(r.cashDue)}</td>
                        </tr>
                      ))}
                      <tr className="border-t border-slate-200 bg-slate-50/80 font-semibold">
                        <td colSpan={4} className="px-3 py-2 text-right text-[11px] uppercase tracking-wide text-slate-700">Total</td>
                        <td className="px-3 py-2 text-emerald-800 tabular-nums">{fmtKsh(qDaily.data.totals.cashDue)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-sm text-slate-500">No sales yet today.</p>
              )}
            </div>
          )}

          {/* Cash-up snapshot viewer (current shift) */}
          {showCashup && shift && (
            <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
              <div className="mb-2 flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-slate-900">Cash-up Snapshot (Shift #{shift.id})</h2>
              </div>

              {qCashup.isFetching ? (
                <p className="text-sm text-slate-500">Loading…</p>
              ) : qCashup.isError ? (
                <p className="text-sm text-red-600">Couldn't load snapshot{(qCashup.error as any)?.message ? `: ${(qCashup.error as any).message}` : "."}</p>
              ) : qCashup.data == null ? (
                <p className="text-sm text-slate-500">No snapshot found.</p>
              ) : (
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-xs">
                  {(() => {
                    const data: any = qCashup.data;
                    if (data && typeof data === "object" && "snapshot" in data) {
                      return <pre className="whitespace-pre-wrap break-words text-[11px] text-slate-800">{JSON.stringify(data.snapshot, null, 2)}</pre>;
                    }
                    const snaps = Array.isArray(data?.snapshots) ? data.snapshots : [];
                    if (snaps.length > 0) {
                      return (
                        <div className="space-y-3">
                          {snaps.map((s: any, i: number) => (
                            <div key={i} className="rounded-lg border border-slate-200 bg-white p-2">
                              <div className="mb-1 text-[11px] text-slate-500">Saved at: {s.at}</div>
                              <pre className="whitespace-pre-wrap break-words text-[11px] text-slate-800">{JSON.stringify(s.payload, null, 2)}</pre>
                            </div>
                          ))}
                        </div>
                      );
                    }
                    return <div className="text-slate-500">No snapshot found.</div>;
                  })()}
                </div>
              )}
            </div>
          )}

          {/* Summary for current shift */}
          <SummaryPanel
            summary={summary ?? null}
            shift={shift}
            employeeId={employeeId}
            resolveItemName={resolveItemName}
          />

          {isFetching && shift && <p className="mt-2 text-xs text-slate-500">Refreshing summary…</p>}
        </div>
      </div>
      {showQtyPad && !isUiLocked && (
       <QtyPad
          value={qty}
          onConfirm={(v) => {
            setQty(v);
            setShowQtyPad(false);
          }}
          onClose={() => setShowQtyPad(false)}
        />
      )}
      {showEmployeePad && (
        <EmployeePickerPad
          employees={employees}
          onPick={(emp) => {
            setEmployeeId(emp.id);
            setEmployeeQuery(emp.name);
            setShowEmployeePad(false);
          }}
          onClose={() => setShowEmployeePad(false)}
        />
      )}
      {closingShift && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 backdrop-blur-sm">
          <div className="rounded-2xl bg-white px-6 py-5 shadow-xl text-center">
            <div className="text-lg font-semibold text-slate-900">
              Closing shift…
            </div>
            <div className="mt-2 text-sm text-slate-600">
              Please wait
            </div>
          </div>
        </div>
      )}
    </DashboardShell>
  );
}
