"use client";

export type NotificationKind =
  | "table"
  | "item"
  | "kitchen"
  | "payment"
  | "record"
  | "warning"
  | "feedback";
export type NotificationAudience = "admin" | "cashier" | "waiter";
export type VoiceLanguage = "both" | "ar" | "ku" | "en";

export interface SpokenText {
  ar?: string;
  ku?: string;
  en?: string;
}

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  kind: NotificationKind;
  read: boolean;
  createdAt: string;
  audiences?: NotificationAudience[];
}

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "http://localhost:5000/api";

const STORAGE_KEY = "leggero:notifications";
const SOUND_KEY = "leggero:soundEnabled";
const VOICE_ENABLED_KEY = "leggero:voiceEnabled";
const VOICE_LANG_KEY = "leggero:voiceLang";
const HIDE_BELL_KEY = "leggero:hideNotificationBell";
const EVENT_NAME = "leggero:notifications-change";
const MAX_ITEMS = 40;

let audioCtx: AudioContext | null = null;
let audioUnlocked = false;
let currentAudio: HTMLAudioElement | null = null;
let playbackToken = 0;

const DEFAULT_SPOKEN: Record<NotificationKind, Required<SpokenText>> = {
  table: {
    ar: "تم فتح طاولة جديدة",
    ku: "مێزێکی نوێ کرایەوە",
    en: "New table opened",
  },
  item: {
    ar: "تمت إضافة صنف جديد إلى الطلب",
    ku: "بەرهەمێکی نوێ زیادکرا بۆ داواکاری",
    en: "New item added to order",
  },
  kitchen: {
    ar: "تم إرسال الطلب إلى المطبخ",
    ku: "داواکارییەکە نێردرا بۆ چێشتخانە",
    en: "Order sent to kitchen",
  },
  payment: {
    ar: "تم إتمام الدفع بنجاح",
    ku: "پارەدان بە سەرکەوتوویی تەواوبوو",
    en: "Payment completed",
  },
  warning: {
    ar: "تم إلغاء صنف من الطلب",
    ku: "بەرهەمێک لە داواکاری لابرا",
    en: "Item cancelled or removed",
  },
  record: {
    ar: "تم حفظ البيانات بنجاح",
    ku: "زانیارییەکان بە سەرکەوتوویی پاشەکەوتکران",
    en: "Record saved",
  },
  feedback: {
    ar: "تم استلام تقييم جديد من أحد العملاء",
    ku: "هەڵسەنگاندنێکی نوێ لە کڕیارێکەوە وەرگیرا",
    en: "A new customer rating was received",
  },
};

function isBrowser() {
  return typeof window !== "undefined";
}

function getAudioContext(): AudioContext | null {
  if (!isBrowser()) return null;
  if (!audioCtx) {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    audioCtx = new Ctx();
  }
  return audioCtx;
}

export function unlockAudio() {
  if (!isBrowser() || audioUnlocked) return;
  audioUnlocked = true;
  try {
    const ctx = getAudioContext();
    if (ctx && ctx.state === "suspended") {
      ctx.resume().catch(() => null);
    }
    if ("speechSynthesis" in window) {
      window.speechSynthesis.getVoices();
    }
  } catch {
    // ignore
  }
}

async function playTone(
  freq: number,
  duration: number,
  startOffset = 0,
  type: OscillatorType = "sine",
  volume = 0.22
) {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === "suspended") {
    try {
      await ctx.resume();
    } catch {
      return;
    }
  }
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(volume, now + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.04);
}

export function isSoundEnabled(): boolean {
  if (!isBrowser()) return true;
  try {
    const raw = window.localStorage.getItem(SOUND_KEY);
    return raw === null ? true : raw === "true";
  } catch {
    return true;
  }
}

export function setSoundEnabled(enabled: boolean) {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(SOUND_KEY, String(enabled));
    window.dispatchEvent(new Event(EVENT_NAME));
  } catch {
    // ignore
  }
}

export function isVoiceEnabled(): boolean {
  if (!isBrowser()) return true;
  try {
    const raw = window.localStorage.getItem(VOICE_ENABLED_KEY);
    return raw === null ? true : raw === "true";
  } catch {
    return true;
  }
}

export function setVoiceEnabled(enabled: boolean) {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(VOICE_ENABLED_KEY, String(enabled));
    window.dispatchEvent(new Event(EVENT_NAME));
  } catch {
    // ignore
  }
}

export function getVoiceLanguage(): VoiceLanguage {
  if (!isBrowser()) return "both";
  try {
    const raw = window.localStorage.getItem(VOICE_LANG_KEY) as VoiceLanguage | null;
    if (raw === "ar" || raw === "ku" || raw === "both" || raw === "en") return raw;
    return "both";
  } catch {
    return "both";
  }
}

export function setVoiceLanguage(lang: VoiceLanguage) {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(VOICE_LANG_KEY, lang);
    window.dispatchEvent(new Event(EVENT_NAME));
  } catch {
    // ignore
  }
}

function playMp3Track(lang: "ar" | "ku" | "en", text: string): Promise<boolean> {
  return new Promise((resolve) => {
    const url = `${API_BASE_URL}/tts?lang=${encodeURIComponent(lang)}&text=${encodeURIComponent(
      text
    )}`;
    const audio = new Audio(url);
    audio.volume = 1;
    currentAudio = audio;

    const finish = (ok: boolean) => {
      if (currentAudio === audio) currentAudio = null;
      resolve(ok);
    };

    audio.onended = () => finish(true);
    audio.onerror = () => finish(false);
    audio.play().catch(() => finish(false));
  });
}

