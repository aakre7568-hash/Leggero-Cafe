"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, CheckCircle2, KeyRound, Save, UserRound, X } from "lucide-react";
import { API_BASE_URL } from "@/lib/api";
import { getAuthHeaders, getAuthSession, saveAuthSession } from "@/lib/auth";
import { lockPageScroll } from "@/lib/scrollLock";

interface AccountSettingsModalProps {
  open: boolean;
  onClose: () => void;
}

export function AccountSettingsModal({ open, onClose }: AccountSettingsModalProps) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [roleName, setRoleName] = useState("");
  const [hasPin, setHasPin] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [password, setPassword] = useState("");
  const [currentPin, setCurrentPin] = useState("");
  const [pin, setPin] = useState("");

  useEffect(() => {
    if (!open) return;
    const unlock = lockPageScroll();
    let active = true;
    setLoading(true);
    setError(null);
    setSuccess(null);
    fetch(`${API_BASE_URL}/auth/me`, {
      headers: getAuthHeaders(),
      cache: "no-store",
    })
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        if (!res.ok) throw new Error(body?.message || "Unable to load account");
        if (!active) return;
        const user = body?.user || {};
        setFullName(String(user.full_name || ""));
        setUsername(String(user.username || ""));
        setEmail(String(user.email || ""));
        setPhone(String(user.phone || ""));
        setRoleName(String(user.role_name || ""));
        setHasPin(user.has_pin === true);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Unable to load account");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      unlock();
    };
  }, [open]);

  async function saveAccount(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    if (password && !currentPassword) {
      setError("Current password is required to change your password.");
      setSaving(false);
      return;
    }
    if (pin && hasPin && !currentPin) {
      setError("Current PIN is required to change an existing PIN. Leave it blank only for first-time PIN setup.");
      setSaving(false);
      return;
    }
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 12000);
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
        signal: controller.signal,
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.message || "Unable to save account");
      const session = getAuthSession();
      if (session) {
        saveAuthSession({ ...session, user: body.user }, false);
      }
      setCurrentPassword("");
      setPassword("");
      setCurrentPin("");
      setPin("");
      setRoleName(String(body.user?.role_name || roleName));
      setHasPin(body.user?.has_pin === true);
      setSuccess("Account updated successfully.");
    } catch (err) {
      setError(
        err instanceof DOMException && err.name === "AbortError"
          ? "Account save timed out. Check the backend connection and try again."
          : err instanceof Error
          ? err.message
          : "Unable to save account"
      );
    } finally {
      window.clearTimeout(timeout);
      setSaving(false);
    }
  }

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/55 p-4 backdrop-blur-[1px]">
      <form
        onSubmit={saveAccount}
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--sidebar-bg)] px-5 py-4 text-white">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold">
              <UserRound className="h-4 w-4" />
              Account settings
            </h2>
            <p className="mt-1 text-xs text-[#cbbcae]">
              {roleName ? `${roleName} · ` : ""}Change your own profile, password, and POS PIN.
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-[#cbbcae] hover:bg-white/10">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {loading ? (
            <div className="py-10 text-center text-sm text-[var(--foreground-muted)]">Loading account...</div>
          ) : (
            <>
              {error && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}
              {success && (
                <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-700">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{success}</span>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block sm:col-span-2">
                  <span className="mb-1.5 block text-xs font-bold">Full name</span>
                  <input value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full rounded-xl border border-[var(--border)] px-3 py-2.5 text-sm" />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-bold">Username</span>
                  <input value={username} onChange={(e) => setUsername(e.target.value)} className="w-full rounded-xl border border-[var(--border)] px-3 py-2.5 text-sm" />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-bold">Email</span>
                  <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full rounded-xl border border-[var(--border)] px-3 py-2.5 text-sm" />
                </label>
                <label className="block sm:col-span-2">
                  <span className="mb-1.5 block text-xs font-bold">Phone</span>
                  <input value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full rounded-xl border border-[var(--border)] px-3 py-2.5 text-sm" />
                </label>
              </div>

              <div className="grid gap-4 rounded-xl border border-[var(--border)] p-4 sm:grid-cols-2">
                <div>
                  <h3 className="flex items-center gap-2 text-sm font-bold">
                    <KeyRound className="h-4 w-4" />
                    Change password
                  </h3>
                  <div className="mt-3 space-y-3">
                    <input type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} placeholder="Current password" className="w-full rounded-xl border border-[var(--border)] px-3 py-2.5 text-sm" />
                    <input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="New password" className="w-full rounded-xl border border-[var(--border)] px-3 py-2.5 text-sm" />
                  </div>
                </div>
                <div>
                  <h3 className="flex items-center gap-2 text-sm font-bold">
                    <KeyRound className="h-4 w-4" />
                    Change POS PIN
                  </h3>
                  <p className="mt-1 text-[11px] text-[var(--foreground-muted)]">Leave Current PIN blank for first-time PIN setup.</p>
                  <div className="mt-3 space-y-3">
                    <input type="password" inputMode="numeric" autoComplete="off" value={currentPin} onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="Current PIN" className="w-full rounded-xl border border-[var(--border)] px-3 py-2.5 text-sm" />
                    <input type="password" inputMode="numeric" autoComplete="off" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="New 4–6 digit PIN" className="w-full rounded-xl border border-[var(--border)] px-3 py-2.5 text-sm" />
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[var(--border)] px-5 py-4">
          <button type="button" onClick={onClose} className="rounded-xl border border-[var(--border)] px-4 py-2.5 text-sm font-semibold">
            Close
          </button>
          <button type="submit" disabled={loading || saving} className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50">
            <Save className="h-4 w-4" />
            {saving ? "Saving..." : "Save settings"}
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}
