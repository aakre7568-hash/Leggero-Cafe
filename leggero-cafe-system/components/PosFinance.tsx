"use client";

import { useCallback, useEffect, useState } from "react";
import {
  TrendingUp,
  TrendingDown,
  Wallet,
  Armchair,
  RefreshCw,
  Printer,
  Plus,
  X,
  Users,
  Receipt,
  CreditCard,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";
import { api } from "@/lib/api";
import { formatMoney } from "@/lib/currency";
import { lockPageScroll } from "@/lib/scrollLock";
import { posApi, type PosFinanceSummary } from "@/lib/posApi";
import { useLanguage } from "@/lib/i18n";
import { pushNotification } from "@/lib/notifications";

type Row = Record<string, unknown>;
type QuickMode = "expense" | "income" | "salary" | null;
type RangePreset = "today" | "week" | "month" | "all";

function formatDateInput(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function getPresetDates(preset: RangePreset): { from: string; to: string } {
  const now = new Date();
  const to = formatDateInput(now);
  if (preset === "today") return { from: to, to };
  if (preset === "week") {
    const start = new Date(now);
    start.setDate(start.getDate() - 6);
    return { from: formatDateInput(start), to };
  }
  if (preset === "month") {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    return { from: formatDateInput(start), to };
  }
  return { from: "", to: "" };
}

const money = formatMoney;

export function PosFinance() {
  const { t } = useLanguage();
  const [preset, setPreset] = useState<RangePreset>("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [data, setData] = useState<PosFinanceSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Lookup lists for quick entry modal
  const [employees, setEmployees] = useState<Row[]>([]);
  const [expenseCats, setExpenseCats] = useState<Row[]>([]);

  // Quick Entry modal
  const [quickMode, setQuickMode] = useState<QuickMode>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!quickMode) return;
    return lockPageScroll();
  }, [quickMode]);
  const [formTitle, setFormTitle] = useState("");
  const [formAmount, setFormAmount] = useState("");
  const [formCategoryId, setFormCategoryId] = useState("");
  const [formEmployeeId, setFormEmployeeId] = useState("");
  const [formStatus, setFormStatus] = useState("paid");

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2800);
  }, []);

  const loadSummary = useCallback(async (from: string, to: string) => {
    setLoading(true);
    setError(null);
    try {
      const summary = await posApi.getFinanceSummary({
        from: from || undefined,
        to: to || undefined,
      });
      setData(summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load finance summary");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t0 = window.setTimeout(() => {
      void loadSummary(fromDate, toDate);
    }, 0);
    return () => window.clearTimeout(t0);
  }, [fromDate, toDate, loadSummary]);

  useEffect(() => {
    Promise.all([
      api.list("employees", { limit: 200 }).catch(() => ({ data: [] })),
      api.list("expense_categories", { limit: 100 }).catch(() => ({ data: [] })),
    ]).then(([emps, cats]) => {
      setEmployees(emps.data || []);
      setExpenseCats(cats.data || []);
    });
  }, []);

  function selectPreset(next: RangePreset) {
    setPreset(next);
    const range = getPresetDates(next);
    setFromDate(range.from);
    setToDate(range.to);
  }

  function openQuickModal(mode: QuickMode) {
    setQuickMode(mode);
    setFormTitle("");
    setFormAmount("");
    setFormCategoryId(expenseCats[0]?.id ? String(expenseCats[0].id) : "");
    setFormEmployeeId(employees[0]?.id ? String(employees[0].id) : "");
    setFormStatus("paid");
    setError(null);
  }

  async function handleQuickSave(e: React.FormEvent) {
    e.preventDefault();
    const amount = Number(formAmount);
    if (!amount || amount <= 0) {
      setError("Amount must be greater than zero.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const today = formatDateInput(new Date());
      if (quickMode === "expense") {
        await api.create("expenses", {
          title: formTitle.trim() || "POS Expense",
          amount,
          category_id: formCategoryId || null,
          expense_date: today,
          status: "recorded",
        });
        pushNotification("Expense Recorded", `${formTitle.trim() || "Expense"} · ${money(amount)}`, "warning", {
          ar: `تم تسجيل مصروف بقيمة ${amount} دينار عراقي`,
          ku: `خەرجی بە بڕی ${amount} دینار تۆمارکرا`,
        });
      } else if (quickMode === "income") {
        await api.create("income_records", {
          source: formTitle.trim() || "Other Income",
          amount,
          income_date: today,
        });
        pushNotification("Income Recorded", `${formTitle.trim() || "Income"} · ${money(amount)}`, "payment", {
          ar: `تم تسجيل دخل إضافي بقيمة ${amount} دينار عراقي`,
          ku: `داهاتێکی تر بە بڕی ${amount} دینار تۆمارکرا`,
        });
      } else if (quickMode === "salary") {
        if (!formEmployeeId) {
          throw new Error("Please select an employee.");
        }
        const monthStart = formatDateInput(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
        await api.create("employee_salaries", {
          employee_id: formEmployeeId,
          period_start: monthStart,
          period_end: today,
          base_amount: amount,
          net_amount: amount,
          status: formStatus,
          paid_at: formStatus === "paid" ? new Date().toISOString() : null,
          notes: formTitle.trim() || null,
        });
        pushNotification("Salary Recorded", `Salary · ${money(amount)}`, "payment", {
          ar: `تم تسجيل راتب بقيمة ${amount} دينار عراقي`,
          ku: `مووچە بە بڕی ${amount} دینار تۆمارکرا`,
        });
      }

      setQuickMode(null);
      showToast("Saved & recalculated totals");
      await loadSummary(fromDate, toDate);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save entry");
    } finally {
      setSaving(false);
    }
  }

  const totals = data?.totals;
  const netPositive = (totals?.net_profit ?? 0) >= 0;

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 shadow-lg">
          <CheckCircle2 className="h-4 w-4" />
          <span>{toast}</span>
        </div>
      )}

      {/* Header + Quick Filters + Quick Entry Buttons */}
      <div className="flex flex-col gap-4 rounded-2xl border border-[var(--border)] bg-white p-5 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-lg font-bold text-[var(--foreground)]">{t("fin.title")}</h2>
          <p className="text-xs text-[#7c6a5c]">{t("fin.subtitle")}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openQuickModal("income")}
            className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            <Plus className="h-3.5 w-3.5" />
            {t("fin.addIncome")}
          </button>
          <button
            type="button"
            onClick={() => openQuickModal("expense")}
            className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700"
          >
            <Plus className="h-3.5 w-3.5" />
            {t("fin.addExpense")}
          </button>
          <button
            type="button"
            onClick={() => openQuickModal("salary")}
            className="inline-flex items-center gap-1 rounded-xl bg-[var(--accent)] px-3 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
          >
            <Users className="h-3.5 w-3.5" />
            {t("fin.addSalary")}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-white px-3 py-2 text-xs font-semibold text-[#4a372a] hover:bg-[var(--accent-soft)]"
          >
            <Printer className="h-3.5 w-3.5" />
            {t("common.print")}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadSummary(fromDate, toDate)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-white px-3 py-2 text-xs font-semibold text-[#4a372a] hover:bg-[var(--accent-soft)] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Date Range Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-white px-4 py-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "today", label: t("fin.today") },
              { id: "week", label: t("fin.week") },
              { id: "month", label: t("fin.month") },
              { id: "all", label: t("fin.allTime") },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => selectPreset(item.id)}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                preset === item.id
                  ? "bg-[var(--accent)] text-white"
                  : "bg-[var(--background)] text-[#4a372a] hover:bg-[var(--accent-soft)]"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input
            type="date"
            value={fromDate}
            onChange={(e) => {
              setPreset("all");
              setFromDate(e.target.value);
            }}
            className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5 outline-none focus:border-[var(--accent)]"
          />
          <span className="text-[#8e7d70]">→</span>
          <input
            type="date"
            value={toDate}
            onChange={(e) => {
              setPreset("all");
              setToDate(e.target.value);
            }}
            className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5 outline-none focus:border-[var(--accent)]"
          />
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Top 4 KPI Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
              {t("fin.totalIncome")}
            </span>
            <div className="rounded-xl bg-emerald-100 p-2 text-emerald-700">
              <TrendingUp className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 text-3xl font-bold text-emerald-800">
            {loading && !totals ? "…" : money(totals?.total_income)}
          </div>
          <div className="mt-1 text-xs text-emerald-700/80">
            {totals?.sales_count ?? 0} {t("fin.completedOrders")}
          </div>
        </div>

        <div className="rounded-2xl border border-rose-200 bg-gradient-to-br from-rose-50 to-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-rose-700">
              {t("fin.totalOutflow")}
            </span>
            <div className="rounded-xl bg-rose-100 p-2 text-rose-700">
              <TrendingDown className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 text-3xl font-bold text-rose-800">
            {loading && !totals ? "…" : money(totals?.total_outflow)}
          </div>
          <div className="mt-1 text-xs text-rose-700/80">
            {t("fin.salaries")}: {money(totals?.salaries_total)}
          </div>
        </div>

        <div
          className={`rounded-2xl border p-5 shadow-sm ${
            netPositive
              ? "border-[var(--accent)]/30 bg-gradient-to-br from-[var(--accent-soft)] to-white"
              : "border-rose-300 bg-gradient-to-br from-rose-100 to-white"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
              {t("fin.netBalance")}
            </span>
            <div className="rounded-xl bg-[var(--accent)] p-2 text-white">
              <Wallet className="h-4 w-4" />
            </div>
          </div>
          <div
            className={`mt-3 text-3xl font-bold ${
              netPositive ? "text-[var(--foreground)]" : "text-rose-700"
            }`}
          >
            {loading && !totals ? "…" : money(totals?.net_profit)}
          </div>
          <div className="mt-1 text-xs text-[#6c5848]">
            {t("fin.totalIncome")} − {t("fin.totalOutflow")}
          </div>
        </div>

        <div className="rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50 to-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-amber-800">
              {t("fin.openTables")}
            </span>
            <div className="rounded-xl bg-amber-100 p-2 text-amber-800">
              <Armchair className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 text-3xl font-bold text-amber-900">
            {loading && !totals ? "…" : money(totals?.active_tables_open_balance)}
          </div>
          <div className="mt-1 text-xs text-amber-800/80">
            {totals?.active_tables_count ?? 0} {t("pos.occupied")}
          </div>
        </div>
      </div>

      {/* Breakdown Cards: Income vs Outflows */}
      <div className="grid gap-5 lg:grid-cols-2">
        {/* Income Breakdown */}
        <section className="rounded-2xl border border-[var(--border)] bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--foreground)]">
              <TrendingUp className="h-4 w-4 text-emerald-600" />
              {t("fin.incomeBreakdown")}
            </h3>
            <span className="text-sm font-bold text-emerald-700">
              {money(totals?.total_income)}
            </span>
          </div>

          <div className="space-y-2.5 text-sm">
            {[
              { label: t("fin.salesPaid"), value: totals?.sales_paid },
              { label: t("fin.otherIncome"), value: totals?.other_income_total },
              { label: t("fin.cashIn"), value: totals?.cash_in_total },
              { label: t("fin.taxCollected"), value: totals?.sales_tax, muted: true },
              { label: t("fin.discounts"), value: totals?.sales_discounts, muted: true },
            ].map((row) => (
              <div
                key={row.label}
                className="flex items-center justify-between rounded-xl bg-[var(--background)] px-3.5 py-2.5"
              >
                <span className={row.muted ? "text-xs text-[#7c6a5c]" : "font-medium text-[#2d221c]"}>
                  {row.label}
                </span>
                <span className={row.muted ? "text-xs font-semibold text-[#6c5848]" : "font-bold text-emerald-700"}>
                  {money(row.value)}
                </span>
              </div>
            ))}
          </div>

          {/* Payment Method split */}
          {(data?.by_payment_method?.length ?? 0) > 0 && (
            <div className="mt-4 border-t border-[var(--border)] pt-4">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#7c6a5c]">
                <CreditCard className="h-3.5 w-3.5" />
                {t("fin.byPayment")}
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {data!.by_payment_method.map((pm) => (
                  <div
                    key={pm.method}
                    className="rounded-xl border border-[var(--border)] bg-white px-3 py-2 text-center"
                  >
                    <div className="text-[11px] font-medium text-[#7c6a5c]">{pm.method}</div>
                    <div className="text-sm font-bold text-[var(--foreground)]">
                      {money(pm.amount)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Outflows & Salaries Breakdown */}
        <section className="rounded-2xl border border-[var(--border)] bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--foreground)]">
              <TrendingDown className="h-4 w-4 text-rose-600" />
              {t("fin.outflowBreakdown")}
            </h3>
            <span className="text-sm font-bold text-rose-700">
              {money(totals?.total_outflow)}
            </span>
          </div>

          <div className="space-y-2.5 text-sm">
            <div className="flex items-center justify-between rounded-xl bg-[var(--background)] px-3.5 py-2.5">
              <span className="font-medium text-[#2d221c]">{t("fin.expenses")}</span>
              <span className="font-bold text-rose-700">{money(totals?.expenses_total)}</span>
            </div>

            <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] px-3.5 py-2.5">
              <div className="flex items-center justify-between">
                <span className="font-medium text-[#2d221c]">{t("fin.salaries")}</span>
                <span className="font-bold text-rose-700">{money(totals?.salaries_total)}</span>
              </div>
              <div className="mt-1 flex flex-wrap justify-between gap-2 text-[11px] text-[#6c5848]">
                <span>
                  {t("fin.salariesPaid")}: <strong className="text-emerald-700">{money(totals?.salaries_paid)}</strong>
                </span>
                <span>
                  {t("fin.salariesPending")}: <strong className="text-amber-700">{money(totals?.salaries_pending)}</strong>
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between rounded-xl bg-[var(--background)] px-3.5 py-2.5">
              <span className="font-medium text-[#2d221c]">{t("fin.purchases")}</span>
              <span className="font-bold text-rose-700">{money(totals?.purchases_total)}</span>
            </div>

            <div className="flex items-center justify-between rounded-xl bg-[var(--background)] px-3.5 py-2.5">
              <span className="font-medium text-[#2d221c]">{t("fin.refunds")}</span>
              <span className="font-bold text-rose-700">{money(totals?.refunds_total)}</span>
            </div>

            <div className="flex items-center justify-between rounded-xl bg-[var(--background)] px-3.5 py-2.5">
              <span className="font-medium text-[#2d221c]">{t("fin.cashOut")}</span>
              <span className="font-bold text-rose-700">{money(totals?.cash_out_total)}</span>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-dashed border-[var(--border)] px-3.5 py-2 text-xs text-[#6c5848]">
              <span>
                {t("fin.basePayroll")} ({totals?.active_employees_count ?? 0})
              </span>
              <span className="font-semibold text-[var(--foreground)]">
                {money(totals?.monthly_base_payroll)}
              </span>
            </div>
          </div>
        </section>
      </div>

      {/* Tables Revenue & Active Balances */}
      <section className="overflow-hidden rounded-2xl border border-[var(--border)] bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--accent-soft)]/50 px-5 py-3.5">
          <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--foreground)]">
            <Armchair className="h-4 w-4 text-[var(--accent)]" />
            {t("fin.tablesTitle")}
          </h3>
          <span className="text-xs font-semibold text-[var(--accent)]">
            {data?.tables_breakdown?.length ?? 0} {t("dash.tablesCount")}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-start text-sm">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[#faf7f2] text-[11px] font-semibold uppercase tracking-wider text-[#7c6a5c]">
                <th className="px-4 py-3 text-start">{t("pos.table")}</th>
                <th className="px-4 py-3 text-start">{t("fin.status")}</th>
                <th className="px-4 py-3 text-end">{t("fin.completedOrders")}</th>
                <th className="px-4 py-3 text-end">{t("fin.completedRevenue")}</th>
                <th className="px-4 py-3 text-end">{t("fin.activeOrders")}</th>
                <th className="px-4 py-3 text-end">{t("fin.openBalance")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f0e9df]">
              {(data?.tables_breakdown || []).map((tbl) => (
                <tr key={tbl.id} className="hover:bg-[#fcfaf6]">
                  <td className="px-4 py-3 font-semibold text-[var(--foreground)]">
                    {t("pos.table")} {tbl.table_number}{" "}
                    <span className="text-xs font-normal text-[#8e7d70]">· {tbl.area_name}</span>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                        tbl.status === "occupied"
                          ? "border-rose-200 bg-rose-50 text-rose-700"
                          : tbl.status === "reserved"
                          ? "border-amber-200 bg-amber-50 text-amber-800"
                          : "border-emerald-200 bg-emerald-50 text-emerald-700"
                      }`}
                    >
                      {t(`floor.${tbl.status}`, tbl.status)}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-end text-[#4a372a]">{tbl.completed_orders}</td>
                  <td className="px-4 py-3 text-end font-bold text-emerald-700">
                    {money(tbl.completed_revenue)}
                  </td>
                  <td className="px-4 py-3 text-end text-[#4a372a]">{tbl.active_orders}</td>
                  <td className="px-4 py-3 text-end font-bold text-amber-700">
                    {money(tbl.open_balance)}
                  </td>
                </tr>
              ))}
              {(data?.tables_breakdown?.length ?? 0) === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-xs text-[#8e7d70]">
                    {t("pos.noTables")}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Combined Ledger of All Movements */}
      <section className="overflow-hidden rounded-2xl border border-[var(--border)] bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--accent-soft)]/50 px-5 py-3.5">
          <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--foreground)]">
            <Receipt className="h-4 w-4 text-[var(--accent)]" />
            {t("fin.ledgerTitle")}
          </h3>
          <span className="text-xs font-semibold text-[#7c6a5c]">
            {data?.ledger?.length ?? 0}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-start text-sm">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[#faf7f2] text-[11px] font-semibold uppercase tracking-wider text-[#7c6a5c]">
                <th className="px-4 py-3 text-start">{t("fin.category")}</th>
                <th className="px-4 py-3 text-start">{t("fin.description")}</th>
                <th className="px-4 py-3 text-start">{t("fin.status")}</th>
                <th className="px-4 py-3 text-start">{t("fin.date")}</th>
                <th className="px-4 py-3 text-end">{t("fin.amount")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f0e9df]">
              {(data?.ledger || []).map((entry) => (
                <tr key={entry.id} className="hover:bg-[#fcfaf6]">
                  <td className="px-4 py-2.5 text-xs font-semibold text-[#4a372a]">
                    {entry.category}
                  </td>
                  <td className="px-4 py-2.5 font-medium text-[var(--foreground)]">
                    {entry.label}
                  </td>
                  <td className="px-4 py-2.5 text-xs capitalize text-[#7c6a5c]">
                    {entry.status}
                  </td>
                  <td className="px-4 py-2.5 text-xs text-[#7c6a5c]">
                    {entry.date ? new Date(entry.date).toLocaleString() : "—"}
                  </td>
                  <td
                    className={`px-4 py-2.5 text-end font-bold ${
                      entry.kind === "income" ? "text-emerald-700" : "text-rose-700"
                    }`}
                  >
                    {entry.kind === "income" ? "+" : "−"}
                    {money(entry.amount)}
                  </td>
                </tr>
              ))}
              {(data?.ledger?.length ?? 0) === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-xs text-[#8e7d70]">
                    {t("fin.noMovements")}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Quick Entry Modal (Expense / Income / Salary) */}
      {quickMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[1px]">
          <form
            onSubmit={handleQuickSave}
            className="w-full max-w-md overflow-hidden rounded-2xl border border-[var(--border)] bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--accent-soft)]/60 px-5 py-4">
              <h3 className="text-base font-bold text-[var(--foreground)]">
                {quickMode === "expense"
                  ? t("fin.addExpense")
                  : quickMode === "income"
                  ? t("fin.addIncome")
                  : t("fin.addSalary")}
              </h3>
              <button
                type="button"
                onClick={() => setQuickMode(null)}
                className="rounded-lg p-1 text-[#7c6a5c] hover:bg-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 p-5 text-sm">
              {quickMode === "salary" && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#4a372a]">
                    {t("fin.employee")}
                  </label>
                  <select
                    required
                    value={formEmployeeId}
                    onChange={(e) => setFormEmployeeId(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2.5 outline-none focus:border-[var(--accent)]"
                  >
                    <option value="">—</option>
                    {employees.map((emp) => (
                      <option key={String(emp.id)} value={String(emp.id)}>
                        {String(emp.first_name ?? "")} {String(emp.last_name ?? "")}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {quickMode === "expense" && expenseCats.length > 0 && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#4a372a]">
                    {t("fin.category")}
                  </label>
                  <select
                    value={formCategoryId}
                    onChange={(e) => setFormCategoryId(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2.5 outline-none focus:border-[var(--accent)]"
                  >
                    {expenseCats.map((cat) => (
                      <option key={String(cat.id)} value={String(cat.id)}>
                        {String(cat.name)}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#4a372a]">
                  {t("fin.description")}
                </label>
                <input
                  type="text"
                  required={quickMode !== "salary"}
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2.5 outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#4a372a]">
                  {t("fin.amount")}
                </label>
                <input
                  type="number"
                  required
                  min="0.01"
                  step="any"
                  value={formAmount}
                  onChange={(e) => setFormAmount(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2.5 font-bold outline-none focus:border-[var(--accent)]"
                />
              </div>

              {quickMode === "salary" && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#4a372a]">
                    {t("fin.status")}
                  </label>
                  <select
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2.5 outline-none focus:border-[var(--accent)]"
                  >
                    <option value="paid">{t("fin.salariesPaid")}</option>
                    <option value="pending">{t("fin.salariesPending")}</option>
                  </select>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 border-t border-[var(--border)] bg-[#faf7f2] px-5 py-3.5">
              <button
                type="button"
                onClick={() => setQuickMode(null)}
                className="rounded-xl border border-[var(--border)] bg-white px-4 py-2 text-xs font-semibold text-[#4a372a]"
              >
                {t("common.cancel")}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-[var(--accent)] px-5 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                {saving ? t("common.saving") : t("fin.save")}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