function speakFallbackBrowser(lang: "ar" | "ku" | "en", text: string) {
  if (!isBrowser() || !("speechSynthesis" in window)) return;
  try {
    const synth = window.speechSynthesis;
    const voices = synth.getVoices();
    const utter = new SpeechSynthesisUtterance(text);
    const match =
      lang === "en"
        ? voices.find((v) => v.lang.toLowerCase().startsWith("en"))
        : voices.find((v) =>
            lang === "ku"
              ? v.lang.toLowerCase().startsWith("ckb") ||
                v.lang.toLowerCase().startsWith("ku") ||
                v.lang.toLowerCase().startsWith("fa") ||
                v.lang.toLowerCase().startsWith("ar")
              : v.lang.toLowerCase().startsWith("ar")
          );
    if (match) {
      utter.voice = match;
      utter.lang = match.lang;
    } else {
      utter.lang = lang === "en" ? "en-US" : lang === "ku" ? "ckb-IQ" : "ar-IQ";
    }
    utter.rate = 0.95;
    utter.volume = 1;
    window.setTimeout(() => synth.speak(utter), 60);
  } catch {
    // ignore
  }
}

export async function speakAnnouncement(
  kind: NotificationKind,
  spoken?: SpokenText,
  overrideLang?: VoiceLanguage
) {
  if (!isBrowser()) return;
  if (!isVoiceEnabled()) return;

  const langMode = overrideLang ?? getVoiceLanguage();
  const defaults = DEFAULT_SPOKEN[kind];

  const queue: Array<{ text: string; lang: "ar" | "ku" | "en" }> = [];
  if (langMode === "both" || langMode === "ar") {
    const arText = spoken?.ar || defaults.ar;
    if (arText) queue.push({ text: arText, lang: "ar" });
  }
  if (langMode === "both" || langMode === "ku") {
    const kuText = spoken?.ku || defaults.ku;
    if (kuText) queue.push({ text: kuText, lang: "ku" });
  }
  if (langMode === "en") {
    const enText = spoken?.en || defaults.en;
    if (enText) queue.push({ text: enText, lang: "en" });
  }

  if (queue.length === 0) return;

  const myToken = ++playbackToken;
  if (currentAudio) {
    currentAudio.pause();
    currentAudio = null;
  }
  if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }

  for (const item of queue) {
    if (myToken !== playbackToken) return;
    const ok = await playMp3Track(item.lang, item.text);
    if (!ok && myToken === playbackToken) {
      speakFallbackBrowser(item.lang, item.text);
    }
  }
}

export async function playNotificationSound(kind: NotificationKind, spoken?: SpokenText) {
  if (!isBrowser()) return;
  if (isSoundEnabled()) {
    try {
      switch (kind) {
        case "table":
          await playTone(523.25, 0.16, 0, "sine", 0.22);
          await playTone(659.25, 0.2, 0.12, "sine", 0.22);
          break;
        case "item":
          await playTone(783.99, 0.14, 0, "triangle", 0.2);
          break;
        case "kitchen":
          await playTone(880, 0.2, 0, "sine", 0.25);
          await playTone(1174.66, 0.28, 0.14, "sine", 0.24);
          break;
        case "payment":
          await playTone(523.25, 0.14, 0, "sine", 0.22);
          await playTone(659.25, 0.14, 0.1, "sine", 0.22);
          await playTone(783.99, 0.28, 0.2, "sine", 0.24);
          break;
        case "warning":
          await playTone(329.63, 0.18, 0, "triangle", 0.2);
          await playTone(261.63, 0.22, 0.14, "triangle", 0.2);
          break;
        case "feedback":
          await playTone(659.25, 0.14, 0, "sine", 0.2);
          await playTone(880, 0.2, 0.12, "sine", 0.22);
          break;
        default:
          await playTone(659.25, 0.14, 0, "sine", 0.18);
      }
    } catch {
      // Ignore audio errors on restricted devices
    }
  }

  if (isVoiceEnabled()) {
    window.setTimeout(() => {
      void speakAnnouncement(kind, spoken);
    }, 240);
  }
}

export function getNotifications(): AppNotification[] {
  if (!isBrowser()) return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as AppNotification[]) : [];
  } catch {
    return [];
  }
}

function saveNotifications(items: AppNotification[]) {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(0, MAX_ITEMS)));
    window.dispatchEvent(new Event(EVENT_NAME));
  } catch {
    // ignore
  }
}

export function pushNotification(
  title: string,
  message: string,
  kind: NotificationKind = "record",
  spoken?: SpokenText,
  audiences?: NotificationAudience[]
) {
  void playNotificationSound(kind, spoken);
  const next: AppNotification = {
    id: `n-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title,
    message,
    kind,
    read: false,
    createdAt: new Date().toISOString(),
    audiences,
  };
  saveNotifications([next, ...getNotifications()]);
}

export function markAllNotificationsRead() {
  const updated = getNotifications().map((n) => ({ ...n, read: true }));
  saveNotifications(updated);
}

export function clearNotifications() {
  saveNotifications([]);
}

export function onNotificationsChange(callback: () => void): () => void {
  if (!isBrowser()) return () => {};
  window.addEventListener(EVENT_NAME, callback);
  return () => window.removeEventListener(EVENT_NAME, callback);
}

export function isNotificationBellHidden(): boolean {
  if (!isBrowser()) return false;
  try {
    return window.localStorage.getItem(HIDE_BELL_KEY) === "true";
  } catch {
    return false;
  }
}

export function setNotificationBellHidden(hidden: boolean) {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(HIDE_BELL_KEY, hidden ? "true" : "false");
    window.dispatchEvent(new Event(EVENT_NAME));
  } catch {
    // ignore
  }
}
