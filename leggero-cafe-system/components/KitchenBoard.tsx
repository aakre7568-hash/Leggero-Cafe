"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  RefreshCw,
  ArrowRight,
  Clock,
  AlertCircle,
  Search,
  Armchair,
  CheckCircle2,
  ChefHat,
  Flame,
  BellRing,
  StickyNote,
  Radio,
} from "lucide-react";
import { api } from "@/lib/api";
import { posApi } from "@/lib/posApi";
import { formatMoney } from "@/lib/currency";
import { useLanguage } from "@/lib/i18n";
import { pushNotification } from "@/lib/notifications";
import { ProfessionalLoadingScreen } from "@/components/ProfessionalLoadingScreen";

type Row = Record<string, unknown>;

const COLUMNS: Array<{
  id: string;
  key: string;
  statuses: string[];
  nextStatus?: string;
  nextKey?: string;
  accent: string;
  badgeCls: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: "pending",
    key: "kitchen.pending",
    statuses: ["pending", "confirmed"],
    nextStatus: "preparing",
    nextKey: "kitchen.startPreparing",
    accent: "border-t-amber-400",
    badgeCls: "bg-amber-100 text-amber-800 border-amber-200",
    icon: BellRing,
  },
  {
    id: "preparing",
    key: "kitchen.preparing",
    statuses: ["preparing"],
    nextStatus: "ready",
    nextKey: "kitchen.markReady",
    accent: "border-t-blue-500",
    badgeCls: "bg-blue-100 text-blue-800 border-blue-200",
    icon: Flame,
  },
  {
    id: "ready",
    key: "kitchen.ready",
    statuses: ["ready"],
    nextStatus: "served",
    nextKey: "kitchen.markServed",
    accent: "border-t-emerald-500",
    badgeCls: "bg-emerald-100 text-emerald-800 border-emerald-200",
    icon: CheckCircle2,
  },
  {
    id: "done",
    key: "kitchen.done",
    statuses: ["served", "completed"],
    accent: "border-t-[var(--accent)]",
    badgeCls: "bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--border)]",
    icon: ChefHat,
  },
];

function elapsedInfo(createdAt: unknown, nowMs: number) {
  if (!createdAt || !nowMs) return { label: "—", cls: "text-[#8e7d70]" };
  const ms = nowMs - new Date(String(createdAt)).getTime();
  const mins = Math.max(0, Math.floor(ms / 60000));
  if (mins >= 15) return { label: `${mins}m`, cls: "text-rose-700 font-bold" };
  if (mins >= 8) return { label: `${mins}m`, cls: "text-amber-700 font-semibold" };
  if (mins === 0) return { label: "<1m", cls: "text-emerald-700 font-medium" };
  return { label: `${mins}m`, cls: "text-[#6c5848]" };
}

function itemDotClass(status: string) {
  if (status === "cancelled") return "bg-rose-400";
  if (status === "ready") return "bg-emerald-500";
  if (status === "served") return "bg-[#8e7d70]";
  if (status === "preparing") return "bg-blue-500";
  return "bg-amber-400";
}

