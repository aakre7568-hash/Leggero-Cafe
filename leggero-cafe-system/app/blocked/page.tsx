"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, LockKeyhole, ShieldAlert } from "lucide-react";
import { API_BASE_URL } from "@/lib/api";
import { getAppLockDeviceId } from "@/lib/appLock";

export default function BlockedPage() {
  const router = useRouter();
  const [checking, setChecking] = useState(false);
  const [deviceId, setDeviceId] = useState("");

  useEffect(() => {
    const initializeTimer = window.setTimeout(() => setDeviceId(getAppLockDeviceId()), 0);
    const timer = window.setInterval(async () => {
      setChecking(true);
      try {
        const response = await fetch(`${API_BASE_URL}/app_lock/status`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ device_id: getAppLockDeviceId() }),
        });
        if (response.ok) {
          const status = await response.json();
          if (!status.blocked) router.replace("/login");
        }
      } catch {
        // Keep the blocked page visible if the security API is unavailable.
      } finally {
        setChecking(false);
      }
    }, 5000);

    return () => {
      window.clearTimeout(initializeTimer);
      window.clearInterval(timer);
    };
  }, [router]);

  return (
    <main className="relative grid min-h-screen place-items-center overflow-hidden bg-[#17110e] p-5 text-white">
      <div className="pointer-events-none absolute -left-40 top-[-10rem] h-[32rem] w-[32rem] rounded-full bg-amber-500/10 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-52 -right-32 h-[34rem] w-[34rem] rounded-full bg-orange-700/10 blur-3xl" />

      <section className="relative w-full max-w-lg overflow-hidden rounded-[2rem] border border-white/10 bg-white/[0.97] text-[#271b15] shadow-[0_30px_100px_rgba(0,0,0,.45)]">
        <div className="h-1.5 bg-gradient-to-r from-rose-700 via-orange-500 to-amber-400" />
        <div className="p-7 text-center sm:p-10">
          <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-[1.75rem] bg-rose-600 text-white shadow-xl shadow-rose-600/30">
            <LockKeyhole className="h-9 w-9" />
          </div>
          <div className="mt-7 inline-flex items-center gap-2 rounded-full bg-rose-50 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-rose-700">
            <ShieldAlert className="h-3.5 w-3.5" />
            Device security lock
          </div>
          <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">This device is blocked</h1>
          <p className="mx-auto mt-4 max-w-sm text-sm leading-6 text-[#75665d]">
            Three incorrect system PIN attempts were detected. Contact an administrator or use the public cafe menu.
          </p>

          <div className="mt-7 rounded-2xl border border-[#e8dfd7] bg-[#faf8f5] px-4 py-4">
            <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#9a887b]">Device identifier</div>
            <div className="mt-2 break-all font-mono text-xs font-semibold text-[#4a372a]">{deviceId || "Loading..."}</div>
          </div>

          <button
            type="button"
            onClick={() => router.push("/menu")}
            className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#32241d] px-4 py-3.5 text-sm font-bold text-white shadow-lg transition hover:bg-[#4a352a]"
          >
            Open public menu
            <ArrowRight className="h-4 w-4" />
          </button>
          <p className="mt-4 text-[11px] text-[#9a887b]">
            {checking ? "Checking administrator status..." : "Automatically checks for an unblock every few seconds."}
          </p>
        </div>
      </section>
    </main>
  );
}
