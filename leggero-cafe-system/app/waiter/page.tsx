"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BellRing,
  CheckCircle2,
  ChefHat,
  Bike,
  ShoppingBag,
  RefreshCw,
  Armchair,
  AlertCircle,
  Users,
  Wallet,
  UtensilsCrossed,
} from "lucide-react";
import { posApi, type PosReadyOrder, type PosTableOverview } from "@/lib/posApi";
import { formatMoney } from "@/lib/currency";
import { pushNotification } from "@/lib/notifications";
import { useLanguage } from "@/lib/i18n";
import { PosTerminal } from "@/components/PosTerminal";
import { DeliveryHub } from "@/components/DeliveryHub";
import { NotificationBell } from "@/components/NotificationBell";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";

type Row = PosReadyOrder;

const LOGO_URL =
  "https://talabat.dhmedia.io/image/talabat/restaurants/2639191957098386148.jpg?width=180";

export default function WaiterPage() {
  const { t } = useLanguage();
  const [view, setView] = useState<"service" | "delivery">("service");
  const [readyOrders, setReadyOrders] = useState<Row[]>([]);
  const [tablesOverview, setTablesOverview] = useState<PosTableOverview[]>([]);
  const [loadingReady, setLoadingReady] = useState(true);
  const [servingId, setServingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeDeliveryCount, setActiveDeliveryCount] = useState<number>(0);

  const loadReady = useCallback(async () => {
    try {
      const [ordRes, overview] = await Promise.all([
        posApi.getReadyOrders(),
        posApi.getTablesOverview().catch(() => []),
      ]);
      setReadyOrders(ordRes);
      setTablesOverview(overview);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load ready orders");
    } finally {
      setLoadingReady(false);
    }
  }, []);

  useEffect(() => {
    const t0 = window.setTimeout(() => void loadReady(), 0);
    const interval = window.setInterval(() => void loadReady(), 10000);
    return () => {
      window.clearTimeout(t0);
      window.clearInterval(interval);
    };
  }, [loadReady]);

  const tablesMap = useMemo(() => {
    const map: Record<string, PosTableOverview> = {};
    for (const tb of tablesOverview) map[tb.id] = tb;
    return map;
  }, [tablesOverview]);

  const stats = useMemo(() => {
    let available = 0;
    let occupied = 0;
    let openTotal = 0;
    for (const tb of tablesOverview) {
      if (tb.status === "occupied" || tb.active_order) {
        occupied += 1;
        openTotal += tb.active_order?.total_amount ?? 0;
      } else if (tb.status === "available") {
        available += 1;
      }
    }
    return { available, occupied, openTotal };
  }, [tablesOverview]);

  async function markServed(order: Row) {
    const id = String(order.id);
    const tbl = tablesMap[String(order.table_id ?? "")];
    setServingId(id);
    try {
      await posApi.markOrderServed(id);
      setReadyOrders((prev) => prev.filter((o) => String(o.id) !== id));
      pushNotification(
        tbl ? `Served · Table ${tbl.table_number}` : "Order Served",
        String(order.order_number ?? ""),
        "table",
        {
          ar: tbl ? `تم تقديم الطلب لطاولة ${tbl.table_number}` : "تم تقديم الطلب",
          ku: tbl ? `داواکاری پێشکەشکرا بۆ مێزی ${tbl.table_number}` : "داواکاری پێشکەشکرا",
        }
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to mark order served");
    } finally {
      setServingId(null);
    }
  }

  return (
    <div className="flex min-h-screen w-full flex-col bg-[var(--background)]">
      {/* Full-screen Waiter Top Bar */}
      <header className="sticky top-0 z-30 flex min-h-14 w-full flex-wrap items-center justify-between gap-2.5 border-b border-white/10 bg-[var(--sidebar-bg)] px-4 py-2 text-white shadow-md lg:px-6">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-semibold text-[#f3ede3] hover:bg-white/20"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{t("nav.dashboard")}</span>
          </Link>

          <div className="h-5 w-px bg-white/15" />

          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 overflow-hidden rounded-lg border border-white/20 bg-white shadow-sm">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={LOGO_URL} alt="Leggero Cafe" className="h-full w-full object-cover" />
            </div>
            <div className="leading-tight">
              <div className="text-sm font-semibold text-white">Waiter Station</div>
              <div className="hidden text-[10px] text-[#a99789] sm:block">
                Table Service, Status &amp; Ready Orders
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <LanguageSwitcher dark />
          <NotificationBell dark />

          <div className="inline-flex rounded-xl bg-white/10 p-1">
            <button
              type="button"
              onClick={() => setView("service")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                view === "service"
                  ? "bg-[var(--accent)] text-white shadow-sm"
                  : "text-[#d5c8bc] hover:text-white"
              }`}
            >
              <UtensilsCrossed className="h-3.5 w-3.5" />
              <span>Tables</span>
            </button>
            <button
              type="button"
              onClick={() => setView("delivery")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                view === "delivery"
                  ? "bg-[var(--accent)] text-white shadow-sm"
                  : "text-[#d5c8bc] hover:text-white"
              }`}
            >
              <Bike className="h-3.5 w-3.5" />
              <span>Delivery</span>
              {activeDeliveryCount > 0 && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                    view === "delivery"
                      ? "bg-white/25 text-white"
                      : "bg-amber-400 text-[#1a120d]"
                  }`}
                >
                  {activeDeliveryCount}
                </span>
              )}
            </button>
          </div>

          <Link
            href="/orders"
            className="hidden items-center gap-1.5 rounded-xl bg-white/5 px-3 py-1.5 text-xs font-medium text-[#d5c8bc] hover:bg-white/15 hover:text-white md:inline-flex"
          >
            <ChefHat className="h-3.5 w-3.5" />
            {t("nav.kitchen")}
          </Link>
          <Link
            href="/pos"
            className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Cashier POS</span>
          </Link>
        </div>
      </header>

      <main className="w-full flex-1 space-y-5 p-4 lg:p-6">
        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {view === "delivery" ? (
          <DeliveryHub onActiveCountChange={setActiveDeliveryCount} />
        ) : (
          <>
            {/* Live Floor Summary Strip */}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="flex items-center gap-3 rounded-2xl border border-[var(--border)] bg-white p-4 shadow-sm">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                  <Armchair className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-[#7c6a5c]">
                    Available Tables
                  </div>
                  <div className="text-xl font-bold text-emerald-700">{stats.available}</div>
                </div>
              </div>

              <div className="flex items-center gap-3 rounded-2xl border border-[var(--border)] bg-white p-4 shadow-sm">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-100 text-rose-700">
                  <Users className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-[#7c6a5c]">
                    Busy / Occupied
                  </div>
                  <div className="text-xl font-bold text-rose-700">{stats.occupied}</div>
                </div>
              </div>

              <div className="flex items-center gap-3 rounded-2xl border border-[var(--border)] bg-white p-4 shadow-sm">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                  <BellRing className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-[#7c6a5c]">
                    Ready to Serve
                  </div>
                  <div className="text-xl font-bold text-amber-700">{readyOrders.length}</div>
                </div>
              </div>

              <div className="flex items-center gap-3 rounded-2xl border border-[var(--border)] bg-white p-4 shadow-sm">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                  <Wallet className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-[#7c6a5c]">
                    Active Tables Total
                  </div>
                  <div className="text-lg font-bold text-[var(--accent)]">
                    {formatMoney(stats.openTotal)}
                  </div>
                </div>
              </div>
            </div>

            {/* Ready-to-Serve Kitchen Pickup Strip */}
            <section className="rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50 via-white to-white p-4 shadow-sm">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm">
                    <BellRing className="h-4 w-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-emerald-950">
                      Ready to Serve ({readyOrders.length})
                    </h2>
                    <p className="text-[11px] text-emerald-700">
                      Completed kitchen orders waiting for delivery to tables
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={loadingReady}
                  onClick={() => void loadReady()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingReady ? "animate-spin" : ""}`} />
                  {t("common.refresh")}
                </button>
              </div>

              {readyOrders.length === 0 ? (
                <div className="rounded-xl border border-dashed border-emerald-200 bg-white/80 py-4 text-center text-xs text-emerald-700">
                  No ready orders right now — all tables are up to date.
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {readyOrders.map((ord) => {
                    const id = String(ord.id);
                    const tbl = tablesMap[String(ord.table_id ?? "")];
                    return (
                      <div
                        key={id}
                        className="flex flex-col justify-between rounded-2xl border border-emerald-200 bg-white p-3.5 shadow-sm transition-shadow hover:shadow-md"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-sm font-bold text-[#1a120d]">
                              {String(ord.order_number ?? id.slice(0, 8))}
                            </span>
                            {tbl && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent)] px-2.5 py-0.5 text-[10px] font-bold text-white">
                                <Armchair className="h-2.5 w-2.5" />
                                Table {tbl.table_number}
                              </span>
                            )}
                          </div>
                          <div className="mt-1.5 text-xs font-bold text-emerald-700">
                            {formatMoney(ord.total_amount)}
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={servingId === id}
                          onClick={() => void markServed(ord)}
                          className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {servingId === id ? "..." : t("kitchen.markServed")}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Full Persistent Table Ordering & Status Management */}
            <PosTerminal />
          </>
        )}
      </main>
    </div>
  );
}
