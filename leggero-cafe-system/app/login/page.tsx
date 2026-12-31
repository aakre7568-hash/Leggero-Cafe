"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  AlertCircle,
  KeyRound,
  User,
  CheckCircle2,
  ChefHat,
  Armchair,
  Palette,
  Delete,
} from "lucide-react";
import { API_BASE_URL } from "@/lib/api";
import { saveAuthSession } from "@/lib/auth";
import {
  APP_LOCK_PIN_KEY,
  APP_LOCK_UNLOCKED_KEY,
  DEFAULT_APP_PIN,
  getAppLockDeviceId,
  hashAppPin,
} from "@/lib/appLock";
import { useLanguage } from "@/lib/i18n";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";

const LOGO_URL =
  "https://talabat.dhmedia.io/image/talabat/restaurants/2639191957098386148.jpg?width=180";

export default function LoginPage() {
  const router = useRouter();
  const { t } = useLanguage();

  const [appLockReady, setAppLockReady] = useState(false);
  const [appLockView, setAppLockView] = useState<"setup" | "unlock" | "blocked" | null>(null);
  const [appLockPin, setAppLockPin] = useState("");
  const [appLockError, setAppLockError] = useState<string | null>(null);
  const [appLockBusy, setAppLockBusy] = useState(false);
  const [appLockAttemptsRemaining, setAppLockAttemptsRemaining] = useState(3);

  const [mode, setMode] = useState<"account" | "pin">("account");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [pin, setPin] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    const initializeAppLock = window.setTimeout(async () => {
      const savedHash = window.localStorage.getItem(APP_LOCK_PIN_KEY);
      const deviceId = getAppLockDeviceId();
      let serverConfigured = Boolean(savedHash);
      let serverBlocked = false;
      try {
        const response = await fetch(`${API_BASE_URL}/app_lock/status`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ device_id: deviceId }),
        });
        if (response.ok) {
          const status = await response.json();
          serverConfigured = Boolean(status.configured);
          serverBlocked = Boolean(status.blocked);
          setAppLockAttemptsRemaining(
            status.blocked ? 0 : Math.max(0, 3 - Number(status.failed_attempts || 0))
          );
        }
      } catch {
        // Local browser state remains available if the API is temporarily offline.
      }

      if (serverBlocked) {
        window.location.replace("/blocked");
        return;
      } else if (!savedHash && !serverConfigured) {
        setAppLockView("setup");
      } else if (window.sessionStorage.getItem(APP_LOCK_UNLOCKED_KEY) === "true") {
        setAppLockView(null);
      } else {
        setAppLockView("unlock");
      }
      setAppLockReady(true);
    }, 0);

    return () => window.clearTimeout(initializeAppLock);
  }, []);

  async function completeAppLockSetup() {
    setAppLockError(null);
    if (!/^\d{6}$/.test(appLockPin)) {
      setAppLockError("Enter exactly 6 digits.");
      return;
    }

    setAppLockBusy(true);
    try {
      const pinHash = await hashAppPin(appLockPin);
      const response = await fetch(`${API_BASE_URL}/app_lock/setup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ device_id: getAppLockDeviceId(), pin_hash: pinHash }),
      });
      if (!response.ok) {
        throw new Error("Could not register this browser.");
      }
      window.localStorage.setItem(APP_LOCK_PIN_KEY, pinHash);
      window.sessionStorage.setItem(APP_LOCK_UNLOCKED_KEY, "true");
      setAppLockPin("");
      setAppLockView(null);
    } catch {
      setAppLockError("This browser cannot enable PIN security. Use HTTPS or localhost.");
    } finally {
      setAppLockBusy(false);
    }
  }

  async function unlockApp() {
    setAppLockError(null);
    if (!/^\d{6}$/.test(appLockPin)) {
      setAppLockError("Enter exactly 6 digits.");
      return;
    }

    setAppLockBusy(true);
    try {
      const pinHash = await hashAppPin(appLockPin);
      const response = await fetch(`${API_BASE_URL}/app_lock/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ device_id: getAppLockDeviceId(), pin_hash: pinHash }),
      });
      const body = await response.json().catch(() => null);
      if (response.status === 423) {
        setAppLockAttemptsRemaining(0);
        setAppLockPin("");
        window.location.replace("/blocked");
        return;
      }
      if (!response.ok) {
        const failedAttempts = Number(body?.failed_attempts);
        const remainingFromResponse = Number(body?.attempts_remaining);
        const remaining =
          Number.isFinite(remainingFromResponse) && remainingFromResponse >= 0
            ? remainingFromResponse
            : Number.isFinite(failedAttempts)
              ? Math.max(0, 3 - failedAttempts)
              : Math.max(0, appLockAttemptsRemaining - 1);
        setAppLockAttemptsRemaining(remaining);
        setAppLockError(
          `Incorrect PIN. ${remaining} attempt${remaining === 1 ? "" : "s"} remaining.`
        );
        setAppLockPin("");
        return;
      }
      window.sessionStorage.setItem(APP_LOCK_UNLOCKED_KEY, "true");
      setAppLockPin("");
      setAppLockView(null);
    } catch {
      setAppLockError("Unable to verify the PIN.");
    } finally {
      setAppLockBusy(false);
    }
  }

  function pressAppLockDigit(digit: string) {
    if (appLockBusy || appLockPin.length >= 6) return;
    if (appLockView !== "setup" && appLockAttemptsRemaining <= 0) return;
    setAppLockError(null);
    setAppLockPin((current) => current + digit);
  }

  if (!appLockReady) {
    return (
      <div className="grid min-h-screen place-items-center bg-[var(--background)]">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-[var(--border)] border-t-[var(--accent)]" />
      </div>
    );
  }

  if (appLockView) {
    const isSetup = appLockView === "setup";
    if (appLockView === "blocked") {
      return (
        <main className="relative grid min-h-screen place-items-center overflow-hidden bg-[#17110e] p-5">
          <div className="pointer-events-none absolute -left-28 top-10 h-96 w-96 rounded-full bg-amber-500/10 blur-3xl" />
          <div className="pointer-events-none absolute -right-28 bottom-0 h-96 w-96 rounded-full bg-orange-700/10 blur-3xl" />
          <section className="relative w-full max-w-md rounded-[2rem] border border-white/10 bg-white/[0.96] p-8 text-center shadow-2xl">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-rose-600 text-white shadow-lg shadow-rose-600/25">
              <Lock className="h-8 w-8" />
            </div>
            <p className="mt-6 text-[11px] font-bold uppercase tracking-[0.24em] text-rose-600">Security lock</p>
            <h1 className="mt-2 text-3xl font-bold text-[#271b15]">Device blocked</h1>
            <p className="mx-auto mt-3 max-w-xs text-sm leading-6 text-[#75665d]">
              Three incorrect PIN attempts were detected. Only a Super Admin can restore access.
            </p>
            <a
              href="/menu"
              className="mt-7 inline-flex w-full items-center justify-center rounded-xl bg-[#32241d] px-4 py-3.5 text-sm font-bold text-white transition hover:bg-[#472f25]"
            >
              Continue to public menu
            </a>
          </section>
        </main>
      );
    }
    return (
      <main className="relative min-h-screen overflow-hidden bg-[#efe8df]">
        <div className="pointer-events-none absolute -left-40 -top-48 h-[34rem] w-[34rem] rounded-full bg-amber-300/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-56 right-[-8rem] h-[38rem] w-[38rem] rounded-full bg-[#bd8d72]/20 blur-3xl" />
        <div className="relative grid min-h-screen lg:grid-cols-[0.88fr_1.12fr]">
          <aside className="hidden flex-col justify-between bg-[#211711] p-12 text-white lg:flex">
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={LOGO_URL} alt="Leggero Cafe" className="h-12 w-12 rounded-2xl object-cover ring-1 ring-white/20" />
              <div>
                <div className="font-bold">Leggero Cafe</div>
                <div className="text-[10px] uppercase tracking-[0.22em] text-[#bdaea4]">Management system</div>
              </div>
            </div>
            <div className="max-w-md">
              <p className="text-[11px] font-bold uppercase tracking-[0.28em] text-amber-300">Protected workspace</p>
              <h2 className="mt-4 text-5xl font-semibold leading-[1.05]">A secure start to every service.</h2>
              <p className="mt-5 text-sm leading-7 text-[#cbbfb7]">This browser PIN protects access before the café account login.</p>
            </div>
            <p className="text-xs text-[#88786e]">Leggero Cafe · Authorized devices only</p>
          </aside>

          <section className="flex items-center justify-center p-5 sm:p-8">
            <div className="w-full max-w-[430px] rounded-[2rem] border border-white/70 bg-white/90 p-6 shadow-[0_24px_70px_rgba(62,43,31,0.16)] backdrop-blur sm:p-8">
              <div className="flex items-center justify-between">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#32241d] text-white shadow-lg">
                  <KeyRound className="h-6 w-6" />
                </div>
                <div className="rounded-full bg-[#f3eee8] px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-[#75665d]">Secure access</div>
              </div>
              <h1 className="mt-6 text-3xl font-bold tracking-tight text-[#271b15]">
                {isSetup ? "Set browser PIN" : "Welcome back"}
              </h1>
              <p className="mt-2 text-sm leading-6 text-[#75665d]">
                {isSetup ? "Create or confirm the 6-digit PIN for this browser." : "Enter your browser PIN to continue."}
              </p>

              {isSetup && (
                <div className="mt-5 flex items-center justify-between rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3">
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-amber-700">Default PIN · first setup</div>
                    <div className="mt-1 font-mono text-xl font-bold tracking-[0.28em] text-[#4b2d12]">{DEFAULT_APP_PIN}</div>
                  </div>
                  <button type="button" onClick={() => setAppLockPin(DEFAULT_APP_PIN)} className="rounded-lg bg-white px-3 py-2 text-xs font-bold text-amber-800 shadow-sm">
                    Use
                  </button>
                </div>
              )}

              <div className="mt-6 flex justify-center gap-3" aria-label={`${appLockPin.length} of 6 digits entered`}>
                {[0, 1, 2, 3, 4, 5].map((index) => (
                  <span key={index} className={`h-3 w-3 rounded-full border transition-all ${index < appLockPin.length ? "scale-110 border-[#32241d] bg-[#32241d]" : "border-[#cfc2b7] bg-[#f5f1ed]"}`} />
                ))}
              </div>

              {!isSetup && (
                <div className="mt-4 flex items-center justify-center gap-1.5 text-[11px] font-semibold text-[#75665d]">
                  {[0, 1, 2].map((index) => (
                    <span key={index} className={`h-1.5 w-8 rounded-full ${index < appLockAttemptsRemaining ? "bg-emerald-500" : "bg-[#d8d0c8]"}`} />
                  ))}
                  <span className="ms-1">{appLockAttemptsRemaining} attempts left</span>
                </div>
              )}

              {appLockError && (
                <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-center text-xs font-semibold text-rose-700">
                  {appLockError}
                </div>
              )}

              <div className="mt-5 grid grid-cols-3 gap-2.5">
                {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((digit) => (
                  <button
                    key={digit}
                    type="button"
                    onClick={() => pressAppLockDigit(digit)}
                    className="h-14 rounded-2xl border border-[#dfd5cc] bg-[#faf8f5] text-lg font-bold text-[#32241d] shadow-sm transition hover:border-[#32241d]/30 hover:bg-white active:scale-95"
                  >
                    {digit}
                  </button>
                ))}
                <button type="button" onClick={() => setAppLockPin("")} className="h-14 rounded-2xl text-xs font-bold text-[#75665d] hover:bg-[#f3eee8]">Clear</button>
                <button type="button" onClick={() => pressAppLockDigit("0")} className="h-14 rounded-2xl border border-[#dfd5cc] bg-[#faf8f5] text-lg font-bold text-[#32241d] shadow-sm active:scale-95">0</button>
                <button type="button" onClick={() => setAppLockPin((current) => current.slice(0, -1))} className="h-14 rounded-2xl text-xs font-bold text-[#75665d] hover:bg-[#f3eee8]">Delete</button>
              </div>

              <button
                type="button"
                disabled={appLockBusy || appLockPin.length !== 6 || (!isSetup && appLockAttemptsRemaining <= 0)}
                onClick={() => void (isSetup ? completeAppLockSetup() : unlockApp())}
                className="mt-5 w-full rounded-xl bg-[#32241d] py-3.5 text-sm font-bold text-white shadow-lg shadow-[#32241d]/20 transition hover:bg-[#4a352a] disabled:cursor-not-allowed disabled:opacity-40"
              >
                {appLockBusy ? "Verifying..." : isSetup ? "Save PIN and continue" : "Unlock system"}
              </button>
            </div>
          </section>
        </div>
      </main>
    );
  }

  function saveSession(token: string, user: Record<string, unknown>) {
    if (!token) throw new Error("The server did not return an authentication token.");
    saveAuthSession({ token, user, signedInAt: new Date().toISOString() }, remember);
  }

  async function handleAccountLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    if (!identifier.trim() || !password) {
      setError("Please enter your email/username and password.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`${API_BASE_URL}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: identifier.trim(), password }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(
          (body && typeof body === "object" && "message" in body && String(body.message)) ||
            "Sign in failed. Please check your credentials."
        );
      }

      saveSession(String(body.token || ""), (body.user || {}) as Record<string, unknown>);
      const roleName = String(body.user?.role_name || "").toLowerCase();
      const target =
        roleName.includes("chef") || roleName.includes("kitchen")
          ? "/orders"
          : roleName.includes("waiter")
          ? "/waiter"
          : roleName.includes("cashier")
          ? "/pos"
          : "/";
      setSuccessMsg(`Welcome, ${String(body.user?.full_name || body.user?.username || "")}!`);
      window.setTimeout(() => router.push(target), 450);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign in failed.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePinLogin(pinValue = pin) {
    setError(null);
    setSuccessMsg(null);
    if (!identifier.trim()) {
      setError("Please enter your email or username first.");
      return;
    }
    if (pinValue.length < 4) {
      setError("Please enter at least 4 digits.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`${API_BASE_URL}/auth/pin`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: identifier.trim(), pin: pinValue }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(
          (body && typeof body === "object" && "message" in body && String(body.message)) ||
            "Invalid POS PIN."
        );
      }

      saveSession(String(body.token || ""), (body.user || {}) as Record<string, unknown>);
      const roleName = String(body.user?.role_name || "").toLowerCase();
      const target =
        roleName.includes("chef") || roleName.includes("kitchen")
          ? "/orders"
          : roleName.includes("waiter")
          ? "/waiter"
          : "/pos";
      setSuccessMsg(`Unlocked for ${String(body.user?.full_name || body.user?.username || "")}!`);
      window.setTimeout(() => router.push(target), 450);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid POS PIN.");
      setPin("");
    } finally {
      setSubmitting(false);
    }
  }

  function pressDigit(d: string) {
    if (submitting || pin.length >= 6) return;
    setError(null);
    setPin((prev) => prev + d);
  }

  return (
    <div className="grid min-h-screen w-full bg-[var(--background)] lg:grid-cols-[1.1fr_1fr]">
      {/* Left Brand Showcase Panel */}
      <div className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-[#18110d] via-[#2b1e17] to-[var(--accent)] p-10 text-white lg:flex xl:p-14">
        {/* Soft decorative ambient glows */}
        <div className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-white/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -right-24 h-96 w-96 rounded-full bg-amber-200/10 blur-3xl" />

        {/* Logo + Brand header */}
        <div className="relative flex items-center gap-4">
          <div className="h-14 w-14 overflow-hidden rounded-2xl border-2 border-white/25 bg-white p-0.5 shadow-xl">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={LOGO_URL}
              alt="Leggero Cafe Logo"
              className="h-full w-full rounded-[13px] object-cover"
            />
          </div>
          <div>
            <div className="text-xl font-bold tracking-wide text-white">
              {t("app.name")}
            </div>
            <div className="text-xs font-medium uppercase tracking-[0.18em] text-[#e2d4c6]">
              {t("app.tagline")}
            </div>
          </div>
        </div>

        {/* Center Hero Copy + Feature Highlights */}
        <div className="relative max-w-lg space-y-6">
          <div className="space-y-3">
            <h1 className="text-3xl font-bold leading-tight tracking-tight xl:text-4xl">
              {t("login.brandHeadline")}
            </h1>
            <p className="text-sm leading-relaxed text-[#e6d8ca]">
              {t("login.brandSub")}
            </p>
          </div>

          <div className="space-y-3 pt-2">
            {[
              { icon: Armchair, label: t("login.feature1") },
              { icon: ChefHat, label: t("login.feature2") },
              { icon: Palette, label: t("login.feature3") },
            ].map(({ icon: Icon, label }) => (
              <div
                key={label}
                className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/10 px-4 py-3 text-sm font-medium text-[#f8f2ec] backdrop-blur-sm"
              >
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/15">
                  <Icon className="h-4 w-4 text-amber-200" />
                </div>
                <span>{label}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Footer note */}
        <div className="relative flex items-center justify-between text-xs text-[#d6c7b8]">
          <span>&copy; 2026 {t("app.name")}</span>
          <span>{t("login.protectedNote")}</span>
        </div>
      </div>

      {/* Right Sign-In Column */}
      <div className="relative flex flex-col justify-between p-5 sm:p-8 lg:p-12">
        {/* Top bar with Language Switcher */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 lg:hidden">
            <div className="h-10 w-10 overflow-hidden rounded-xl border border-[var(--border)] bg-white shadow-sm">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={LOGO_URL}
                alt="Leggero Cafe Logo"
                className="h-full w-full object-cover"
              />
            </div>
            <div>
              <div className="text-sm font-bold text-[var(--foreground)]">
                {t("app.name")}
              </div>
              <div className="text-[10px] text-[#7c6a5c]">{t("app.tagline")}</div>
            </div>
          </div>
          <div className="ms-auto">
            <LanguageSwitcher />
          </div>
        </div>

        {/* Centered Auth Card */}
        <div className="mx-auto my-8 w-full max-w-md">
          <div className="overflow-hidden rounded-3xl border border-[var(--border)] bg-white p-6 shadow-xl sm:p-8">
            {/* Logo Badge */}
            <div className="mb-6 flex flex-col items-center text-center">
              <div className="h-20 w-20 overflow-hidden rounded-2xl border border-[var(--border)] bg-white p-1 shadow-md">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={LOGO_URL}
                  alt="Leggero Cafe"
                  className="h-full w-full rounded-xl object-cover"
                />
              </div>
              <h2 className="mt-4 text-2xl font-bold tracking-tight text-[var(--foreground)]">
                {t("login.title")}
              </h2>
              <p className="mt-1 text-sm text-[#7c6a5c]">{t("login.subtitle")}</p>
            </div>

            {/* Mode Switch: Account vs POS PIN */}
            <div className="mb-5 grid grid-cols-2 gap-1.5 rounded-2xl border border-[var(--border)] bg-[var(--background)] p-1">
              <button
                type="button"
                onClick={() => {
                  setMode("account");
                  setError(null);
                  setSuccessMsg(null);
                }}
                className={`inline-flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-semibold transition-all ${
                  mode === "account"
                    ? "bg-[var(--accent)] text-white shadow-sm"
                    : "text-[#6c5848] hover:text-[var(--foreground)]"
                }`}
              >
                <User className="h-3.5 w-3.5" />
                {t("login.tabAccount")}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("pin");
                  setError(null);
                  setSuccessMsg(null);
                }}
                className={`inline-flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-semibold transition-all ${
                  mode === "pin"
                    ? "bg-[var(--accent)] text-white shadow-sm"
                    : "text-[#6c5848] hover:text-[var(--foreground)]"
                }`}
              >
                <KeyRound className="h-3.5 w-3.5" />
                {t("login.tabPin")}
              </button>
            </div>

            {/* Feedback banners */}
            {error && (
              <div className="mb-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {successMsg && (
              <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-700">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{successMsg}</span>
              </div>
            )}

            {mode === "account" ? (
              <form onSubmit={handleAccountLogin} className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#4a372a]">
                    {t("login.identifier")}
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9a897a]" />
                    <input
                      type="text"
                      autoComplete="username"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder={t("login.identifierPlaceholder")}
                      className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] py-2.5 ps-10 pe-3 text-sm text-[var(--foreground)] outline-none transition-colors focus:border-[var(--accent)] focus:bg-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#4a372a]">
                    {t("login.password")}
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9a897a]" />
                    <input
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={t("login.passwordPlaceholder")}
                      className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] py-2.5 ps-10 pe-10 text-sm text-[var(--foreground)] outline-none transition-colors focus:border-[var(--accent)] focus:bg-white"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      className="absolute end-3 top-1/2 -translate-y-1/2 text-[#8e7d70] hover:text-[var(--foreground)]"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <label className="flex cursor-pointer items-center gap-2 text-xs text-[#6c5848]">
                  <input
                    type="checkbox"
                    checked={remember}
                    onChange={(e) => setRemember(e.target.checked)}
                    className="h-4 w-4 rounded accent-[var(--accent)]"
                  />
                  <span>{t("login.remember")}</span>
                </label>

                <button
                  type="submit"
                  disabled={submitting}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] py-3 text-sm font-bold text-white shadow-md transition-all hover:bg-[var(--accent-hover)] active:scale-[0.99] disabled:opacity-60"
                >
                  <span>{submitting ? t("login.signingIn") : t("login.signIn")}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>
            ) : (
              <div className="space-y-4">
                <div className="text-center">
                  <div className="text-xs font-semibold text-[#4a372a]">
                    {t("login.pinTitle")}
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-[#4a372a]">
                      Email or username
                    </label>
                    <div className="relative">
                      <User className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9a897a]" />
                      <input
                        type="text"
                        autoComplete="username"
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        placeholder="Enter your email or username"
                        className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] py-2.5 ps-10 pe-3 text-sm text-[var(--foreground)] outline-none transition-colors focus:border-[var(--accent)] focus:bg-white"
                      />
                    </div>
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#8e7d70]">
                    {t("login.pinHint")}
                  </div>
                </div>

                {/* PIN dots display */}
                <div className="flex items-center justify-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--background)] py-4">
                  {[0, 1, 2, 3, 4, 5].map((i) => (
                    <span
                      key={i}
                      className={`h-3.5 w-3.5 rounded-full transition-all ${
                        i < pin.length
                          ? "scale-110 bg-[var(--accent)]"
                          : "bg-[var(--border)]"
                      }`}
                    />
                  ))}
                </div>

                {/* Numeric Keypad */}
                <div className="grid grid-cols-3 gap-2">
                  {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((digit) => (
                    <button
                      key={digit}
                      type="button"
                      onClick={() => pressDigit(digit)}
                      className="rounded-xl border border-[var(--border)] bg-[var(--background)] py-3 text-lg font-semibold text-[var(--foreground)] transition-colors hover:bg-[var(--accent-soft)] active:scale-95"
                    >
                      {digit}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setPin("")}
                    className="rounded-xl border border-[var(--border)] bg-white py-3 text-xs font-semibold text-[#7c6a5c] hover:bg-rose-50 hover:text-rose-600"
                  >
                    {t("common.clear")}
                  </button>
                  <button
                    type="button"
                    onClick={() => pressDigit("0")}
                    className="rounded-xl border border-[var(--border)] bg-[var(--background)] py-3 text-lg font-semibold text-[var(--foreground)] transition-colors hover:bg-[var(--accent-soft)] active:scale-95"
                  >
                    0
                  </button>
                  <button
                    type="button"
                    onClick={() => setPin((prev) => prev.slice(0, -1))}
                    className="flex items-center justify-center rounded-xl border border-[var(--border)] bg-white py-3 text-[#6c5848] hover:bg-[var(--accent-soft)]"
                    aria-label="Backspace"
                  >
                    <Delete className="h-5 w-5" />
                  </button>
                </div>

                <button
                  type="button"
                  disabled={submitting || !identifier.trim() || pin.length < 4}
                  onClick={() => void handlePinLogin()}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] py-3 text-sm font-bold text-white shadow-md transition-all hover:bg-[var(--accent-hover)] disabled:opacity-50"
                >
                  <span>{submitting ? t("login.signingIn") : t("login.unlockPos")}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            )}

          </div>
        </div>

        {/* Bottom mobile note */}
        <div className="text-center text-xs text-[#8e7d70] lg:hidden">
          &copy; 2026 {t("app.name")} · {t("login.protectedNote")}
        </div>
      </div>
    </div>
  );
}
