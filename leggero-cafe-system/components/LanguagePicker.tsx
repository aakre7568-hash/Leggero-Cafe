"use client";

import { Check, Globe } from "lucide-react";
import { LANGUAGES, useLanguage } from "@/lib/i18n";

export function LanguagePicker() {
  const { lang, setLang, t } = useLanguage();

  return (
    <section className="rounded-2xl border border-[var(--border)] bg-white p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
            <Globe className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-[var(--foreground)]">
              {t("settings.language")}
            </h2>
            <p className="text-xs text-[#7c6a5c]">{t("settings.languageDesc")}</p>
          </div>
        </div>

        <span className="rounded-full border border-[var(--border)] bg-[var(--accent-soft)] px-3 py-1 text-xs font-semibold text-[var(--accent)]">
          {t("settings.active")}: {LANGUAGES.find((l) => l.id === lang)?.native}
        </span>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {LANGUAGES.map((opt) => {
          const active = lang === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => setLang(opt.id)}
              className={`flex items-center justify-between rounded-2xl border px-4 py-3.5 text-left transition-all hover:-translate-y-0.5 hover:shadow-sm ${
                active
                  ? "border-[var(--accent)] bg-[var(--accent-soft)] ring-2 ring-[var(--accent)]/20"
                  : "border-[var(--border)] bg-white hover:bg-[var(--accent-soft)]/40"
              }`}
            >
              <div>
                <div className="text-base font-bold text-[#1a120d]" dir={opt.dir}>
                  {opt.native}
                </div>
                <div className="text-xs text-[#6c5848]">
                  {opt.name} · {opt.dir.toUpperCase()}
                </div>
              </div>
              {active && (
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--accent)] text-white">
                  <Check className="h-3.5 w-3.5" />
                </span>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
