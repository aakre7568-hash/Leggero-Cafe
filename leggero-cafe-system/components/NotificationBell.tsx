"use client";

import { useEffect, useRef, useState } from "react";
import {
  Bell,
  Volume2,
  VolumeX,
  CheckCheck,
  Trash2,
  Armchair,
  Coffee,
  ChefHat,
  CreditCard,
  AlertTriangle,
  Sparkles,
  Star,
} from "lucide-react";
import {
  clearNotifications,
  getNotifications,
  getVoiceLanguage,
  isNotificationBellHidden,
  isSoundEnabled,
  markAllNotificationsRead,
  onNotificationsChange,
  playNotificationSound,
  setSoundEnabled,
  setVoiceLanguage,
  unlockAudio,
  type AppNotification,
  type NotificationKind,
  type VoiceLanguage,
} from "@/lib/notifications";
import { getAuthSession, getSessionRoleName, isAdminRole } from "@/lib/auth";
import { api } from "@/lib/api";

import { useLanguage } from "@/lib/i18n";

function kindMeta(kind: NotificationKind) {
  switch (kind) {
    case "feedback":
      return { icon: Star, cls: "bg-amber-50 text-amber-700" };
    case "table":
      return { icon: Armchair, cls: "bg-emerald-50 text-emerald-700" };
    case "item":
      return { icon: Coffee, cls: "bg-amber-50 text-amber-700" };
    case "kitchen":
      return { icon: ChefHat, cls: "bg-blue-50 text-blue-700" };
    case "payment":
      return { icon: CreditCard, cls: "bg-emerald-50 text-emerald-700" };
    case "warning":
      return { icon: AlertTriangle, cls: "bg-rose-50 text-rose-700" };
    default:
      return { icon: Sparkles, cls: "bg-[var(--accent-soft)] text-[var(--accent)]" };
  }
}

