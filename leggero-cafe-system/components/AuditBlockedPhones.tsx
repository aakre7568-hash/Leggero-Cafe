"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ShieldBan,
  PhoneOff,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Trash2,
  Search,
  History,
  Plus,
} from "lucide-react";
import { api } from "@/lib/api";
import {
  blockPhoneWithAudit,
  getBlockedPhoneSnapshot,
  getLocalBlockedPhones,
  migrateLegacyBlockedPhones,
  unblockPhoneWithAudit,
  type BlockedPhone,
} from "@/lib/blockedPhones";

type Row = Record<string, unknown>;

export function AuditBlockedPhones() {
  const [blocked, setBlocked] = useState<BlockedPhone[]>([]);
  const [auditLogs, setAuditLogs] = useState<Row[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(true);
  const [phoneInput, setPhoneInput] = useState("");
  const [reasonInput, setReasonInput] = useState("");
  const [filterText, setFilterText] = useState("");
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [auditOffline, setAuditOffline] = useState(false);
  const [showingCachedBlocks, setShowingCachedBlocks] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2800);
  }, []);

  const loadData = useCallback(async () => {
    setLoadingLogs(true);
    setBlocked(getLocalBlockedPhones());
    setError(null);
    setAuditError(null);
    setAuditOffline(false);
    setShowingCachedBlocks(false);
    try {
      await migrateLegacyBlockedPhones();
      const blockedSnapshot = await getBlockedPhoneSnapshot();
      setBlocked(blockedSnapshot.phones);
      setShowingCachedBlocks(blockedSnapshot.offline);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load blocked phone data");
    }

    try {
      const auditResponse = await api.list("audit_logs", {
        limit: 100,
        orderBy: "created_at",
        order: "desc",
      });
      setAuditLogs(auditResponse.data || []);
      setAuditOffline(Boolean(auditResponse.offline));
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : "Failed to load audit logs");
    } finally {
      setLoadingLogs(false);
    }
  }, []);

  useEffect(() => {
    const t0 = window.setTimeout(() => void loadData(), 0);
    return () => window.clearTimeout(t0);
  }, [loadData]);

  async function handleBlock(e: React.FormEvent) {
    e.preventDefault();
    if (!phoneInput.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const next = await blockPhoneWithAudit(phoneInput, reasonInput);
      setBlocked(next);
      setPhoneInput("");
      setReasonInput("");
      showToast("Phone number blocked and recorded in Audit Log");
      void loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to block phone");
    } finally {
      setSaving(false);
    }
  }

  async function handleUnblock(phone: string) {
    setSaving(true);
    setError(null);
    try {
      const next = await unblockPhoneWithAudit(phone);
      setBlocked(next);
      showToast(`Unblocked ${phone} and recorded in Audit Log`);
      void loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to unblock phone");
    } finally {
      setSaving(false);
    }
  }

  const filteredLogs = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter((row) => {
      const text = `${String(row.table_name ?? "")} ${String(row.action ?? "")} ${JSON.stringify(
        row.new_values ?? ""
      )} ${JSON.stringify(row.old_values ?? "")}`.toLowerCase();
      return text.includes(q);
    });
  }, [auditLogs, filterText]);

  return (
    <div className="space-y-6">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 shadow-lg">
          <CheckCircle2 className="h-4 w-4" />
          <span>{toast}</span>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {showingCachedBlocks && (
        <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Offline: showing saved phone blocks. Delivery order creation stays paused until the server can verify them.
        </div>
      )}

      {/* Block Phone Card */}
      <section className="rounded-2xl border border-[var(--border)] bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-100 text-rose-700">
            <ShieldBan className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-[var(--foreground)]">
              Block Phone Numbers
            </h2>
            <p className="text-xs text-[#7c6a5c]">
              Blocks are shared across terminals. Legacy device blocks migrate here; every change is recorded in Audit Logs.
            </p>
          </div>
        </div>

        <form onSubmit={handleBlock} className="grid gap-3 sm:grid-cols-[220px_1fr_auto]">
          <input
            required
            value={phoneInput}
            onChange={(e) => setPhoneInput(e.target.value)}
            placeholder="0770 000 0000"
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2.5 text-sm font-mono outline-none focus:border-rose-400"
          />
          <input
            value={reasonInput}
            onChange={(e) => setReasonInput(e.target.value)}
            placeholder="Reason (e.g. fake order, spam, unpaid balance)"
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2.5 text-sm outline-none focus:border-rose-400"
          />
          <button
            type="submit"
            disabled={saving || !phoneInput.trim()}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-rose-700 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            Block Phone
          </button>
        </form>

        {/* Active Blocked Numbers */}
        <div className="mt-4">
          <div className="mb-2 text-xs font-bold uppercase tracking-wider text-[#7c6a5c]">
            Currently Blocked ({blocked.length})
          </div>
          {blocked.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--background)] py-6 text-center text-xs text-[#8e7d70]">
              No blocked phone numbers right now.
            </div>
          ) : (
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {blocked.map((b) => (
                <div
                  key={b.phone}
                  className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50/50 px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 font-mono text-sm font-bold text-rose-800">
                      <PhoneOff className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{b.phone}</span>
                    </div>
                    <div className="mt-0.5 truncate text-[11px] text-[#6c5848]">
                      {b.reason}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleUnblock(b.phone)}
                    title="Unblock phone"
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                  >
                    <Trash2 className="h-3 w-3" />
                    Unblock
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Live Audit Log Table */}
      <section className="rounded-2xl border border-[var(--border)] bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
              <History className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[var(--foreground)]">
                System Audit Log ({filteredLogs.length})
              </h2>
              <p className="text-xs text-[#7c6a5c]">
                Security history including phone/IP blocks, unblocks, and system changes
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute start-2.5 top-2.5 h-3.5 w-3.5 text-[#9a897a]" />
              <input
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="Search phone, IP or action..."
                className="w-48 rounded-xl border border-[var(--border)] bg-[var(--background)] py-1.5 ps-8 pe-3 text-xs outline-none focus:border-[var(--accent)]"
              />
            </div>
            <button
              type="button"
              disabled={loadingLogs}
              onClick={() => void loadData()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-white px-3 py-1.5 text-xs font-semibold text-[#4a372a] hover:bg-[var(--accent-soft)]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingLogs ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>
        </div>

        {auditError && (
          <div role="alert" className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
            Audit logs could not be loaded: {auditError}
          </div>
        )}
        {auditOffline && (
          <div role="status" className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
            Offline: showing cached audit entries; new entries cannot be confirmed.
          </div>
        )}

        <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
          <table className="w-full text-start text-xs">
            <thead className="bg-[var(--surface-muted)]/70 text-[11px] uppercase tracking-wider text-[#6c5848]">
              <tr>
                <th className="px-3.5 py-2.5 text-start font-semibold">Time</th>
                <th className="px-3.5 py-2.5 text-start font-semibold">Action</th>
                <th className="px-3.5 py-2.5 text-start font-semibold">Target</th>
                <th className="px-3.5 py-2.5 text-start font-semibold">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f0e9df]">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-10 text-center text-[#8e7d70]">
                    {loadingLogs
                      ? "Loading audit logs..."
                      : auditError
                      ? "Audit log entries could not be loaded."
                      : auditOffline
                      ? "No cached audit log entries are available offline."
                      : auditLogs.length > 0
                      ? "No audit entries match your search."
                      : "No audit log entries yet."}
                  </td>
                </tr>
              ) : (
                filteredLogs.map((row, idx) => {
                  const id = String(row.id ?? `audit-${idx}`);
                  const action = String(row.action ?? "OTHER");
                  const tbl = String(row.table_name ?? "");
                  const isPhoneLog = tbl === "blocked_phones";
                  const isIpLog = tbl === "blocked_ips";
                  const newVals =
                    row.new_values && typeof row.new_values === "object"
                      ? (row.new_values as Record<string, unknown>)
                      : null;
                  const oldVals =
                    row.old_values && typeof row.old_values === "object"
                      ? (row.old_values as Record<string, unknown>)
                      : null;

                  const badgeCls =
                    action === "DELETE"
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : action === "INSERT" && (isPhoneLog || isIpLog)
                      ? "bg-rose-50 text-rose-700 border-rose-200"
                      : "bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--border)]";

                  return (
                    <tr key={id} className="hover:bg-[#faf7f2]">
                      <td className="whitespace-nowrap px-3.5 py-2.5 text-[#6c5848]">
                        {row.created_at
                          ? new Date(String(row.created_at)).toLocaleString()
                          : "—"}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <span className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-bold ${badgeCls}`}>
                          {isPhoneLog
                            ? action === "INSERT"
                              ? "PHONE BLOCKED"
                              : action === "DELETE"
                              ? "PHONE UNBLOCKED"
                              : action
                            : isIpLog
                            ? action === "INSERT"
                              ? "IP BLOCKED"
                              : action === "DELETE"
                              ? "IP UNBLOCKED"
                              : action
                            : action}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-[#1a120d]">
                        {isPhoneLog || isIpLog
                          ? String(
                              newVals?.phone ??
                                oldVals?.phone ??
                                newVals?.ip_address ??
                                oldVals?.ip_address ??
                                tbl
                            )
                          : tbl}
                      </td>
                      <td className="max-w-md truncate px-3.5 py-2.5 text-[#4a372a]">
                        {isPhoneLog || isIpLog
                          ? String(newVals?.reason ?? oldVals?.reason ?? newVals?.status ?? "—")
                          : JSON.stringify(newVals ?? oldVals ?? {})}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
