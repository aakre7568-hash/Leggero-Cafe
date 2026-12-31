"use client";

import { useEffect, useState } from "react";
import {
  CheckCircle2,
  AlertTriangle,
  TrendingUp,
  Armchair,
  Receipt,
  Users,
  Lock,
  ArrowRight,
  RefreshCw,
} from "lucide-react";
import { posApi, type PosFinanceSummary } from "@/lib/posApi";
import { formatMoney } from "@/lib/currency";
import { useLanguage } from "@/lib/i18n";
import { PosFinance } from "./PosFinance";

const money = formatMoney;

export function AccountingWorkspace({ onOpenTables }: { onOpenTables: () => void }) {
  const { t } = useLanguage();
  const [summary, setSummary] = useState<PosFinanceSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeStep, setActiveStep] = useState<number>(1);
  const [reviewed, setReviewed] = useState<Record<number, boolean>>({});
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    let active = true;
    posApi
      .getFinanceSummary()
      .then((res) => {
        if (active) setSummary(res);
      })
      .catch(() => null)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshTick]);

  const totals = summary?.totals;
  const openBalance = totals?.active_tables_open_balance ?? 0;
  const pendingSalaries = totals?.salaries_pending ?? 0;

  const steps = [
    {
      num: 1,
      title: "Review Sales & Income",
      subtitle: `${totals?.sales_count ?? 0} sales · ${money(totals?.total_income)}`,
      status: (totals?.total_income ?? 0) > 0 ? "ok" : "info",
      icon: TrendingUp,
      detail: `POS Sales Paid: ${money(totals?.sales_paid)} · Other Income: ${money(
        totals?.other_income_total
      )} · Cash In / Float: ${money(totals?.cash_in_total)}`,
      actionLabel: "Mark Income Reviewed",
    },
    {
      num: 2,
      title: "Check Open Tables",
      subtitle:
        openBalance > 0
          ? `${money(openBalance)} unpaid on ${totals?.active_tables_count ?? 0} table(s)`
          : "All tables settled",
      status: openBalance > 0 ? "warn" : "ok",
      icon: Armchair,
      detail:
        openBalance > 0
          ? "Close or settle active dine-in tables in POS before finalizing the period."
          : "No unpaid table balances remaining. Ready to continue.",
      actionLabel: "Mark Tables Reviewed",
    },
    {
      num: 3,
      title: "Verify Expenses & Purchases",
      subtitle: `Outflows: ${money(
        (totals?.expenses_total ?? 0) +
          (totals?.purchases_total ?? 0) +
          (totals?.refunds_total ?? 0) +
          (totals?.cash_out_total ?? 0)
      )}`,
      status: "info",
      icon: Receipt,
      detail: `Expenses: ${money(totals?.expenses_total)} · Purchases: ${money(
        totals?.purchases_total
      )} · Refunds: ${money(totals?.refunds_total)} · Cash Out: ${money(
        totals?.cash_out_total
      )}`,
      actionLabel: "Mark Expenses Reviewed",
    },
    {
      num: 4,
      title: "Confirm Employee Salaries",
      subtitle:
        pendingSalaries > 0
          ? `${money(pendingSalaries)} pending payroll`
          : `Paid: ${money(totals?.salaries_paid)}`,
      status: pendingSalaries > 0 ? "warn" : "ok",
      icon: Users,
      detail: `Total Recorded Salaries: ${money(totals?.salaries_total)} (Paid: ${money(
        totals?.salaries_paid
      )}, Pending: ${money(totals?.salaries_pending)}) · Active Monthly Base Payroll: ${money(
        totals?.monthly_base_payroll
      )}`,
      actionLabel: "Mark Salaries Reviewed",
    },
    {
      num: 5,
      title: "Reconcile & Close Period",
      subtitle: `Net Profit: ${money(totals?.net_profit)}`,
      status: (totals?.net_profit ?? 0) >= 0 ? "ok" : "warn",
      icon: Lock,
      detail: `Final Net Balance = Total Income (${money(
        totals?.total_income
      )}) − Total Outflows (${money(totals?.total_outflow)}) = ${money(
        totals?.net_profit
      )}`,
      actionLabel: "Complete Review",
    },
  ];

  const reviewedCount = Object.values(reviewed).filter(Boolean).length;
  const current = steps.find((s) => s.num === activeStep) ?? steps[0];

  return (
    <div className="space-y-6">
      {/* Step-by-Step Accounting Review Panel */}
      <section className="overflow-hidden rounded-2xl border border-[var(--border)] bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--accent-soft)]/50 px-5 py-4">
          <div>
            <h2 className="text-base font-bold text-[var(--foreground)]">
              Step-by-Step Accounting Review
            </h2>
            <p className="text-xs text-[#7c6a5c]">
              {reviewedCount} of {steps.length} steps reviewed · Live data from Supabase
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenTables}
              className="rounded-xl border border-[var(--border)] bg-white px-3 py-1.5 text-xs font-semibold text-[#4a372a] hover:bg-[var(--accent-soft)]"
            >
              {t("common.manageTables")}
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => {
                setLoading(true);
                setRefreshTick((n) => n + 1);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              {t("common.refresh")}
            </button>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="h-1.5 w-full bg-[var(--surface-muted)]">
          <div
            className="h-full bg-[var(--accent)] transition-all duration-300"
            style={{ width: `${(reviewedCount / steps.length) * 100}%` }}
          />
        </div>

        {/* 5-Step Strip */}
        <div className="grid gap-2.5 p-4 md:grid-cols-5">
          {steps.map((step) => {
            const Icon = step.icon;
            const isSelected = activeStep === step.num;
            const isDone = Boolean(reviewed[step.num]);

            return (
              <button
                key={step.num}
                type="button"
                onClick={() => setActiveStep(step.num)}
                className={`flex flex-col items-start rounded-xl border p-3 text-start transition-all ${
                  isSelected
                    ? "border-[var(--accent)] bg-[var(--accent-soft)] ring-2 ring-[var(--accent)]/20"
                    : isDone
                    ? "border-emerald-200 bg-emerald-50/50"
                    : "border-[var(--border)] bg-[#faf7f2] hover:bg-white"
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span
                    className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold ${
                      isDone
                        ? "bg-emerald-600 text-white"
                        : isSelected
                        ? "bg-[var(--accent)] text-white"
                        : "bg-white text-[#6c5848] border border-[var(--border)]"
                    }`}
                  >
                    {isDone ? <CheckCircle2 className="h-3.5 w-3.5" /> : step.num}
                  </span>
                  {step.status === "warn" && !isDone ? (
                    <AlertTriangle className="h-4 w-4 text-amber-600" />
                  ) : (
                    <Icon className="h-4 w-4 text-[var(--accent)] opacity-75" />
                  )}
                </div>
                <div className="mt-2 text-xs font-bold text-[var(--foreground)]">
                  {step.title}
                </div>
                <div className="mt-0.5 line-clamp-1 text-[11px] text-[#7c6a5c]">
                  {step.subtitle}
                </div>
              </button>
            );
          })}
        </div>

        {/* Active Step Detail Card */}
        <div className="flex flex-col gap-3 border-t border-[var(--border)] bg-[#fcfaf6] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="text-sm font-bold text-[var(--foreground)]">
              Step {current.num}: {current.title}
            </div>
            <p className="mt-0.5 text-xs text-[#6c5848]">{current.detail}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setReviewed((prev) => ({ ...prev, [current.num]: true }));
              if (current.num < steps.length) setActiveStep(current.num + 1);
            }}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[var(--accent-hover)]"
          >
            {reviewed[current.num] ? (
              <>
                <CheckCircle2 className="h-3.5 w-3.5" />
                Reviewed
              </>
            ) : (
              <>
                {current.actionLabel}
                <ArrowRight className="h-3.5 w-3.5" />
              </>
            )}
          </button>
        </div>
      </section>

      {/* Full Live Financial Dashboard & Ledger (reuses PosFinance) */}
      <PosFinance />
    </div>
  );
}
