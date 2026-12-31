"use client";

import { useEffect, useState } from "react";
import { Settings, Database, Save, CheckCircle2, Store, ShieldBan } from "lucide-react";
import { getModuleById } from "@/lib/tables";
import { translateModule, useLanguage } from "@/lib/i18n";
import { DataTableManager } from "@/components/DataTableManager";
import { ThemePicker } from "@/components/ThemePicker";
import { SoundSettings } from "@/components/SoundSettings";
import { LanguagePicker } from "@/components/LanguagePicker";
import { AuditBlockedPhones } from "@/components/AuditBlockedPhones";
import { LoginSecurityPanel } from "@/components/LoginSecurityPanel";
import { AppLockDevicesPanel } from "@/components/AppLockDevicesPanel";
import { getSessionRoleName } from "@/lib/auth";
import { getStoredJson, setStoredJson } from "@/lib/offlineStore";

interface CafeProfile {
  name: string;
  phone: string;
  address: string;
  currency: string;
  defaultDeliveryFee: string;
  defaultTaxRate: string;
  openingHours: string;
  deliveryPaymentInfo: string;
  featuredMessage: string;
}

const CAFE_PROFILE_KEY = "leggero:cafeProfile";

const DEFAULT_PROFILE: CafeProfile = {
  name: "Leggero Cafe",
  phone: "",
  address: "",
  currency: "IQD",
  defaultDeliveryFee: "2000",
  defaultTaxRate: "0",
  openingHours: "Sat–Thu: 11 AM – 2 AM · Friday: 2 PM – 2 AM",
  deliveryPaymentInfo: "Delivery and pickup available · Cash or card",
  featuredMessage: "Crafted daily for unhurried coffee moments.",
};

export default function SystemPage() {
  const mod = getModuleById("system");
  const { lang, t } = useLanguage();
  const [view, setView] = useState<"settings" | "audit" | "tables">("settings");
  const [profile, setProfile] = useState<CafeProfile>(DEFAULT_PROFILE);
  const [savedBanner, setSavedBanner] = useState(false);

  useEffect(() => {
    const saved = getStoredJson<CafeProfile>(CAFE_PROFILE_KEY, DEFAULT_PROFILE);
    const t0 = window.setTimeout(
      () => setProfile({ ...DEFAULT_PROFILE, ...saved }),
      0
    );
    return () => window.clearTimeout(t0);
  }, []);

  function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setStoredJson(CAFE_PROFILE_KEY, profile);
    setSavedBanner(true);
    setTimeout(() => setSavedBanner(false), 2600);
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--foreground)]">
            {translateModule(lang, mod.id, "title", mod.title)}
          </h1>
          <p className="mt-1 text-sm text-[#6c5848]">
            {translateModule(lang, mod.id, "description", mod.description)}
          </p>
        </div>

        <div className="inline-flex w-fit rounded-xl border border-[var(--border)] bg-white p-1 shadow-sm">
          <button
            type="button"
            onClick={() => setView("settings")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              view === "settings"
                ? "bg-[var(--accent)] text-white"
                : "text-[#4a372a] hover:bg-[var(--accent-soft)]"
            }`}
          >
            <Settings className="h-3.5 w-3.5" />
            Settings
          </button>
          <button
            type="button"
            onClick={() => setView("audit")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              view === "audit"
                ? "bg-[var(--accent)] text-white"
                : "text-[#4a372a] hover:bg-[var(--accent-soft)]"
            }`}
          >
            <ShieldBan className="h-3.5 w-3.5" />
            Audit &amp; Security
          </button>
          <button
            type="button"
            onClick={() => setView("tables")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              view === "tables"
                ? "bg-[var(--accent)] text-white"
                : "text-[#4a372a] hover:bg-[var(--accent-soft)]"
            }`}
          >
            <Database className="h-3.5 w-3.5" />
            {t("common.manageTables")} ({mod.tables.length})
          </button>
        </div>
      </div>

      {view === "settings" ? (
        <div className="space-y-6">
          {/* Cafe General Info Card */}
          <form
            onSubmit={handleSaveProfile}
            className="rounded-2xl border border-[var(--border)] bg-white p-5 shadow-sm"
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                  <Store className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-[var(--foreground)]">
                    Cafe Profile &amp; Defaults
                  </h2>
                  <p className="text-xs text-[#7c6a5c]">
                    Store name, contact information, and the default delivery fee
                  </p>
                </div>
              </div>
              {savedBanner && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 border border-emerald-200">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Saved
                </span>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#4a372a]">
                  Cafe Name
                </label>
                <input
                  value={profile.name}
                  onChange={(e) => setProfile((p) => ({ ...p, name: e.target.value }))}
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#4a372a]">
                  Phone
                </label>
                <input
                  value={profile.phone}
                  onChange={(e) => setProfile((p) => ({ ...p, phone: e.target.value }))}
                  placeholder="0770 000 0000"
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#4a372a]">
                  Address
                </label>
                <input
                  value={profile.address}
                  onChange={(e) => setProfile((p) => ({ ...p, address: e.target.value }))}
                  placeholder="Branch address"
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#4a372a]">
                  Default Delivery Fee (IQD)
                </label>
                <input
                  type="number"
                  min="0"
                  step="250"
                  value={profile.defaultDeliveryFee}
                  onChange={(e) =>
                    setProfile((p) => ({ ...p, defaultDeliveryFee: e.target.value }))
                  }
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2.5 text-sm font-semibold outline-none focus:border-[var(--accent)]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#4a372a]">
                  Currency
                </label>
                <input
                  value={profile.currency}
                  onChange={(e) => setProfile((p) => ({ ...p, currency: e.target.value.toUpperCase().slice(0, 8) }))}
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2.5 text-sm font-semibold outline-none focus:border-[var(--accent)]"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="mb-1 block text-xs font-semibold text-[#4a372a]">
                  Opening Hours
                </label>
                <input
                  value={profile.openingHours}
                  onChange={(e) => setProfile((p) => ({ ...p, openingHours: e.target.value }))}
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="mb-1 block text-xs font-semibold text-[#4a372a]">
                  Delivery &amp; Payment Info
                </label>
                <input
                  value={profile.deliveryPaymentInfo}
                  onChange={(e) => setProfile((p) => ({ ...p, deliveryPaymentInfo: e.target.value }))}
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="mb-1 block text-xs font-semibold text-[#4a372a]">
                  Featured Message
                </label>
                <input
                  value={profile.featuredMessage}
                  onChange={(e) => setProfile((p) => ({ ...p, featuredMessage: e.target.value }))}
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
                />
              </div>
            </div>
            <p className="mt-3 text-xs text-[#7c6a5c]">
              Orders currently use IQD and do not apply a configurable tax rate. Those inactive controls are hidden; any previously saved values are preserved.
            </p>

            <div className="mt-4 flex justify-end">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-[var(--accent-hover)]"
              >
                <Save className="h-3.5 w-3.5" />
                Save Settings
              </button>
            </div>
          </form>

          <LanguagePicker />

          <ThemePicker />

          <SoundSettings />
        </div>
      ) : view === "audit" ? (
        <div className="space-y-6">
          {["super admin", "superadmin"].includes(getSessionRoleName()) && <AppLockDevicesPanel />}
          <AuditBlockedPhones />
          <LoginSecurityPanel />
        </div>
      ) : (
        <DataTableManager tables={mod.tables} />
      )}
    </div>
  );
}
