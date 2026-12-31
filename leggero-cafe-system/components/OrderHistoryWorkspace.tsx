"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Check, Clock3, Pencil, Printer, RefreshCw, X } from "lucide-react";
import { formatMoney } from "@/lib/currency";
import { getSessionRoleName } from "@/lib/auth";
import { useLanguage } from "@/lib/i18n";
import { posApi, type PosOrderHistoryRecord } from "@/lib/posApi";
import { ProfessionalLoadingScreen } from "@/components/ProfessionalLoadingScreen";

type Draft = { quantity: string; notes: string };

const ORDER_STATUS_COLORS: Record<string, string> = {
  pending: "border-amber-200 bg-amber-50 text-amber-800",
  confirmed: "border-amber-200 bg-amber-50 text-amber-800",
  preparing: "border-blue-200 bg-blue-50 text-blue-800",
  ready: "border-emerald-200 bg-emerald-50 text-emerald-800",
  served: "border-teal-200 bg-teal-50 text-teal-800",
  completed: "border-[var(--border)] bg-[var(--surface-muted)] text-[var(--foreground-muted)]",
  cancelled: "border-rose-200 bg-rose-50 text-rose-800",
};

function formatStatus(status: string) {
  return status.replace(/_/g, " ");
}

export function OrderHistoryWorkspace() {
  const { t } = useLanguage();
  const [role, setRole] = useState<string | null>(null);
  const [orders, setOrders] = useState<PosOrderHistoryRecord[]>([]);
  const [page, setPage] = useState(1);
  const [pageCount, setPageCount] = useState(0);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>({ quantity: "1", notes: "" });
  const [savingItemId, setSavingItemId] = useState<string | null>(null);

  const isCashier = role === "cashier";

  const loadHistory = useCallback(async (requestedPage = 1) => {
    setLoading(true);
    setError(null);
    try {
      const result = await posApi.getOrderHistory(requestedPage);
      setOrders(result.orders);
      setPage(result.page);
      setPageCount(result.totalPages);
      setTotal(result.total);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load order history");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setRole(getSessionRoleName());
      void loadHistory(1);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadHistory]);

  function startEditing(order: PosOrderHistoryRecord, item: PosOrderHistoryRecord["items"][number]) {
    if (!order.can_edit || item.status === "served" || item.status === "cancelled") return;
    setEditingItemId(item.id);
    setDraft({ quantity: String(item.quantity), notes: item.notes || "" });
    setError(null);
  }

  function printBillAgain(order: PosOrderHistoryRecord) {
    const printWindow = window.open("about:blank", "_blank");
    if (!printWindow) {
      setError("Allow pop-ups to print the bill again.");
      return;
    }
    printWindow.opener = null;
    const escapeHtml = (value: unknown) =>
      String(value ?? "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;");
    const saleNumber = order.sales[0]?.sale_number || "";
    const paidAmount = order.sales.reduce(
      (sum, sale) => sum + (Number(sale.paid_amount) || 0),
      0
    );
    const items = order.items
      .filter((item) => item.status !== "cancelled")
      .map(
        (item) =>
          `<tr><td>${item.quantity} × ${escapeHtml(item.product_name)}</td><td>${escapeHtml(formatMoney(item.total_price))}</td></tr>`
      )
      .join("");
    printWindow.document.write(`<!doctype html><html><head><title>Bill ${escapeHtml(order.order_number)}</title><style>
      body{font-family:Arial,sans-serif;margin:0;padding:20px;color:#1a120d}.bill{max-width:420px;margin:auto}
      h1{font-size:22px;margin:0 0 5px}.muted{color:#64564d;font-size:12px}
      .meta{border-top:1px dashed #d4c3b3;border-bottom:1px dashed #d4c3b3;padding:10px 0;margin:14px 0}
      table{width:100%;border-collapse:collapse}td{padding:8px 0;border-bottom:1px solid #eee5dc}
      td:last-child{text-align:right;white-space:nowrap}.total{font-size:18px;font-weight:bold;margin-top:14px;
      display:flex;justify-content:space-between;border-top:2px solid #1a120d;padding-top:10px}
      .footer{text-align:center;margin-top:18px;color:#64564d;font-size:12px}
      @media print{@page{size:80mm auto;margin:3mm}body{padding:0}.bill{max-width:none}}
    </style></head><body><div class="bill"><h1>Leggero Cafe</h1>
      <div class="muted">Reprinted bill · ${escapeHtml(new Date().toLocaleString())}</div>
      <div class="meta"><div><b>Order:</b> ${escapeHtml(order.order_number)}</div>
      ${saleNumber ? `<div><b>Sale:</b> ${escapeHtml(saleNumber)}</div>` : ""}
      <div><b>Status:</b> ${escapeHtml(formatStatus(order.status))}</div></div>
      <table>${items}</table><div class="total"><span>Total</span><span>${escapeHtml(formatMoney(order.total_amount))}</span></div>
      <div class="muted" style="margin-top:8px">Paid: ${escapeHtml(formatMoney(paidAmount))}</div>
      <div class="footer">Thank you for choosing Leggero Cafe.</div></div>
      <script>window.onload=()=>{window.print();window.onafterprint=()=>window.close();};<\/script></body></html>`);
    printWindow.document.close();
  }

  async function saveItem(orderId: string, itemId: string) {
    const quantity = Number(draft.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) {
      setError("Quantity must be between 1 and 100.");
      return;
    }
    setSavingItemId(itemId);
    setError(null);
    try {
      await posApi.updateHistoryItem(orderId, itemId, {
        quantity,
        notes: draft.notes,
      });
      setEditingItemId(null);
      await loadHistory(page);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not update order item");
    } finally {
      setSavingItemId(null);
    }
  }

  if (role === null) {
    return (
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center text-sm text-[var(--foreground-muted)]">
        {t("common.loading")}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[var(--foreground)]">{t("pos.orderHistory")}</h1>
          <p className="mt-1 text-sm text-[var(--foreground-muted)]">
            {isCashier ? t("history.myOrders") : t("history.allOrders")}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadHistory(page)}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-semibold text-[var(--foreground)] hover:bg-[var(--accent-soft)] disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          {t("common.refresh")}
        </button>
      </header>

      {error && (
        <div role="alert" className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading && orders.length === 0 && (
        <ProfessionalLoadingScreen message="Loading order history" />
      )}

      {!loading && orders.length === 0 && !error && (
        <div className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)] p-10 text-center text-sm text-[var(--foreground-muted)]">
          {t("history.noOrders")}
        </div>
      )}

      <div className="space-y-4">
        {orders.map((order) => {
          const orderStatusClass =
            ORDER_STATUS_COLORS[order.status] ||
            "border-[var(--border)] bg-[var(--surface-muted)] text-[var(--foreground-muted)]";
          const paidAmount = order.sales.reduce(
            (sum, sale) => sum + (Number(sale.paid_amount) || 0),
            0
          );
          return (
            <article key={order.id} className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface-muted)] p-4">
                <div>
                  <h2 className="font-bold text-[var(--foreground)]">{order.order_number}</h2>
                  <p className="mt-1 text-xs text-[var(--foreground-muted)]">
                    {new Date(order.created_at).toLocaleString()} ·{" "}
                    {order.table_number == null ? formatStatus(order.order_type) : `${t("pos.table")} ${order.table_number}`}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => printBillAgain(order)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-bold text-[var(--foreground)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Print bill again
                  </button>
                  <span className={`rounded-full border px-3 py-1 text-xs font-bold capitalize ${orderStatusClass}`}>
                    {formatStatus(order.status)}
                  </span>
                </div>
              </div>

              <div className="grid gap-5 p-4 lg:grid-cols-[1.4fr_1fr]">
                <section>
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="text-sm font-bold text-[var(--foreground)]">{t("history.items")}</h3>
                    {order.can_edit && (
                      <span className="text-[11px] font-medium text-emerald-700">
                        {t("history.editable")}
                      </span>
                    )}
                  </div>
                  <div className="divide-y divide-[var(--border)]">
                    {order.items.map((item) => {
                      const editing = editingItemId === item.id;
                      const itemStatusClass =
                        ORDER_STATUS_COLORS[item.status] ||
                        "border-[var(--border)] bg-[var(--surface-muted)] text-[var(--foreground-muted)]";
                      return (
                        <div key={item.id} className="py-3">
                          {editing ? (
                            <div className="grid gap-2 sm:grid-cols-[100px_1fr_auto]">
                              <label className="text-xs text-[var(--foreground-muted)]">
                                {t("history.quantity")}
                                <input
                                  type="number"
                                  min={1}
                                  max={100}
                                  value={draft.quantity}
                                  onChange={(event) => setDraft((current) => ({ ...current, quantity: event.target.value }))}
                                  className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-2 text-sm text-[var(--foreground)]"
                                />
                              </label>
                              <label className="text-xs text-[var(--foreground-muted)]">
                                {t("history.notes")}
                                <input
                                  type="text"
                                  maxLength={1000}
                                  value={draft.notes}
                                  onChange={(event) => setDraft((current) => ({ ...current, notes: event.target.value }))}
                                  className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-2 text-sm text-[var(--foreground)]"
                                />
                              </label>
                              <div className="flex items-end gap-1">
                                <button
                                  type="button"
                                  onClick={() => void saveItem(order.id, item.id)}
                                  disabled={savingItemId === item.id}
                                  className="rounded-lg bg-[var(--accent)] p-2 text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
                                  aria-label={t("common.save")}
                                >
                                  <Check className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingItemId(null)}
                                  className="rounded-lg border border-[var(--border)] p-2 text-[var(--foreground-muted)] hover:bg-[var(--surface-muted)]"
                                  aria-label={t("common.cancel")}
                                >
                                  <X className="h-4 w-4" />
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <p className="font-medium text-[var(--foreground)]">
                                  {item.quantity} × {item.product_name}
                                </p>
                                {item.notes && (
                                  <p className="mt-1 text-xs text-[var(--foreground-muted)]">{item.notes}</p>
                                )}
                                <span className={`mt-1.5 inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${itemStatusClass}`}>
                                  {formatStatus(item.status)}
                                </span>
                              </div>
                              <div className="flex shrink-0 items-center gap-2">
                                <span className="text-sm font-semibold text-[var(--foreground)]">
                                  {formatMoney(item.total_price)}
                                </span>
                                {order.can_edit && item.status !== "served" && item.status !== "cancelled" && (
                                  <button
                                    type="button"
                                    onClick={() => startEditing(order, item)}
                                    className="rounded-lg border border-[var(--border)] p-1.5 text-[var(--foreground-muted)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
                                    aria-label={`${t("history.edit")} ${item.product_name}`}
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  <div className="mt-3 flex flex-wrap justify-between gap-2 border-t border-[var(--border)] pt-3 text-sm">
                    <span className="font-bold text-[var(--foreground)]">
                      {t("history.total")}: {formatMoney(order.total_amount)}
                    </span>
                    <span className="text-[var(--foreground-muted)]">
                      {t("pos.paidAmount")}: {formatMoney(paidAmount)}
                    </span>
                  </div>
                </section>

                <section>
                  <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-[var(--foreground)]">
                    <Clock3 className="h-4 w-4 text-[var(--accent)]" />
                    {t("history.timeline")}
                  </h3>
                  {order.status_history.length > 0 ? (
                    <ol className="space-y-3">
                      {order.status_history.map((event) => (
                        <li key={event.id} className="relative flex gap-2.5">
                          <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--accent)] ring-4 ring-[var(--accent-soft)]" />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[var(--foreground)]">
                              {event.previous_status
                                ? `${formatStatus(event.previous_status)} → ${formatStatus(event.new_status)}`
                                : formatStatus(event.new_status)}
                            </p>
                            {event.notes && (
                              <p className="mt-0.5 text-[11px] text-[var(--foreground-muted)]">{event.notes}</p>
                            )}
                            <time className="mt-0.5 block text-[10px] text-[var(--foreground-muted)]">
                              {new Date(event.created_at).toLocaleString()}
                            </time>
                          </div>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <div className="rounded-xl border border-dashed border-[var(--border)] p-3 text-xs text-[var(--foreground-muted)]">
                      {t("history.noSteps")} · {formatStatus(order.status)}
                    </div>
                  )}
                  {order.sales.length > 0 && (
                    <div className="mt-4 border-t border-[var(--border)] pt-3">
                      <h4 className="mb-2 text-xs font-bold text-[var(--foreground)]">{t("history.payments")}</h4>
                      {order.sales.map((sale) => (
                        <div key={sale.id} className="flex justify-between gap-2 text-xs text-[var(--foreground-muted)]">
                          <span>{sale.sale_number} · {sale.payment_status}</span>
                          <span>{formatMoney(sale.paid_amount)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </article>
          );
        })}
      </div>

      {pageCount > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-[var(--foreground-muted)]">
          <span>{t("history.page")} {page} / {pageCount} · {total}</span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void loadHistory(page - 1)}
              disabled={loading || page <= 1}
              className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-[var(--foreground)] disabled:opacity-50"
            >
              {t("history.previous")}
            </button>
            <button
              type="button"
              onClick={() => void loadHistory(page + 1)}
              disabled={loading || page >= pageCount}
              className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-[var(--foreground)] disabled:opacity-50"
            >
              {t("history.next")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
