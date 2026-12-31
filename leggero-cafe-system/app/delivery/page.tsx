"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ChefHat, ShoppingBag, Users, LogOut, Bike } from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import { NotificationBell } from "@/components/NotificationBell";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { DeliveryHub } from "@/components/DeliveryHub";
import { clearAuthSession, getSessionRoleName, isRestrictedOperationalRole } from "@/lib/auth";

const LOGO_URL =
  "https://talabat.dhmedia.io/image/talabat/restaurants/2639191957098386148.jpg?width=180";

export default function DeliveryPage() {
  const { t } = useLanguage();
  const router = useRouter();
  const restrictedRole = isRestrictedOperationalRole(getSessionRoleName());

  function logout() {
    clearAuthSession();
    router.replace("/login");
  }

  return (
    <div className="min-h-screen w-full bg-[#f6f2ed] text-[#211812]">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#211812]/95 px-4 py-3 text-white shadow-[0_12px_36px_rgba(33,24,18,.18)] backdrop-blur-xl lg:px-6">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            {!restrictedRole && (
              <Link
                href="/"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold hover:bg-white/10"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{t("nav.dashboard")}</span>
              </Link>
            )}
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 shrink-0 overflow-hidden rounded-xl border border-white/20 bg-white shadow-sm">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={LOGO_URL} alt="Leggero Cafe" className="h-full w-full object-cover" />
            </div>
            <div className="leading-tight">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Bike className="h-4 w-4 text-[#e9b949]" />
                {t("delivery.command")}
              </div>
              <div className="hidden text-[10px] text-[#cdbdb1] sm:block">{t("delivery.commandSub")}</div>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <LanguageSwitcher dark />
          <NotificationBell dark />
          {!restrictedRole && (
            <>
              <Link href="/waiter" className="hidden items-center gap-1.5 rounded-xl bg-white/5 px-3 py-2 text-xs font-medium hover:bg-white/10 md:inline-flex">
                <Users className="h-3.5 w-3.5" />Waiter
              </Link>
              <Link href="/orders" className="hidden items-center gap-1.5 rounded-xl bg-white/5 px-3 py-2 text-xs font-medium hover:bg-white/10 md:inline-flex">
                <ChefHat className="h-3.5 w-3.5" />{t("nav.kitchen")}
              </Link>
              <Link href="/pos" className="inline-flex items-center gap-1.5 rounded-xl bg-[#e9b949] px-3 py-2 text-xs font-bold text-[#211812] hover:bg-[#f3ca67]">
                <ShoppingBag className="h-3.5 w-3.5" /><span className="hidden sm:inline">POS</span>
              </Link>
            </>
          )}
          {restrictedRole && (
            <button type="button" onClick={logout} className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500 px-3 py-2 text-xs font-bold text-white hover:bg-rose-600">
              <LogOut className="h-3.5 w-3.5" /><span className="hidden sm:inline">{t("login.signOut")}</span>
            </button>
          )}
        </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1600px] p-3 sm:p-5 lg:p-6">
        <DeliveryHub />
      </main>
    </div>
  );
}
