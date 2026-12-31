"use client";

import { useEffect, useMemo, useState } from "react";
import { RefreshCw, Users, Armchair, Clock, CheckCircle2, AlertCircle } from "lucide-react";
import { api } from "@/lib/api";
import { formatMoney } from "@/lib/currency";
import { pushNotification } from "@/lib/notifications";
import { useLanguage } from "@/lib/i18n";

type Row = Record<string, unknown>;

const STATUS_STYLES: Record<string, { badge: string; border: string; bg: string }> = {
  available: {
    badge: "border-emerald-200 bg-emerald-50 text-emerald-700",
    border: "border-emerald-200",
    bg: "bg-white",
  },
  occupied: {
    badge: "border-rose-200 bg-rose-50 text-rose-700",
    border: "border-rose-300",
    bg: "bg-rose-50/40",
  },
  reserved: {
    badge: "border-amber-200 bg-amber-50 text-amber-800",
    border: "border-amber-300",
    bg: "bg-amber-50/40",
  },
  cleaning: {
    badge: "border-blue-200 bg-blue-50 text-blue-700",
    border: "border-blue-200",
    bg: "bg-blue-50/30",
  },
  inactive: {
    badge: "border-[#e3d8c9] bg-[#f3ede3] text-[#7c6a5c]",
    border: "border-[#e3d8c9]",
    bg: "bg-[#faf7f2]",
  },
};

