"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Users,
  CupSoda,
  CreditCard,
  Armchair,
  ClipboardList,
  Package,
  Heart,
  Wallet,
  Store,
  Settings,
  Coffee,
  Wifi,
  WifiOff,
  BookOpen,
} from "lucide-react";
import { MODULES, TOTAL_TABLES } from "@/lib/tables";
import { api, type HealthResponse } from "@/lib/api";
import { formatMoney } from "@/lib/currency";
import { translateModule, translateTableLabel, useLanguage } from "@/lib/i18n";
import { posApi } from "@/lib/posApi";
import { ProfessionalLoadingScreen } from "@/components/ProfessionalLoadingScreen";

type Row = Record<string, unknown>;

const MODULE_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  users: Users,
  products: CupSoda,
  pos: CreditCard,
  tables: Armchair,
  orders: ClipboardList,
  inventory: Package,
  customers: Heart,
  accounting: Wallet,
  branches: Store,
  system: Settings,
};

const KPI_TABLES = [
  { key: "products", label: "Products", href: "/products", icon: CupSoda },
  { key: "orders", label: "Orders", href: "/orders", icon: ClipboardList },
  { key: "sales", label: "Sales", href: "/pos", icon: CreditCard },
  { key: "customers", label: "Customers", href: "/customers", icon: Heart },
  { key: "employees", label: "Employees", href: "/users", icon: Users },
  { key: "branches", label: "Branches", href: "/branches", icon: Store },
  { key: "roles", label: "Roles", href: "/users", icon: Settings },
  { key: "ingredients", label: "Ingredients", href: "/inventory", icon: Package },
];

