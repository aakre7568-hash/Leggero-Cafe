"use client";

import { useEffect, useState } from "react";
import { Check, Palette } from "lucide-react";
import {
  applyDarkMode,
  applyTheme,
  getSavedDarkMode,
  getSavedTheme,
  THEMES,
  type ThemeId,
} from "@/lib/theme";
import { useLanguage } from "@/lib/i18n";
import { API_BASE_URL, api } from "@/lib/api";

export function ThemePicker() {
  const { t } = useLanguage();
  const [activeTheme, setActiveTheme] = useState<ThemeId>("espresso");
  const [darkMode, setDarkMode] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    const saved = getSavedTheme();
    const savedDark = getSavedDarkMode();
    document.documentElement.setAttribute("data-theme", saved);
    document.documentElement.setAttribute("data-dark", savedDark ? "true" : "false");
    // Defer sync to avoid cascading render warning
    const t = window.setTimeout(() => setActiveTheme(saved), 0);
    const d = window.setTimeout(() => setDarkMode(savedDark), 0);
    fetch(`${API_BASE_URL}/public/theme`, { cache: "no-store" })
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        if (!res.ok) return;
        const theme = String(body?.theme || "");
        const serverDark = body?.darkMode === true;
        if (THEMES.some((item) => item.id === theme)) {
          applyTheme(theme as ThemeId);
          applyDarkMode(serverDark);
          setActiveTheme(theme as ThemeId);
          setDarkMode(serverDark);
        }
      })
      .catch(() => null);
    return () => {
      window.clearTimeout(t);
      window.clearTimeout(d);
    };
  }, []);

  function handleSelect(id: ThemeId) {
    setActiveTheme(id);
    applyTheme(id);
    void saveGlobalTheme(id, darkMode);
  }

  function handleDarkMode(enabled: boolean) {
    setDarkMode(enabled);
    applyDarkMode(enabled);
    void saveGlobalTheme(activeTheme, enabled);
  }

  async function saveGlobalTheme(theme: ThemeId, dark: boolean) {
    setSaveError(null);
    try {
      const rows = await api.list("app_settings", {
        limit: 10,
        app_name: "leggero-cafe",
        setting_key: "public_theme",
      });
      const existing = (rows.data || []).find(
        (row) => String(row.setting_key) === "public_theme"
      );
      const settingValue = { theme, darkMode: dark };
      if (existing) {
        await api.update("app_settings", "id", existing, {
          setting_value: settingValue,
          is_public: true,
        });
      } else {
        await api.create("app_settings", {
          app_name: "leggero-cafe",
          setting_key: "public_theme",
          setting_value: settingValue,
          is_public: true,
        });
      }
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Could not save global theme");
    }
  }

  return (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
            <Palette className="h-5 w-5" />
          </div>

          {saveError && (
            <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {saveError}
            </div>
          )}

          <div className="mb-4 flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-4 py-3">
            <div>
              <div className="text-sm font-semibold text-[var(--foreground)]">Dark mode</div>
              <div className="text-[11px] text-[var(--foreground-muted)]">
                Apply dark mode to the selected theme.
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={darkMode}
              onClick={() => handleDarkMode(!darkMode)}
              className={`relative h-7 w-12 rounded-full transition-colors ${
                darkMode ? "bg-[var(--accent)]" : "bg-[#b8aea5]"
              }`}
            >
              <span
                className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
                  darkMode ? "start-1 translate-x-5" : "start-1"
                }`}
              />
            </button>
          </div>
          <div>
            <h2 className="text-base font-semibold text-[var(--foreground)]">
              {t("settings.theme")}
            </h2>
            <p className="text-xs text-[var(--foreground-muted)]">{t("settings.themeDesc")}</p>
          </div>
        </div>
        <span className="rounded-full border border-[var(--border)] bg-[var(--accent-soft)] px-3 py-1 text-xs font-semibold capitalize text-[var(--accent)]">
          {t("settings.active")}: {THEMES.find((t) => t.id === activeTheme)?.name}
        </span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {THEMES.map((theme) => {
          const isSelected = activeTheme === theme.id;
          return (
            <button
              key={theme.id}
              type="button"
              onClick={() => handleSelect(theme.id)}
              className={`group flex flex-col overflow-hidden rounded-2xl border text-left transition-all hover:-translate-y-0.5 hover:shadow-md ${
                isSelected
                  ? "border-[var(--accent)] ring-2 ring-[var(--accent)]/25"
                  : "border-[var(--border)] bg-[var(--surface)]"
              }`}
            >
              {/* Mini live workspace preview */}
              <div
                className="flex h-20 w-full overflow-hidden border-b border-black/5"
                style={{ backgroundColor: theme.bg }}
              >
                <div
                  className="flex w-10 flex-col gap-1.5 p-2"
                  style={{ backgroundColor: theme.sidebar }}
                >
                  <div
                    className="h-2.5 w-full rounded"
                    style={{ backgroundColor: theme.swatch }}
                  />
                  <div className="h-1.5 w-4/5 rounded bg-white/25" />
                  <div className="h-1.5 w-3/5 rounded bg-white/20" />
                  <div className="h-1.5 w-4/5 rounded bg-white/15" />
                </div>
                <div className="flex flex-1 flex-col justify-between p-2.5">
                  <div className="flex items-center justify-between">
                    <div className="h-2 w-16 rounded-full bg-black/15" />
                    <div
                      className="h-4 w-10 rounded-md"
                      style={{ backgroundColor: theme.swatch }}
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    <div className="h-6 rounded-md bg-white/90 shadow-xs" />
                    <div
                      className="h-6 rounded-md"
                      style={{ backgroundColor: theme.accentSoft }}
                    />
                    <div className="h-6 rounded-md bg-white/90 shadow-xs" />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between px-3.5 py-3">
                <div className="flex items-center gap-2.5">
                  <span
                    className="h-5 w-5 rounded-full border border-black/10 shadow-xs"
                    style={{ backgroundColor: theme.swatch }}
                  />
                  <div>
                    <div className="text-sm font-semibold text-[var(--foreground)]">
                      {theme.name}
                    </div>
                    <div className="text-[11px] text-[var(--foreground-muted)]">{theme.tagline}</div>
                  </div>
                </div>

                {isSelected && (
                  <span
                    className="flex h-6 w-6 items-center justify-center rounded-full text-white"
                    style={{ backgroundColor: theme.swatch }}
                  >
                    <Check className="h-3.5 w-3.5" />
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
