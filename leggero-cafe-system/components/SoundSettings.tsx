"use client";

import { useEffect, useState } from "react";
import { Volume2, VolumeX, Languages, Mic, Play, BellOff, Bell } from "lucide-react";
import {
  getVoiceLanguage,
  isNotificationBellHidden,
  isSoundEnabled,
  isVoiceEnabled,
  onNotificationsChange,
  playNotificationSound,
  setNotificationBellHidden,
  setSoundEnabled,
  setVoiceEnabled,
  setVoiceLanguage,
  unlockAudio,
  type VoiceLanguage,
} from "@/lib/notifications";
import { useLanguage } from "@/lib/i18n";

const LANG_OPTIONS: Array<{ id: VoiceLanguage; label: string; native: string }> = [
  { id: "both", label: "Arabic & Kurdish", native: "العربية و کوردی" },
  { id: "ar", label: "Arabic Only", native: "العربية" },
  { id: "ku", label: "Kurdish Only", native: "کوردی" },
  { id: "en", label: "English Only", native: "English" },
];

export function SoundSettings() {
  const { t } = useLanguage();
  const [soundOn, setSoundOn] = useState(true);
  const [voiceOn, setVoiceOn] = useState(true);
  const [bellHidden, setBellHidden] = useState(false);
  const [lang, setLang] = useState<VoiceLanguage>("both");

  useEffect(() => {
    const sync = () => {
      setSoundOn(isSoundEnabled());
      setVoiceOn(isVoiceEnabled());
      setBellHidden(isNotificationBellHidden());
      setLang(getVoiceLanguage());
    };
    const timer = window.setTimeout(sync, 0);
    const unsub = onNotificationsChange(sync);
    return () => {
      window.clearTimeout(timer);
      unsub();
    };
  }, []);

  function previewCurrentSettings() {
    unlockAudio();
    void playNotificationSound("table", {
      ar: "تم فتح طاولة جديدة",
      ku: "مێزێکی نوێ کرایەوە",
      en: "New table opened",
    });
  }

  return (
    <section className="rounded-2xl border border-[var(--border)] bg-white p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
            <Languages className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-[var(--foreground)]">
              {t("settings.sound")}
            </h2>
            <p className="text-xs text-[#7c6a5c]">{t("settings.soundDesc")}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              unlockAudio();
              setSoundEnabled(!soundOn);
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
              soundOn
                ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                : "border-[var(--border)] bg-white text-[#6c5848]"
            }`}
          >
            {soundOn ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            {t("settings.chime")} {soundOn ? "ON" : "OFF"}
          </button>

          <button
            type="button"
            onClick={() => {
              unlockAudio();
              setVoiceEnabled(!voiceOn);
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
              voiceOn
                ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                : "border-[var(--border)] bg-white text-[#6c5848]"
            }`}
          >
            <Mic className="h-3.5 w-3.5" />
            {t("settings.voice")} {voiceOn ? "ON" : "OFF"}
          </button>

          <button
            type="button"
            onClick={() => {
              const next = !bellHidden;
              setNotificationBellHidden(next);
              setBellHidden(next);
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
              bellHidden
                ? "border-rose-300 bg-rose-50 text-rose-700"
                : "border-[var(--border)] bg-white text-[#4a372a] hover:bg-[var(--accent-soft)]"
            }`}
          >
            {bellHidden ? <BellOff className="h-3.5 w-3.5" /> : <Bell className="h-3.5 w-3.5" />}
            {bellHidden ? "Notification Button Hidden" : "Hide Notification Button"}
          </button>
        </div>
      </div>

      {/* Voice Language Picker */}
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {LANG_OPTIONS.map((opt) => {
          const active = lang === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                unlockAudio();
                setVoiceLanguage(opt.id);
              }}
              className={`rounded-xl border px-4 py-3 text-left transition-all ${
                active
                  ? "border-[var(--accent)] bg-[var(--accent-soft)] ring-2 ring-[var(--accent)]/20"
                  : "border-[var(--border)] bg-white hover:bg-[var(--accent-soft)]/40"
              }`}
            >
              <div className="text-sm font-semibold text-[#1a120d]">{opt.label}</div>
              <div className="mt-0.5 text-xs text-[#6c5848]" dir="auto">
                {opt.native}
              </div>
            </button>
          );
        })}
      </div>

      {/* Preview current settings without creating an inbox item. */}
      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-4">
        <button
          type="button"
          onClick={previewCurrentSettings}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[#faf7f2] px-3 py-1.5 text-xs font-medium text-[#4a372a] hover:bg-[var(--accent-soft)]"
        >
          <Play className="h-3 w-3" /> {t("settings.testVoice")} · Preview current settings
        </button>
      </div>
    </section>
  );
}