export default function DashboardPage() {
  const { lang, t, dir } = useLanguage();
  const [counts, setCounts] = useState<Record<string, number | null>>({});
  const [recentSales, setRecentSales] = useState<Row[]>([]);
  const [recentOrders, setRecentOrders] = useState<Row[]>([]);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshTick] = useState(0);
  const [tablePayments, setTablePayments] = useState<Array<{
    id: string;
    number: string;
    tableStatus: string;
    paymentStatus: string;
    outstanding: number;
    orders: string;
  }>>([]);

  useEffect(() => {
    let active = true;
    (async () => {
      const [healthRes, salesRes, ordersRes, tablesRes, reportRes, ...kpiResults] = await Promise.all([
        api.health().catch(() => null),
        api.list("sales", { limit: 500, orderBy: "created_at", order: "desc" }).catch(() => ({ data: [] })),
        api.list("orders", { limit: 500, orderBy: "created_at", order: "desc" }).catch(() => ({ data: [] })),
        api.list("dining_tables", { limit: 200, orderBy: "table_number", order: "asc" }).catch(() => ({ data: [] })),
        posApi.getReport({ page: 1, pageSize: 1 }).catch(() => null),
        ...KPI_TABLES.map((item) =>
          api.list(item.key, { limit: 1 }).then(
            (r) => r.meta?.total ?? r.data?.length ?? 0,
            () => null
          )
        ),
      ]);
      if (!active) return;

      setHealth(healthRes);
      const sales = salesRes.data || [];
      const orders = ordersRes.data || [];
      const tables = tablesRes.data || [];
      const ordersById = new Map(orders.map((order) => [String(order.id ?? ""), order]));
      const revenueSales = sales.filter((sale) => {
        if (String(sale.status ?? "").toLowerCase() === "voided") return false;
        const linkedOrder = ordersById.get(String(sale.order_id ?? ""));
        return String(linkedOrder?.status ?? "").toLowerCase() !== "cancelled";
      });
      setRecentSales(revenueSales.slice(0, 5));
      setRecentOrders(
        orders.filter((order) => String(order.status ?? "").toLowerCase() !== "cancelled").slice(0, 5)
      );

      const salesByOrder = new Map<string, Row[]>();
      for (const sale of revenueSales) {
        const orderId = String(sale.order_id ?? "");
        if (!orderId) continue;
        if (!salesByOrder.has(orderId)) salesByOrder.set(orderId, []);
        salesByOrder.get(orderId)?.push(sale);
      }
      const unpaidByTable = new Map<string, { outstanding: number; statuses: Set<string>; orders: string[] }>();
      for (const order of orders) {
        if (["cancelled", "voided"].includes(String(order.status ?? "").toLowerCase())) continue;
        const tableId = String(order.table_id ?? "");
        if (!tableId) continue;
        const orderId = String(order.id ?? "").trim();
        const orderNumber = String(order.order_number ?? "").trim();
        if (!orderId && !orderNumber) continue;
        const orderSales = salesByOrder.get(orderId) ?? [];
        let outstanding = 0;
        let paymentStatus = "unpaid";

        if (orderSales.length === 0) {
          outstanding = Number(order.total_amount) || 0;
        } else {
          let hasPartial = false;
          let hasUnpaid = false;
          for (const sale of orderSales) {
            const saleStatus = String(sale.payment_status ?? "").toLowerCase();
            if (String(sale.status ?? "").toLowerCase() === "voided") continue;
            if (saleStatus === "paid") continue;
            if (saleStatus === "partial") hasPartial = true;
            if (saleStatus === "unpaid") hasUnpaid = true;
            const total = Number(sale.total_amount) || 0;
            const paid = Number(sale.paid_amount) || 0;
            outstanding += saleStatus === "partial" ? Math.max(0, total - paid) : saleStatus === "unpaid" ? total : 0;
          }
          paymentStatus = hasUnpaid ? "unpaid" : hasPartial ? "partial" : "paid";
        }

        if (paymentStatus === "paid" || outstanding <= 0) continue;
        const current = unpaidByTable.get(tableId) ?? { outstanding: 0, statuses: new Set<string>(), orders: [] };
        current.outstanding += outstanding;
        current.statuses.add(paymentStatus);
        current.orders.push(orderNumber || orderId);
        unpaidByTable.set(tableId, current);
      }
      setTablePayments(
        tables.filter((table) => unpaidByTable.has(String(table.id))).map((table) => {
          const id = String(table.id);
          const unpaid = unpaidByTable.get(id);
          const statuses = unpaid?.statuses ?? new Set<string>();
          return {
            id,
            number: String(table.table_number ?? "—"),
            tableStatus: String(table.status ?? "available").toLowerCase(),
            paymentStatus: statuses.has("unpaid")
              ? "Unpaid"
              : statuses.has("partial")
                ? "Partial"
                : "Paid",
            outstanding: unpaid?.outstanding ?? 0,
            orders: unpaid?.orders.join(", ") ?? "—",
          };
        })
      );

      const nextCounts: Record<string, number | null> = {};
      KPI_TABLES.forEach((item, idx) => {
        nextCounts[item.key] = kpiResults[idx];
      });
      nextCounts.sales = reportRes?.summary.sales_count ?? null;
      setCounts(nextCounts);
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [refreshTick]);

  return (
    <div className="mx-auto max-w-7xl space-y-7">
      {loading && <ProfessionalLoadingScreen message="Loading dashboard data" />}
      {/* Theme-Aware Modern Hero Banner */}
      <section className="relative overflow-hidden rounded-3xl border border-white/10 bg-[var(--sidebar-bg)] p-6 text-white shadow-xl sm:p-8">
        <div className="pointer-events-none absolute -end-20 -top-20 h-72 w-72 rounded-full bg-[var(--accent)]/35 blur-3xl" />
        <div className="pointer-events-none absolute -start-16 bottom-0 h-56 w-56 rounded-full bg-amber-400/15 blur-3xl" />
        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-[#f3ede3] backdrop-blur-sm">
              {health?.status === "ok" ? (
                <>
                  <Wifi className="h-3.5 w-3.5 text-emerald-300" />
                  {t("dash.liveBadge")}
                </>
              ) : loading ? (
                <>
                  <Coffee className="h-3.5 w-3.5 text-amber-200" />
                  {t("dash.connectingBadge")}
                </>
              ) : (
                <>
                  <WifiOff className="h-3.5 w-3.5 text-amber-300" />
                  {t("dash.offlineBadge")}
                </>
              )}
            </div>
            <h1 className="mt-4 text-2xl font-extrabold tracking-tight sm:text-3xl">
              {t("dash.welcome")}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#e6d9cc]">
              {t("dash.subtitle")} ({TOTAL_TABLES} {t("dash.tablesCount")})
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/menu"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3.5 py-2.5 text-sm font-medium text-white backdrop-blur-sm hover:bg-white/20"
            >
              <BookOpen className="h-4 w-4" />
              {t("nav.digitalMenu")}
            </Link>
          </div>
        </div>
      </section>

      <section
        dir={dir}
        aria-label="Thank you for choosing Leggero Cafe"
        className="dashboard-marquee relative overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--sidebar-bg)] py-3 text-[var(--sidebar-fg)] shadow-sm"
      >
        <div className="pointer-events-none absolute inset-y-0 start-0 z-10 w-12 bg-gradient-to-r from-[var(--sidebar-bg)] to-transparent" />
        <div className="pointer-events-none absolute inset-y-0 end-0 z-10 w-12 bg-gradient-to-l from-[var(--sidebar-bg)] to-transparent" />
        <div aria-hidden="true" className="dashboard-marquee-track flex w-max items-center">
          {[0, 1].map((copy) => (
            <div key={copy} className="dashboard-marquee-group flex shrink-0 items-center">
              <span className="inline-flex items-center gap-3 px-5 text-xs font-bold uppercase tracking-[0.18em] text-[var(--accent-soft)]">
                <Coffee className="h-4 w-4 text-[var(--accent-soft)]" />
                Thank you for choosing Leggero Cafe
              </span>
              <span className="text-[var(--accent-soft)]/60">✦</span>
              <span className="px-5 text-xs font-semibold tracking-[0.08em] text-[var(--sidebar-muted)]">
                Crafted daily for unhurried coffee moments
              </span>
              <span className="text-[var(--accent-soft)]/60">✦</span>
              <span className="px-5 text-xs font-bold uppercase tracking-[0.18em] text-[var(--accent-soft)]">
                Welcome back
              </span>
              <span className="text-[var(--accent-soft)]/60">✦</span>
            </div>
          ))}
        </div>
      </section>

      {/* KPI cards */}
      <section className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {KPI_TABLES.map((item) => {
          const Icon = item.icon;
          const count = counts[item.key];
          return (
            <Link
              key={item.key}
              href={item.href}
              className="group rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm transition-all hover:-translate-y-0.5 hover:border-[var(--accent)]/60 hover:shadow-md"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-[var(--sidebar-muted)]">
                  {translateTableLabel(lang, item.key, item.label)}
                </span>
                <div className="rounded-xl bg-[var(--accent-soft)] p-2 text-[var(--accent)] transition-colors group-hover:bg-[var(--accent)] group-hover:text-white">
                  <Icon className="h-4 w-4" />
                </div>
              </div>
              <div className="mt-3 flex items-baseline justify-between">
                <span className="text-3xl font-bold tracking-tight text-[var(--foreground)]">
                  {loading && count === undefined ? "…" : count ?? "—"}
                </span>
                <ArrowRight className="h-3.5 w-3.5 text-[#c5b5a5] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--accent)]" />
              </div>
            </Link>
          );
        })}
      </section>

      {/* Table and payment status */}
      {tablePayments.length > 0 && (
        <section className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
          <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-4">
            <div aria-hidden="true" />
            <div className="text-end">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--sidebar-muted)]">Unpaid total</div>
              <div className="text-lg font-black text-[var(--accent)]">
                {formatMoney(tablePayments.reduce((sum, table) => sum + table.outstanding, 0))}
              </div>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[var(--surface-muted)] text-[11px] uppercase tracking-wide text-[var(--sidebar-muted)]">
                <tr>
                  <th className="px-5 py-3 text-start font-bold">Order ID</th>
                  <th className="px-5 py-3 text-start font-bold">Table</th>
                  <th className="px-5 py-3 text-start font-bold">Table status</th>
                  <th className="px-5 py-3 text-start font-bold">Payment</th>
                  <th className="px-5 py-3 text-end font-bold">Outstanding</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {tablePayments.map((table) => (
                  <tr key={table.id} className="hover:bg-[var(--surface-muted)]/50">
                    <td className="px-5 py-3 font-mono text-xs font-bold text-[var(--foreground)]">{table.orders}</td>
                    <td className="px-5 py-3 font-black text-[var(--foreground)]">Table {table.number}</td>
                    <td className="px-5 py-3">
                      <span className="rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-1 text-xs font-bold capitalize text-[var(--foreground)]">
                        {table.tableStatus}
                      </span>
                    </td>
                    <td className="px-5 py-3">
                      <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                        table.paymentStatus === "Paid"
                          ? "bg-emerald-50 text-emerald-700"
                          : table.paymentStatus === "Partial"
                            ? "bg-amber-50 text-amber-800"
                            : "bg-rose-50 text-rose-700"
                      }`}>
                        {table.paymentStatus}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-end font-black text-[var(--accent)]">
                      {formatMoney(table.outstanding)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Live Recent Activity Panels */}
      <section className="grid gap-5 lg:grid-cols-2">
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-[var(--foreground)]">{t("dash.recentSales")}</h2>
              <p className="text-xs text-[#7c6a5c]">{t("dash.recentSalesDesc")}</p>
            </div>
            <Link
              href="/pos"
              className="rounded-xl bg-[var(--accent-soft)] px-3 py-1.5 text-xs font-bold text-[var(--accent)] hover:opacity-85"
            >
              {t("dash.openPos")}
            </Link>
          </div>
          {recentSales.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--background)]/70 py-10 text-center text-xs text-[#7c6a5c]">
              {t("dash.noSales")}
            </div>
          ) : (
            <div className="divide-y divide-[#f0e9df]">
              {recentSales.map((sale) => (
                <div
                  key={String(sale.id)}
                  className="flex items-center justify-between py-3 text-sm"
                >
                  <div>
                    <div className="font-mono font-bold text-[var(--foreground)]">
                      {String(sale.sale_number)}
                    </div>
                    <div className="text-xs capitalize text-[#7c6a5c]">
                      {String(sale.sale_type ?? "dine_in").replace(/_/g, " ")} &middot;{" "}
                      {String(sale.payment_status ?? "paid")}
                    </div>
                  </div>
                  <div className="text-base font-extrabold text-[var(--accent)]">
                    {formatMoney(sale.total_amount)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-[var(--foreground)]">{t("dash.recentOrders")}</h2>
              <p className="text-xs text-[#7c6a5c]">{t("dash.recentOrdersDesc")}</p>
            </div>
            <Link
              href="/orders"
              className="rounded-xl bg-[var(--accent-soft)] px-3 py-1.5 text-xs font-bold text-[var(--accent)] hover:opacity-85"
            >
              {t("dash.kitchenBoard")} →
            </Link>
          </div>
          {recentOrders.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--background)]/70 py-10 text-center text-xs text-[#7c6a5c]">
              {t("dash.noOrders")}
            </div>
          ) : (
            <div className="divide-y divide-[#f0e9df]">
              {recentOrders.map((order) => (
                <div
                  key={String(order.id)}
                  className="flex items-center justify-between py-3 text-sm"
                >
                  <div>
                    <div className="font-mono font-bold text-[var(--foreground)]">
                      {String(order.order_number)}
                    </div>
                    <div className="text-xs capitalize text-[#7c6a5c]">
                      {String(order.order_type ?? "dine_in").replace(/_/g, " ")}
                    </div>
                  </div>
                  <span className="rounded-full border border-[var(--border)] bg-[var(--background)] px-2.5 py-0.5 text-xs font-semibold capitalize text-[#4a372a]">
                    {String(order.status ?? "pending").replace(/_/g, " ")}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Module directory */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-[var(--foreground)]">{t("dash.allModules")}</h2>
            <p className="text-xs text-[#7c6a5c]">{t("dash.allModulesDesc")}</p>
          </div>
          <span className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1 text-xs font-bold text-[var(--accent)] shadow-sm">
            {MODULES.length} · {TOTAL_TABLES} {t("dash.tablesCount")}
          </span>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {MODULES.map((mod) => {
            const Icon = MODULE_ICONS[mod.id] || Settings;
            return (
              <Link
                key={mod.id}
                href={mod.href}
                className="group flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm transition-all hover:-translate-y-0.5 hover:border-[var(--accent)]/60 hover:shadow-lg"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] transition-colors group-hover:bg-[var(--accent)] group-hover:text-white">
                      <Icon className="h-5 w-5" />
                    </div>
                    <span className="rounded-full border border-[var(--border)] bg-[var(--background)] px-2.5 py-1 text-xs font-semibold text-[var(--accent)]">
                      {mod.tables.length} {t("dash.tablesCount")}
                    </span>
                  </div>
                  <h3 className="mt-4 text-base font-bold text-[var(--foreground)]">
                    {translateModule(lang, mod.id, "title", mod.title)}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#7c6a5c]">
                    {translateModule(lang, mod.id, "description", mod.description)}
                  </p>
                </div>

                <div className="mt-4 flex items-center gap-1.5 text-xs font-bold text-[var(--accent)]">
                  <span>{t("dash.openModule")}</span>
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </div>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
