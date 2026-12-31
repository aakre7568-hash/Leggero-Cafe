"use client";

import { useCallback, useEffect, useState } from "react";
import { LockKeyhole, RefreshCw, Unlock } from "lucide-react";
import { API_BASE_URL } from "@/lib/api";
import { getAuthHeaders } from "@/lib/auth";

type DeviceRow = {
  device_id: string;
  failed_attempts: number;
  blocked: boolean;
  blocked_at: string | null;
  unblocked_at: string | null;
  last_attempt_at: string | null;
};

export function AppLockDevicesPanel() {
  const [devices, setDevices] = useState<DeviceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDevices = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`${API_BASE_URL}/app_lock/devices`, {
        headers: getAuthHeaders(),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.message || "Could not load blocked devices.");
      setDevices(Array.isArray(body?.data) ? body.data : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load blocked devices.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadDevices();
    }, 0);
    const pollTimer = window.setInterval(() => {
      void loadDevices();
    }, 5000);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(pollTimer);
    };
  }, [loadDevices]);

  async function unblock(deviceId: string) {
    setError(null);
    try {
      const response = await fetch(`${API_BASE_URL}/app_lock/devices/${encodeURIComponent(deviceId)}/unblock`, {
        method: "POST",
        headers: { ...getAuthHeaders(), "Content-Type": "application/json" },
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.message || "Could not unblock device.");
      await loadDevices();
      window.dispatchEvent(new Event("leggero:app-lock-unblocked"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not unblock device.");
    }
  }

  return (
    <section className="rounded-2xl border border-[var(--border)] bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-bold text-[var(--foreground)]">
            <LockKeyhole className="h-4 w-4 text-[var(--accent)]" />
            Device PIN Security
          </h2>
          <p className="mt-1 text-xs text-[#7c6a5c]">Browsers blocked after 3 incorrect system PIN attempts.</p>
        </div>
        <button type="button" onClick={() => void loadDevices()} className="rounded-lg border border-[var(--border)] p-2">
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>

      {error && <div className="mt-4 rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">{error}</div>}

      <div className="mt-4 space-y-2">
        {devices.map((device) => (
          <div
            key={device.device_id}
            className={`flex items-center justify-between gap-3 rounded-xl border p-3 ${
              device.blocked ? "border-rose-300 bg-rose-50" : "border-[var(--border)]"
            }`}
          >
            <div className="min-w-0">
              <div className="truncate font-mono text-xs font-semibold text-[var(--foreground)]">{device.device_id}</div>
              <div className={`mt-1 text-[11px] font-semibold ${device.blocked ? "text-rose-700" : "text-[#7c6a5c]"}`}>
                {device.blocked
                  ? `BLOCKED${device.blocked_at ? ` · ${new Date(device.blocked_at).toLocaleString()}` : ""}`
                  : "Not blocked"}
                {" · "}Attempts: {device.failed_attempts}/3
              </div>
            </div>
            {device.blocked && (
              <button
                type="button"
                onClick={() => void unblock(device.device_id)}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white"
              >
                <Unlock className="h-3.5 w-3.5" />
                Unblock
              </button>
            )}
          </div>
        ))}
        {!loading && devices.filter((device) => device.blocked).length > 0 && (
          <div className="text-[11px] font-semibold text-rose-700">
            {devices.filter((device) => device.blocked).length} blocked device(s)
          </div>
        )}
        {!loading && devices.length === 0 && (
          <div className="rounded-xl bg-[var(--background)] px-3 py-5 text-center text-xs text-[#7c6a5c]">No device PIN records.</div>
        )}
      </div>
    </section>
  );
}
