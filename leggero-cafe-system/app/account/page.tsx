"use client";

import { useEffect, useState } from "react";
import { UserRound, ShieldCheck, KeyRound, Save, AlertCircle, CheckCircle2 } from "lucide-react";
import { API_BASE_URL } from "@/lib/api";
import { getAuthHeaders, getAuthSession, saveAuthSession } from "@/lib/auth";

export default function AccountPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [roleName, setRoleName] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [password, setPassword] = useState("");
  const [currentPin, setCurrentPin] = useState("");
  const [pin, setPin] = useState("");

  async function loadAccount() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE_URL}/auth/me`, { headers: getAuthHeaders(), cache: "no-store" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.message || "Unable to load account");
      const user = body.user || {};
      setFullName(String(user.full_name || ""));
      setUsername(String(user.username || ""));
      setEmail(String(user.email || ""));
      setPhone(String(user.phone || ""));
      setRoleName(String(user.role_name || ""));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load account");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => void loadAccount(), 0);
    return () => window.clearTimeout(timer);
  }, []);

  async function saveAccount(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const payload: Record<string, string> = { full_name: fullName, username, email, phone };
      if (password) {
        payload.password = password;
        payload.current_password = currentPassword;
      }
      if (pin) {
        payload.pin = pin;
        payload.current_pin = currentPin;
      }

      const res = await fetch(`${API_BASE_URL}/auth/account`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...getAuthHeaders() },
        body: JSON.stringify(payload),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.message || "Unable to save account");

      const session = getAuthSession();
      if (session) {
        saveAuthSession({ ...session, user: body.user }, false);
      }
      setCurrentPassword("");
      setPassword("");
      setCurrentPin("");
      setPin("");
      setSuccess("Account updated successfully.");
      await loadAccount();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save account");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl" role="status" aria-live="polite">
        <div className="mb-6 space-y-2">
          <div className="h-8 w-48 animate-pulse rounded-lg bg-[var(--surface-muted)]" />
          <div className="h-4 w-72 max-w-full animate-pulse rounded-lg bg-[var(--surface-muted)]" />
        </div>
        <div className="h-28 animate-pulse rounded-2xl border border-[var(--border)] bg-[var(--surface)]" />
        <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(320px,.85fr)]">
          <div className="h-[420px] animate-pulse rounded-2xl border border-[var(--border)] bg-[var(--surface)]" />
          <div className="h-[420px] animate-pulse rounded-2xl border border-[var(--border)] bg-[var(--surface)]" />
        </div>
        <span className="sr-only">Loading account...</span>
      </div>
    );
  }

  const initials = fullName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join("")
    .toUpperCase() || "U";

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <header>
        <h1 className="text-2xl font-black tracking-tight text-[var(--foreground)] sm:text-[28px]">Account settings</h1>
        <p className="mt-1 text-sm text-[var(--foreground-muted)]">Manage your staff profile and sign-in credentials.</p>
      </header>

      <section
        aria-label="Account identity"
        className="relative overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]"
      >
        <div className="absolute inset-y-0 left-0 w-1.5 bg-[var(--accent)]" aria-hidden="true" />
        <div className="flex flex-col gap-4 px-5 py-5 pl-7 sm:flex-row sm:items-center sm:justify-between sm:px-7">
          <div className="flex min-w-0 items-center gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-[var(--border)] bg-[var(--accent-soft)] text-xl font-black tracking-[0.08em] text-[var(--accent)]">
              {initials}
            </div>
            <div className="min-w-0">
              <p className="truncate text-lg font-black text-[var(--foreground)]">{fullName || "My Account"}</p>
              <p className="mt-1 truncate text-sm text-[var(--foreground-muted)]">{username || "Staff account"}{email ? ` · ${email}` : ""}</p>
            </div>
          </div>
          <div className="flex w-fit items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-1.5 text-xs font-bold text-[var(--foreground)]">
            <ShieldCheck className="h-4 w-4 text-[var(--accent)]" />
            <span className="truncate">{roleName || "Staff"}</span>
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
          </div>
        </div>
      </section>

      {error && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div role="status" className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      <form onSubmit={saveAccount} className="grid gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(320px,.85fr)]">
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
          <div className="border-b border-[var(--border)] px-5 py-4 sm:px-6">
            <h2 className="flex items-center gap-2 text-base font-black text-[var(--foreground)]">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent-soft)]">
                <UserRound className="h-4 w-4 text-[var(--accent)]" />
              </span>
              Profile information
            </h2>
            <p className="mt-1.5 text-sm text-[var(--foreground-muted)]">Keep your staff details accurate and up to date.</p>
          </div>
          <div className="grid gap-4 p-5 sm:grid-cols-2 sm:px-6 sm:py-6">
            <label className="block sm:col-span-2">
              <span className="mb-2 block text-xs font-bold text-[var(--foreground)]">Full name</span>
              <input autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-3 text-sm text-[var(--foreground)] outline-none placeholder:text-[var(--foreground-muted)] focus:border-[var(--accent)] focus:ring-3 focus:ring-[var(--accent-soft)]" />
            </label>
            <label className="block">
              <span className="mb-2 block text-xs font-bold text-[var(--foreground)]">Username</span>
              <input autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-3 text-sm text-[var(--foreground)] outline-none placeholder:text-[var(--foreground-muted)] focus:border-[var(--accent)] focus:ring-3 focus:ring-[var(--accent-soft)]" />
            </label>
            <label className="block">
              <span className="mb-2 block text-xs font-bold text-[var(--foreground)]">Email</span>
              <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-3 text-sm text-[var(--foreground)] outline-none placeholder:text-[var(--foreground-muted)] focus:border-[var(--accent)] focus:ring-3 focus:ring-[var(--accent-soft)]" />
            </label>
            <label className="block sm:col-span-2">
              <span className="mb-2 block text-xs font-bold text-[var(--foreground)]">Phone</span>
              <input type="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-3 text-sm text-[var(--foreground)] outline-none placeholder:text-[var(--foreground-muted)] focus:border-[var(--accent)] focus:ring-3 focus:ring-[var(--accent-soft)]" />
            </label>
          </div>
        </section>

        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
          <div className="border-b border-[var(--border)] px-5 py-4 sm:px-6">
            <h2 className="flex items-center gap-2 text-base font-black text-[var(--foreground)]">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent-soft)]">
                <KeyRound className="h-4 w-4 text-[var(--accent)]" />
              </span>
              Security
            </h2>
          </div>
          <div className="divide-y divide-[var(--border)]">
            <div className="p-5 sm:px-6">
              <h3 className="text-sm font-black text-[var(--foreground)]">Change password</h3>
              <p className="mt-1 text-xs leading-relaxed text-[var(--foreground-muted)]">Enter both fields only when you want to replace your password.</p>
              <div className="mt-4 space-y-3">
                <label className="block">
                  <span className="mb-2 block text-xs font-bold text-[var(--foreground)]">Current password</span>
                  <input type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-3 text-sm text-[var(--foreground)] outline-none focus:border-[var(--accent)] focus:ring-3 focus:ring-[var(--accent-soft)]" />
                </label>
                <label className="block">
                  <span className="mb-2 block text-xs font-bold text-[var(--foreground)]">New password</span>
                  <input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-3 text-sm text-[var(--foreground)] outline-none focus:border-[var(--accent)] focus:ring-3 focus:ring-[var(--accent-soft)]" />
                </label>
              </div>
            </div>
            <div className="p-5 sm:px-6">
              <h3 className="text-sm font-black text-[var(--foreground)]">Change POS PIN</h3>
              <p className="mt-1 text-xs leading-relaxed text-[var(--foreground-muted)]">Use a 4–6 digit PIN for fast POS sign-in. Leave Current PIN blank when setting your PIN for the first time.</p>
              <div className="mt-4 space-y-3">
                <label className="block">
                  <span className="mb-2 block text-xs font-bold text-[var(--foreground)]">Current PIN</span>
                  <input type="password" inputMode="numeric" autoComplete="off" value={currentPin} onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, "").slice(0, 6))} className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-3 text-sm text-[var(--foreground)] outline-none focus:border-[var(--accent)] focus:ring-3 focus:ring-[var(--accent-soft)]" />
                </label>
                <label className="block">
                  <span className="mb-2 block text-xs font-bold text-[var(--foreground)]">New PIN</span>
                  <input type="password" inputMode="numeric" autoComplete="off" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))} className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-3 text-sm text-[var(--foreground)] outline-none focus:border-[var(--accent)] focus:ring-3 focus:ring-[var(--accent-soft)]" />
                </label>
              </div>
            </div>
          </div>
        </section>

        <div className="lg:col-span-2 flex items-center justify-end border-t border-[var(--border)] pt-5">
          <button type="submit" disabled={saving} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-3 text-sm font-bold text-white shadow-sm hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto">
            <Save className="h-4 w-4" />
            {saving ? "Saving..." : "Save account"}
          </button>
        </div>
      </form>
    </div>
  );
}
