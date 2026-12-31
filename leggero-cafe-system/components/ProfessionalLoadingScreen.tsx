"use client";

import { Coffee } from "lucide-react";
import { useLanguage } from "@/lib/i18n";

const LOGO_URL =
  "https://talabat.dhmedia.io/image/talabat/restaurants/2639191957098386148.jpg?width=180";

export function ProfessionalLoadingScreen({ message }: { message?: string }) {
  const { t, dir } = useLanguage();
  return (
    <div
      dir={dir}
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-[90] flex items-center justify-center overflow-hidden bg-[var(--background)] px-6 text-[var(--foreground)]"
    >
      <div className="pointer-events-none absolute -start-24 -top-24 h-80 w-80 rounded-full bg-[var(--accent)]/10 blur-3xl" />
      <div className="pointer-events-none absolute -end-24 -bottom-24 h-96 w-96 rounded-full bg-[var(--accent)]/10 blur-3xl" />
      <div className="relative w-full max-w-sm text-center">
        <div className="relative mx-auto flex h-24 w-24 items-center justify-center">
          <div className="absolute inset-0 rounded-[28px] border border-[var(--border)] bg-[var(--surface)] shadow-[0_18px_55px_rgba(33,23,17,.12)]" />
          <div className="absolute inset-2 rounded-[22px] border border-[var(--accent)]/20 bg-[var(--accent-soft)]" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={LOGO_URL}
            alt="Leggero Cafe"
            className="relative h-16 w-16 rounded-2xl object-cover"
          />
          <div className="absolute -bottom-1 -end-1 flex h-8 w-8 items-center justify-center rounded-full border-4 border-[var(--background)] bg-[var(--accent)] text-white">
            <Coffee className="h-3.5 w-3.5" />
          </div>
        </div>
        <p className="mt-7 text-[10px] font-bold uppercase tracking-[0.28em] text-[var(--accent)]">
          Leggero Cafe
        </p>
        <h1 className="mt-3 text-xl font-semibold tracking-tight text-[var(--foreground)]">
          {message || "Preparing your café experience"}
        </h1>
        <p className="mt-2 text-sm text-[var(--foreground-muted)]">
          {t("common.loading")}…
        </p>
        <div className="mx-auto mt-6 h-1 w-40 overflow-hidden rounded-full bg-[var(--surface-muted)]">
          <div className="professional-loading-bar h-full w-1/3 rounded-full bg-[var(--accent)]" />
        </div>
        <div className="mt-4 flex justify-center gap-1.5" aria-hidden="true">
          {[0, 1, 2].map((dot) => (
            <span
              key={dot}
              className="professional-loading-dot h-1.5 w-1.5 rounded-full bg-[var(--accent)]"
              style={{ animationDelay: `${dot * 180}ms` }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
