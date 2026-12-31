"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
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
  Menu,
  X,
  Search,
  ArrowRight,
  Wifi,
  WifiOff,
  RefreshCw,
  LogOut,
  Bike,
  BellRing,
  UserRound,
  BarChart3,
  MessageSquareText,
} from "lucide-react";
import { MODULES, TOTAL_TABLES } from "@/lib/tables";
import { API_BASE_URL, api } from "@/lib/api";
import { getAppLockDeviceId } from "@/lib/appLock";
import { getOfflineQueue, onOfflineStateChange } from "@/lib/offlineStore";
import { getSavedDarkMode, getSavedTheme } from "@/lib/theme";
import { translateModule, translateTableLabel, useLanguage } from "@/lib/i18n";
import { NotificationBell } from "./NotificationBell";
import { LanguageSwitcher } from "./LanguageSwitcher";
import {
  AUTH_SESSION_CHANGE_EVENT,
  clearAuthSession,
  getAuthSession,
  type AuthSession,
} from "@/lib/auth";
import { getSessionRoleName, isRestrictedOperationalRole } from "@/lib/auth";
import { lockPageScroll } from "@/lib/scrollLock";

const MODULE_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  users: Users,
  products: CupSoda,
  pos: CreditCard,
  tables: Armchair,
  orders: ClipboardList,
  inventory: Package,
  customers: Heart,
  feedback: MessageSquareText,
  accounting: Wallet,
  branches: Store,
  system: Settings,
};

const LOGO_URL =
  "https://talabat.dhmedia.io/image/talabat/restaurants/2639191957098386148.jpg?width=180";

const DAILY_IDS = new Set(["pos", "orders", "tables", "products"]);
const PUBLIC_ROUTES = new Set(["/login", "/blocked", "/menu", "/feedback"]);

interface QuickItem {
  id: string;
  label: string;
  subtitle: string;
  href: string;
  badge: string;
}

