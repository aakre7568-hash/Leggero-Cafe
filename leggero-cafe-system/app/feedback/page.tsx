"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Star, X } from "lucide-react";
import { API_BASE_URL } from "@/lib/api";
import { useLanguage } from "@/lib/i18n";
import { getSavedTheme } from "@/lib/theme";
import { lockPageScroll } from "@/lib/scrollLock";

const RATINGS = [1, 2, 3, 4, 5] as const;

export default function FeedbackPage() {
  const router = useRouter();
  const { dir, t } = useLanguage();
  const [rating, setRating] = useState(0);
  const [hoverRating, setHoverRating] = useState(0);
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", getSavedTheme());
    const unlockScroll = lockPageScroll();
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") router.push("/menu");
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      unlockScroll();
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [router]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    if (rating < 1) {
      setError(t("feedback.error.rating"));
      return;
    }
    if (comment.trim().length > 1000) {
      setError(t("feedback.error.comment"));
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch(`${API_BASE_URL}/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating, comment: comment.trim() }),
        cache: "no-store",
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.message || t("feedback.error.submit"));
      setMessage(t("feedback.success"));
      setRating(0);
      setComment("");
    } catch (err) {
      setError(err instanceof Error ? err.message : t("feedback.error.submit"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main
      dir={dir}
      className="fixed inset-0 z-[100] grid place-items-center overflow-y-auto bg-[#17110e]/70 p-4 backdrop-blur-sm sm:p-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) router.push("/menu");
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="feedback-modal-title"
        className="relative w-full max-w-xl overflow-hidden rounded-3xl border border-white/20 bg-[var(--surface)] shadow-[0_28px_90px_rgba(0,0,0,.38)]"
      >
        <div className="h-1.5 bg-[var(--accent)]" />
        <button
          type="button"
          onClick={() => router.push("/menu")}
          aria-label="Close feedback"
          className="absolute end-5 top-5 grid h-9 w-9 place-items-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-muted)] transition hover:bg-[var(--surface-muted)] hover:text-[var(--foreground)]"
        >
          <X className="h-4 w-4" />
        </button>

        <form onSubmit={submit} className="p-6 sm:p-8">
          <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-[var(--accent)]">Guest feedback</p>
          <h1 id="feedback-modal-title" className="mt-2 pe-12 text-2xl font-bold tracking-tight text-[var(--foreground)] sm:text-3xl">
            {t("feedback.title")}
          </h1>
          <p className="mt-2 max-w-lg text-sm leading-6 text-[var(--foreground-muted)]">{t("feedback.subtitle")}</p>

          <fieldset className="mt-7">
            <legend className="text-sm font-bold text-[var(--foreground)]">{t("feedback.rating.label")}</legend>
            <div className="mt-3 flex items-center gap-2" onMouseLeave={() => setHoverRating(0)}>
              {RATINGS.map((value) => {
                const active = value <= (hoverRating || rating);
                return (
                  <button
                    key={value}
                    type="button"
                    onMouseEnter={() => setHoverRating(value)}
                    onFocus={() => setHoverRating(value)}
                    onBlur={() => setHoverRating(0)}
                    onClick={() => setRating(value)}
                    aria-label={`${value} ${value === 1 ? "star" : "stars"}`}
                    className="grid h-12 w-12 place-items-center rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] transition hover:-translate-y-0.5 hover:border-[var(--accent)]"
                  >
                    <Star className={`h-6 w-6 ${active ? "fill-[var(--accent)] text-[var(--accent)]" : "text-[var(--foreground-muted)]"}`} />
                  </button>
                );
              })}
              {rating > 0 && <span className="ms-2 text-sm font-bold text-[var(--foreground)]">{rating}/5</span>}
            </div>
          </fieldset>

          <label className="mt-6 block">
            <span className="text-sm font-bold text-[var(--foreground)]">
              {t("feedback.comment.label")} <span className="font-normal text-[var(--foreground-muted)]">{t("feedback.comment.optional")}</span>
            </span>
            <textarea
              value={comment}
              onChange={(event) => setComment(event.target.value)}
              maxLength={1000}
              rows={5}
              placeholder={t("feedback.comment.placeholder")}
              className="mt-2 w-full resize-none rounded-xl border border-[var(--border)] bg-[var(--background)] px-4 py-3 text-sm text-[var(--foreground)] outline-none transition placeholder:text-[var(--foreground-muted)] focus:border-[var(--accent)] focus:ring-3 focus:ring-[var(--accent-soft)]"
            />
            <span className="mt-1 block text-end text-[11px] text-[var(--foreground-muted)]">{comment.length}/1000</span>
          </label>

          {error && <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}
          {message && (
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700">
              <Check className="h-4 w-4" />
              {message}
            </div>
          )}

          <div className="mt-6 flex items-center justify-end gap-3">
            <button type="button" onClick={() => router.push("/menu")} className="rounded-xl px-4 py-3 text-sm font-bold text-[var(--foreground-muted)] hover:bg-[var(--surface-muted)]">
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-[var(--accent)] px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[var(--accent-hover)] disabled:opacity-60"
            >
              {submitting ? t("feedback.submitting") : t("feedback.submit")}
            </button>
          </div>
        </form>
      </section>
    </main>
  );
}
