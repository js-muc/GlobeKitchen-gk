// apps/web/app/admin/payroll/page.tsx
'use client';

import React, {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { makeApi, API_BASE } from '@/src/lib/apiClient';
import AdminNav from '@/src/components/AdminNav';

// Types (kept aligned with previous logic)
interface PageMeta {
  total: number;
  page: number;
  limit: number;
  pages: number;
  hasNext: boolean;
  hasPrev: boolean;
}

interface PayrollRunRow {
  id: number;
  periodYear: number;
  periodMonth: number;
  runAt: string;
  createdAt: string;
  totals?: unknown;
  lineCount?: number;
  lines?: LineRow[];
}

interface PayrollListResp {
  data: PayrollRunRow[];
  meta: PageMeta;
}

interface LineRow {
  id: number;
  employeeId: number;
  gross: number;
  deductionsApplied: number;
  carryForward: number;
  netPay: number;
  note: string | null;
  createdAt: string;
}

interface RunWithLines {
  id: number;
  periodYear: number;
  periodMonth: number;
  runAt: string;
  createdAt: string;
  lines: LineRow[];
}

interface EmployeeLite {
  id: number;
  name: string;
  role?: string;
  type?: string;
}

/**
 * Exact-ish shape of the new backend endpoint:
 * GET /api/payroll/preview/inside-daily
 */
interface InsideDailyResponse {
  ok: boolean;
  date: string;
  employeeId: number;
  dailyNet: number;
  sales?: number;
  commission: number;
  bracket?: {
    min: number;
    max: number;
    fixed: number;
  } | null;
  nextTarget?: {
    atSales: number;
    commission: number;
  } | null;
}


/**
 * GET /api/payroll/preview/inside-monthly
 */
interface InsideMonthlyEmployee {
  employeeId: number;
  name: string;
  role: 'INSIDE';
  gross: number;
  deductions: number;
  net: number;
  days: number;
}

interface InsideMonthlyResponse {
  period: string; // "YYYY-MM"
  employees: InsideMonthlyEmployee[];
  totalGross: number;
}


/**
 * GET /api/payroll/preview/field-monthly
 */
interface FieldMonthlyEmployee {
  employeeId: number;
  name: string;
  role: 'FIELD';
  gross: number;
  deductions: number;
  net: number;
  days: number;
}

interface FieldMonthlyResponse {
  period: string; // "YYYY-MM"
  employees: FieldMonthlyEmployee[];
  totalGross: number;
}


/**
 * UI-facing preview type (kept for existing JSX).
 * We now derive this from InsideDailyResponse.
 * - shiftId is always null (commission is per DAY, not per shift).
 * - dailySales = sales || dailyNet
 * - nextTarget mapped from { atSales, commission }.
 */
interface InsidePreview {
  shiftId: number | null;
  dailySales: number;
  commission: number;
  nextTarget: null | { target: number; earns: number };
}

interface FieldPreview {
  dateISO: string;
  waiterId: number;
  cashCollected: number;
  commission: number;
  nextTarget: null | { target: number; earns: number };
}

type MaybeAxiosLikeError = {
  response?: { data?: unknown; status?: number };
  status?: number;
  message?: string;
};

// helper to extract useful error text from API errors
function parseApiError(e: unknown): string {
  try {
    if (!e) return 'Unknown error';
    if (typeof e === 'string') return e;
    if (e instanceof Error) return e.message;

    if (typeof e === 'object') {
      const err = e as MaybeAxiosLikeError;
      const data = err.response?.data;

      if (typeof data === 'string') return data;
      if (data && typeof data === 'object') {
        const d = data as { error?: unknown; message?: unknown };
        if (d.error) return String(d.error);
        if (d.message) return String(d.message);
        try {
          return JSON.stringify(data);
        } catch {
          /* ignore */
        }
      }

      if (err.message) return err.message;
    }

    return JSON.stringify(e);
  } catch (err) {
    return String(err);
  }
}

export default function PayrollAdminPage() {
  const [token, setToken] = useState<string | null>(null);

  useEffect(() => {
    const t = localStorage.getItem('adminJWT');
    if (t) setToken(t);
  }, []);

  const api = useMemo(() => makeApi(token || undefined), [token]);

  // period + runs list
  const [year, setYear] = useState<number>(new Date().getUTCFullYear());
  const [month, setMonth] = useState<number>(new Date().getUTCMonth() + 1);
  const [runs, setRuns] = useState<PayrollRunRow[]>([]);
  const [meta, setMeta] = useState<PageMeta | null>(null);
  const [busyList, setBusyList] = useState(false);
  const [errList, setErrList] = useState<string | null>(null);

  const loadList = useCallback(
    async (page = 1) => {
      if (!token) return;
      setBusyList(true);
      setErrList(null);
      try {
        const qs = new URLSearchParams({
          page: String(page),
          limit: '20',
          year: String(year),
          month: String(month),
        });
        const data = await api.get<PayrollListResp>(`/payroll?${qs.toString()}`);
        setRuns(data.data);
        setMeta(data.meta);
      } catch (e: unknown) {
        setErrList(parseApiError(e));
      } finally {
        setBusyList(false);
      }
    },
    [api, token, year, month],
  );

  useEffect(() => {
    if (!token) return;
    void loadList(1);
  }, [token, loadList]);

  // employee map
  const [empMap, setEmpMap] = useState<Record<number, EmployeeLite>>({});
  const [busyEmp, setBusyEmp] = useState(false);
  const [empErr, setEmpErr] = useState<string | null>(null);

  useEffect(() => {
    async function loadEmployees() {
      if (!token) return;
      setBusyEmp(true);
      setEmpErr(null);
      try {
        const list = await api.get<EmployeeLite[]>('/employees');
        const map: Record<number, EmployeeLite> = {};
        list.forEach((e) => {
          map[e.id] = e;
        });
        setEmpMap(map);
      } catch (e: unknown) {
        setEmpErr(parseApiError(e));
      } finally {
        setBusyEmp(false);
      }
    }
    void loadEmployees();
  }, [api, token]);

  // run/rerun
  const [busyRun, setBusyRun] = useState(false);
  const [runMsg, setRunMsg] = useState<string | null>(null);

  // details pane
  const [selected, setSelected] = useState<RunWithLines | null>(null);
  const [busyDetail, setBusyDetail] = useState(false);
  const [errDetail, setErrDetail] = useState<string | null>(null);

  async function selectRun(y: number, m: number) {
    if (!token) return;
    setBusyDetail(true);
    setErrDetail(null);
    try {
      const data = await api.get<RunWithLines>(`/payroll/${y}-${m}`);
      setSelected(data);
    } catch (e: unknown) {
      setErrDetail(parseApiError(e));
    } finally {
      setBusyDetail(false);
    }
  }

  async function runPayroll(overwrite: boolean) {
    if (!token) return;
    setBusyRun(true);
    setRunMsg(null);

    try {
      const params = new URLSearchParams({
        year: String(year),
        month: String(month),
      });
      if (overwrite) {
        params.set('rerun', 'true');
      }

      const res = await api.post<RunWithLines & { lines?: LineRow[] }>(
        `/payroll/run?${params.toString()}`,
      );

      const linesCount = res.lines?.length ?? 0;
      setRunMsg(
        `Run #${res.id} created with ${linesCount} line${linesCount === 1 ? '' : 's'}`,
      );

      await loadList(1);
      await selectRun(res.periodYear, res.periodMonth);

      window.dispatchEvent(new Event('commission:changed'));
    } catch (err: unknown) {
      const text = parseApiError(err);
      const shaped = err as MaybeAxiosLikeError;
      const status = shaped.response?.status ?? shaped.status ?? null;

      if ((status === 409 || /exist/i.test(text)) && !overwrite) {
        const confirmOverwrite = window.confirm(
          `A payroll run already exists for ${year}-${month}. Do you want to overwrite it?`,
        );
        if (confirmOverwrite) {
          try {
            await runPayroll(true);
            return;
          } catch (e) {
            setRunMsg(parseApiError(e));
            return;
          }
        }
        setRunMsg('Run cancelled by user (existing payroll).');
      } else {
        setRunMsg(text || 'Run failed');
      }
    } finally {
      setBusyRun(false);
    }
  }

  function empLabel(id: number) {
    const e = empMap[id];
    if (!e) return `#${id}`;
    const metaBits: string[] = [];
    if (e.role) metaBits.push(e.role);
    if (e.type) metaBits.push(e.type);
    return (
      <div className="leading-tight">
        <div className="font-medium text-slate-900">{e.name}</div>
        {metaBits.length > 0 && (
          <div className="text-[11px] text-slate-500">{metaBits.join(' · ')}</div>
        )}
      </div>
    );
  }

  // Inside/Field preview helpers (kept logic, typed)
  const [previewEmpId, setPreviewEmpId] = useState<number | ''>('');
  const [prevBusy, setPrevBusy] = useState(false);
  const [prevErr, setPrevErr] = useState<string | null>(null);
  const [preview, setPreview] = useState<InsidePreview | null>(null);

  async function loadInsidePreview() {
    if (!token) return;
    if (!previewEmpId) return;

    const id = Number(previewEmpId);
    setPrevBusy(true);
    setPrevErr(null);
    setPreview(null);
    try {
      // NEW: use daily aggregate endpoint
      const raw = await api.get<InsideDailyResponse>(
        `/payroll/preview/inside-daily?employeeId=${id}`,
      );

      const dailySales = Number(
        (raw.sales ?? raw.dailyNet) || 0,
      );
      const commission = Number(raw.commission ?? 0);

      const mapped: InsidePreview = {
        shiftId: null, // daily aggregate – no single shift
        dailySales,
        commission,
        nextTarget: raw.nextTarget
          ? {
              target: Number(raw.nextTarget.atSales ?? 0),
              earns: Number(raw.nextTarget.commission ?? 0),
            }
          : null,
      };

      setPreview(mapped);
    } catch (e: unknown) {
      setPrevErr(parseApiError(e));
    } finally {
      setPrevBusy(false);
    }
  }

  const [fieldEmpId, setFieldEmpId] = useState<number | ''>('');
  const [fieldBusy, setFieldBusy] = useState(false);
  const [fieldErr, setFieldErr] = useState<string | null>(null);
  const [fieldPrev, setFieldPrev] = useState<FieldPreview | null>(null);

  async function loadFieldPreview() {
    if (!token) return;
    if (!fieldEmpId) return;

    const id = Number(fieldEmpId);
    setFieldBusy(true);
    setFieldErr(null);
    setFieldPrev(null);
    try {
      const data = await api.get<FieldPreview>(`/commission/field/today/${id}`);
      setFieldPrev(data);
    } catch (e: unknown) {
      setFieldErr(parseApiError(e));
    } finally {
      setFieldBusy(false);
    }
  }

  async function applyFieldCommission() {
    if (!token) return;   // ← add this
    if (!fieldEmpId) return;
    try {
      await api.post('/commission/field/apply', {
        waiterId: Number(fieldEmpId),
      });
      await loadFieldPreview();
      window.dispatchEvent(new Event('commission:changed'));
      alert('Field commission applied to today’s shift (if present).');
    } catch (e: unknown) {
      alert(parseApiError(e));
    }
  }

  // totals summary (keeps original logic, but uses daily aggregate for INSIDE)
  const [sumBusy, setSumBusy] = useState(false);
  const [sumErr, setSumErr] = useState<string | null>(null);
  const [lastRefreshed, setLastRefreshed] = useState<string | null>(null);
  const [sumInsideCommission, setSumInsideCommission] = useState<number>(0);
  const [sumInsideSales, setSumInsideSales] = useState<number>(0);
  const [sumFieldCommission, setSumFieldCommission] = useState<number>(0);
  const [sumFieldCash, setSumFieldCash] = useState<number>(0);

  // ===== Inside Monthly Preview =====
const [insideMonthly, setInsideMonthly] =
  useState<InsideMonthlyResponse | null>(null);
const [insideMonthlyBusy, setInsideMonthlyBusy] = useState(false);
const [insideMonthlyErr, setInsideMonthlyErr] = useState<string | null>(null);


// ===== Field Monthly Preview =====
const [fieldMonthly, setFieldMonthly] =
  useState<FieldMonthlyResponse | null>(null);
const [fieldMonthlyBusy, setFieldMonthlyBusy] = useState(false);
const [fieldMonthlyErr, setFieldMonthlyErr] = useState<string | null>(null);



  const refreshTodayTotals = useCallback(async () => {
    setSumBusy(true);
    setSumErr(null);
    try {
      let insideComm = 0;
      let insideSales = 0;
      let fieldComm = 0;
      let fieldCash = 0;

      const list = await api.get<EmployeeLite[]>('/employees');
      const inside = list.filter((e) => (e.type || '').toUpperCase() === 'INSIDE');
      const field = list.filter((e) => (e.type || '').toUpperCase() === 'FIELD');

      const insideTasks = inside.map(async (e) => {
        try {
          const d = await api.get<InsideDailyResponse>(
            `/payroll/preview/inside-daily?employeeId=${e.id}`,
          );
          insideComm += Number(d?.commission || 0);
          insideSales += Number((d.sales ?? d.dailyNet) || 0);
        } catch {
          // ignore per-employee errors
        }
      });

      const fieldTasks = field.map(async (e) => {
        try {
          const d = await api.get<FieldPreview>(`/commission/field/today/${e.id}`);
          fieldComm += Number(d?.commission || 0);
          fieldCash += Number(d?.cashCollected || 0);
        } catch {
          // ignore per-employee errors
        }
      });

      await Promise.allSettled([...insideTasks, ...fieldTasks]);

      setSumInsideCommission(insideComm);
      setSumInsideSales(insideSales);
      setSumFieldCommission(fieldComm);
      setSumFieldCash(fieldCash);
      setLastRefreshed(new Date().toLocaleString());
    } catch (e: unknown) {
      setSumErr(parseApiError(e));
    } finally {
      setSumBusy(false);
    }
  }, [api]);

  // Listen for commission changes (e.g., from daily sales adjustments in admin page)
  useEffect(() => {
    function onCommissionChanged() {
      void refreshTodayTotals();
      void loadInsidePreview();
      void loadFieldPreview();
    }
    window.addEventListener('commission:changed', onCommissionChanged);
    return () => window.removeEventListener('commission:changed', onCommissionChanged);
  }, [refreshTodayTotals]);

  // Listen for daily sales changes (e.g., after adjustment saves)
  useEffect(() => {
    function onDailySalesChanged() {
      void refreshTodayTotals();
      void loadInsidePreview();
      void loadFieldPreview();
    }
    window.addEventListener('daily-sales:changed', onDailySalesChanged);
    return () => window.removeEventListener('daily-sales:changed', onDailySalesChanged);
  }, [refreshTodayTotals]);


  async function loadInsideMonthlyPreview() {
  setInsideMonthlyBusy(true);
  setInsideMonthlyErr(null);
  setInsideMonthly(null);

  try {
    const data = await api.get<InsideMonthlyResponse>(
      `/payroll/preview/inside-monthly?year=${year}&month=${month}`,
    );
    setInsideMonthly(data);
  } catch (e: unknown) {
    setInsideMonthlyErr(parseApiError(e));
  } finally {
    setInsideMonthlyBusy(false);
  }
}

async function loadFieldMonthlyPreview() {
  setFieldMonthlyBusy(true);
  setFieldMonthlyErr(null);
  setFieldMonthly(null);

  try {
    const data = await api.get<FieldMonthlyResponse>(
      `/payroll/preview/field-monthly?year=${year}&month=${month}`,
    );
    setFieldMonthly(data);
  } catch (e: unknown) {
    setFieldMonthlyErr(parseApiError(e));
  } finally {
    setFieldMonthlyBusy(false);
  }
}


  useEffect(() => {
    if (!token) return;
    void refreshTodayTotals();
  }, [token, refreshTodayTotals]);


  useEffect(() => {
    if (!token) return;
    void loadInsideMonthlyPreview();
    void loadFieldMonthlyPreview();
  }, [token, year, month]);


  const employeesCount = useMemo(
    () => Object.keys(empMap).length,
    [empMap],
  );

  if (!token) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-slate-100 p-4 sm:p-6 grid place-items-center">
        <div className="max-w-md text-center space-y-3">
          <div className="text-lg font-semibold text-slate-900">Payroll</div>
          <div className="text-sm text-slate-600">
            Please log in at{' '}
            <a className="underline" href="/admin">
              /admin
            </a>{' '}
            first.
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-slate-100">
      <AdminNav />
      <div className="mx-auto max-w-7xl space-y-6 px-4 pb-6 pt-4 sm:px-6 sm:pt-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Payroll
            </h1>
            <p className="mt-1 text-xs text-slate-500 sm:text-sm">
              Commission-based payroll runs, daily previews, and totals.
            </p>
          </div>
          <div className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[11px] text-slate-500 shadow-sm sm:text-xs">
            Server:{' '}
            <span className="font-mono break-all text-slate-800">{API_BASE}</span>
          </div>
        </div>

        {/* Today's commission summary */}
        <div className="space-y-3 rounded-3xl border border-slate-200 bg-white/80 p-4 shadow-sm sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="font-medium text-slate-900">Today’s Commission Summary</div>
            <div className="flex flex-wrap items-center gap-2">
              {lastRefreshed && (
                <div className="text-xs text-slate-500">
                  Last updated: <span className="font-medium">{lastRefreshed}</span>
                </div>
              )}
              <button
                onClick={() => void refreshTodayTotals()}
                disabled={sumBusy}
                className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs sm:text-sm text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-50"
              >
                {sumBusy ? 'Refreshing…' : 'Refresh'}
              </button>
            </div>
          </div>

          {sumErr && <div className="text-xs text-red-600">{sumErr}</div>}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-3">
              <div className="text-xs text-slate-500">Inside Commission (KES)</div>
              <div className="mt-1 text-lg font-semibold text-slate-900 sm:text-xl">
                {sumInsideCommission.toLocaleString()}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                Sales Today:{' '}
                <span className="font-medium">
                  KES {sumInsideSales.toLocaleString()}
                </span>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-3">
              <div className="text-xs text-slate-500">Field Commission (KES)</div>
              <div className="mt-1 text-lg font-semibold text-slate-900 sm:text-xl">
                {sumFieldCommission.toLocaleString()}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                Cash Today:{' '}
                <span className="font-medium">
                  KES {sumFieldCash.toLocaleString()}
                </span>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-3">
              <div className="text-xs text-slate-500">Total Commission (KES)</div>
              <div className="mt-1 text-lg font-semibold text-slate-900 sm:text-xl">
                {(sumInsideCommission + sumFieldCommission).toLocaleString()}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">Across Inside + Field</div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-3">
              <div className="text-xs text-slate-500">Employees Count</div>
              <div className="mt-1 text-lg font-semibold text-slate-900 sm:text-xl">
                {employeesCount}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                Inside / Field breakdown on Employees page
              </div>
            </div>
          </div>
        </div>

        {/* Run Controls */}
        <div className="space-y-3 rounded-3xl border border-slate-200 bg-white/80 p-4 shadow-sm sm:p-5">
          <div className="font-medium text-slate-900">
            Run Payroll <span className="text-xs font-normal text-slate-500">(Commission only)</span>
          </div>
          <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Year
              </span>
              <input
                type="number"
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 shadow-inner focus:outline-none focus:ring-2 focus:ring-emerald-500/60"
                value={year}
                onChange={(e) => setYear(Number(e.target.value))}
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Month
              </span>
              <input
                type="number"
                min={1}
                max={12}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 shadow-inner focus:outline-none focus:ring-2 focus:ring-emerald-500/60"
                value={month}
                onChange={(e) =>
                  setMonth(Math.min(12, Math.max(1, Number(e.target.value) || month)))
                }
              />
            </label>

            <div className="col-span-1 flex gap-2 sm:col-span-2">
              <button
                onClick={() => void runPayroll(false)}
                disabled={busyRun}
                className="inline-flex flex-1 items-center justify-center rounded-xl bg-emerald-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
              >
                {busyRun ? 'Running…' : 'Run'}
              </button>
              <button
                onClick={() => {
                  const ok = window.confirm(
                    `This will overwrite any existing payroll for ${year}-${month}. Continue?`,
                  );
                  if (!ok) return;
                  void runPayroll(true);
                }}
                disabled={busyRun}
                className="inline-flex flex-1 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 shadow-sm hover:bg-slate-50 disabled:opacity-50"
              >
                Run &amp; Rerun
              </button>
            </div>

            {runMsg && (
              <div className="text-sm text-slate-600 lg:col-span-2">{runMsg}</div>
            )}
          </div>
        </div>

        {/* Inside Monthly Commission Preview */}
<div className="space-y-3 rounded-3xl border border-slate-200 bg-white/80 p-4 shadow-sm sm:p-5">
  <div className="flex items-center justify-between">
    <div className="font-medium text-slate-900">
      Inside Monthly Commission Preview
    </div>
    <button
      onClick={() => void loadInsideMonthlyPreview()}
      disabled={insideMonthlyBusy}
      className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-50"
    >
      {insideMonthlyBusy ? 'Refreshing…' : 'Refresh'}
    </button>
  </div>

  {insideMonthlyErr && (
    <div className="text-xs text-red-600">{insideMonthlyErr}</div>
  )}

  {!insideMonthly && insideMonthlyBusy && (
    <div className="text-sm text-slate-500">Loading preview…</div>
  )}

  {insideMonthly && (
    <>
      <div className="text-xs text-slate-500">
        Period: <span className="font-medium">{insideMonthly.period}</span>
      </div>

      <div className="overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead className="bg-slate-50">
            <tr>
              <th className="p-3 text-left text-xs text-slate-600">Employee</th>
              <th className="p-3 text-right text-xs text-slate-600">Days</th>
              <th className="p-3 text-right text-xs text-slate-600">Gross (KES)</th>
              <th className="p-3 text-right text-xs text-slate-600">Deductions</th>
              <th className="p-3 text-right text-xs text-slate-600">Net Pay</th>
            </tr>
          </thead>
          <tbody>
            {insideMonthly.employees.map((e) => (
              <tr key={e.employeeId} className="odd:bg-white even:bg-slate-50/70">
                <td className="p-3">{e.name}</td>
                <td className="p-3 text-right">{e.days}</td>
                <td className="p-3 text-right">{e.gross.toLocaleString()}</td>
                <td className="p-3 text-right">
                  {e.deductions.toLocaleString()}
                </td>
                <td className="p-3 text-right font-medium text-slate-900">
                  {e.net.toLocaleString()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="text-sm text-slate-700">
        Total Gross:{' '}
        <span className="font-semibold">
          KES {insideMonthly.totalGross.toLocaleString()}
        </span>
      </div>
    </>
  )}
</div>


{/* Field Monthly Commission Preview */}
<div className="space-y-3 rounded-3xl border border-slate-200 bg-white/80 p-4 shadow-sm sm:p-5">
  <div className="flex items-center justify-between">
    <div className="font-medium text-slate-900">
      Field Monthly Commission Preview
    </div>
    <button
      onClick={() => void loadFieldMonthlyPreview()}
      disabled={fieldMonthlyBusy}
      className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-50"
    >
      {fieldMonthlyBusy ? 'Refreshing…' : 'Refresh'}
    </button>
  </div>

  {fieldMonthlyErr && (
    <div className="text-xs text-red-600">{fieldMonthlyErr}</div>
  )}

  {!fieldMonthly && fieldMonthlyBusy && (
    <div className="text-sm text-slate-500">Loading preview…</div>
  )}

  {fieldMonthly && (
    <>
      <div className="text-xs text-slate-500">
        Period: <span className="font-medium">{fieldMonthly.period}</span>
      </div>

      <div className="overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead className="bg-slate-50">
            <tr>
              <th className="p-3 text-left text-xs text-slate-600">Employee</th>
              <th className="p-3 text-right text-xs text-slate-600">Days</th>
              <th className="p-3 text-right text-xs text-slate-600">Gross (KES)</th>
              <th className="p-3 text-right text-xs text-slate-600">Deductions</th>
              <th className="p-3 text-right text-xs text-slate-600">Net Pay</th>
            </tr>
          </thead>
          <tbody>
            {fieldMonthly.employees.map((e) => (
              <tr key={e.employeeId} className="odd:bg-white even:bg-slate-50/70">
                <td className="p-3">{e.name}</td>
                <td className="p-3 text-right">{e.days}</td>
                <td className="p-3 text-right">{e.gross.toLocaleString()}</td>
                <td className="p-3 text-right">
                  {e.deductions.toLocaleString()}
                </td>
                <td className="p-3 text-right font-medium text-slate-900">
                  {e.net.toLocaleString()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="text-sm text-slate-700">
        Total Gross:{' '}
        <span className="font-semibold">
          KES {fieldMonthly.totalGross.toLocaleString()}
        </span>
      </div>
    </>
  )}
</div>


        {/* Inside Daily Commission Preview */}
        <div className="space-y-3 rounded-3xl border border-slate-200 bg-white/80 p-4 shadow-sm sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="font-medium text-slate-900">
              Inside Daily Commission — <span className="text-slate-600">Today</span>
            </span>
          </div>

          <div className="grid grid-cols-1 items-end gap-3 md:grid-cols-3">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Employee (INSIDE)
              </span>
              <select
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 shadow-inner focus:outline-none focus:ring-2 focus:ring-emerald-500/60"
                value={previewEmpId === '' ? '' : String(previewEmpId)}
                onChange={(e) =>
                  setPreviewEmpId(e.target.value ? Number(e.target.value) : '')
                }
              >
                <option value="">Select employee…</option>
                {Object.values(empMap)
                  .filter((e) => (e.type || '').toUpperCase() === 'INSIDE')
                  .map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name} (#{e.id})
                    </option>
                  ))}
              </select>
            </label>

            <div className="flex gap-2">
              <button
                onClick={() => void loadInsidePreview()}
                disabled={!previewEmpId || prevBusy}
                className="flex-1 rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-black disabled:opacity-50"
              >
                {prevBusy ? 'Fetching…' : 'Preview'}
              </button>
              <button
                onClick={() => {
                  setPreview(null);
                  setPrevErr(null);
                }}
                className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 shadow-sm hover:bg-slate-50"
              >
                Clear
              </button>
            </div>

            <div className="text-sm text-slate-600">
              {prevBusy ? 'Fetching…' : prevErr}
            </div>
          </div>

          {preview && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-4">
                <div className="rounded-2xl border border-slate-200 bg-white p-3">
                  <div className="text-xs text-slate-500">Shift</div>
                  <div className="mt-1 text-lg font-semibold text-slate-900">
                    {preview.shiftId ?? '—'}
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-3">
                  <div className="text-xs text-slate-500">Daily Sales</div>
                  <div className="mt-1 text-lg font-semibold text-slate-900">
                    KES {preview.dailySales.toLocaleString()}
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-3">
                  <div className="text-xs text-slate-500">Commission</div>
                  <div className="mt-1 text-lg font-semibold text-slate-900">
                    KES {preview.commission.toLocaleString()}
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-3">
                  <div className="text-xs text-slate-500">Next Target</div>
                  <div className="mt-1 text-sm font-medium text-slate-900">
                    {preview.nextTarget
                      ? `KES ${preview.nextTarget.target.toLocaleString()} → Earns KES ${preview.nextTarget.earns.toLocaleString()}`
                      : '—'}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={async () => {
                    if (!token) return;   // ← add this
                    if (!preview?.shiftId) {
                      alert(
                        'No shift to apply to. Commission is calculated on daily total, not a single shift.',
                      );
                      return;
                    }
                    try {
                      await api.post(`/commission/inside/apply/${preview.shiftId}`);
                      await loadInsidePreview();
                      window.dispatchEvent(new Event('commission:changed'));
                      alert('Applied inside commission to shift.');
                    } catch (e: unknown) {
                      alert(parseApiError(e));
                    }
                  }}
                  className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-emerald-700"
                >
                  Apply to Shift
                </button>
                <div className="text-xs text-slate-500">
                  {!preview.shiftId && 'No single shift selected — using daily aggregate.'}
                  {preview.shiftId &&
                    preview.commission <= 0 &&
                    'No commission for current bracket.'}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Field Cash Preview */}
        <div className="space-y-3 rounded-3xl border border-slate-200 bg-white/80 p-4 shadow-sm sm:p-5">
          <div className="font-medium text-slate-900">Field Cash — Today</div>

          <div className="grid grid-cols-1 items-end gap-3 md:grid-cols-3">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Employee (FIELD)
              </span>
              <select
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 shadow-inner focus:outline-none focus:ring-2 focus:ring-emerald-500/60"
                value={fieldEmpId === '' ? '' : String(fieldEmpId)}
                onChange={(e) =>
                  setFieldEmpId(e.target.value ? Number(e.target.value) : '')
                }
              >
                <option value="">Select employee…</option>
                {Object.values(empMap)
                  .filter((e) => (e.type || '').toUpperCase() === 'FIELD')
                  .map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name} (#{e.id})
                    </option>
                  ))}
              </select>
            </label>

            <div className="flex gap-2">
              <button
                onClick={() => void loadFieldPreview()}
                disabled={!fieldEmpId || fieldBusy}
                className="flex-1 rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-black disabled:opacity-50"
              >
                {fieldBusy ? 'Fetching…' : 'Preview'}
              </button>
              <button
                onClick={() => {
                  setFieldPrev(null);
                  setFieldErr(null);
                }}
                className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 shadow-sm hover:bg-slate-50"
              >
                Clear
              </button>
            </div>

            <div className="text-sm text-slate-600">
              {fieldBusy ? 'Fetching…' : fieldErr}
            </div>
          </div>

          {fieldPrev && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-4">
                <div className="rounded-2xl border border-slate-200 bg-white p-3">
                  <div className="text-xs text-slate-500">Date</div>
                  <div className="mt-1 text-lg font-semibold text-slate-900">
                    {fieldPrev.dateISO}
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-3">
                  <div className="text-xs text-slate-500">Cash Collected</div>
                  <div className="mt-1 text-lg font-semibold text-slate-900">
                    KES {fieldPrev.cashCollected.toLocaleString()}
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-3">
                  <div className="text-xs text-slate-500">Commission</div>
                  <div className="mt-1 text-lg font-semibold text-slate-900">
                    KES {fieldPrev.commission.toLocaleString()}
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-3">
                  <div className="text-xs text-slate-500">Next Target</div>
                  <div className="mt-1 text-sm font-medium text-slate-900">
                    {fieldPrev.nextTarget
                      ? `KES ${fieldPrev.nextTarget.target.toLocaleString()} → Earns KES ${fieldPrev.nextTarget.earns.toLocaleString()}`
                      : '—'}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => void applyFieldCommission()}
                  disabled={!fieldEmpId || (fieldPrev.commission ?? 0) <= 0}
                  className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
                >
                  Apply to Shift (FIELD)
                </button>
                <span className="text-xs text-slate-500">
                  Stores the field commission in the waiter’s ShiftCashup snapshot for
                  today.
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Runs list + details */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Runs list */}
          <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white/80 shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-3">
              <div className="font-medium text-slate-900">Runs</div>
              <button
                onClick={() => void loadList(meta?.page || 1)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs sm:text-sm text-slate-700 shadow-sm hover:bg-slate-50"
              >
                Refresh
              </button>
            </div>

            {busyList ? (
              <div className="p-6 text-sm text-slate-500">Loading…</div>
            ) : errList ? (
              <div className="p-6 text-sm text-red-600">{errList}</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="p-3 text-left text-xs font-medium uppercase tracking-wide text-slate-600">
                        ID
                      </th>
                      <th className="p-3 text-left text-xs font-medium uppercase tracking-wide text-slate-600">
                        Period
                      </th>
                      <th className="p-3 text-left text-xs font-medium uppercase tracking-wide text-slate-600">
                        Run At
                      </th>
                      <th className="p-3 text-left text-xs font-medium uppercase tracking-wide text-slate-600">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {runs.map((r) => (
                      <tr
                        key={r.id}
                        className="odd:bg-white even:bg-slate-50/70"
                      >
                        <td className="p-3">{r.id}</td>
                        <td className="p-3">
                          {r.periodYear}-{r.periodMonth}
                        </td>
                        <td className="p-3">
                          {new Date(r.runAt).toLocaleString()}
                        </td>
                        <td className="p-3">
                          <button
                            className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-700 shadow-sm hover:bg-slate-50"
                            onClick={() => void selectRun(r.periodYear, r.periodMonth)}
                          >
                            View Lines
                          </button>
                        </td>
                      </tr>
                    ))}
                    {runs.length === 0 && (
                      <tr>
                        <td
                          colSpan={4}
                          className="p-4 text-center text-xs text-slate-500"
                        >
                          No payroll runs found.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>

                {meta && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 px-3 py-2 text-xs sm:text-sm">
                    <button
                      className="rounded-lg border border-slate-300 bg-white px-2 py-1 hover:bg-slate-50 disabled:opacity-50"
                      disabled={!meta.hasPrev}
                      onClick={() => void loadList((meta.page || 1) - 1)}
                    >
                      Prev
                    </button>
                    <div>
                      Page {meta.page} / {meta.pages}
                    </div>
                    <button
                      className="rounded-lg border border-slate-300 bg-white px-2 py-1 hover:bg-slate-50 disabled:opacity-50"
                      disabled={!meta.hasNext}
                      onClick={() => void loadList((meta.page || 1) + 1)}
                    >
                      Next
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Details */}
          <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white/80 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3">
              <div className="font-medium text-slate-900">Run Details</div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    if (!selected) return;
                    const headers = [
                      'runId',
                      'periodYear',
                      'periodMonth',
                      'runAt',
                      'lineId',
                      'employeeId',
                      'employeeName',
                      'role',
                      'type',
                      'gross',
                      'deductionsApplied',
                      'carryForward',
                      'netPay',
                      'note',
                      'lineCreatedAt',
                    ];
                    const rows = [headers.join(',')];
                    selected.lines.forEach((l) => {
                      const emp = empMap[l.employeeId];
                      const rec = [
                        selected.id,
                        selected.periodYear,
                        selected.periodMonth,
                        new Date(selected.runAt).toISOString(),
                        l.id,
                        l.employeeId,
                        emp?.name || `#${l.employeeId}`,
                        emp?.role || '',
                        emp?.type || '',
                        l.gross,
                        l.deductionsApplied,
                        l.carryForward,
                        l.netPay,
                        l.note ?? '',
                        new Date(l.createdAt).toISOString(),
                      ]
                        .map((v) => {
                          if (v == null) return '';
                          const s = String(v);
                          if (/[,"\n]/.test(s)) {
                            return `"${s.replace(/"/g, '""')}"`;
                          }
                          return s;
                        })
                        .join(',');
                      rows.push(rec);
                    });
                    const blob = new Blob(['\uFEFF' + rows.join('\n')], {
                      type: 'text/csv;charset=utf-8;',
                    });
                    const filename = `payroll_${selected.periodYear}-${selected.periodMonth}_run-${selected.id}.csv`;
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = filename;
                    a.style.display = 'none';
                    document.body.appendChild(a);
                    a.click();
                    setTimeout(() => {
                      URL.revokeObjectURL(url);
                      a.remove();
                    }, 0);
                  }}
                  disabled={!selected}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs sm:text-sm text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-50"
                >
                  Export CSV
                </button>
                {selected && (
                  <div className="text-xs text-slate-500">
                    {selected.periodYear}-{selected.periodMonth} ·{' '}
                    {selected.lines.length} lines
                  </div>
                )}
              </div>
            </div>

            {busyDetail ? (
              <div className="p-6 text-sm text-slate-500">Loading…</div>
            ) : errDetail ? (
              <div className="p-6 text-sm text-red-600">{errDetail}</div>
            ) : !selected ? (
              <div className="p-6 text-sm text-slate-500">
                Select a run to view lines.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="p-3 text-left text-xs font-medium uppercase tracking-wide text-slate-600">
                        Line ID
                      </th>
                      <th className="p-3 text-left text-xs font-medium uppercase tracking-wide text-slate-600">
                        Employee
                      </th>
                      <th className="p-3 text-left text-xs font-medium uppercase tracking-wide text-slate-600">
                        Gross (KES)
                      </th>
                      <th className="p-3 text-left text-xs font-medium uppercase tracking-wide text-slate-600">
                        Deductions
                      </th>
                      <th className="p-3 text-left text-xs font-medium uppercase tracking-wide text-slate-600">
                        Carry Fwd
                      </th>
                      <th className="p-3 text-left text-xs font-medium uppercase tracking-wide text-slate-600">
                        Net Pay
                      </th>
                      <th className="p-3 text-left text-xs font-medium uppercase tracking-wide text-slate-600">
                        Note
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {selected.lines.map((l) => (
                      <tr
                        key={l.id}
                        className="align-top odd:bg-white even:bg-slate-50/70"
                      >
                        <td className="p-3">{l.id}</td>
                        <td className="min-w-[180px] p-3">{empLabel(l.employeeId)}</td>
                        <td className="whitespace-nowrap p-3">
                          {l.gross.toLocaleString()}
                        </td>
                        <td className="whitespace-nowrap p-3">
                          {l.deductionsApplied.toLocaleString()}
                        </td>
                        <td className="whitespace-nowrap p-3">
                          {l.carryForward.toLocaleString()}
                        </td>
                        <td className="whitespace-nowrap p-3 font-medium text-slate-900">
                          {l.netPay.toLocaleString()}
                        </td>
                        <td className="p-3 text-slate-600">
                          {l.note || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {(busyEmp || empErr) && (
                  <div className="border-t border-slate-200 p-3 text-xs text-slate-500">
                    {busyEmp ? 'Loading employee names…' : empErr}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
