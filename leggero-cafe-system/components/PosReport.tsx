"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  BarChart3,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Printer,
  RefreshCw,
  Search,
  Wallet,
  XCircle,
} from "lucide-react";
import { formatMoney } from "@/lib/currency";
import { useLanguage } from "@/lib/i18n";
import { posApi, type PosReportResponse } from "@/lib/posApi";
import { ProfessionalLoadingScreen } from "@/components/ProfessionalLoadingScreen";

type Preset = "today" | "month" | "all" | "custom";
type OrderFilter = "all" | "active" | "cancelled";

function localDate(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function datesFor(preset: Exclude<Preset, "custom">) {
  const today = localDate(new Date());
  if (preset === "today") return { from: today, to: today };
  if (preset === "month") {
    const now = new Date();
    return { from: localDate(new Date(now.getFullYear(), now.getMonth(), 1)), to: today };
  }
  return { from: "", to: "" };
}

function csvCell(value: unknown) {
  const text = String(value ?? "");
  return `"${text.replaceAll('"', '""')}"`;
}

function ReportPanel({
  title,
  icon,
  children,
  className = "",
}: {
  title: string;
  icon: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`min-w-0 overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-sm ${className}`}>
      <div className="flex items-center gap-2.5 border-b border-[var(--border)] px-4 py-3.5 sm:px-5">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">{icon}</span>
        <h2 className="text-sm font-bold text-[var(--foreground)]">{title}</h2>
      </div>
      {children}
    </section>
  );
}