export function NotificationBell({ dark = false }: { dark?: boolean }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [localItems, setLocalItems] = useState<AppNotification[]>([]);
  const [feedbackData, setFeedbackData] = useState<{
    userId: string | null;
    rows: Record<string, unknown>[];
  }>({ userId: null, rows: [] });
  const [adminUserId, setAdminUserId] = useState<string | null>(null);
  const [notificationErrorState, setNotificationErrorState] = useState<{
    userId: string;
    message: string;
  } | null>(null);
  const [soundOn, setSoundOn] = useState(true);
  const [hidden, setHidden] = useState(false);
  const [voiceLang, setVoiceLang] = useState<VoiceLanguage>("both");
  const containerRef = useRef<HTMLDivElement | null>(null);
  const seenFeedbackIds = useRef(new Set<string>());
  const feedbackOwner = useRef<string | null>(null);
  const feedbackRows = feedbackData.userId === adminUserId ? feedbackData.rows : [];
  const notificationError =
    adminUserId && notificationErrorState?.userId === adminUserId
      ? notificationErrorState.message
      : null;

  useEffect(() => {
    const sync = () => {
      const role = getSessionRoleName();
      const session = getAuthSession();
      const userId = session?.user?.id;
      setAdminUserId(
        isAdminRole(role) && typeof userId === "string" && userId ? userId : null
      );
      setLocalItems(
        getNotifications().filter((notification) => {
          if (!notification.audiences || notification.audiences.length === 0) return true;
          if (isAdminRole(role)) return true;
          return notification.audiences.includes(role as "cashier" | "waiter");
        })
      );
      setSoundOn(isSoundEnabled());
      setVoiceLang(getVoiceLanguage());
      setHidden(isNotificationBellHidden());
    };
    const timer = window.setTimeout(sync, 0);
    const unsub = onNotificationsChange(sync);
    const onFirstGesture = () => unlockAudio();
    window.addEventListener("pointerdown", onFirstGesture, { once: true });
    return () => {
      window.clearTimeout(timer);
      unsub();
      window.removeEventListener("pointerdown", onFirstGesture);
    };
  }, []);

  useEffect(() => {
    if (!adminUserId) {
      feedbackOwner.current = null;
      seenFeedbackIds.current.clear();
      return;
    }

    if (feedbackOwner.current !== adminUserId) {
      feedbackOwner.current = adminUserId;
      seenFeedbackIds.current.clear();
    }

    let active = true;
    let isInitialFetch = true;
    const refreshFeedbackNotifications = async () => {
      try {
        const response = await api.list("notifications", {
          user_id: adminUserId,
          orderBy: "created_at",
          order: "desc",
          limit: 100,
        });
        if (!active) return;
        const rows = (response.data || []).filter((row) => {
          const metadata = row.metadata;
          return (
            metadata !== null &&
            typeof metadata === "object" &&
            !Array.isArray(metadata) &&
            (metadata as Record<string, unknown>).source === "customer_feedback"
          );
        });
        const nextIds = new Set(rows.map((row) => String(row.id)));
        if (isInitialFetch) {
          nextIds.forEach((id) => seenFeedbackIds.current.add(id));
          isInitialFetch = false;
        } else {
          for (const row of rows) {
            const id = String(row.id);
            if (!seenFeedbackIds.current.has(id) && row.is_read !== true) {
              void playNotificationSound("feedback");
            }
            seenFeedbackIds.current.add(id);
          }
        }
        setFeedbackData({ userId: adminUserId, rows });
        setNotificationErrorState(null);
      } catch (error) {
        if (!active) return;
        console.error("Could not load administrator feedback notifications:", error);
        setNotificationErrorState({
          userId: adminUserId,
          message: "Feedback notifications could not be refreshed. Please try again.",
        });
      }
    };

    void refreshFeedbackNotifications();
    const interval = window.setInterval(() => void refreshFeedbackNotifications(), 30_000);
    window.addEventListener("focus", refreshFeedbackNotifications);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener("focus", refreshFeedbackNotifications);
    };
  }, [adminUserId]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [open]);

  const feedbackItems: AppNotification[] = feedbackRows.map((row) => ({
    id: String(row.id),
    title: String(row.title || ""),
    message: String(row.message || ""),
    kind: "feedback",
    read: row.is_read === true,
    createdAt: String(row.created_at || ""),
    audiences: ["admin"],
  }));
  const items = [...localItems, ...feedbackItems].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
  const unread = items.filter((n) => !n.read).length;

  if (hidden) {
    return null;
  }

  function toggleSound() {
    unlockAudio();
    const next = !soundOn;
    setSoundEnabled(next);
    setSoundOn(next);
    if (next) {
      void playNotificationSound("table", {
        ar: "تم تفعيل الصوت",
        ku: "دەنگ چالاککرا",
        en: "Sound enabled",
      });
    }
  }

  async function markAllRead() {
    markAllNotificationsRead();
    if (!adminUserId) return;
    const unreadRows = feedbackRows.filter((row) => row.is_read !== true);
    try {
      await Promise.all(
        unreadRows.map((row) =>
          api.update("notifications", "id", row, {
            is_read: true,
            read_at: new Date().toISOString(),
          })
        )
      );
      setFeedbackData((current) =>
        current.userId === adminUserId
          ? {
              ...current,
              rows: current.rows.map((row) => ({
                ...row,
                is_read: true,
                read_at: new Date().toISOString(),
              })),
            }
          : current
      );
      setNotificationErrorState(null);
    } catch (error) {
      console.error("Could not mark feedback notifications as read:", error);
      setNotificationErrorState({
        userId: adminUserId,
        message: "Some feedback notifications could not be marked as read.",
      });
    }
  }

  async function clearAllNotifications() {
    clearNotifications();
    if (!adminUserId) return;
    try {
      await Promise.all(
        feedbackRows.map((row) => api.remove("notifications", "id", row))
      );
      setFeedbackData({ userId: adminUserId, rows: [] });
      setNotificationErrorState(null);
    } catch (error) {
      console.error("Could not clear feedback notifications:", error);
      setNotificationErrorState({
        userId: adminUserId,
        message: "Some feedback notifications could not be cleared.",
      });
    }
  }

  return (
    <div ref={containerRef} className="relative flex items-center gap-1.5">
      <button
        type="button"
        onClick={toggleSound}
        title={soundOn ? "Mute notification sounds" : "Enable notification sounds"}
        className={`rounded-xl border p-2 transition-colors ${
          dark
            ? "border-white/15 bg-white/10 text-[#f3ede3] hover:bg-white/20"
            : "border-[var(--border)] bg-white text-[#4a372a] hover:bg-[var(--accent-soft)]"
        }`}
        aria-label={soundOn ? "Mute sound" : "Unmute sound"}
      >
        {soundOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4 opacity-60" />}
      </button>

      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`relative rounded-xl border p-2 transition-colors ${
          dark
            ? "border-white/15 bg-white/10 text-[#f3ede3] hover:bg-white/20"
            : "border-[var(--border)] bg-white text-[#4a372a] hover:bg-[var(--accent-soft)]"
        }`}
        aria-label="Notifications"
      >
        <Bell className="h-4 w-4" />
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white shadow">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed right-4 top-16 z-50 w-[min(360px,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-[var(--border)] bg-white text-[#1a120d] shadow-2xl">
          <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface-muted)]/60 px-4 py-3">
            <div>
              <div className="text-sm font-semibold">{t("settings.notifications")}</div>
              <div className="text-[11px] text-[#7c6a5c]">
                {unread} {t("settings.unread")} · {soundOn ? "ON" : "OFF"}
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => void markAllRead()}
                className="rounded-lg p-1.5 text-[#6c5848] hover:bg-white"
                title="Mark all as read"
              >
                <CheckCheck className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => void clearAllNotifications()}
                className="rounded-lg p-1.5 text-[#6c5848] hover:bg-rose-50 hover:text-rose-600"
                title="Clear all"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-1 border-b border-[var(--border)] bg-[#faf7f2] px-3 py-2 text-[11px]">
            {(
              [
                { id: "both", label: "AR + KU" },
                { id: "ar", label: "العربية" },
                { id: "ku", label: "کوردی" },
                { id: "en", label: "EN" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  unlockAudio();
                  setVoiceLanguage(opt.id);
                  setVoiceLang(opt.id);
                }}
                className={`flex-1 rounded-lg px-2 py-1 font-semibold transition-colors ${
                  voiceLang === opt.id
                    ? "bg-[var(--accent)] text-white"
                    : "text-[#6c5848] hover:bg-white"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {notificationError && (
            <div role="alert" className="border-b border-rose-100 bg-rose-50 px-4 py-2 text-xs text-rose-700">
              {notificationError}
            </div>
          )}

          <div className="max-h-80 divide-y divide-[#f0e9df] overflow-y-auto">
            {items.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#7c6a5c]">
                {t("settings.noNotifications")}
              </div>
            ) : (
              items.map((n) => {
                const { icon: Icon, cls } = kindMeta(n.kind);
                return (
                  <div
                    key={n.id}
                    className={`flex items-start gap-3 px-4 py-3 ${
                      n.read ? "bg-white" : "bg-[var(--accent-soft)]/35"
                    }`}
                  >
                    <div className={`mt-0.5 rounded-lg p-1.5 ${cls}`}>
                      <Icon className="h-3.5 w-3.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold text-[#1a120d]">
                          {n.title}
                        </span>
                        <span className="shrink-0 text-[10px] text-[#8e7d70]">
                          {new Date(n.createdAt).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] leading-snug text-[#6c5848]">
                        {n.message}
                      </p>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
