"use client";

export type ThemeId =
  | "espresso"
  | "matcha"
  | "terracotta"
  | "ocean"
  | "berry"
  | "charcoal"
  | "lavender"
  | "sunrise"
  | "cobalt"
  | "rosewood"
  | "mint";

export interface ThemeOption {
  id: ThemeId;
  name: string;
  tagline: string;
  swatch: string;
  sidebar: string;
  bg: string;
  accentSoft: string;
}

export const THEMES: ThemeOption[] = [
  {
    id: "espresso",
    name: "Espresso",
    tagline: "Roasted coffee & warm cream",
    swatch: "#6f4e37",
    sidebar: "#18110d",
    bg: "#f6f1ea",
    accentSoft: "#efe6dc",
  },
  {
    id: "matcha",
    name: "Matcha",
    tagline: "Calm sage green & oat milk",
    swatch: "#3d6b52",
    sidebar: "#14211a",
    bg: "#f2f6f2",
    accentSoft: "#e2ede6",
  },
  {
    id: "terracotta",
    name: "Terracotta",
    tagline: "Baked clay & warm linen",
    swatch: "#b4533c",
    sidebar: "#241410",
    bg: "#faf3ee",
    accentSoft: "#f5e3db",
  },
  {
    id: "ocean",
    name: "Slate Blue",
    tagline: "Deep coastal blue & ivory",
    swatch: "#2f5d80",
    sidebar: "#111b24",
    bg: "#f2f5f8",
    accentSoft: "#e1eaf2",
  },
  {
    id: "berry",
    name: "Plum Roast",
    tagline: "Rich berry & soft blush",
    swatch: "#7c3f58",
    sidebar: "#21121a",
    bg: "#f8f2f5",
    accentSoft: "#f0e1e8",
  },
  {
    id: "charcoal",
    name: "Charcoal",
    tagline: "Minimalist graphite & stone",
    swatch: "#3f3f46",
    sidebar: "#141416",
    bg: "#f4f4f5",
    accentSoft: "#e7e7ea",
  },
  {
    id: "lavender",
    name: "Lavender",
    tagline: "Soft violet & cool cream",
    swatch: "#6d5b9b",
    sidebar: "#1d1828",
    bg: "#f6f3fa",
    accentSoft: "#ebe5f5",
  },
  {
    id: "sunrise",
    name: "Sunrise",
    tagline: "Golden amber & warm sand",
    swatch: "#b76b24",
    sidebar: "#28190e",
    bg: "#fbf6ed",
    accentSoft: "#f4e4ca",
  },
  {
    id: "cobalt",
    name: "Cobalt",
    tagline: "Electric blue & ice white",
    swatch: "#3558b8",
    sidebar: "#10162a",
    bg: "#f2f5fb",
    accentSoft: "#dde5fa",
  },
  {
    id: "rosewood",
    name: "Rosewood",
    tagline: "Deep rose & antique pink",
    swatch: "#9a4858",
    sidebar: "#28131a",
    bg: "#faf2f4",
    accentSoft: "#f2dde2",
  },
  {
    id: "mint",
    name: "Fresh Mint",
    tagline: "Bright mint & clean silver",
    swatch: "#238a75",
    sidebar: "#10241f",
    bg: "#eff8f5",
    accentSoft: "#d9eee8",
  },
];

const THEME_STORAGE_KEY = "leggero:theme";
const DARK_MODE_STORAGE_KEY = "leggero:dark-mode";
const THEME_EVENT = "leggero:theme-change";
const DARK_MODE_EVENT = "leggero:dark-mode-change";

export function getSavedTheme(): ThemeId {
  if (typeof window === "undefined") return "espresso";
  try {
    const val = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (val === "dark") {
      window.localStorage.setItem(THEME_STORAGE_KEY, "espresso");
      window.localStorage.setItem(DARK_MODE_STORAGE_KEY, "true");
      return "espresso";
    }
    return THEMES.some((t) => t.id === val) ? (val as ThemeId) : "espresso";
  } catch {
    return "espresso";
  }
}

export function getSavedDarkMode(): boolean {
    if (typeof window === "undefined") return false;
    try {
      return window.localStorage.getItem(DARK_MODE_STORAGE_KEY) === "true";
    } catch {
      return false;
    }
}

export function applyDarkMode(enabled: boolean) {
    if (typeof document === "undefined") return;
    document.documentElement.setAttribute("data-dark", enabled ? "true" : "false");
    try {
      window.localStorage.setItem(DARK_MODE_STORAGE_KEY, enabled ? "true" : "false");
      window.dispatchEvent(new CustomEvent(DARK_MODE_EVENT, { detail: enabled }));
    } catch {
      // Ignore storage errors
  }
}

export function applyTheme(themeId: ThemeId) {
  if (typeof document === "undefined") return;
  document.documentElement.setAttribute("data-theme", themeId);
  document.documentElement.setAttribute("data-dark", getSavedDarkMode() ? "true" : "false");
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, themeId);
    window.dispatchEvent(new CustomEvent(THEME_EVENT, { detail: themeId }));
  } catch {
    // Ignore storage errors
  }
}

export function onThemeChange(callback: (themeId: ThemeId) => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (e: Event) => {
    const detail = (e as CustomEvent<ThemeId>).detail;
    if (detail) callback(detail);
  };
  window.addEventListener(THEME_EVENT, handler);
  const storageHandler = (e: StorageEvent) => {
    if (e.key !== THEME_STORAGE_KEY || !e.newValue) return;
    if (THEMES.some((theme) => theme.id === e.newValue)) {
      callback(e.newValue as ThemeId);
    }
  };
  window.addEventListener("storage", storageHandler);
  return () => {
    window.removeEventListener(THEME_EVENT, handler);
    window.removeEventListener("storage", storageHandler);
  };
}

export function onDarkModeChange(callback: (enabled: boolean) => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (e: Event) => {
    callback((e as CustomEvent<boolean>).detail === true);
  };
  const storageHandler = (e: StorageEvent) => {
    if (e.key === DARK_MODE_STORAGE_KEY) callback(e.newValue === "true");
  };
  window.addEventListener(DARK_MODE_EVENT, handler);
  window.addEventListener("storage", storageHandler);
  return () => {
    window.removeEventListener(DARK_MODE_EVENT, handler);
    window.removeEventListener("storage", storageHandler);
  };
}