export function PosReport() {
  const { t, lang, dir } = useLanguage();
  const [preset, setPreset] = useState<Preset>("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [granularity, setGranularity] = useState<"day" | "month">("day");
  const [status, setStatus] = useState<OrderFilter>("all");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [report, setReport] = useState<PosReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestNumber = useRef(0);
  const pageSize = 25;

  const loadReport = useCallback(async () => {
    const requestId = ++requestNumber.current;
    setLoading(true);
    setError(null);
    try {
      const next = await posApi.getReport({
        from: from || undefined,
        to: to || undefined,
        granularity,
        page,
        pageSize,
        search,
        status,
      });
      if (requestNumber.current === requestId) setReport(next);
    } catch (err) {
      if (requestNumber.current === requestId) {
        setError(err instanceof Error ? err.message : "Failed to load POS report");
      }
    } finally {
      if (requestNumber.current === requestId) setLoading(false);
    }
  }, [from, to, granularity, page, search, status]);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadReport(), 220);
    return () => {
      window.clearTimeout(timer);
      requestNumber.current += 1;
    };
  }, [loadReport]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const clean = () => document.body.classList.remove("printing-pos-report");
    window.addEventListener("afterprint", clean);
    return () => {
      window.removeEventListener("afterprint", clean);
      clean();
    };
  }, []);

  const summary = report?.summary;
  const orders = report?.orders;
  const formatCount = useMemo(
    () => new Intl.NumberFormat(lang === "en" ? "en-US" : lang === "ar" ? "ar-IQ" : "ckb-IQ"),
    [lang]
  );
  const orderDate = useMemo(
    () =>
      new Intl.DateTimeFormat(lang === "en" ? "en-US" : lang === "ar" ? "ar-IQ" : "ckb-IQ", {
        dateStyle: "medium",
        timeStyle: "short",
      }),
    [lang]
  );

  function selectPreset(next: Exclude<Preset, "custom">) {
    const range = datesFor(next);
    setPreset(next);
    setFrom(range.from);
    setTo(range.to);
    setPage(1);
  }

  function exportCsv() {
    const rows = orders?.items ?? [];
    if (rows.length === 0) return;
    const headings = [
      "Order number",
      "Date",
      "Cancelled at",
      "Type",
      "Status",
      "Items",
      "Amount IQD",
      "Payment status",
      "Cashier",
      "Branch",
    ];
    const csv = [
      headings,
      ...rows.map((order) => [
        order.order_number,
        order.created_at,
        order.cancelled_at || "",
        order.order_type,
        order.status,
        order.items.map((item) => `${item.product_name} × ${item.quantity}`).join("; "),
        order.total_amount,
        order.payment_status,
        order.cashier_name,
        order.branch_name || "",
      ]),
    ]
      .map((row) => row.map(csvCell).join(","))
      .join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `leggero-pos-orders-${from || "all"}-${to || "time"}-page-${page}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  function printReport() {
    document.body.classList.add("printing-pos-report");
    window.print();
  }

  const maxPeriodSales = Math.max(1, ...(report?.period_totals ?? []).map((row) => row.sales));
  const maxMethodAmount = Math.max(1, ...(report?.payment_methods ?? []).map((row) => row.amount));
  const hasOrders = Boolean(orders?.items.length);
  const reportFailed = Boolean(error && !report);
  const rangeLabel = from || to ? `${from || "…"} — ${to || "…"}` : t("posReport.allTime");

  const kpis = [
    {
      label: t("posReport.recognized"),
      value: summary ? formatMoney(summary.recognized_sales) : "—",
      sub: t("posReport.tax"),
      detail: summary ? formatMoney(summary.tax) : "—",
      icon: <BarChart3 className="h-4 w-4" />,
      strong: true,
    },
    {
      label: t("posReport.collected"),
      value: summary ? formatMoney(summary.collected_amount) : "—",
      sub: t("posReport.discounts"),
      detail: summary ? formatMoney(summary.discounts) : "—",
      icon: <Wallet className="h-4 w-4" />,
    },
    {
      label: t("posReport.completed"),
      value: summary ? formatCount.format(summary.completed_order_count) : "—",
      sub: t("posReport.average"),
      detail: summary ? formatMoney(summary.average_sale) : "—",
      icon: <CheckCircle2 className="h-4 w-4" />,
    },
    {
      label: t("posReport.cancelled"),
      value: summary ? formatCount.format(summary.cancelled_order_count) : "—",
      sub: t("posReport.cancelledOrders"),
      detail: "↗",
      icon: <XCircle className="h-4 w-4" />,
      cancelled: true,
    },
  ];

  return (
    <div dir={dir} className="pos-report-print-root mx-auto max-w-[1600px] space-y-5 pb-8">
      <header className="flex flex-col gap-4 border-b border-[var(--border)] pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.22em] text-[var(--accent)]">
            <span className="h-px w-6 bg-[var(--accent)]" />
            Leggero · Reporting
          </div>
          <h1 className="text-2xl font-black tracking-tight text-[var(--foreground)] sm:text-3xl">{t("posReport.title")}</h1>
          <p className="mt-1.5 max-w-xl text-sm text-[var(--foreground-muted)]">{t("posReport.subtitle")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 pos-report-no-print">
          <button
            type="button"
            onClick={printReport}
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 text-xs font-semibold text-[var(--foreground)] transition hover:border-[var(--accent)]"
          >
            <Printer className="h-4 w-4" />
            {t("common.print")}
          </button>
          <button
            type="button"
            onClick={exportCsv}
            disabled={!hasOrders || loading}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-[var(--sidebar-bg)] px-3.5 text-xs font-semibold text-white transition hover:bg-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Download className="h-4 w-4" />
            {t("posReport.export")}
          </button>
        </div>
      </header>

      <section className="grid gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 shadow-sm lg:grid-cols-[1fr_auto] lg:items-center lg:p-4 pos-report-no-print">
        <div className="flex flex-wrap items-center gap-2">
          <span className="me-1 inline-flex items-center gap-2 text-xs font-bold text-[var(--foreground-muted)]">
            <CalendarDays className="h-4 w-4 text-[var(--accent)]" />
            {t("posReport.from")} / {t("posReport.to")}
          </span>
          {(["today", "month", "all"] as const).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => selectPreset(item)}
              className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                preset === item
                  ? "border-[var(--sidebar-bg)] bg-[var(--sidebar-bg)] text-white"
                  : "border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-muted)] hover:border-[var(--accent)] hover:text-[var(--foreground)]"
              }`}
            >
              {t(item === "today" ? "posReport.today" : item === "month" ? "posReport.thisMonth" : "posReport.allTime")}
            </button>
          ))}
          <div className="flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] p-1">
            <label className="sr-only" htmlFor="report-from">{t("posReport.from")}</label>
            <input
              id="report-from"
              type="date"
              value={from}
              onChange={(event) => {
                setPreset("custom");
                setFrom(event.target.value);
                setPage(1);
              }}
              className="w-[132px] bg-transparent px-1.5 py-1 text-xs text-[var(--foreground)] outline-none"
            />
            <span className="text-xs text-[var(--foreground-muted)]">—</span>
            <label className="sr-only" htmlFor="report-to">{t("posReport.to")}</label>
            <input
              id="report-to"
              type="date"
              value={to}
              onChange={(event) => {
                setPreset("custom");
                setTo(event.target.value);
                setPage(1);
              }}
              className="w-[132px] bg-transparent px-1.5 py-1 text-xs text-[var(--foreground)] outline-none"
            />
          </div>
        </div>
        <div className="flex items-center justify-between gap-3 lg:justify-end">
          <div className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] p-1">
            {(["day", "month"] as const).map((item) => (
              <button
                key={item}
                type="button"
                aria-pressed={granularity === item}
                onClick={() => {
                  setGranularity(item);
                  setPage(1);
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-bold transition ${
                  granularity === item ? "bg-white text-[var(--foreground)] shadow-sm" : "text-[var(--foreground-muted)]"
                }`}
              >
                {t(item === "day" ? "posReport.day" : "posReport.month")}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => void loadReport()}
            disabled={loading}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-muted)] hover:text-[var(--accent)] disabled:opacity-60"
            aria-label={t("posReport.refresh")}
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-[var(--foreground-muted)]">
        <span className="font-semibold">{rangeLabel}</span>
        <span>{t("posReport.recognized")} excludes cancelled and voided sales.</span>
      </div>

      {error && (
        <section role="alert" className="flex flex-col gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900 sm:flex-row sm:items-center sm:justify-between">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadReport()}
            className="inline-flex items-center gap-2 self-start rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs font-bold hover:bg-rose-100 sm:self-auto"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {t("posReport.refresh")}
          </button>
        </section>
      )}

      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {kpis.map((item, index) => (
          <article
            key={item.label}
            className={`relative overflow-hidden rounded-2xl border p-4 shadow-sm sm:p-5 ${
              item.strong
                ? "border-[var(--sidebar-bg)] bg-[var(--sidebar-bg)] text-[var(--sidebar-fg)]"
                : item.cancelled
                  ? "border-rose-200 bg-rose-50 text-rose-950"
                  : "border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)]"
            } ${loading ? "animate-pulse" : ""}`}
            style={{ animationDelay: `${index * 45}ms` }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className={`text-[10px] font-bold uppercase tracking-[0.12em] ${item.strong ? "text-[var(--sidebar-muted)]" : item.cancelled ? "text-rose-700" : "text-[var(--foreground-muted)]"}`}>{item.label}</span>
              <span className={`${item.strong ? "text-[var(--accent-soft)]" : item.cancelled ? "text-rose-600" : "text-[var(--accent)]"}`}>{item.icon}</span>
            </div>
            <div className="mt-3 truncate text-xl font-black tracking-tight sm:text-2xl">{item.value}</div>
            <div className={`mt-2 flex items-center justify-between border-t pt-2 text-[11px] ${item.strong ? "border-[var(--sidebar-muted)]/30 text-[var(--sidebar-muted)]" : item.cancelled ? "border-rose-200 text-rose-700" : "border-[var(--border)] text-[var(--foreground-muted)]"}`}>
              <span>{item.sub}</span>
              <span className="font-bold">{item.detail}</span>
            </div>
          </article>
        ))}
      </section>

      <div className="grid gap-4 xl:grid-cols-[1.55fr_1fr]">
        <ReportPanel title={t("posReport.periodTotals")} icon={<BarChart3 className="h-4 w-4" />}>
          {report?.period_totals_limited && (
            <div role="note" className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-[11px] text-amber-900">
              {t("posReport.periodLimited")}
            </div>
          )}
          {reportFailed ? (
            <div role="status" className="p-8 text-center text-sm text-rose-700">{t("posReport.error")}</div>
          ) : loading && !report ? (
            <div className="space-y-4 p-5">
              {[1, 2, 3, 4].map((row) => <div key={row} className="h-8 animate-pulse rounded-lg bg-[var(--surface-muted)]" />)}
            </div>
          ) : report?.period_totals.length ? (
            <div className="divide-y divide-[var(--border)]">
              {report.period_totals.map((row) => (
                <div key={row.period} className="grid grid-cols-[92px_1fr_auto] items-center gap-3 px-4 py-3.5 sm:grid-cols-[110px_1fr_auto] sm:px-5">
                  <div>
                    <div className="text-xs font-bold text-[var(--foreground)]">{row.period}</div>
                    <div className="mt-0.5 text-[10px] text-[var(--foreground-muted)]">{formatCount.format(row.orders)} {t("posReport.completed").toLowerCase()}</div>
                  </div>
                  <div className="min-w-0">
                    <div className="h-2 overflow-hidden rounded-full bg-[var(--surface-muted)]">
                      <div className="h-full rounded-full bg-[var(--accent)] transition-[width]" style={{ width: `${Math.max(3, (row.sales / maxPeriodSales) * 100)}%` }} />
                    </div>
                  </div>
                  <div className="text-end text-xs font-black text-[var(--foreground)]">{formatMoney(row.sales)}</div>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-8 text-center text-sm text-[var(--foreground-muted)]">{t("posReport.empty")}</div>
          )}
        </ReportPanel>

        <ReportPanel title={t("posReport.paymentMethods")} icon={<Wallet className="h-4 w-4" />}>
          {reportFailed ? (
            <div role="status" className="p-8 text-center text-sm text-rose-700">{t("posReport.error")}</div>
          ) : report?.payment_methods.length ? (
            <div className="space-y-4 p-4 sm:p-5">
              {report.payment_methods.map((row) => (
                <div key={row.method}>
                  <div className="mb-1.5 flex items-center justify-between gap-3 text-xs">
                    <span className="truncate font-semibold text-[var(--foreground)]">{row.method}</span>
                    <span className="shrink-0 font-bold text-[var(--foreground)]">{formatMoney(row.amount)}</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-[var(--surface-muted)]">
                    <div className="h-full rounded-full bg-[#b57a35]" style={{ width: `${Math.max(3, (row.amount / maxMethodAmount) * 100)}%` }} />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-8 text-center text-sm text-[var(--foreground-muted)]">{t("posReport.empty")}</div>
          )}
        </ReportPanel>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {[
          {
            title: t("posReport.topProducts"),
            icon: <BarChart3 className="h-4 w-4" />,
            rows: report?.top_products.map((row) => ({ name: row.product_name, quantity: row.quantity, amount: row.amount })) ?? [],
            countLabel: t("posReport.items"),
          },
          {
            title: t("posReport.staffBreakdown"),
            icon: <CheckCircle2 className="h-4 w-4" />,
            rows: report?.staff_breakdown.map((row) => ({ name: row.staff_name, quantity: row.orders, amount: row.amount })) ?? [],
            countLabel: t("posReport.completed"),
          },
          {
            title: t("posReport.branchBreakdown"),
            icon: <CalendarDays className="h-4 w-4" />,
            rows: report?.branch_breakdown.map((row) => ({ name: row.branch_name, quantity: row.orders, amount: row.amount })) ?? [],
            countLabel: t("posReport.completed"),
          },
        ].map((section) => (
          <ReportPanel key={section.title} title={section.title} icon={section.icon}>
            {reportFailed ? (
              <div role="status" className="p-6 text-center text-xs text-rose-700">{t("posReport.error")}</div>
            ) : section.rows.length ? (
              <div className="divide-y divide-[var(--border)]">
                {section.rows.slice(0, 6).map((row, index) => (
                  <div key={`${row.name}-${index}`} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <div className="truncate text-xs font-bold text-[var(--foreground)]">{row.name}</div>
                      <div className="mt-0.5 text-[10px] text-[var(--foreground-muted)]">{formatCount.format(row.quantity)} {section.countLabel.toLowerCase()}</div>
                    </div>
                    <div className="shrink-0 text-xs font-bold text-[var(--foreground)]">{formatMoney(row.amount)}</div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-6 text-center text-xs text-[var(--foreground-muted)]">{t("posReport.empty")}</div>
            )}
          </ReportPanel>
        ))}
      </div>

      <ReportPanel title={t("posReport.allOrders")} icon={<Search className="h-4 w-4" />} className="print:break-before-page">
        <div className="flex flex-col gap-3 border-b border-[var(--border)] p-3 sm:flex-row sm:items-center sm:justify-between sm:px-4">
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[var(--surface-muted)] p-1 pos-report-no-print">
            {(["all", "active", "cancelled"] as const).map((filter) => (
              <button
                key={filter}
                type="button"
                aria-pressed={status === filter}
                onClick={() => {
                  setStatus(filter);
                  setPage(1);
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-bold transition ${
                  status === filter ? "bg-white text-[var(--foreground)] shadow-sm" : "text-[var(--foreground-muted)] hover:text-[var(--foreground)]"
                }`}
              >
                {t(filter === "all" ? "posReport.allOrders" : filter === "active" ? "posReport.activeOrders" : "posReport.cancelledOrders")}
              </button>
            ))}
          </div>
          <label className="relative block w-full sm:max-w-xs pos-report-no-print">
            <span className="sr-only">{t("posReport.search")}</span>
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--foreground-muted)]" />
            <input
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder={t("posReport.search")}
              className="h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] ps-9 pe-3 text-xs text-[var(--foreground)] outline-none transition placeholder:text-[var(--foreground-muted)] focus:border-[var(--accent)]"
            />
          </label>
        </div>

        {loading && !report ? (
          <ProfessionalLoadingScreen message="Loading POS report" />
        ) : orders && orders.items.length > 0 ? (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[940px] border-collapse text-start">
                <thead>
                  <tr className="bg-[var(--surface-muted)] text-[10px] font-bold uppercase tracking-wide text-[var(--foreground-muted)]">
                    <th scope="col" className="px-4 py-3 text-start">{t("posReport.order")}</th>
                    <th scope="col" className="px-4 py-3 text-start">{t("posReport.date")}</th>
                    <th scope="col" className="px-4 py-3 text-start">{t("posReport.type")}</th>
                    <th scope="col" className="px-4 py-3 text-start">{t("posReport.items")}</th>
                    <th scope="col" className="px-4 py-3 text-start">{t("posReport.status")}</th>
                    <th scope="col" className="px-4 py-3 text-start">{t("posReport.payment")}</th>
                    <th scope="col" className="px-4 py-3 text-start">{t("posReport.cashier")} / {t("posReport.branch")}</th>
                    <th scope="col" className="px-4 py-3 text-end">{t("posReport.amount")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {orders.items.map((order) => {
                    const cancelled = order.status === "cancelled";
                    return (
                      <tr key={order.id} className={`text-xs ${cancelled ? "bg-rose-50/65" : "hover:bg-[var(--surface-muted)]/45"}`}>
                        <td className="px-4 py-3 font-mono font-bold text-[var(--foreground)]">{order.order_number}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-[var(--foreground-muted)]">
                          <div>{orderDate.format(new Date(order.created_at))}</div>
                          {cancelled && order.cancelled_at && (
                            <div className="mt-1 text-[10px] font-semibold text-rose-700">
                              {orderDate.format(new Date(order.cancelled_at))}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 capitalize text-[var(--foreground)]">{order.order_type.replaceAll("_", " ")}</td>
                        <td className="max-w-64 px-4 py-3 text-[var(--foreground-muted)]">
                          {order.items.length
                            ? order.items.map((item) => `${item.product_name} × ${item.quantity}`).join(", ")
                            : "—"}
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center rounded-md border px-2 py-1 text-[10px] font-bold capitalize ${
                            cancelled ? "border-rose-200 bg-white text-rose-800" : "border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)]"
                          }`}>{order.status}</span>
                        </td>
                        <td className="px-4 py-3 capitalize text-[var(--foreground-muted)]">{order.payment_status.replaceAll("_", " ")}</td>
                        <td className="px-4 py-3 text-[var(--foreground-muted)]">
                          <div>{order.cashier_name || "—"}</div>
                          <div className="mt-0.5 text-[10px]">{order.branch_name || "—"}</div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-end font-bold text-[var(--foreground)]">{formatMoney(order.total_amount)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex flex-col gap-2 border-t border-[var(--border)] px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between">
              <div className="text-[var(--foreground-muted)]">
                {formatCount.format(orders.total)} {t("common.rows")} · {t("posReport.page")} {orders.page} {t("posReport.of")} {Math.max(orders.total_pages, 1)}
                <span className="ms-2 hidden text-[10px] sm:inline">{t("posReport.csvPage")}</span>
              </div>
              <div className="flex items-center gap-2 pos-report-no-print">
                <button
                  type="button"
                  disabled={page <= 1 || loading}
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-3 py-2 font-semibold text-[var(--foreground)] hover:bg-[var(--surface-muted)] disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  {t("posReport.previous")}
                </button>
                <button
                  type="button"
                  disabled={page >= orders.total_pages || loading}
                  onClick={() => setPage((current) => current + 1)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-3 py-2 font-semibold text-[var(--foreground)] hover:bg-[var(--surface-muted)] disabled:opacity-40"
                >
                  {t("posReport.next")}
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </>
        ) : reportFailed ? (
          <div role="status" className="flex items-center justify-center gap-2 p-12 text-sm text-rose-700">
            {t("posReport.error")}
          </div>
        ) : loading ? (
          <div className="flex items-center justify-center gap-2 p-12 text-sm text-[var(--foreground-muted)]">
            <RefreshCw className="h-4 w-4 animate-spin" />
            {t("common.loading")}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center px-5 py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--surface-muted)] text-[var(--accent)]">
              <Search className="h-5 w-5" />
            </div>
            <p className="mt-3 max-w-md text-sm text-[var(--foreground-muted)]">{t("posReport.empty")}</p>
          </div>
        )}
      </ReportPanel>
    </div>
  );
}