export function FloorView() {
  const { t } = useLanguage();
  const [tables, setTables] = useState<Row[]>([]);
  const [areas, setAreas] = useState<Row[]>([]);
  const [orders, setOrders] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    let active = true;
    Promise.all([
      api.list("dining_tables", { limit: 200, orderBy: "table_number", order: "asc" }),
      api.list("dining_areas", { limit: 100 }).catch(() => ({ data: [] })),
      api.list("orders", { limit: 200, orderBy: "created_at", order: "desc" }).catch(() => ({ data: [] })),
    ])
      .then(([tblRes, areaRes, ordRes]) => {
        if (!active) return;
        setTables(tblRes.data || []);
        setAreas(areaRes.data || []);
        setOrders(ordRes.data || []);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to load dining tables");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshTick]);

  const areaMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const a of areas) {
      map[String(a.id)] = String(a.name ?? "");
    }
    return map;
  }, [areas]);

  const activeOrdersByTable = useMemo(() => {
    const map: Record<string, Row[]> = {};
    for (const o of orders) {
      const tid = String(o.table_id ?? "");
      const status = String(o.status ?? "").toLowerCase();
      if (!tid || status === "completed" || status === "cancelled") continue;
      if (!map[tid]) map[tid] = [];
      map[tid].push(o);
    }
    return map;
  }, [orders]);

  const summary = useMemo(() => {
    const counts = { total: tables.length, available: 0, occupied: 0, reserved: 0, cleaning: 0 };
    for (const t of tables) {
      const s = String(t.status ?? "available").toLowerCase();
      if (s === "available") counts.available += 1;
      else if (s === "occupied") counts.occupied += 1;
      else if (s === "reserved") counts.reserved += 1;
      else if (s === "cleaning") counts.cleaning += 1;
    }
    return counts;
  }, [tables]);

  async function setTableStatus(table: Row, newStatus: string) {
    const id = String(table.id);
    const previousStatus = String(table.status ?? "available");
    setUpdatingId(id);
    try {
      await api.update("dining_tables", "id", table, { status: newStatus });
      await api
        .create("table_status_history", {
          table_id: id,
          previous_status: previousStatus,
          new_status: newStatus,
          reason: "Updated from Floor View",
        })
        .catch(() => null);
      setTables((prev) =>
        prev.map((t) => (String(t.id) === id ? { ...t, status: newStatus } : t))
      );
      pushNotification(
        `Table ${String(table.table_number)} → ${newStatus}`,
        `Table status updated from ${previousStatus} to ${newStatus}.`,
        "table",
        {
          ar: `تم تحديث حالة طاولة ${String(table.table_number)}`,
          ku: `دۆخی مێزی ${String(table.table_number)} نوێکرایەوە`,
          en: `Table ${String(table.table_number)} is now ${newStatus}`,
        }
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update table status");
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <div className="space-y-5">
      {/* Live Usage Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[
          { label: t("floor.totalTables"), value: summary.total, tone: "text-[#1a120d]" },
          { label: t("floor.available"), value: summary.available, tone: "text-emerald-700" },
          { label: t("floor.occupied"), value: summary.occupied, tone: "text-rose-700" },
          { label: t("floor.reserved"), value: summary.reserved, tone: "text-amber-700" },
          { label: t("floor.cleaning"), value: summary.cleaning, tone: "text-blue-700" },
        ].map((stat) => (
          <div
            key={stat.label}
            className="rounded-2xl border border-[#e3d8c9] bg-white px-4 py-3 shadow-sm"
          >
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[#7c6a5c]">
              {stat.label}
            </div>
            <div className={`mt-1 text-2xl font-bold ${stat.tone}`}>{stat.value}</div>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between">
        <p className="text-xs text-[#6c5848]">{t("floor.hint")}</p>
        <button
          type="button"
          onClick={() => {
            setLoading(true);
            setRefreshTick((t) => t + 1);
          }}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#e3d8c9] bg-white px-3 py-1.5 text-xs font-medium text-[#4a372a] hover:bg-[#efe8dd] disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          {t("floor.refresh")}
        </button>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading && tables.length === 0 ? (
        <div className="rounded-2xl border border-[#e3d8c9] bg-white p-12 text-center text-sm text-[#7c6a5c]">
          Loading floor tables...
        </div>
      ) : tables.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#d6cab9] bg-white p-12 text-center">
          <Armchair className="mx-auto h-8 w-8 text-[#b5a799]" />
          <p className="mt-3 text-sm font-medium text-[#1a120d]">No dining tables yet</p>
          <p className="mt-1 text-xs text-[#7c6a5c]">
            Switch to <strong>Manage Tables</strong> above and add your cafe tables (e.g. T1, T2, VIP-1).
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {tables.map((table) => {
            const id = String(table.id);
            const status = String(table.status ?? "available").toLowerCase();
            const style = STATUS_STYLES[status] ?? STATUS_STYLES.available;
            const tableOrders = activeOrdersByTable[id] || [];
            const areaName = areaMap[String(table.area_id ?? "")] || "Main Floor";
            const totalActive = tableOrders.reduce(
              (sum, o) => sum + (Number(o.total_amount) || 0),
              0
            );
            const busy = updatingId === id;

            return (
              <div
                key={id}
                className={`flex flex-col justify-between rounded-2xl border ${style.border} ${style.bg} p-4 shadow-sm transition-all hover:shadow-md`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-lg font-bold text-[#1a120d]">
                        {t("pos.table")} {String(table.table_number)}
                      </div>
                      <div className="mt-0.5 flex items-center gap-2 text-xs text-[#7c6a5c]">
                        <span>{areaName}</span>
                        <span>&middot;</span>
                        <span className="inline-flex items-center gap-1">
                          <Users className="h-3 w-3" />
                          {String(table.capacity ?? 2)} {t("pos.seats")}
                        </span>
                      </div>
                    </div>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize ${style.badge}`}
                    >
                      {t(`floor.${status}`, status)}
                    </span>
                  </div>

                  {/* Active orders using this table */}
                  <div className="mt-4 space-y-1.5">
                    {tableOrders.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-[#dfd4c4] bg-white/70 px-3 py-2.5 text-xs text-[#8e7d70]">
                        {t("floor.noActiveOrders")}
                      </div>
                    ) : (
                      <>
                        {tableOrders.slice(0, 3).map((ord) => (
                          <div
                            key={String(ord.id)}
                            className="flex items-center justify-between rounded-xl border border-[#e3d8c9] bg-white px-3 py-2 text-xs"
                          >
                            <div>
                              <div className="font-mono font-semibold text-[#1a120d]">
                                {String(ord.order_number)}
                              </div>
                              <div className="inline-flex items-center gap-1 capitalize text-[#7c6a5c]">
                                <Clock className="h-2.5 w-2.5" />
                                {String(ord.status ?? "pending").replace(/_/g, " ")}
                              </div>
                            </div>
                            <span className="font-bold text-[#6f4e37]">
                              {formatMoney(ord.total_amount)}
                            </span>
                          </div>
                        ))}
                        <div className="flex justify-between px-1 pt-1 text-xs font-semibold text-[#4a372a]">
                          <span>Total Active ({tableOrders.length})</span>
                          <span>{formatMoney(totalActive)}</span>
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {/* Quick status buttons */}
                <div className="mt-4 flex flex-wrap gap-1.5 border-t border-[#e3d8c9]/70 pt-3">
                  {status !== "available" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setTableStatus(table, "available")}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      {t("floor.free")}
                    </button>
                  )}
                  {status !== "occupied" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setTableStatus(table, "occupied")}
                      className="flex-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                    >
                      {t("floor.occupy")}
                    </button>
                  )}
                  {status !== "cleaning" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setTableStatus(table, "cleaning")}
                      className="flex-1 rounded-lg border border-blue-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-50"
                    >
                      {t("floor.cleaning")}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
