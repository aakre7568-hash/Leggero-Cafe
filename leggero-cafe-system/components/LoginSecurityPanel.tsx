"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock3,
  LockKeyhole,
  RefreshCw,
  ShieldAlert,
  Unlock,
} from "lucide-react";
import { api } from "@/lib/api";

type Row = Record<string, unknown>;

function comparableIp(value: unknown): string {
  const address = String(value ?? "").trim().toLowerCase();
  const normalized = address.replace(/\/(?:32|128)$/, "");
  return normalized.startsWith("::ffff:")
    ? normalized.slice(7)
    : normalized;
}

function loginMethodLabel(value: unknown): string {
  switch (String(value ?? "")) {
    case "staff_password":
      return "Staff password";
    case "staff_pin":
      return "POS PIN";
    case "customer_password":
      return "Customer password";
    case "customer_signup":
      return "Customer sign-up";
    default:
      return String(value ?? "Unknown");
  }
}

function accountLabel(row: Row): string {
  const user = row.user && typeof row.user === "object" ? (row.user as Row) : null;
  const customer =
    row.customer && typeof row.customer === "object" ? (row.customer as Row) : null;
  return String(
    user?.full_name ||
      user?.username ||
      customer?.full_name ||
      row.user_id ||
      row.customer_id ||
      "Unknown account"
  );
}