export function KitchenBoard() {
  const { t } = useLanguage();
  const [orders, setOrders] = useState<Row[]>([]);
  const [orderItems, setOrderItems] = useState<Row[]>([]);
  const [tables, setTables] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [hideDone, setHideDone] = useState(false);
  const [nowMs, setNowMs] = useState<number>(0);
  const seenOrderIdsRef = useRef<Set<string> | null>(null);

  const loadBoard = useCallback(async (isInitial = false) => {
    if (isInitial) setLoading(true);
    try {
      const [ordRes, itemRes, tblRes] = await Promise.all([
        api.list("orders", { limit: 120, orderBy: "created_at", order: "desc" }),
        api.list("order_items", { limit: 400 }).catch(() => ({ data: [] })),
        api.list("dining_tables", { limit: 100 }).catch(() => ({ data: [] })),
      ]);
      const nextOrders = ordRes.data || [];
      setOrders(nextOrders);
      setOrderItems(itemRes.data || []);
      setTables(tblRes.data || []);
      setNowMs(Date.now());
      setError(null);

      // Alert kitchen with Arabic & Kurdish voice when a brand-new order arrives
      const nextIds = new Set(nextOrders.map((o) => String(o.id)));
      if (seenOrderIdsRef.current) {
        const tableMap = new Map(
          (tblRes.data || []).map((tb) => [String(tb.id), String(tb.table_number ?? "")])
        );
        for (const ord of nextOrders) {
          const oid = String(ord.id);
          const st = String(ord.status ?? "").toLowerCase();
          if (!seenOrderIdsRef.current.has(oid) && (st === "pending" || st === "preparing")) {
            const tNum = tableMap.get(String(ord.table_id ?? ""));
            pushNotification(
              tNum ? `New Kitchen Order · Table ${tNum}` : "New Kitchen Order",
              String(ord.order_number ?? ""),
              "kitchen",
              {
                ar: tNum ? `طلب جديد في المطبخ لطاولة ${tNum}` : "طلب جديد في المطبخ",
                ku: tNum ? `داواکاری نوێ لە چێشتخانە بۆ مێزی ${tNum}` : "داواکاری نوێ لە چێشتخانە",
                en: tNum ? `New kitchen order for table ${tNum}` : "New kitchen order",
              }
            );
            break;
          }
        }
      }
      seenOrderIdsRef.current = nextIds;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load orders");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t0 = window.setTimeout(() => void loadBoard(true), 0);
    return () => window.clearTimeout(t0);
  }, [loadBoard]);

  // Live auto-refresh every 10s + minute timer tick
  useEffect(() => {
    if (!autoRefresh) return;
    const interval = window.setInterval(() => {
      void loadBoard(false);
    }, 10000);
    return () => window.clearInterval(interval);
  }, [autoRefresh, loadBoard]);

  useEffect(() => {
    const tick = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(tick);
  }, []);

  const tableMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const tb of tables) {
      map[String(tb.id)] = String(tb.table_number ?? "");
    }
    return map;
  }, [tables]);

  const itemsByOrder = useMemo(() => {
    const map: Record<string, Row[]> = {};
    for (const item of orderItems) {
      const oid = String(item.order_id ?? "");
      if (!oid) continue;
      if (!map[oid]) map[oid] = [];
      map[oid].push(item);
    }
    return map;
  }, [orderItems]);

  const filteredOrders = useMemo(() => {
    const thirtyMinutesMs = 30 * 60 * 1000;
    const retainedOrders = orders.filter((order) => {
      const status = String(order.status ?? "").toLowerCase();
      if (status !== "served" || nowMs === 0) return true;
      const servedAt = new Date(
        String(order.updated_at || order.created_at || "")
      ).getTime();
      return !Number.isFinite(servedAt) || nowMs - servedAt <= thirtyMinutesMs;
    });
    const q = search.trim().toLowerCase();
    if (!q) return retainedOrders;
    return retainedOrders.filter((o) => {
      const ordNum = String(o.order_number ?? "").toLowerCase();
      const tblNum = tableMap[String(o.table_id ?? "")]?.toLowerCase() ?? "";
      const notes = String(o.notes ?? "").toLowerCase();
      const items = itemsByOrder[String(o.id)] || [];
      const itemMatch = items.some((i) =>
        String(i.product_name ?? "").toLowerCase().includes(q)
      );
      return ordNum.includes(q) || tblNum.includes(q) || notes.includes(q) || itemMatch;
    });
  }, [orders, search, tableMap, itemsByOrder, nowMs]);

  async function advanceOrder(order: Row, nextStatus: string) {
    const id = String(order.id);
    const tblNum = tableMap[String(order.table_id ?? "")];
    setUpdatingId(id);
    try {
      await posApi.updateOrderStatus(id, nextStatus);
      setOrders((prev) =>
        prev.map((o) => (String(o.id) === id ? { ...o, status: nextStatus } : o))
      );

      if (nextStatus === "ready") {
        pushNotification(
          tblNum ? `Order Ready · Table ${tblNum}` : "Order Ready",
          String(order.order_number ?? ""),
          "kitchen",
          {
            ar: tblNum ? `الطلب جاهز لطاولة ${tblNum}` : "الطلب جاهز للتقديم",
            ku: tblNum ? `داواکاری ئامادەیە بۆ مێزی ${tblNum}` : "داواکاری ئامادەیە بۆ پێشکەشکردن",
            en: tblNum ? `Order ready for table ${tblNum}` : "Order is ready",
          },
          ["cashier", "waiter"]
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update order status");
    } finally {
      setUpdatingId(null);
    }
  }

  async function toggleItemReady(item: Row) {
    const itemId = String(item.id);
    const current = String(item.status ?? "pending").toLowerCase();
    if (current === "cancelled") return;
    const next =
      current === "pending"
        ? "preparing"
        : current === "preparing"
        ? "ready"
        : current === "ready"
        ? "served"
        : "preparing";
    try {
      await api.update("order_items", "id", item, { status: next });
      setOrderItems((prev) =>
        prev.map((i) => (String(i.id) === itemId ? { ...i, status: next } : i))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update item status");
    }
  }

  const visibleColumns = hideDone ? COLUMNS.filter((c) => c.id !== "done") : COLUMNS;

  if (loading && orders.length === 0) {
    return <ProfessionalLoadingScreen message="Loading kitchen orders" />;
  }

  return (
    <div className="space-y-5">
      {/* Live KPI Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {COLUMNS.map((col) => {
          const Icon = col.icon;
          const count = filteredOrders.filter((o) =>
            col.statuses.includes(String(o.status ?? "").toLowerCase())
          ).length;
          return (
            <div
              key={col.id}
              className="flex items-center justify-between rounded-2xl border border-[var(--border)] bg-white px-4 py-3.5 shadow-sm"
            >
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#7c6a5c]">
                  {t(col.key)}
                </div>
                <div className="mt-0.5 text-2xl font-bold text-[var(--foreground)]">
                  {count}
                </div>
              </div>
              <div className={`rounded-xl border p-2.5 ${col.badgeCls}`}>
                <Icon className="h-4 w-4" />
              </div>
            </div>
          );
        })}
      </div>

      {/* Controls Bar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[var(--border)] bg-white p-3.5 shadow-sm md:flex-row md:items-center md:justify-between">
        <div className="relative flex-1 md:max-w-sm">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9a897a]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("common.searchRows")}
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] py-2 ps-9 pe-3 text-sm outline-none focus:border-[var(--accent)]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setAutoRefresh((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
              autoRefresh
                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                : "border-[var(--border)] bg-white text-[#6c5848]"
            }`}
          >
            <Radio className={`h-3.5 w-3.5 ${autoRefresh ? "animate-pulse" : ""}`} />
            Live {autoRefresh ? "ON (10s)" : "OFF"}
          </button>

          <button
            type="button"
            onClick={() => setHideDone((v) => !v)}
            className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
              hideDone
                ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                : "border-[var(--border)] bg-white text-[#6c5848]"
            }`}
          >
            {hideDone ? "Active Only" : "Show All"}
          </button>

          <button
            type="button"
            onClick={() => void loadBoard(true)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            {t("kitchen.refresh")}
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* KDS Kanban Columns */}
      <div
        className={`grid gap-4 md:grid-cols-2 ${
          visibleColumns.length === 3 ? "xl:grid-cols-3" : "xl:grid-cols-4"
        }`}
      >
        {visibleColumns.map((col) => {
          const Icon = col.icon;
          const colOrders = filteredOrders.filter((o) =>
            col.statuses.includes(String(o.status ?? "").toLowerCase())
          );

          return (
            <div
              key={col.id}
              className={`flex flex-col rounded-2xl border border-t-4 border-[var(--border)] ${col.accent} bg-[var(--surface-muted)]/60 p-3`}
            >
              <div className="mb-3 flex items-center justify-between px-1">
                <div className="flex items-center gap-2">
                  <Icon className="h-4 w-4 text-[#4a372a]" />
                  <h3 className="text-sm font-bold text-[var(--foreground)]">
                    {t(col.key)}
                  </h3>
                </div>
                <span className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${col.badgeCls}`}>
                  {colOrders.length}
                </span>
              </div>

              <div className="space-y-3">
                {colOrders.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[var(--border)] bg-white/60 py-10 text-center text-xs text-[#9a897a]">
                    {t("kitchen.noOrders")}
                  </div>
                ) : (
                  colOrders.map((order) => {
                    const id = String(order.id);
                    const isUpdating = updatingId === id;
                    const tblNum = tableMap[String(order.table_id ?? "")];
                    const items = itemsByOrder[id] || [];
                    const elapsed = elapsedInfo(order.created_at, nowMs);
                    const isUrgent = col.id !== "done" && elapsed.cls.includes("rose");

                    return (
                      <article
                        key={id}
                        className={`overflow-hidden rounded-2xl border bg-white shadow-sm transition-all hover:shadow-md ${
                          isUrgent ? "border-rose-300 ring-1 ring-rose-200" : "border-[var(--border)]"
                        }`}
                      >
                        {/* Ticket Header */}
                        <div className="flex items-start justify-between gap-2 border-b border-[#f0e9df] bg-[#fcfaf6] px-3.5 py-3">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-sm font-bold text-[#1a120d]">
                                {String(order.order_number ?? id.slice(0, 8))}
                              </span>
                              {tblNum && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent)] px-2 py-0.5 text-[10px] font-bold text-white">
                                  <Armchair className="h-2.5 w-2.5" />
                                  {t("pos.table")} {tblNum}
                                </span>
                              )}
                            </div>
                            <div className="mt-1 flex items-center gap-2 text-[11px] capitalize text-[#7c6a5c]">
                              <span>{String(order.order_type ?? "dine_in").replace(/_/g, " ")}</span>
                              <span>&middot;</span>
                              <span className={`inline-flex items-center gap-1 ${elapsed.cls}`}>
                                <Clock className="h-3 w-3" />
                                {elapsed.label}
                              </span>
                            </div>
                          </div>

                          <span className="shrink-0 text-sm font-bold text-[var(--accent)]">
                            {formatMoney(order.total_amount)}
                          </span>
                        </div>

                        {/* Itemized Ticket Lines */}
                        <div className="space-y-1.5 px-3.5 py-3">
                          {items.length === 0 ? (
                            <p className="text-[11px] italic text-[#9a897a]">
                              {t("pos.noItemsYet")}
                            </p>
                          ) : (
                            items.map((item) => {
                              const st = String(item.status ?? "pending").toLowerCase();
                              const isCancelled = st === "cancelled";
                              return (
                                <button
                                  key={String(item.id)}
                                  type="button"
                                  onClick={() => void toggleItemReady(item)}
                                  title="Tap to advance item status"
                                  className={`flex w-full items-start justify-between gap-2 rounded-lg px-2 py-1.5 text-start transition-colors hover:bg-[var(--accent-soft)]/50 ${
                                    isCancelled ? "opacity-50 line-through" : ""
                                  }`}
                                >
                                  <div className="flex min-w-0 items-start gap-2">
                                    <span
                                      className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${itemDotClass(st)}`}
                                    />
                                    <div className="min-w-0">
                                      <div className="text-xs font-semibold text-[#1a120d]">
                                        <span className="text-[var(--accent)]">
                                          {String(item.quantity)}×
                                        </span>{" "}
                                        {String(item.product_name ?? "Item")}
                                      </div>
                                      {Boolean(item.notes) && (
                                        <div className="mt-0.5 text-[10px] text-[#7c563b]">
                                          {String(item.notes)}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                  <span className="shrink-0 text-[10px] font-medium capitalize text-[#7c6a5c]">
                                    {st}
                                  </span>
                                </button>
                              );
                            })
                          )}

                          {Boolean(order.notes) && (
                            <div className="mt-2 flex items-start gap-1.5 rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-1.5 text-[11px] text-amber-900">
                              <StickyNote className="mt-0.5 h-3 w-3 shrink-0" />
                              <span>{String(order.notes)}</span>
                            </div>
                          )}
                        </div>

                        {/* Ticket Footer Action */}
                        {col.nextStatus && (
                          <div className="border-t border-[#f0e9df] bg-[#fcfaf6] p-2.5">
                            <button
                              type="button"
                              disabled={isUpdating}
                              onClick={() => void advanceOrder(order, col.nextStatus!)}
                              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-50"
                            >
                              {isUpdating ? "..." : t(col.nextKey || "", col.nextStatus)}
                              <ArrowRight className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </article>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
