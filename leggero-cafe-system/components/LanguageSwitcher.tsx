"use client";

import { LANGUAGES, useLanguage } from "@/lib/i18n";

export function LanguageSwitcher({ dark = false }: { dark?: boolean }) {
  const { lang, setLang } = useLanguage();

  return (
    <div
      className={`inline-flex items-center rounded-xl border p-0.5 text-[11px] font-semibold ${
        dark
          ? "border-white/15 bg-white/10"
          : "border-[var(--border)] bg-white"
      }`}
      role="group"
      aria-label="Select Language"
    >
      {LANGUAGES.map((opt) => {
        const active = lang === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => setLang(opt.id)}
            title={opt.name}
            className={`rounded-lg px-2 py-1 transition-colors ${
              active
                ? "bg-[var(--accent)] text-white shadow-xs"
                : dark
                ? "text-[#d5c8bc] hover:text-white"
                : "text-[#6c5848] hover:bg-[var(--accent-soft)]"
            }`}
          >
            {opt.short}
          </button>
        );
      })}
    </div>
  );
}