export function LoginSecurityPanel() {
  const [history, setHistory] = useState<Row[]>([]);
  const [blockedIps, setBlockedIps] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [offlineData, setOfflineData] = useState(false);
  const [saving, setSaving] = useState(false);
  const [ipInput, setIpInput] = useState("");
  const [reasonInput, setReasonInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    setOfflineData(false);
    try {
      const [historyResponse, blockedResponse] = await Promise.all([
        api.list("login_history", {
          limit: 200,
          orderBy: "created_at",
          order: "desc",
        }),
        api.list("blocked_ips", {
          limit: 500,
          orderBy: "created_at",
          order: "desc",
        }),
      ]);
      setHistory(historyResponse.data || []);
      setBlockedIps(blockedResponse.data || []);
      setOfflineData(Boolean(historyResponse.offline || blockedResponse.offline));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load login security data");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadData(), 0);
    return () => window.clearTimeout(timer);
  }, [loadData]);

  async function handleBlockIp(e: React.FormEvent) {
    e.preventDefault();
    if (!ipInput.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await api.blockIp({
        ip_address: ipInput.trim(),
        reason: reasonInput.trim() || "Blocked by administrator",
      });
      setIpInput("");
      setReasonInput("");
      setToast("IP address blocked. New sign-ins from it are denied.");
      window.setTimeout(() => setToast(null), 2800);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not block this IP address");
    } finally {
      setSaving(false);
    }
  }

  async function handleUnblockIp(row: Row) {
    if (!row.id) return;
    setSaving(true);
    setError(null);
    try {
      await api.unblockIp(String(row.id), row);
      setToast("IP address unblocked.");
      window.setTimeout(() => setToast(null), 2800);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not unblock this IP address");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 shadow-lg">
          <CheckCircle2 className="h-4 w-4" />
          <span>{toast}</span>
        </div>
      )}

      {error && (
        <div role="alert" className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {offlineData && (
        <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Offline: showing cached login-security data. New login attempts and IP blocks cannot be confirmed.
        </div>
      )}

      <section className="rounded-2xl border border-[var(--border)] bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
              <Clock3 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[var(--foreground)]">
                Login History
              </h2>
              <p className="text-xs text-[#7c6a5c]">
                Successful and failed staff, POS PIN, customer sign-in, and sign-up attempts
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadData()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-white px-3 py-1.5 text-xs font-semibold text-[#4a372a] hover:bg-[var(--accent-soft)] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>

        <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
          <table className="w-full min-w-[760px] text-start text-xs">
            <thead className="bg-[var(--surface-muted)]/70 text-[11px] uppercase tracking-wider text-[#6c5848]">
              <tr>
                <th className="px-3.5 py-2.5 text-start font-semibold">Time</th>
                <th className="px-3.5 py-2.5 text-start font-semibold">Account</th>
                <th className="px-3.5 py-2.5 text-start font-semibold">Method</th>
                <th className="px-3.5 py-2.5 text-start font-semibold">Result</th>
                <th className="px-3.5 py-2.5 text-start font-semibold">IP address</th>
                <th className="px-3.5 py-2.5 text-start font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f0e9df]">
              {history.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-[#8e7d70]">
                    {loading
                      ? "Loading login history..."
                      : error
                      ? "Login history could not be loaded."
                      : offlineData
                      ? "No cached login history is available offline."
                      : "No login attempts recorded yet."}
                  </td>
                </tr>
              ) : (
                history.map((row, index) => {
                  const ip = String(row.ip_address ?? "");
                  const alreadyBlocked = blockedIps.some(
                    (blocked) =>
                      comparableIp(blocked.ip_address) === comparableIp(ip)
                  );
                  return (
                    <tr key={String(row.id ?? index)} className="hover:bg-[#faf7f2]">
                      <td className="whitespace-nowrap px-3.5 py-2.5 text-[#6c5848]">
                        {row.created_at
                          ? new Date(String(row.created_at)).toLocaleString()
                          : "—"}
                      </td>
                      <td className="max-w-48 truncate px-3.5 py-2.5 text-[#4a372a]">
                        {accountLabel(row)}
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-2.5 text-[#4a372a]">
                        {loginMethodLabel(row.login_method)}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <span
                          className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                            row.success === true
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                              : "border-rose-200 bg-rose-50 text-rose-700"
                          }`}
                        >
                          {row.success === true
                            ? "SUCCESS"
                            : String(row.outcome ?? "FAILED").replaceAll("_", " ").toUpperCase()}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-[#1a120d]" dir="ltr">
                        {ip || "—"}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <button
                          type="button"
                          disabled={saving || !ip || alreadyBlocked}
                          onClick={() => {
                            setIpInput(ip);
                            setReasonInput("Blocked from login history");
                          }}
                          className="rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                        >
                          {alreadyBlocked ? "Blocked" : "Select IP"}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-2xl border border-[var(--border)] bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-100 text-rose-700">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-[var(--foreground)]">Block an IP address</h2>
            <p className="text-xs text-[#7c6a5c]">
              Blocks prevent new sign-ins from this address. Existing sessions stay active.
            </p>
          </div>
        </div>

        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
          A public IP can be shared by many people or café terminals. Blocking it prevents all of them from signing in.
        </div>

        <form onSubmit={handleBlockIp} className="grid gap-3 sm:grid-cols-[220px_1fr_auto]">
          <input
            required
            value={ipInput}
            onChange={(event) => setIpInput(event.target.value)}
            placeholder="IPv4 or IPv6 address"
            inputMode="text"
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2.5 text-sm font-mono outline-none focus:border-rose-400"
          />
          <input
            value={reasonInput}
            onChange={(event) => setReasonInput(event.target.value)}
            placeholder="Reason"
            maxLength={500}
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2.5 text-sm outline-none focus:border-rose-400"
          />
          <button
            type="submit"
            disabled={saving || !ipInput.trim()}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-rose-700 disabled:opacity-50"
          >
            <LockKeyhole className="h-4 w-4" />
            Block IP
          </button>
        </form>

        <div className="mt-5">
          <div className="mb-2 text-xs font-bold uppercase tracking-wider text-[#7c6a5c]">
            Blocked IP addresses ({blockedIps.length})
          </div>
          {blockedIps.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--background)] py-6 text-center text-xs text-[#8e7d70]">
              {loading
                ? "Loading blocked IPs..."
                : offlineData
                ? "No cached blocked IPs are available offline."
                : "No IP addresses are blocked."}
            </div>
          ) : (
            <div className="space-y-2">
              {blockedIps.map((row, index) => (
                <div
                  key={String(row.id ?? index)}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50/50 px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="font-mono text-sm font-bold text-rose-800" dir="ltr">
                      {String(row.ip_address ?? "Unknown IP")}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#6c5848]">
                      {String(row.reason ?? "Blocked by administrator")} ·{" "}
                      {row.created_at
                        ? new Date(String(row.created_at)).toLocaleString()
                        : "—"}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={saving || !row.id}
                    onClick={() => void handleUnblockIp(row)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
                  >
                    <Unlock className="h-3 w-3" />
                    Unblock
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
