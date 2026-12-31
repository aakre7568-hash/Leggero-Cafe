"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, ChefHat, Database, History, RefreshCw } from "lucide-react";
import { getModuleById } from "@/lib/tables";
import { translateModule, useLanguage } from "@/lib/i18n";
import { getSessionRoleName } from "@/lib/auth";
import { formatMoney } from "@/lib/currency";
import { posApi, type PosOrderHistoryRecord } from "@/lib/posApi";
import { KitchenBoard } from "@/components/KitchenBoard";
import { DataTableManager } from "@/components/DataTableManager";

type OrdersView = "board" | "tables" | "history";

export default function OrdersPage() {
  const mod = getModuleById("orders");
  const { lang, t } = useLanguage();
  const [role, setRole] = useState<string | null>(null);
  const [view, setView] = useState<OrdersView>("board");
  const [history, setHistory] = useState<PosOrderHistoryRecord[]>([]);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyPages, setHistoryPages] = useState(0);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const isCashier = role === "cashier";

  const loadHistory = useCallback(async (page = historyPage) => {
    setLoadingHistory(true);
    setHistoryError(null);
    try {
      const result = await posApi.getOrderHistory(page);
      setHistory(result.orders);
      setHistoryPage(result.page);
      setHistoryPages(result.totalPages);
      setHistoryTotal(result.total);
    } catch (error) {
      setHistoryError(error instanceof Error ? error.message : "Failed to load order history");
    } finally {
      setLoadingHistory(false);
    }
  }, [historyPage]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const currentRole = getSessionRoleName();
      setRole(currentRole);
      if (currentRole === "cashier") {
        setView("history");
        void loadHistory();
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadHistory]);

  const views: Array<{ id: OrdersView; label: string; icon: typeof ChefHat }> = [
    { id: "board", label: t("kitchen.liveBoard"), icon: ChefHat },
    { id: "tables", label: `${t("common.manageTables")} (${mod.tables.length})`, icon: Database },
    { id: "history", label: "Order history", icon: History },
  ];

  if (role === null) {
    return (
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center text-sm text-[var(--foreground-muted)]">
        Loading orders…
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--foreground)]">
            {translateModule(lang, mod.id, "title", mod.title)}
          </h1>
          <p className="mt-1 text-sm text-[var(--foreground-muted)]">
            {isCashier ? "Your completed and current orders" : translateModule(lang, mod.id, "description", mod.description)}
          </p>
        </div>

        <div className="inline-flex w-fit flex-wrap rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1 shadow-sm">
          {views
            .filter(({ id }) => !isCashier || id === "history")
            .map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setView(id);
                  if (id === "history") void loadHistory();
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${
                  view === id
                    ? "bg-[var(--accent)] text-white"
                    : "text-[var(--foreground)] hover:bg-[var(--accent-soft)]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
        </div>
      </div>

      {view === "board" && !isCashier ? <KitchenBoard /> : null}
      {view === "tables" && !isCashier ? <DataTableManager tables={mod.tables} /> : null}
      {view === "history" ? (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-[var(--foreground-muted)]">
              {isCashier ? "Orders recorded under your cashier account." : "All orders, including their items and payments."}
            </p>
            <button
              type="button"
              onClick={() => void loadHistory()}
              disabled={loadingHistory}
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-medium text-[var(--foreground)] hover:bg-[var(--accent-soft)] disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${loadingHistory ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>

          {historyError ? (
            <div role="alert" className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {historyError}
            </div>
          ) : null}

          {loadingHistory && history.length === 0 ? (
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center text-sm text-[var(--foreground-muted)]">
              Loading order history…
            </div>
          ) : null}

          {!loadingHistory && !historyError && history.length === 0 ? (
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center text-sm text-[var(--foreground-muted)]">
              No order history found.
            </div>
          ) : null}

          <div className="grid gap-4">
            {history.map((order) => (
              <article key={order.id} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border)] pb-3">
                  <div>
                    <h2 className="font-semibold text-[var(--foreground)]">{order.order_number}</h2>
                    <p className="mt-1 text-xs text-[var(--foreground-muted)]">
                      {new Date(order.created_at).toLocaleString()} · {order.table_number == null ? order.order_type : `Table ${order.table_number}`}
                    </p>
                  </div>
                  <span className="rounded-full bg-[var(--accent-soft)] px-3 py-1 text-xs font-semibold capitalize text-[var(--accent)]">
                    {order.status.replace(/_/g, " ")}
                  </span>
                </div>

                <div className="divide-y divide-[var(--border)]">
                  {order.items.map((item) => (
                    <div key={item.id} className="flex items-start justify-between gap-4 py-3 text-sm">
                      <div>
                        <p className="font-medium text-[var(--foreground)]">
                          {item.quantity} × {item.product_name}
                        </p>
                        {item.notes ? <p className="mt-0.5 text-xs text-[var(--foreground-muted)]">{item.notes}</p> : null}
                      </div>
                      <span className="shrink-0 text-[var(--foreground)]">{formatMoney(item.total_price)}</span>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3 text-sm">
                  <span className="font-semibold text-[var(--foreground)]">Order total: {formatMoney(order.total_amount)}</span>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--foreground-muted)]">
                    {order.sales.map((sale) => (
                      <span key={sale.id}>
                        {sale.sale_number} · {formatMoney(sale.paid_amount)} · {sale.payment_status}
                      </span>
                    ))}
                  </div>
                </div>
              </article>
            ))}
          </div>
          {historyPages > 1 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-[var(--foreground-muted)]">
              <span>
                Page {historyPage} of {historyPages} · {historyTotal} orders
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={loadingHistory || historyPage <= 1}
                  onClick={() => void loadHistory(historyPage - 1)}
                  className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-[var(--foreground)] disabled:opacity-50"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={loadingHistory || historyPage >= historyPages}
                  onClick={() => void loadHistory(historyPage + 1)}
                  className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-[var(--foreground)] disabled:opacity-50"
                >
                  Next
                </button>
              </div>
            </div>
          ) : historyTotal > 0 ? (
            <p className="text-right text-xs text-[var(--foreground-muted)]">{historyTotal} orders</p>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
