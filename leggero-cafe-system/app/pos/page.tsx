"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ShoppingBag,
  Database,
  ArrowLeft,
  ChefHat,
  Armchair,
  Wallet,
  BellRing,
  Bike,
  LogOut,
  History,
  BarChart3,
  UserRound,
} from "lucide-react";
import { getModuleById } from "@/lib/tables";
import { api } from "@/lib/api";
import { PosTerminal } from "@/components/PosTerminal";
import { PosFinance } from "@/components/PosFinance";
import { DeliveryHub } from "@/components/DeliveryHub";
import { DataTableManager } from "@/components/DataTableManager";
import { NotificationBell } from "@/components/NotificationBell";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { AccountSettingsModal } from "@/components/AccountSettingsModal";
import { useLanguage } from "@/lib/i18n";
import { clearAuthSession, getSessionRoleName, isRestrictedOperationalRole } from "@/lib/auth";

export default function PosPage() {
  const mod = getModuleById("pos");
  const { t } = useLanguage();
  const router = useRouter();
  const [view, setView] = useState<"register" | "delivery" | "finance" | "tables">("register");
  const [activeDeliveryCount, setActiveDeliveryCount] = useState<number>(0);
  const [accountSettingsOpen, setAccountSettingsOpen] = useState(false);
  const sessionRole = getSessionRoleName();
  const restrictedRole = isRestrictedOperationalRole(sessionRole);
  const canSeeOrderHistory = !restrictedRole || sessionRole === "cashier";
  const canSeeReports = !restrictedRole;

  function logout() {
    clearAuthSession();
    router.replace("/login");
  }

  const refreshDeliveryCount = useCallback(async () => {
    try {
      const res = await api.list("orders", { limit: 200 }).catch(() => ({ data: [] }));
      const count = (res.data || []).filter((o) => {
        const typ = String(o.order_type ?? "").toLowerCase();
        const st = String(o.status ?? "").toLowerCase();
        return (typ === "delivery" || typ === "online") && st !== "completed" && st !== "cancelled";
      }).length;
      setActiveDeliveryCount(count);
    } catch {
      // ignore badge fetch errors
    }
  }, []);

  useEffect(() => {
    const t0 = window.setTimeout(() => void refreshDeliveryCount(), 0);
    const interval = window.setInterval(() => void refreshDeliveryCount(), 20000);
    return () => {
      window.clearTimeout(t0);
      window.clearInterval(interval);
    };
  }, [refreshDeliveryCount]);

  return (
    <div className="flex min-h-screen w-full flex-col bg-[var(--background)]">
      {/* Full-screen Cashier POS Top Bar */}
      <header className="sticky top-0 z-30 flex min-h-14 w-full flex-wrap items-center justify-between gap-2.5 border-b border-white/10 bg-[var(--sidebar-bg)] px-4 py-2 text-white shadow-md transition-colors lg:px-6">
        <div className="flex items-center gap-3">
          {!restrictedRole && (
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-semibold text-[#f3ede3] transition-colors hover:bg-white/20"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t("nav.dashboard")}</span>
            </Link>
          )}

          {!restrictedRole && <div className="h-5 w-px bg-white/15" />}

          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 overflow-hidden rounded-lg border border-white/20 bg-white shadow-sm">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="https://talabat.dhmedia.io/image/talabat/restaurants/2639191957098386148.jpg?width=180"
                alt="Leggero Cafe"
                className="h-full w-full object-cover"
              />
            </div>
            <div className="leading-tight">
              <div className="text-sm font-semibold tracking-wide text-white">
                {t("app.posTitle")}
              </div>
              <div className="hidden text-[10px] text-[#a99789] sm:block">
                {t("app.posSubtitle")}
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <LanguageSwitcher dark />
          <NotificationBell dark />
          {canSeeOrderHistory && (
            <Link
              href="/order-history"
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/5 px-3 py-1.5 text-xs font-medium text-[#d5c8bc] hover:bg-white/15 hover:text-white"
            >
              <History className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t("pos.orderHistory")}</span>
            </Link>
          )}
          {canSeeReports && (
            <Link
              href="/reports"
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/5 px-3 py-1.5 text-xs font-medium text-[#d5c8bc] hover:bg-white/15 hover:text-white"
            >
              <BarChart3 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t("nav.reports")}</span>
            </Link>
          )}
          <button
            type="button"
            onClick={() => setAccountSettingsOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white/5 px-3 py-1.5 text-xs font-medium text-[#d5c8bc] hover:bg-white/15 hover:text-white"
          >
            <UserRound className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Account settings</span>
          </button>
          {restrictedRole && (
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500/90 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t("login.signOut")}</span>
            </button>
          )}

          {!restrictedRole && (
            <>
              <Link
                href="/waiter"
                className="hidden items-center gap-1.5 rounded-xl bg-white/5 px-3 py-1.5 text-xs font-medium text-[#d5c8bc] hover:bg-white/15 hover:text-white xl:inline-flex"
              >
                <BellRing className="h-3.5 w-3.5" />
                Waiter
              </Link>
              <Link
                href="/orders"
                className="hidden items-center gap-1.5 rounded-xl bg-white/5 px-3 py-1.5 text-xs font-medium text-[#d5c8bc] hover:bg-white/15 hover:text-white xl:inline-flex"
              >
                <ChefHat className="h-3.5 w-3.5" />
                {t("nav.kitchen")}
              </Link>
              <Link
                href="/tables"
                className="hidden items-center gap-1.5 rounded-xl bg-white/5 px-3 py-1.5 text-xs font-medium text-[#d5c8bc] hover:bg-white/15 hover:text-white xl:inline-flex"
              >
                <Armchair className="h-3.5 w-3.5" />
                {t("nav.floor")}
              </Link>
            </>
          )}

          <div className="inline-flex rounded-xl bg-white/10 p-1">
            <button
              type="button"
              onClick={() => setView("register")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                view === "register"
                  ? "bg-[var(--accent)] text-white shadow-sm"
                  : "text-[#d5c8bc] hover:text-white"
              }`}
            >
              <ShoppingBag className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t("pos.register")}</span>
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
            {!restrictedRole && (
              <>
                <button
                  type="button"
                  onClick={() => setView("finance")}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    view === "finance"
                      ? "bg-[var(--accent)] text-white shadow-sm"
                      : "text-[#d5c8bc] hover:text-white"
                  }`}
                >
                  <Wallet className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{t("fin.tab")}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setView("tables")}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    view === "tables"
                      ? "bg-[var(--accent)] text-white shadow-sm"
                      : "text-[#d5c8bc] hover:text-white"
                  }`}
                >
                  <Database className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">{t("nav.tables")}</span> ({mod.tables.length})
                </button>
              </>
            )}
          </div>
        </div>
      </header>
      <AccountSettingsModal open={accountSettingsOpen} onClose={() => setAccountSettingsOpen(false)} />

      {/* Full-width workspace */}
      <main className="w-full flex-1 p-4 lg:p-5">
        {view === "register" ? (
          <PosTerminal />
        ) : view === "delivery" ? (
          <DeliveryHub onActiveCountChange={setActiveDeliveryCount} />
        ) : view === "finance" ? (
          <PosFinance />
        ) : (
          <div className="mx-auto max-w-7xl">
            <DataTableManager tables={mod.tables} />
          </div>
        )}
      </main>
    </div>
  );
}