const QUICK_ITEMS: QuickItem[] = [
  { id: "dashboard", label: "Dashboard", subtitle: "Overview & live stats", href: "/", badge: "Page" },
  ...MODULES.map((m) => ({
    id: `mod-${m.id}`,
    label: m.title,
    subtitle: m.description,
    href: m.href,
    badge: "Module",
  })),
  { id: "reports", label: "POS Reports", subtitle: "Sales, orders & payments", href: "/reports", badge: "Page" },
  ...MODULES.flatMap((m) =>
    m.tables.map((t) => ({
      id: `tbl-${t.name}`,
      label: t.label,
      subtitle: `${m.shortTitle} · /api/${t.name}`,
      href: m.href,
      badge: "Table",
    }))
  ),
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { lang, t } = useLanguage();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState("");
  const [apiStatus, setApiStatus] = useState<"checking" | "online" | "offline">("checking");
  const [pendingCount, setPendingCount] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [authSession, setAuthSession] = useState<AuthSession | null>(() => getAuthSession());
  const [authReady, setAuthReady] = useState(false);

  useEffect(() => {
    const syncAuthSession = () => {
      const session = getAuthSession();
      setAuthSession(session);
      setAuthReady(true);
      if (!session && !PUBLIC_ROUTES.has(pathname)) {
        router.replace("/login");
      }
    };

    syncAuthSession();
    window.addEventListener(AUTH_SESSION_CHANGE_EVENT, syncAuthSession);
    window.addEventListener("storage", syncAuthSession);
    return () => {
      window.removeEventListener(AUTH_SESSION_CHANGE_EVENT, syncAuthSession);
      window.removeEventListener("storage", syncAuthSession);
    };
  }, [pathname, router]);

  useEffect(() => {
    if (!mobileOpen && !paletteOpen) return;
    return lockPageScroll();
  }, [mobileOpen, paletteOpen]);

  useEffect(() => {
    let cancelled = false;
    const enforceBlockedDeviceMenuOnly = async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/app_lock/status`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ device_id: getAppLockDeviceId() }),
        });
        if (!response.ok) return;
        const status = await response.json();
        if (!cancelled && status.blocked && pathname !== "/blocked" && pathname !== "/menu") {
          router.replace("/blocked");
        }
      } catch {
        // Leave routing unchanged if device security cannot be reached.
      }
    };
    void enforceBlockedDeviceMenuOnly();
    return () => {
      cancelled = true;
    };
  }, [pathname, router]);

  const sessionName = String(authSession?.user?.full_name || authSession?.user?.username || "Account");
  const sessionRole = String(authSession?.user?.role_name || "");

  const checkHealth = useCallback(async () => {
    try {
      const res = await api.health();
      setApiStatus(res.status === "ok" ? "online" : "offline");
    } catch {
      setApiStatus("offline");
    }
  }, []);

  const handleSync = useCallback(async () => {
    if (syncing) return;
    setSyncing(true);
    try {
      await api.syncQueue();
      setPendingCount(getOfflineQueue().length);
      await checkHealth();
    } finally {
      setSyncing(false);
    }
  }, [syncing, checkHealth]);

  useEffect(() => {
    let active = true;
    const refreshQueue = () => {
      if (active) setPendingCount(getOfflineQueue().length);
    };
    refreshQueue();
    document.documentElement.setAttribute("data-theme", getSavedTheme());
    document.documentElement.setAttribute("data-dark", getSavedDarkMode() ? "true" : "false");

    api
      .health()
      .then((res) => {
        if (!active) return;
        setApiStatus(res.status === "ok" ? "online" : "offline");
      })
      .catch(() => {
        if (active) setApiStatus("offline");
      });

    const unsub = onOfflineStateChange(() => {
      refreshQueue();
    document.documentElement.setAttribute("data-theme", getSavedTheme());
    document.documentElement.setAttribute("data-dark", getSavedDarkMode() ? "true" : "false");
      if (navigator.onLine) {
        api.health().then(
          (res) => active && setApiStatus(res.status === "ok" ? "online" : "offline"),
          () => active && setApiStatus("offline")
        );
      } else if (active) {
        setApiStatus("offline");
      }
    });

    return () => {
      active = false;
      unsub();
    };
  }, []);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((open) => !open);
      } else if (e.key === "Escape") {
        setPaletteOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    const roleName = getSessionRoleName();
    if (!isRestrictedOperationalRole(roleName)) return;

    const allowedRoutes =
      roleName === "cashier"
        ? new Set(["/pos", "/orders", "/order-history", "/delivery", "/account", "/login"])
        : new Set(["/waiter", "/delivery", "/menu", "/account", "/login"]);
    if (allowedRoutes.has(pathname)) return;

    router.replace(roleName === "cashier" ? "/pos" : "/waiter");
  }, [pathname, router]);

  const filteredQuick = useMemo(() => {
    const q = paletteQuery.trim().toLowerCase();
    const roleName = getSessionRoleName();
    const visibleItems = QUICK_ITEMS.filter(
      (item) => item.id !== "reports" || (roleName !== "cashier" && roleName !== "waiter")
    );
    if (!q) return visibleItems.slice(0, 12);
    return visibleItems.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q)
    ).slice(0, 16);
  }, [paletteQuery]);

  const dailyModules = useMemo(() => MODULES.filter((m) => DAILY_IDS.has(m.id)), []);
  const backOfficeModules = useMemo(() => MODULES.filter((m) => !DAILY_IDS.has(m.id)), []);

  function renderNavGroup(title: string, items: typeof MODULES) {
    return (
      <div>
        <div className="px-3 pt-4 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8f7c6f]">
          {title}
        </div>
        <div className="space-y-1">
          {items.map((mod) => {
            const Icon = MODULE_ICONS[mod.id] || Settings;
            const isActive = pathname === mod.href;
            return (
              <Link
                key={mod.id}
                href={mod.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm font-medium transition-all ${
                  isActive
                    ? "bg-[var(--accent)] text-white shadow-sm"
                    : "text-[var(--sidebar-fg)]/80 hover:bg-white/10 hover:text-white"
                }`}
              >
                <span className="flex items-center gap-3 truncate">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">
                    {translateModule(lang, mod.id, "shortTitle", mod.shortTitle)}
                  </span>
                </span>
                <span
                  className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                    isActive ? "bg-white/20 text-white" : "bg-white/5 text-[#a69588]"
                  }`}
                >
                  {mod.tables.length}
                </span>
              </Link>
            );
          })}
        </div>
      </div>
    );
  }

  const navContent = (
    <div className="flex h-full flex-col bg-[var(--sidebar-bg)] text-[var(--sidebar-fg)] transition-colors duration-200">
      <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
        <Link
          href="/"
          onClick={() => setMobileOpen(false)}
          className="flex items-center gap-3"
        >
          <div className="h-9 w-9 overflow-hidden rounded-xl border border-white/20 bg-white shadow-md">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={LOGO_URL}
              alt="Leggero Cafe"
              className="h-full w-full object-cover"
            />
          </div>
          <div className="leading-tight">
            <div className="text-sm font-semibold tracking-wide text-white">
              {t("app.name")}
            </div>
            <div className="text-[11px] text-[#a99789]">{t("app.tagline")}</div>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-lg p-1 text-[#a99789] hover:bg-white/10 hover:text-white lg:hidden"
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-3">
        <Link
          href="/"
          onClick={() => setMobileOpen(false)}
          className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all ${
            pathname === "/"
              ? "bg-[var(--accent)] text-white shadow-sm"
              : "text-[var(--sidebar-fg)]/80 hover:bg-white/10 hover:text-white"
          }`}
        >
          <LayoutDashboard className="h-4 w-4 shrink-0" />
          <span>{t("nav.dashboard")}</span>
        </Link>

        {renderNavGroup(t("nav.groups.daily"), dailyModules)}

        <div className="mt-2 space-y-1">
          <Link
            href="/waiter"
            onClick={() => setMobileOpen(false)}
            className="flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-[var(--sidebar-fg)]/80 transition-all hover:bg-white/10 hover:text-white"
          >
            <BellRing className="h-4 w-4 shrink-0" />
            <span>{t("nav.waiter")}</span>
          </Link>
          <Link
            href="/delivery"
            onClick={() => setMobileOpen(false)}
            className="flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-[var(--sidebar-fg)]/80 transition-all hover:bg-white/10 hover:text-white"
          >
            <Bike className="h-4 w-4 shrink-0" />
            <span>{t("nav.delivery")}</span>
          </Link>
          <Link
            href="/menu"
            onClick={() => setMobileOpen(false)}
            className="flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-[var(--sidebar-fg)]/80 transition-all hover:bg-white/10 hover:text-white"
          >
            <CupSoda className="h-4 w-4 shrink-0" />
            <span>{t("nav.digitalMenu")}</span>
          </Link>
          {authSession && sessionRole.trim().toLowerCase() !== "waiter" && (
            <Link
              href="/order-history"
              onClick={() => setMobileOpen(false)}
              className="flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-[var(--sidebar-fg)]/80 transition-all hover:bg-white/10 hover:text-white"
            >
              <ClipboardList className="h-4 w-4 shrink-0" />
              <span>{t("pos.orderHistory")}</span>
            </Link>
          )}
          {authSession &&
            sessionRole.trim().toLowerCase() !== "waiter" &&
            sessionRole.trim().toLowerCase() !== "cashier" && (
            <Link
              href="/reports"
              onClick={() => setMobileOpen(false)}
              className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-all ${
                pathname === "/reports"
                  ? "bg-[var(--accent)] text-white shadow-sm"
                  : "text-[var(--sidebar-fg)]/80 hover:bg-white/10 hover:text-white"
              }`}
            >
              <BarChart3 className="h-4 w-4 shrink-0" />
              <span>{t("nav.reports")}</span>
            </Link>
          )}
        </div>

        {renderNavGroup(`${t("nav.groups.backOffice")} · ${TOTAL_TABLES}`, backOfficeModules)}
      </nav>

      {/* Compact offline/sync status card */}
      <div className="border-t border-white/10 p-3">
        <div className="rounded-xl bg-white/5 p-3">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-[#f3ede3]">
              {apiStatus === "online" ? (
                <Wifi className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <WifiOff className="h-3.5 w-3.5 text-amber-400" />
              )}
              {apiStatus === "online"
                ? t("status.online")
                : apiStatus === "offline"
                ? t("status.offline")
                : t("status.checking")}
            </span>
            {pendingCount > 0 && (
              <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                {pendingCount} {t("status.pending")}
              </span>
            )}
          </div>
          <p className="mt-1 text-[10px] text-[#a99789]">
            {apiStatus === "offline" ? t("status.offlineHint") : t("status.onlineHint")}
          </p>
          {pendingCount > 0 && (
            <button
              type="button"
              onClick={handleSync}
              disabled={syncing}
              className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] py-1.5 text-[11px] font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              <RefreshCw className={`h-3 w-3 ${syncing ? "animate-spin" : ""}`} />
              {syncing ? t("status.syncing") : t("status.syncNow")}
            </button>
          )}
        </div>
        <Link
          href="/login"
          onClick={() => {
            clearAuthSession();
            setMobileOpen(false);
          }}
          className="mt-2 flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 py-2 text-xs font-medium text-[#d5c8bc] transition-colors hover:bg-white/10 hover:text-white"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>{t("login.signOut")}</span>
        </Link>
        {authSession && (
          <Link
            href="/account"
            onClick={() => setMobileOpen(false)}
            className="mt-2 flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-[#d5c8bc] hover:bg-white/10"
          >
            <UserRound className="h-4 w-4 shrink-0" />
            <div className="min-w-0 leading-tight">
              <div className="truncate font-semibold text-white">{sessionName}</div>
              <div className="truncate text-[10px] text-[#a99789]">{sessionRole}</div>
            </div>
          </Link>
        )}
      </div>
    </div>
  );

  if (!PUBLIC_ROUTES.has(pathname) && (!authReady || !authSession)) {
    return (
      <div
        className="grid min-h-screen place-items-center bg-[var(--background)]"
        role="status"
        aria-label="Checking authentication"
      >
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-[var(--border)] border-t-[var(--accent)]" />
      </div>
    );
  }

  if (
    pathname === "/pos" ||
    pathname === "/login" ||
    pathname === "/blocked" ||
    pathname === "/waiter" ||
    pathname === "/delivery" ||
    pathname === "/menu" ||
    pathname === "/feedback"
  ) {
    return (
      <div className="min-h-screen w-full bg-[var(--background)] text-[var(--foreground)]">
        <div key={pathname} className="page-route-enter">
          {children}
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen text-[var(--foreground)]">
      {/* Desktop sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:start-0 lg:block lg:h-screen lg:w-64">
        {navContent}
      </aside>

      {/* Mobile sidebar drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/55 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[82vw]">{navContent}</aside>
        </div>
      )}

      {/* Main content area */}
      <div className="flex min-w-0 flex-1 flex-col lg:ms-64">
        <header className="system-shell-header sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface)]/95 px-4 shadow-[0_1px_12px_rgba(20,12,8,.04)] backdrop-blur-md lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2 text-[var(--foreground)] shadow-sm hover:bg-[var(--surface-muted)] lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setPaletteQuery("");
                setPaletteOpen(true);
              }}
              className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)]/90 px-3 py-1.5 text-xs text-[var(--foreground-muted)] shadow-sm transition-colors hover:border-[var(--accent)]/50 hover:text-[var(--foreground)]"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t("nav.quickJump")}</span>
              <span className="sm:hidden">{t("nav.search")}</span>
              <kbd className="hidden rounded border border-[var(--border)] bg-[var(--surface-muted)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--foreground-muted)] md:inline">
                Ctrl K
              </kbd>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 text-xs">
            <LanguageSwitcher />
            <NotificationBell />
            {authSession && (
              <Link href="/account" className="hidden items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 shadow-sm hover:bg-[var(--surface-muted)] sm:flex">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--sidebar-bg)] text-xs font-black text-[var(--accent-soft)]">
                  {(sessionName.charAt(0) || "U").toUpperCase()}
                </div>
                <div className="max-w-32 leading-tight">
                  <div className="truncate font-bold text-[var(--foreground)]">{sessionName}</div>
                  <div className="truncate text-[10px] text-[var(--foreground-muted)]">{sessionRole}</div>
                </div>
              </Link>
            )}
            {pendingCount > 0 && (
              <button
                type="button"
                onClick={handleSync}
                disabled={syncing}
                className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-50"
              >
                <RefreshCw className={`h-3 w-3 ${syncing ? "animate-spin" : ""}`} />
                Sync ({pendingCount})
              </button>
            )}
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-medium ${
                apiStatus === "online"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : apiStatus === "offline"
                  ? "border-amber-200 bg-amber-50 text-amber-800"
                  : "border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-muted)]"
              }`}
            >
              {apiStatus === "online" ? (
                <Wifi className="h-3 w-3" />
              ) : (
                <WifiOff className="h-3 w-3" />
              )}
              {apiStatus === "online"
                ? t("status.online")
                : apiStatus === "offline"
                ? t("status.offline")
                : t("status.checking")}
            </span>
          </div>
        </header>

        <main className="system-shell-main flex-1 p-4 lg:p-8">
          <div key={pathname} className="page-route-enter">
            {children}
          </div>
        </main>
      </div>

      {/* Ctrl+K Command Palette */}
      {paletteOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-4 pt-20 backdrop-blur-[1px]"
          onClick={() => setPaletteOpen(false)}
        >
          <div
            className="w-full max-w-lg overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2.5 border-b border-[var(--border)] px-4 py-3">
              <Search className="h-4 w-4 text-[var(--foreground-muted)]" />
              <input
                type="text"
                autoFocus
                value={paletteQuery}
                onChange={(e) => setPaletteQuery(e.target.value)}
                placeholder={t("nav.searchPlaceholder")}
                className="flex-1 bg-transparent text-sm text-[var(--foreground)] outline-none placeholder:text-[var(--foreground-muted)]"
              />
              <button
                type="button"
                onClick={() => setPaletteOpen(false)}
                className="rounded-md border border-[var(--border)] px-1.5 py-0.5 text-[10px] text-[var(--foreground-muted)] hover:bg-[var(--surface-muted)]"
              >
                ESC
              </button>
            </div>

            <div className="max-h-80 overflow-y-auto p-2">
              {filteredQuick.length === 0 ? (
                <div className="py-8 text-center text-sm text-[var(--foreground-muted)]">
                  {t("nav.noMatches")}
                </div>
              ) : (
                filteredQuick.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setPaletteOpen(false);
                      router.push(item.href);
                    }}
                    className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-[var(--surface-muted)]"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-[var(--foreground)]">
                        {item.id === "dashboard"
                          ? t("nav.dashboard")
                          : item.id.startsWith("mod-")
                          ? translateModule(lang, item.id.replace("mod-", ""), "title", item.label)
                          : item.id.startsWith("tbl-")
                          ? translateTableLabel(lang, item.id.replace("tbl-", ""), item.label)
                          : item.label}
                      </div>
                      <div className="truncate text-xs text-[var(--foreground-muted)]">
                        {item.subtitle}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="rounded-full border border-[var(--border)] bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--accent)]">
                        {item.badge}
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 text-[var(--foreground-muted)]" />
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
