"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Search,
  Star,
  Coffee,
  Sparkles,
  X,
  Phone,
  MapPin,
  RefreshCw,
  Layers,
  Check,
  UtensilsCrossed,
  Clock,
  Flame,
  LayoutGrid,
  List,
  ArrowUp,
  ArrowUpDown,
  ShoppingCart,
  Minus,
  Plus,
  CreditCard,
  Camera,
  MessageCircle,
  Moon,
  Sun,
} from "lucide-react";
import { API_BASE_URL, api } from "@/lib/api";
import { formatMoney } from "@/lib/currency";
import { getStoredJson } from "@/lib/offlineStore";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { MenuFeedbackModal } from "@/components/MenuFeedbackModal";
import { useLanguage } from "@/lib/i18n";
import {
  applyDarkMode,
  applyTheme,
  getSavedDarkMode,
  getSavedTheme,
  onDarkModeChange,
  onThemeChange,
  THEMES,
  type ThemeId,
} from "@/lib/theme";
import { lockPageScroll } from "@/lib/scrollLock";
import { ProfessionalLoadingScreen } from "@/components/ProfessionalLoadingScreen";

type Row = Record<string, unknown>;
type SortMode = "default" | "price_asc" | "price_desc" | "name";

interface MenuCartItem {
  id: string;
  productId: string;
  variantId: string | null;
  temperatureVariantId: string | null;
  addonIds: string[];
  name: string;
  categoryName: string;
  imageUrl?: string;
  options: string[];
  unitPrice: number;
  quantity: number;
}

interface TableOrderSession {
  table_id: string;
  table_number: string | number;
  can_order: boolean;
  expires_at: string | null;
}

const LOGO_URL =
  "https://talabat.dhmedia.io/image/talabat/restaurants/2639191957098386148.jpg?width=180";

const DEV_LINK = "https://alitechdev.vercel.app/";

interface CafeProfile {
  name?: string;
  phone?: string;
  address?: string;
  currency?: string;
  defaultDeliveryFee?: string;
  openingHours?: string;
  deliveryPaymentInfo?: string;
  featuredMessage?: string;
}

interface OpenStatus {
  isOpen: boolean;
  label: string;
  detail: string;
  clock: string;
}

function getCafeOpenStatus(now: Date): OpenStatus {
  const day = now.getDay(); // 0=Sun .. 5=Fri, 6=Sat
  const hour = now.getHours();
  const clock = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  // Overnight window 00:00 - 01:59 belongs to the previous evening's shift (all days close at 2 AM)
  if (hour < 2) {
    return {
      isOpen: true,
      label: "Open Now",
      detail: "Closes at 2:00 AM",
      clock,
    };
  }

  // Friday opens at 2:00 PM (14:00)
  if (day === 5) {
    if (hour >= 14) {
      return {
        isOpen: true,
        label: "Open Now",
        detail: "Closes at 2:00 AM",
        clock,
      };
    }
    return {
      isOpen: false,
      label: "Closed",
      detail: "Opens today at 2:00 PM",
      clock,
    };
  }

  // Sat–Thu open at 11:00 AM (11:00)
  if (hour >= 11) {
    return {
      isOpen: true,
      label: "Open Now",
      detail: "Closes at 2:00 AM",
      clock,
    };
  }

  return {
    isOpen: false,
    label: "Closed",
    detail: "Opens today at 11:00 AM",
    clock,
  };
}

export default function MenuPage() {
  const { lang, dir, t } = useLanguage();
  const [categories, setCategories] = useState<Row[]>([]);
  const [products, setProducts] = useState<Row[]>([]);
  const [variants, setVariants] = useState<Row[]>([]);
  const [addonGroups, setAddonGroups] = useState<Row[]>([]);
  const [addons, setAddons] = useState<Row[]>([]);
  const [images, setImages] = useState<Row[]>([]);
  const [profile, setProfile] = useState<CafeProfile>({ name: "Leggero Cafe" });

  const [loading, setLoading] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [sortMode, setSortMode] = useState<SortMode>("default");
  const [showTop, setShowTop] = useState(false);
  const [openStatus, setOpenStatus] = useState<OpenStatus | null>(null);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const menuScrollDirection = useRef<"down" | "up">("down");
  const menuLastScrollY = useRef(0);

  const [activeProduct, setActiveProduct] = useState<Row | null>(null);
  const [cartItems, setCartItems] = useState<MenuCartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [qrTableId, setQrTableId] = useState("");
  const [tableOrderSession, setTableOrderSession] = useState<TableOrderSession | null>(null);
  const [tableSessionLoading, setTableSessionLoading] = useState(false);
  const [tableSessionError, setTableSessionError] = useState("");
  const [orderSubmitting, setOrderSubmitting] = useState(false);
  const [orderError, setOrderError] = useState("");
  const [orderConfirmation, setOrderConfirmation] = useState("");
  const [selectedVariantId, setSelectedVariantId] = useState<string>("");
  const [selectedTemperatureVariantId, setSelectedTemperatureVariantId] = useState<string>("");
  const [selectedAddonIds, setSelectedAddonIds] = useState<string[]>([]);
  const cartCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);
  const cartTotal = cartItems.reduce(
    (sum, item) => sum + item.unitPrice * item.quantity,
    0
  );
  const canOrderFromTable = Boolean(qrTableId && tableOrderSession?.can_order);

  useEffect(() => {
    if (!activeProduct && !cartOpen) return;
    return lockPageScroll();
  }, [activeProduct, cartOpen]);

  useEffect(() => {
    const saved = getSavedTheme();
    const savedDark = getSavedDarkMode();
    document.documentElement.setAttribute("data-theme", saved);
    document.documentElement.setAttribute("data-dark", savedDark ? "true" : "false");
    const darkTimer = window.setTimeout(() => setDarkMode(savedDark), 0);
    const unsubscribe = onThemeChange((theme) => {
      document.documentElement.setAttribute("data-theme", theme);
    });
    const unsubscribeDark = onDarkModeChange((enabled) => {
      setDarkMode(enabled);
      document.documentElement.setAttribute("data-dark", enabled ? "true" : "false");
    });
    fetch(`${API_BASE_URL}/public/theme`, { cache: "no-store" })
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        if (!res.ok) return;
        const theme = String(body?.theme || "");
        const serverDark = body?.darkMode === true;
        if (THEMES.some((item) => item.id === theme)) {
          applyTheme(theme as ThemeId);
          applyDarkMode(serverDark);
          setDarkMode(serverDark);
        }
      })
      .catch(() => null);
    return () => {
      window.clearTimeout(darkTimer);
      unsubscribe();
      unsubscribeDark();
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let firstCheck = true;
    let tableId = "";
    const checkTableSession = async () => {
      if (!tableId) return;
      if (firstCheck) setTableSessionLoading(true);
      try {
        const response = await fetch(
          `${API_BASE_URL}/dine-in/tables/${encodeURIComponent(tableId)}/session`,
          { cache: "no-store", signal: controller.signal }
        );
        const body = await response.json().catch(() => null);
        if (!response.ok) {
          throw new Error(body?.message || "Could not verify this table.");
        }
        setTableOrderSession(body.data as TableOrderSession);
        setTableSessionError("");
      } catch (error) {
        if (controller.signal.aborted) return;
        setTableSessionError(
          error instanceof Error ? error.message : "Could not verify this table."
        );
      } finally {
        if (firstCheck && !controller.signal.aborted) {
          setTableSessionLoading(false);
          firstCheck = false;
        }
      }
    };
    const timer = window.setTimeout(() => {
      tableId = new URLSearchParams(window.location.search).get("table")?.trim() || "";
      if (!tableId) return;
      setQrTableId(tableId);
      void checkTableSession();
    }, 0);
    const interval = window.setInterval(() => {
      void checkTableSession();
    }, 30_000);

    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
      controller.abort();
    };
  }, []);

  useEffect(() => {
    if (!tableOrderSession?.can_order || !tableOrderSession.expires_at) return;
    const remaining = Date.parse(tableOrderSession.expires_at) - Date.now();
    if (remaining <= 0) {
      const timer = window.setTimeout(() => {
        setTableOrderSession((current) => current && { ...current, can_order: false });
      }, 0);
      return () => window.clearTimeout(timer);
    }
    const timer = window.setTimeout(() => {
      setTableOrderSession((current) => current && { ...current, can_order: false });
    }, remaining);
    return () => window.clearTimeout(timer);
  }, [tableOrderSession]);

  function changeCartQuantity(itemId: string, change: number) {
    setCartItems((current) =>
      current
        .map((item) =>
          item.id === itemId
            ? { ...item, quantity: item.quantity + change }
            : item
        )
        .filter((item) => item.quantity > 0)
    );
  }

  async function submitTableOrder() {
    if (!qrTableId || !tableOrderSession?.can_order || cartItems.length === 0) return;
    setOrderSubmitting(true);
    setOrderError("");
    try {
      const response = await fetch(
        `${API_BASE_URL}/dine-in/tables/${encodeURIComponent(qrTableId)}/orders`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            items: cartItems.map((item) => ({
              product_id: item.productId,
              variant_id: item.variantId,
              temperature_variant_id: item.temperatureVariantId,
              addon_ids: item.addonIds,
              quantity: item.quantity,
            })),
          }),
        }
      );
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.message || "Could not send your order.");
      setOrderConfirmation(String(body.data.order_number));
      setCartItems([]);
    } catch (error) {
      setOrderError(error instanceof Error ? error.message : "Could not send your order.");
    } finally {
      setOrderSubmitting(false);
    }
  }

  const loadMenu = useCallback(async () => {
    setLoading(true);
    try {
      const [c, p, v, ag, ad, img] = await Promise.all([
        api.list("categories", { limit: 100 }).catch(() => ({ data: [] })),
        api.list("products", { limit: 300 }).catch(() => ({ data: [] })),
        api.list("product_variants", { limit: 500 }).catch(() => ({ data: [] })),
        api.list("product_addon_groups", { limit: 200 }).catch(() => ({ data: [] })),
        api.list("product_addons", { limit: 500 }).catch(() => ({ data: [] })),
        api.list("product_images", { limit: 500 }).catch(() => ({ data: [] })),
      ]);
      const sortedCats = [...(c.data || [])]
        .filter((cat) => cat.is_active !== false)
        .sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0));
      setCategories(sortedCats);
      setProducts((p.data || []).filter((prod) => prod.is_available !== false));
      setVariants((v.data || []).filter((va) => va.is_active !== false));
      setAddonGroups(ag.data || []);
      setAddons((ad.data || []).filter((a) => a.is_available !== false));
      setImages(img.data || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const savedProfile = getStoredJson<CafeProfile>("leggero:cafeProfile", {
      name: "Leggero Cafe",
    });
    const t0 = window.setTimeout(() => {
      setProfile(savedProfile);
      void loadMenu();
    }, 0);
    return () => window.clearTimeout(t0);
  }, [loadMenu]);

  function toggleMenuDarkMode() {
    const next = !darkMode;
    setDarkMode(next);
    applyDarkMode(next);
  }

  useEffect(() => {
    const updateClock = () => setOpenStatus(getCafeOpenStatus(new Date()));
    const t0 = window.setTimeout(updateClock, 0);
    const interval = window.setInterval(updateClock, 30000);
    return () => {
      window.clearTimeout(t0);
      window.clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    const onScroll = () => {
      const nextScrollY = window.scrollY;
      if (nextScrollY > menuLastScrollY.current) menuScrollDirection.current = "down";
      if (nextScrollY < menuLastScrollY.current) menuScrollDirection.current = "up";
      menuLastScrollY.current = nextScrollY;
      setShowTop(nextScrollY > 420);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const primaryImages = useMemo(() => {
    const m: Record<string, string> = {};
    for (const p of products) {
      const pid = String(p.id ?? "");
      const url = String(p.image_url ?? "");
      if (pid && url) m[pid] = url;
    }
    for (const img of images) {
      const pid = String(img.product_id ?? "");
      const url = String(img.image_url ?? "");
      if (!pid || !url) continue;
      if (img.is_primary === true || !m[pid]) m[pid] = url;
    }
    return m;
  }, [products, images]);

  const variantsByProduct = useMemo(() => {
    const m: Record<string, Row[]> = {};
    for (const v of variants) {
      const pid = String(v.product_id ?? "");
      if (!pid) continue;
      if (!m[pid]) m[pid] = [];
      m[pid].push(v);
    }
    return m;
  }, [variants]);

  const categoryNameMap = useMemo(() => {
    const m: Record<string, string> = {};
    for (const c of categories) {
      const localized =
        lang === "ar"
          ? c.name_ar
          : lang === "ku"
            ? c.name_ku
            : c.name_en;
      m[String(c.id)] = String(localized || c.name || "");
    }
    return m;
  }, [categories, lang]);

  const getMinPrice = useCallback(
    (product: Row) => {
      const pid = String(product.id);
      const base = Number(product.base_price) || 0;
      const pVars = variantsByProduct[pid] || [];
      if (pVars.length === 0) return base;
      return Math.min(...pVars.map((v) => Math.max(0, base + (Number(v.price_adjustment) || 0))));
    },
    [variantsByProduct]
  );

  const getPriceLabel = useCallback(
    (product: Row) => {
      const pid = String(product.id);
      const base = Number(product.base_price) || 0;
      const pVars = variantsByProduct[pid] || [];
      if (pVars.length === 0) return formatMoney(base);
      const prices = pVars.map((v) => Math.max(0, base + (Number(v.price_adjustment) || 0)));
      const minPrice = Math.min(...prices);
      const maxPrice = Math.max(...prices);
      if (minPrice === maxPrice) return formatMoney(minPrice);
      return `From ${formatMoney(minPrice)}`;
    },
    [variantsByProduct]
  );

  const featuredProducts = useMemo(
    () => products.filter((p) => p.is_featured === true),
    [products]
  );

  const productSearchText = useMemo(() => {
    const searchTextByProduct: Record<string, string> = {};

    for (const product of products) {
      const productId = String(product.id);
      const applicableGroupIds = new Set(
        addonGroups
          .filter((group) => !group.product_id || String(group.product_id) === productId)
          .map((group) => String(group.id))
      );
      const searchTerms = [
        product.name,
        product.description,
        product.details,
        categoryNameMap[String(product.category_id ?? "")],
        ...(variantsByProduct[productId] || []).map((variant) => variant.name),
        ...addonGroups
          .filter((group) => applicableGroupIds.has(String(group.id)))
          .map((group) => group.name),
        ...addons
          .filter((addon) => applicableGroupIds.has(String(addon.group_id)))
          .flatMap((addon) => [addon.name, addon.description]),
      ];

      searchTextByProduct[productId] = searchTerms
        .filter((term) => term !== null && term !== undefined)
        .map((term) => String(term).toLocaleLowerCase())
        .join(" ");
    }

    return searchTextByProduct;
  }, [products, variantsByProduct, addonGroups, addons, categoryNameMap]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = products.filter((p) => {
      if (selectedCategory === "featured" && p.is_featured !== true) return false;
      if (
        selectedCategory !== "all" &&
        selectedCategory !== "featured" &&
        String(p.category_id ?? "") !== selectedCategory
      ) {
        return false;
      }
      if (q && !(productSearchText[String(p.id)] || "").includes(q)) {
        return false;
      }
      return true;
    });

    if (sortMode === "price_asc") {
      return [...list].sort((a, b) => getMinPrice(a) - getMinPrice(b));
    }
    if (sortMode === "price_desc") {
      return [...list].sort((a, b) => getMinPrice(b) - getMinPrice(a));
    }
    if (sortMode === "name") {
      return [...list].sort((a, b) => String(a.name ?? "").localeCompare(String(b.name ?? "")));
    }
    return list;
  }, [products, selectedCategory, search, productSearchText, sortMode, getMinPrice]);

  const groupedSections = useMemo(() => {
    if (selectedCategory !== "all" || sortMode !== "default") {
      const title =
        selectedCategory === "featured"
          ? "Signature & Featured"
          : selectedCategory !== "all"
          ? categoryNameMap[selectedCategory] || "Menu"
          : "All Menu Items";
      return filteredProducts.length > 0
        ? [{ id: selectedCategory, title, items: filteredProducts }]
        : [];
    }

    const sections: Array<{ id: string; title: string; items: Row[] }> = [];
    for (const cat of categories) {
      const cid = String(cat.id);
      const items = filteredProducts.filter((p) => String(p.category_id ?? "") === cid);
      if (items.length > 0) {
        sections.push({ id: cid, title: categoryNameMap[cid] || String(cat.name), items });
      }
    }
    const uncategorized = filteredProducts.filter(
      (p) => !p.category_id || !categoryNameMap[String(p.category_id)]
    );
    if (uncategorized.length > 0) {
      sections.push({ id: "other", title: "More Specialties", items: uncategorized });
    }
    return sections;
  }, [selectedCategory, sortMode, filteredProducts, categories, categoryNameMap]);

  useEffect(() => {
    if (loading) return;
    const elements = Array.from(
      document.querySelectorAll<HTMLElement>("[data-menu-reveal]")
    );
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.setAttribute("data-direction", menuScrollDirection.current);
            entry.target.classList.add("is-visible");
          } else {
            entry.target.classList.remove("is-visible");
          }
        });
      },
      { rootMargin: "0px 0px -10% 0px", threshold: 0.12 }
    );
    elements.forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, [loading, viewMode, groupedSections]);

  function openProductDetail(product: Row) {
    const pid = String(product.id);
    const pVars = variantsByProduct[pid] || [];
    const sizeVars = pVars.filter(
      (v) => !/hot|cold|iced/i.test(String(v.name ?? ""))
    );
    const temperatureVars = pVars.filter((v) =>
      /hot|cold|iced/i.test(String(v.name ?? ""))
    );
    const defSize =
      sizeVars.find((v) => v.is_default === true) || sizeVars[0];
    const defTemperature =
      temperatureVars.find((v) => v.is_default === true) || temperatureVars[0];
    setActiveProduct(product);
    setSelectedVariantId(defSize ? String(defSize.id) : "");
    setSelectedTemperatureVariantId(
      defTemperature ? String(defTemperature.id) : ""
    );
    setSelectedAddonIds([]);
  }

  const showSpotlight =
    selectedCategory === "all" &&
    sortMode === "default" &&
    !search.trim() &&
    featuredProducts.length > 0;

  return (
    <div className="flex min-h-screen w-full flex-col overflow-x-hidden bg-[var(--background)] text-[var(--foreground)]">
      {/* Editorial Hero Header */}
      <header className="menu-hero-enter relative overflow-hidden bg-[var(--sidebar-bg)] text-white">
        <div className="pointer-events-none absolute -end-32 -top-32 h-[420px] w-[420px] rounded-full bg-[var(--accent)]/35 blur-3xl" />
        <div className="pointer-events-none absolute -start-24 bottom-0 h-72 w-72 rounded-full bg-[var(--accent)]/15 blur-3xl" />
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(255,255,255,0.08),transparent_65%)]" />

        <div className="menu-hero-shell menu-shell relative mx-auto px-4 pb-9 pt-5 sm:px-6 lg:pb-12 lg:pt-7">
          {/* Top Navigation Bar */}
          <div className="menu-topbar flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {openStatus ? (
                <span
                  className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1 text-[11px] font-bold tracking-wide backdrop-blur-md ${
                    openStatus.isOpen
                      ? "border-emerald-400/35 bg-emerald-500/20 text-emerald-100"
                      : "border-rose-400/35 bg-rose-500/20 text-rose-100"
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      openStatus.isOpen ? "animate-pulse bg-emerald-400" : "bg-rose-400"
                    }`}
                  />
                  <span>{openStatus.label}</span>
                  <span className="opacity-50">•</span>
                  <span className="font-medium opacity-90">{openStatus.detail}</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3.5 py-1 text-[11px] font-semibold tracking-wide text-[var(--accent-soft)] backdrop-blur-md">
                  <Clock className="h-3 w-3" />
                  DIGITAL MENU · IQD
                </span>
              )}
              {openStatus && (
                <span className="hidden items-center gap-1 rounded-full border border-white/10 bg-white/10 px-3 py-1 font-mono text-[11px] font-semibold text-white/90 backdrop-blur-md sm:inline-flex">
                  <Clock className="h-3 w-3 text-[var(--accent-soft)]" />
                  {openStatus.clock}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <LanguageSwitcher dark />
              <button
                type="button"
                onClick={toggleMenuDarkMode}
                aria-label={darkMode ? "Use light menu theme" : "Use dark menu theme"}
                title={darkMode ? "Light mode" : "Dark mode"}
                className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-white backdrop-blur-md transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                {darkMode ? (
                  <Sun className="h-4 w-4" />
                ) : (
                  <Moon className="h-4 w-4" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setCartOpen(true)}
                disabled={!qrTableId}
                aria-label={`Open cart, ${cartCount} ${cartCount === 1 ? "item" : "items"}`}
                title={qrTableId ? "Cart" : "Scan a table QR code to order"}
                className="relative inline-flex h-11 items-center gap-2 rounded-xl border border-white/15 bg-white/10 px-2.5 text-white backdrop-blur-md transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                <ShoppingCart className="h-4 w-4" />
                <span className="text-xs font-bold">Cart</span>
                <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-[var(--accent)] px-1.5 py-0.5 text-[10px] font-black text-white">
                  {cartCount}
                </span>
              </button>
              <button
                type="button"
                onClick={() => void loadMenu()}
                title="Refresh menu"
                className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-white backdrop-blur-md transition-colors hover:bg-white/20"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              </button>
            </div>
          </div>

          {/* Brand & Hours */}
          <div className="menu-brand-row mt-5 flex flex-col gap-5 sm:mt-8 sm:gap-7 lg:flex-row lg:items-end lg:justify-between">
            <div className="flex items-center gap-3 sm:gap-6">
              <div className="menu-brand-logo h-16 w-16 shrink-0 overflow-hidden rounded-2xl border-2 border-white/25 bg-white shadow-2xl ring-4 ring-white/5 sm:h-24 sm:w-24 sm:rounded-3xl">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={LOGO_URL} alt="Leggero Cafe" className="h-full w-full object-cover" />
              </div>
              <div>
                <h1 className="menu-brand-title text-2xl font-extrabold tracking-tight sm:text-5xl">
                  {profile.name || "Leggero Cafe"}
                </h1>
                <p className="menu-brand-desc mt-1.5 max-w-lg text-[11px] leading-relaxed text-white/75 sm:mt-2 sm:text-sm">
                  Crafted espresso, refreshing cold brews, artisan desserts, and fresh kitchen plates — prepared to order.
                </p>

                <div className="menu-hero-meta mt-2 flex flex-wrap items-center gap-2 text-[11px] text-white/75 sm:mt-3">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 backdrop-blur-sm">
                    <Clock className="h-3 w-3 text-[var(--accent-soft)]" />
                    <span>
                      Sat–Thu: <strong className="text-white">11AM – 2AM</strong>
                    </span>
                    <span className="opacity-40">•</span>
                    <span>
                      Friday: <strong className="text-white">2PM – 2AM</strong>
                    </span>
                  </span>
                  {profile.address && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/10 px-3 py-1 backdrop-blur-sm">
                      <MapPin className="h-3 w-3 text-[var(--accent-soft)]" />
                      {profile.address}
                    </span>
                  )}
                  {profile.phone && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/10 px-3 py-1 backdrop-blur-sm">
                      <Phone className="h-3 w-3 text-[var(--accent-soft)]" />
                      {profile.phone}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Search Panel */}
            <div className="menu-search-panel w-full max-w-md space-y-3">
              <div className="relative">
                <Search className="pointer-events-none absolute start-4 top-1/2 h-4 w-4 -translate-y-1/2 text-white/65" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t("menu.searchPlaceholder")}
                  className="menu-search-input w-full rounded-2xl border border-white/20 bg-white/12 py-3 ps-11 pe-10 text-sm text-white placeholder:text-white/65 shadow-xl backdrop-blur-md outline-none transition-all focus:border-white/45 focus:bg-white/20 sm:py-3.5"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch("")}
                    className="absolute end-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-white/75 hover:bg-white/15"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-white/75">
                <span className="rounded-full bg-white/10 px-3 py-1 backdrop-blur-sm">
                  {categories.length} Categories
                </span>
                <span className="rounded-full bg-white/10 px-3 py-1 backdrop-blur-sm">
                  {products.length} Menu Items
                </span>
                {featuredProducts.length > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent)]/20 px-3 py-1 text-[var(--accent-soft)] backdrop-blur-sm">
                    <Sparkles className="h-3 w-3" />
                    {featuredProducts.length} Featured
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </header>

      {qrTableId && (
        <div className={`border-b px-4 py-3 text-center text-sm font-semibold ${
          canOrderFromTable
            ? "border-emerald-200 bg-emerald-50 text-emerald-900"
            : "border-amber-200 bg-amber-50 text-amber-900"
        }`}>
          {tableSessionLoading ? (
            "Checking this table’s ordering session…"
          ) : tableSessionError ? (
            tableSessionError
          ) : canOrderFromTable ? (
            <>
              Dine-in · Table {tableOrderSession?.table_number} · Ordering closes at{" "}
              {tableOrderSession?.expires_at
                ? new Date(tableOrderSession.expires_at).toLocaleTimeString([], {
                    hour: "numeric",
                    minute: "2-digit",
                  })
                : "session end"}
            </>
          ) : (
            `Ordering is closed for this table. Please ask staff to open a table session${
              tableOrderSession?.expires_at ? " (sessions expire after 3 hours)." : "."
            }`
          )}
        </div>
      )}

      {/* Sticky Category + View & Sort Toolbar */}
      <nav aria-label="Menu filters and display options" className="menu-toolbar sticky top-0 z-20 border-b border-[var(--border)] bg-[var(--surface)]/95 shadow-sm backdrop-blur-xl">
        <div className="menu-shell mx-auto flex flex-col gap-3 px-4 py-3 sm:px-6 lg:flex-row lg:items-center">
          <div
            aria-label="Menu categories"
            className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto overscroll-x-contain pb-2 [scrollbar-color:var(--accent)_var(--accent-soft)] [scrollbar-width:thin]"
            tabIndex={0}
          >
            <button
              type="button"
              onClick={() => setSelectedCategory("all")}
              aria-pressed={selectedCategory === "all"}
              className={`min-h-11 shrink-0 rounded-full border px-4 py-2 text-xs font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 ${
                selectedCategory === "all"
                  ? "border-[var(--accent)] bg-[var(--accent)] text-white shadow-sm"
                  : "border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-muted)] hover:border-[var(--accent)]/50 hover:bg-[var(--accent-soft)]/50"
              }`}
            >
              All ({products.length})
            </button>

            {featuredProducts.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedCategory("featured")}
                aria-pressed={selectedCategory === "featured"}
                className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 ${
                  selectedCategory === "featured"
                    ? "border-[var(--accent)] bg-[var(--accent)] text-white shadow-sm"
                    : "border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-muted)] hover:border-[var(--accent)]"
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                Featured ({featuredProducts.length})
              </button>
            )}

            {categories.map((cat) => {
              const cid = String(cat.id);
              const count = products.filter((p) => String(p.category_id ?? "") === cid).length;
              const active = selectedCategory === cid;
              return (
                <button
                  key={cid}
                  type="button"
                  onClick={() => setSelectedCategory(cid)}
                  aria-pressed={active}
                  className={`min-h-11 shrink-0 rounded-full border px-4 py-2 text-xs font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 ${
                    active
                      ? "border-[var(--accent)] bg-[var(--accent)] text-white shadow-sm"
                      : "border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-muted)] hover:border-[var(--accent)]/50 hover:bg-[var(--accent-soft)]/50"
                  }`}
                >
                  {categoryNameMap[cid] || String(cat.name)} ({count})
                </button>
              );
            })}
          </div>

          {/* Sorting and view controls */}
          <div className="menu-toolbar-controls flex w-full flex-col gap-2 border-t border-[var(--border)] pt-3 sm:flex-row sm:items-center sm:justify-between lg:w-auto lg:shrink-0 lg:justify-start lg:border-0 lg:pt-0">
            <div className="menu-sort-shell flex min-h-11 items-center rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]">
              <span className="menu-sort-label inline-flex shrink-0 items-center gap-1.5 border-e border-[var(--border)] px-3 text-[10px] font-extrabold uppercase tracking-[0.12em] text-[var(--foreground-muted)]">
                <ArrowUpDown className="h-3.5 w-3.5" />
                Sort
              </span>
              <select
                aria-label="Sort menu"
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as SortMode)}
                className="menu-sort-select min-h-11 min-w-0 flex-1 rounded-e-xl bg-transparent py-2 ps-3 pe-8 text-xs font-semibold text-[var(--foreground)] outline-none transition-colors focus:ring-2 focus:ring-[var(--accent)]/20 sm:w-[190px] sm:flex-none"
              >
                <option value="default">{t("menu.sortDefault")}</option>
                <option value="price_asc">{t("menu.sortPriceAsc")}</option>
                <option value="price_desc">{t("menu.sortPriceDesc")}</option>
                <option value="name">{t("menu.sortName")}</option>
              </select>
            </div>

            <div className="menu-view-switch inline-flex h-11 shrink-0 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-0.5">
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                title="Grid View"
                aria-label="Grid view"
                aria-pressed={viewMode === "grid"}
                className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-lg px-3 text-[11px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                  viewMode === "grid"
                    ? "bg-[var(--accent)] text-white shadow-sm"
                    : "text-[var(--foreground-muted)] hover:text-[var(--foreground)]"
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                <span className="menu-view-label">Grid</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("list")}
                title="List View"
                aria-label="List view"
                aria-pressed={viewMode === "list"}
                className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-lg px-3 text-[11px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                  viewMode === "list"
                    ? "bg-[var(--accent)] text-white shadow-sm"
                    : "text-[var(--foreground-muted)] hover:text-[var(--foreground)]"
                }`}
              >
                <List className="h-3.5 w-3.5" />
                <span className="menu-view-label">List</span>
              </button>
            </div>
          </div>
        </div>
      </nav>

      {/* Main Content */}
      <main className="menu-shell mx-auto w-full flex-1 space-y-12 px-4 py-8 sm:px-6 lg:py-10">
        {/* Featured Spotlight */}
        {showSpotlight && (
          <section className="space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[var(--accent)] text-white shadow-md">
                <Flame className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-lg font-extrabold tracking-tight text-[var(--foreground)]">
                  Signature Picks
                </h2>
                <p className="text-xs text-[var(--foreground-muted)]">Handpicked favorites from our baristas</p>
              </div>
            </div>

            <div className="menu-featured-grid grid gap-4">
              {featuredProducts.slice(0, 3).map((product) => {
                const pid = String(product.id);
                const imgUrl = primaryImages[pid];
                return (
                  <button
                    key={pid}
                    type="button"
                    onClick={() => {
                      openProductDetail(product);
                    }}
                    className="menu-scroll-reveal group relative flex h-60 overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--sidebar-bg)] text-start shadow-md transition-all duration-300 hover:-translate-y-1 hover:shadow-2xl"
                    data-menu-reveal
                  >
                    {imgUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={imgUrl}
                        alt={String(product.name)}
                        className="absolute inset-0 h-full w-full object-cover opacity-90 transition-transform duration-700 group-hover:scale-110"
                      />
                    ) : (
                      <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-[var(--accent)] to-[var(--sidebar-bg)] text-white/30">
                        <Coffee className="h-20 w-20" />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />

                    <span className="absolute start-4 top-4 inline-flex items-center gap-1 rounded-full bg-[var(--accent)] px-3 py-1 text-[10px] font-extrabold text-white shadow-md">
                      <Star className="h-3 w-3 fill-current" />
                      Signature
                    </span>

                    <div className="relative mt-auto flex w-full items-end justify-between gap-3 p-5 text-white">
                      <div className="min-w-0">
                        <h3 className="truncate text-lg font-extrabold leading-tight">
                          {String(product.name)}
                        </h3>
                        {Boolean(product.description) && (
                          <p className="mt-1 line-clamp-1 text-xs text-white/80">
                            {String(product.description)}
                          </p>
                        )}
                      </div>
                      <span className="shrink-0 rounded-full bg-[var(--surface)] px-3.5 py-1.5 text-xs font-extrabold text-[var(--foreground)] shadow">
                        {getPriceLabel(product)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Menu Sections */}
        {loading ? (
          <ProfessionalLoadingScreen message="Loading the digital menu" />
        ) : groupedSections.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-[var(--border)] bg-[var(--surface)] py-20 text-center shadow-sm">
            <UtensilsCrossed className="mx-auto h-10 w-10 text-[var(--foreground-muted)]" />
            <h2 className="mt-3 text-base font-bold text-[var(--foreground)]">No menu items found</h2>
            <p className="mt-1 text-xs text-[var(--foreground-muted)]">
              Try clearing your search or choosing another category.
            </p>
          </div>
        ) : (
          groupedSections.map((section) => (
            <section key={section.id} data-menu-reveal className="menu-scroll-reveal space-y-5">
              <div className="flex items-end justify-between border-b border-[var(--border)] pb-3">
                <div className="flex items-center gap-3">
                  <span className="h-7 w-1.5 rounded-full bg-[var(--accent)]" />
                  <h2 className="text-xl font-extrabold tracking-tight text-[var(--foreground)] sm:text-2xl">
                    {section.title}
                  </h2>
                </div>
                <span className="rounded-full bg-[var(--accent-soft)] px-3 py-1 text-xs font-bold text-[var(--accent)]">
                  {section.items.length} items
                </span>
              </div>

              {viewMode === "grid" ? (
                <div className="menu-grid grid gap-5">
                  {section.items.map((product, productIndex) => {
                    const pid = String(product.id);
                    const imgUrl = primaryImages[pid];
                    const pVars = variantsByProduct[pid] || [];
                    const isFeatured = product.is_featured === true;
                    const catLabel = categoryNameMap[String(product.category_id ?? "")] || "";

                    return (
                      <button
                        key={pid}
                        type="button"
                        onClick={() => {
                          openProductDetail(product);
                        }}
                        className="menu-scroll-reveal group relative flex flex-col overflow-hidden rounded-[26px] border border-[var(--border)] bg-[var(--surface)] text-start shadow-[0_2px_12px_rgba(26,18,13,0.04)] ring-1 ring-black/[0.02] transition-all duration-300 hover:-translate-y-1.5 hover:border-[var(--accent)]/50 hover:shadow-[0_18px_40px_rgba(26,18,13,0.12)]"
                        data-menu-reveal
                        style={{ transitionDelay: `${Math.min(productIndex * 35, 280)}ms` }}
                      >
                        <div className="relative aspect-[4/3] w-full overflow-hidden bg-gradient-to-br from-[var(--accent-soft)] to-[var(--surface-muted)]">
                          {imgUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={imgUrl}
                              alt={String(product.name)}
                              className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-110"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-[var(--accent)]/35">
                              <Coffee className="h-12 w-12" />
                            </div>
                          )}

                          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/55 via-black/15 to-transparent" />

                          {isFeatured && (
                            <span className="absolute start-3 top-3 inline-flex items-center gap-1 rounded-full bg-[var(--accent)] px-2.5 py-1 text-[10px] font-extrabold tracking-wide text-white shadow-md">
                              <Star className="h-3 w-3 fill-current" />
                              Signature
                            </span>
                          )}

                          {pVars.length > 0 && (
                            <span className="absolute end-3 top-3 inline-flex items-center gap-1 rounded-full bg-black/60 px-2.5 py-1 text-[10px] font-bold text-white backdrop-blur-md">
                              <Layers className="h-3 w-3" />
                              {pVars.length} choices
                            </span>
                          )}

                          <span className="absolute bottom-3 end-3 rounded-full bg-[var(--surface)]/95 px-3.5 py-1 text-xs font-extrabold tracking-tight text-[var(--accent)] shadow-lg backdrop-blur">
                            {getPriceLabel(product)}
                          </span>
                        </div>

                        <div className="flex flex-1 flex-col justify-between p-4.5">
                          <div>
                            {catLabel && (
                              <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-[var(--accent)]/80">
                                {catLabel}
                              </div>
                            )}
                            <h3 className="text-[16px] font-extrabold leading-snug tracking-tight text-[var(--foreground)] transition-colors group-hover:text-[var(--accent)]">
                              {String(product.name)}
                            </h3>
                            {Boolean(product.description) && (
                              <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[var(--foreground-muted)]">
                                {String(product.description)}
                              </p>
                            )}
                          </div>

                          <div className="mt-4 flex items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
                            <div className="flex flex-wrap gap-1 overflow-hidden">
                              {pVars.length > 0 ? (
                                <>
                                  {pVars.slice(0, 3).map((v) => (
                                    <span
                                      key={String(v.id)}
                                      className="rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-0.5 text-[10px] font-bold text-[var(--foreground-muted)]"
                                    >
                                      {String(v.name)}
                                      {!/hot|cold|iced/i.test(String(v.name ?? "")) &&
                                        (Number(v.price_adjustment) || 0) !== 0 && (
                                        <span className="ml-1 text-[var(--accent)]">
                                          {(Number(v.price_adjustment) || 0) > 0 ? "+" : ""}
                                          {formatMoney(Number(v.price_adjustment) || 0)}
                                        </span>
                                      )}
                                    </span>
                                  ))}
                                  {pVars.length > 3 && (
                                    <span className="rounded-md bg-[var(--surface-muted)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--foreground-muted)]">
                                      +{pVars.length - 3}
                                    </span>
                                  )}
                                </>
                              ) : (
                                <span className="text-[11px] font-medium text-[var(--foreground-muted)]">
                                  Freshly prepared
                                </span>
                              )}
                            </div>

                            <span className="shrink-0 rounded-full bg-[var(--accent-soft)] px-3 py-1 text-[10px] font-extrabold text-[var(--accent)] transition-colors group-hover:bg-[var(--accent)] group-hover:text-white">
                              {pVars.length > 0 ? "Customize" : "Details"}
                            </span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                /* Editorial Compact List View */
                <div className="menu-list-grid grid gap-3">
                  {section.items.map((product, productIndex) => {
                    const pid = String(product.id);
                    const imgUrl = primaryImages[pid];
                    const pVars = variantsByProduct[pid] || [];
                    return (
                      <button
                        key={pid}
                        type="button"
                        onClick={() => {
                          openProductDetail(product);
                        }}
                        className="menu-scroll-reveal group flex items-center gap-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 text-start shadow-sm transition-all hover:border-[var(--accent)]/60 hover:shadow-md"
                        data-menu-reveal
                        style={{ transitionDelay: `${Math.min(productIndex * 35, 280)}ms` }}
                      >
                        <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-2xl bg-[var(--accent-soft)]">
                          {imgUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={imgUrl}
                              alt={String(product.name)}
                              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-[var(--accent)]/45">
                              <Coffee className="h-7 w-7" />
                            </div>
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="truncate text-sm font-extrabold text-[var(--foreground)] group-hover:text-[var(--accent)]">
                              {String(product.name)}
                            </h3>
                            <span className="shrink-0 text-sm font-extrabold text-[var(--accent)]">
                              {getPriceLabel(product)}
                            </span>
                          </div>
                          {Boolean(product.description) && (
                            <p className="mt-0.5 line-clamp-1 text-xs text-[var(--foreground-muted)]">
                              {String(product.description)}
                            </p>
                          )}
                          {pVars.length > 0 && (
                            <div className="mt-1.5 flex flex-wrap gap-1">
                              {pVars.slice(0, 4).map((v) => (
                                <span
                                  key={String(v.id)}
                                  className="rounded-md bg-[var(--surface-muted)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--foreground-muted)]"
                                >
                                  {String(v.name)}
                                  {!/hot|cold|iced/i.test(String(v.name ?? "")) &&
                                    (Number(v.price_adjustment) || 0) !== 0 && (
                                    <span className="ml-1 text-[var(--accent)]">
                                      {(Number(v.price_adjustment) || 0) > 0 ? "+" : ""}
                                      {formatMoney(Number(v.price_adjustment) || 0)}
                                    </span>
                                  )}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          ))
        )}
      </main>

      {qrTableId && (
        <button
          type="button"
          onClick={() => setCartOpen(true)}
          aria-label={`Open cart, ${cartCount} ${cartCount === 1 ? "item" : "items"}`}
          className="menu-floating-cart fixed end-5 z-40 inline-flex h-14 items-center gap-2 rounded-full border border-white/20 bg-[var(--accent)] px-4 text-white shadow-[0_12px_35px_rgba(33,23,17,.35)] backdrop-blur transition hover:-translate-y-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-soft)]"
        >
          <ShoppingCart className="h-5 w-5" />
          <span className="text-xs font-black">Cart</span>
          <span className="inline-flex min-w-6 items-center justify-center rounded-full bg-white px-1.5 py-0.5 text-[10px] font-black text-[var(--accent)]">
            {cartCount}
          </span>
        </button>
      )}

      {/* Bidirectional page navigation */}
      <button
        type="button"
        onClick={() =>
          window.scrollTo({
            top: showTop ? 0 : document.documentElement.scrollHeight,
            behavior: "smooth",
          })
        }
        aria-label={showTop ? "Scroll to top" : "Scroll to bottom"}
        className="menu-scroll-top fixed end-5 z-30 flex items-center gap-2 rounded-full border border-white/20 bg-[var(--sidebar-bg)]/95 px-2 py-2 pe-3 text-[var(--sidebar-fg)] shadow-[0_12px_35px_rgba(33,23,17,.35)] backdrop-blur transition hover:-translate-y-1"
      >
        <span className="grid h-8 w-8 place-items-center rounded-full bg-[var(--accent)] text-white">
          <ArrowUp className={`h-4 w-4 transition-transform ${showTop ? "" : "rotate-180"}`} />
        </span>
        <span className="text-[10px] font-bold uppercase tracking-[0.16em]">{showTop ? "Top" : "Bottom"}</span>
      </button>

      {/* Modern Product Detail & Options Modal */}
      {activeProduct && (() => {
        const pid = String(activeProduct.id);
        const productCategoryName =
          categoryNameMap[String(activeProduct.category_id ?? "")] || "Menu item";
        const imgUrl = primaryImages[pid];
        const basePrice = Number(activeProduct.base_price) || 0;
        const pVars = variantsByProduct[pid] || [];
        const sizeVars = pVars.filter(
          (v) => !/hot|cold|iced/i.test(String(v.name ?? ""))
        );
        const temperatureVars = pVars.filter((v) =>
          /hot|cold|iced/i.test(String(v.name ?? ""))
        );
        const chosenVar = sizeVars.find((v) => String(v.id) === selectedVariantId);
        const varAdj = chosenVar ? Number(chosenVar.price_adjustment) || 0 : 0;
        const temperatureAdj = 0;

        const applicableGroups = addonGroups
          .filter((g) => !g.product_id || String(g.product_id) === pid)
          .map((g) => ({
            group: g,
            items: addons.filter((a) => String(a.group_id) === String(g.id)),
          }))
          .filter((entry) => entry.items.length > 0);

        const selectedAddonItems = addons.filter((a) =>
          selectedAddonIds.includes(String(a.id))
        );
        const addonPrice = selectedAddonItems
          .reduce((sum, a) => sum + (Number(a.price) || 0), 0);

        const missingRequiredAddon = applicableGroups.some(({ group, items }) => {
          const minimum = Math.max(
            Number(group.min_select) || 0,
            group.is_required ? 1 : 0
          );
          const selectedCount = items.filter((addon) =>
            selectedAddonIds.includes(String(addon.id))
          ).length;
          return selectedCount < minimum;
        });
        const totalPreview = Math.max(0, basePrice + varAdj + temperatureAdj + addonPrice);

        return createPortal(
          <div
            onClick={() => setActiveProduct(null)}
            className="menu-detail-backdrop fixed inset-0 z-50 flex items-center justify-center bg-[var(--sidebar-bg)]/85 p-4 backdrop-blur-md"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-labelledby="product-detail-title"
              lang="en"
              dir="ltr"
              className="menu-detail-panel relative grid max-h-[92vh] w-full max-w-[1180px] overflow-hidden rounded-[34px] border border-[var(--border)] bg-[var(--surface)] shadow-[0_35px_120px_rgba(20,12,8,.65)] md:grid-cols-[45%_55%]"
            >
              <button
                type="button"
                onClick={() => setActiveProduct(null)}
                aria-label="Close"
                className="absolute end-4 top-4 z-50 h-11 w-11 rounded-full border border-[var(--border)] bg-[var(--surface)]/95 p-2.5 text-[var(--foreground)] shadow-lg backdrop-blur-md transition hover:bg-[var(--surface-muted)]"
              >
                <X className="h-4 w-4" />
              </button>
                <div
                  className="menu-detail-visual relative order-2 min-h-[310px] overflow-hidden bg-[var(--sidebar-bg)] md:order-2 md:min-h-[720px]"
                >
                <div className="menu-detail-image h-full w-full">
                {imgUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={imgUrl}
                    alt={String(activeProduct.name)}
                      className="h-full w-full object-cover object-center"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-[var(--accent)]/40">
                    <Coffee className="h-16 w-16" />
                  </div>
                )}
                </div>
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[var(--sidebar-bg)]/85 via-[var(--sidebar-bg)]/10 to-[var(--sidebar-bg)]/35" />
                  <div className="pointer-events-none absolute -start-24 -bottom-24 h-72 w-72 rounded-full bg-[var(--accent)]/25 blur-3xl" />
                  <div className="absolute start-5 top-5 inline-flex items-center gap-2 rounded-full border border-[var(--accent-soft)]/25 bg-[var(--sidebar-bg)]/55 px-3.5 py-1.5 text-[10px] font-black uppercase tracking-[0.16em] text-[var(--sidebar-fg)] shadow-lg backdrop-blur-md">
                    <Sparkles className="h-3 w-3 text-[var(--accent-soft)]" />
                    Leggero Selection
                  </div>
                  <div className="absolute bottom-5 start-5 end-5 flex items-end justify-between gap-3 text-[var(--sidebar-fg)]">
                    <div className="rounded-full border border-[var(--accent-soft)]/20 bg-[var(--sidebar-bg)]/55 px-3.5 py-1.5 text-[11px] font-bold backdrop-blur-md">
                    {productCategoryName}
                  </div>
                  {Boolean(activeProduct.is_featured) && (
                    <div className="rounded-full bg-[var(--accent)] px-3 py-1.5 text-[10px] font-black text-[var(--sidebar-fg)]">
                      Featured
                    </div>
                  )}
                </div>
              </div>

              <div className="menu-detail-copy order-1 flex max-h-[92vh] flex-col overflow-hidden bg-[var(--surface)] md:order-1">
                <div className="min-h-0 flex-1 overflow-y-auto px-5 py-6 sm:px-7 sm:py-7 md:px-10 md:py-10">
                <div className="mb-6 flex items-center justify-between border-b border-[var(--border)] pb-4">
                  <div>
                    <div className="text-[10px] font-black uppercase tracking-[0.22em] text-[var(--accent)]">
                      {productCategoryName}
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-sm font-bold text-[var(--foreground)]">
                      <span className="h-px w-6 bg-[var(--accent)]" />
                      Made for your moment
                    </div>
                  </div>
                </div>
                <div className="space-y-7">
                <div>
                  <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--accent-soft)] px-3 py-1 text-[10px] font-black uppercase tracking-[0.16em] text-[var(--accent)]">
                    <Sparkles className="h-3 w-3" />
                    Crafted to order
                  </div>
                  <h2 id="product-detail-title" className="max-w-xl text-[2.35rem] font-black leading-[1.02] tracking-tight text-[var(--foreground)] sm:text-[2.85rem]">
                    {String(activeProduct.name)}
                  </h2>
                  {Boolean(activeProduct.description) && (
                    <p className="mt-5 line-clamp-5 text-sm leading-7 text-[var(--foreground-muted)]">
                      {String(activeProduct.description)}
                    </p>
                  )}
                </div>

                {/* Size variants */}
                {sizeVars.length > 0 && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between text-xs font-bold text-[var(--foreground)]">
                      <span>Choose your option</span>
                      <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[10px] font-bold text-[var(--accent)]">
                        Select one
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      {sizeVars.map((v) => {
                        const vid = String(v.id);
                        const active = selectedVariantId === vid;
                        const adjustment = Number(v.price_adjustment) || 0;
                        return (
                          <button
                            key={vid}
                            type="button"
                            onClick={() => setSelectedVariantId(vid)}
                            className={`flex items-center justify-between rounded-2xl border px-3.5 py-3 text-xs font-bold transition-all ${
                              active
                                ? "border-[var(--accent)] bg-[var(--accent)] text-white shadow-md"
                                : "border-[var(--border)] bg-[var(--surface-muted)] text-[var(--foreground-muted)] hover:border-[var(--accent)]/60"
                            }`}
                          >
                            <span className="flex items-center gap-1.5">
                              {active && <Check className="h-3.5 w-3.5" />}
                              {String(v.name)}
                            </span>
                            {adjustment !== 0 && (
                              <span className={active ? "text-white/90" : "text-[var(--accent)]"}>
                                {adjustment > 0 ? "+" : ""}
                                {formatMoney(adjustment)}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Temperature variants */}
                {temperatureVars.length > 0 && (
                  <div className="rounded-[22px] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[0_10px_28px_rgba(33,23,17,.06)]">
                    <div className="mb-3 flex items-center justify-between">
                      <div className="text-sm font-black text-[var(--foreground)]">Temperature</div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--accent)]">Included</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      {temperatureVars.map((v) => {
                        const vid = String(v.id);
                        const active = selectedTemperatureVariantId === vid;
                        return (
                          <button
                            key={vid}
                            type="button"
                            onClick={() => setSelectedTemperatureVariantId(vid)}
                            className={`flex min-h-14 items-center gap-2.5 rounded-xl border px-3 py-3 text-xs font-bold transition-all ${
                              active
                                ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] shadow-sm"
                                : "border-[var(--border)] bg-[var(--surface-muted)] text-[var(--foreground-muted)] hover:border-[var(--accent)]/60"
                            }`}
                          >
                            <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                              active ? "border-[var(--accent)] bg-[var(--accent)] text-white" : "border-[var(--border)] bg-[var(--surface)]"
                            }`}>
                              {active && <Check className="h-3 w-3" />}
                            </span>
                            <span className="truncate">
                              {String(v.name)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Add-on Groups */}
                {applicableGroups.map(({ group, items }) => {
                  const gid = String(group.id);
                  const maxSelect = Math.max(1, Number(group.max_select) || 1);
                  const minSelect = Math.max(
                    Number(group.min_select) || 0,
                    group.is_required ? 1 : 0
                  );
                  const gIds = items.map((a) => String(a.id));

                  return (
                    <div key={gid} className="space-y-3 rounded-[22px] border border-[var(--border)] bg-[var(--surface-muted)]/45 p-4">
                      <div className="flex items-center justify-between text-xs font-bold text-[var(--foreground)]">
                        <span>{String(group.name)}</span>
                        <span className="rounded-full bg-[var(--surface-muted)] px-2.5 py-0.5 text-[10px] font-semibold text-[var(--foreground-muted)]">
                          {minSelect > 0
                            ? `Required · ${minSelect}${maxSelect > minSelect ? `–${maxSelect}` : ""}`
                            : maxSelect === 1
                              ? "Select 1"
                              : `Up to ${maxSelect}`}
                        </span>
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {items.map((a) => {
                          const aid = String(a.id);
                          const checked = selectedAddonIds.includes(aid);
                          const price = Number(a.price) || 0;
                          return (
                            <button
                              key={aid}
                              type="button"
                              onClick={() => {
                                setSelectedAddonIds((prev) => {
                                  const groupSelection = prev.filter((id) => gIds.includes(id));
                                  if (checked) {
                                    if (groupSelection.length <= minSelect) return prev;
                                    return prev.filter((id) => id !== aid);
                                  }
                                  if (maxSelect === 1) {
                                    return [...prev.filter((id) => !gIds.includes(id)), aid];
                                  }
                                  if (groupSelection.length >= maxSelect) return prev;
                                  return [...prev, aid];
                                });
                              }}
                              className={`flex min-h-16 w-full items-center justify-between gap-2 rounded-2xl border px-3.5 py-3 text-xs transition-all ${
                                checked
                                  ? "border-[var(--accent)] bg-[var(--accent-soft)] font-bold text-[var(--accent)] shadow-sm"
                                  : "border-[var(--border)] bg-[var(--surface-muted)] text-[var(--foreground-muted)] hover:border-[var(--accent)]/60"
                              }`}
                            >
                              <span className="flex min-w-0 items-center gap-2.5">
                                <span
                                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                                    checked
                                      ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                                      : "border-[var(--border)] bg-[var(--surface)]"
                                  }`}
                                >
                                  {checked && <Check className="h-3 w-3" />}
                                </span>
                                <span className="truncate">{String(a.name)}</span>
                              </span>
                              <span className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-black ${
                                checked ? "bg-[var(--surface)] text-[var(--accent)]" : "bg-[var(--surface)]/80 text-[var(--foreground-muted)]"
                              }`}>
                                {price > 0 ? `+${formatMoney(price)}` : "Free"}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
              </div>

              <div className="flex shrink-0 flex-col gap-3 border-t border-[var(--border)] bg-[var(--sidebar-bg)] px-5 py-4 text-[var(--sidebar-fg)] shadow-[0_-14px_35px_rgba(33,24,18,.14)] sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-7 md:px-10">
                <div
                  aria-live="polite"
                  aria-atomic="true"
                  className="min-w-0 flex-1 rounded-2xl border border-white/10 bg-white/[0.06] px-3.5 py-2.5 sm:px-4 sm:py-3"
                >
                  <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--sidebar-muted)]">
                    Your total
                  </div>
                  <div className="mt-0.5 truncate text-xl font-black leading-tight tracking-tight tabular-nums text-[var(--accent)] sm:text-2xl">
                    <span className="text-[var(--accent-soft)]">{formatMoney(totalPreview)}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const selectedTemperature = temperatureVars.find(
                      (variant) => String(variant.id) === selectedTemperatureVariantId
                    );
                    const optionNames = [
                      chosenVar?.name,
                      selectedTemperature?.name,
                      ...selectedAddonItems.map((addon) => addon.name),
                    ]
                      .filter((name) => name !== null && name !== undefined)
                      .map(String);
                    const itemId = [
                      pid,
                      selectedVariantId || "base",
                      selectedTemperatureVariantId || "none",
                      [...selectedAddonIds].sort().join(","),
                    ].join(":");

                    setCartItems((current) => {
                      const existing = current.find((item) => item.id === itemId);
                      if (existing) {
                        return current.map((item) =>
                          item.id === itemId
                            ? { ...item, quantity: item.quantity + 1 }
                            : item
                        );
                      }
                      return [
                        ...current,
                        {
                          id: itemId,
                          productId: pid,
                          variantId: selectedVariantId || null,
                          temperatureVariantId: selectedTemperatureVariantId || null,
                          addonIds: [...selectedAddonIds],
                          name: String(activeProduct.name ?? "Menu item"),
                          categoryName: productCategoryName,
                          imageUrl: primaryImages[pid],
                          options: optionNames,
                          unitPrice: totalPreview,
                          quantity: 1,
                        },
                      ];
                    });
                    setOrderConfirmation("");
                    setOrderError("");
                    setActiveProduct(null);
                    setCartOpen(true);
                  }}
                  disabled={!canOrderFromTable || missingRequiredAddon}
                  title={
                    !qrTableId
                      ? "Scan a table QR code to order"
                      : !canOrderFromTable
                        ? "Ask staff to open this table session"
                        : missingRequiredAddon
                          ? "Choose all required options"
                          : undefined
                  }
                  className="inline-flex min-h-13 w-full shrink-0 items-center justify-center gap-2 rounded-2xl bg-[var(--accent)] px-7 text-xs font-black text-white shadow-[0_10px_25px_rgba(33,24,18,.35)] transition-all hover:-translate-y-0.5 hover:bg-[var(--accent-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-soft)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--sidebar-bg)] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
                >
                  <ShoppingCart className="h-4 w-4" />
                  {!qrTableId
                    ? "Scan table QR to order"
                    : tableSessionLoading
                      ? "Checking table"
                      : canOrderFromTable
                        ? "Add to cart"
                        : "Ordering closed"}
                </button>
              </div>
              </div>
            </div>
          </div>,
          document.body
        );
      })()}

      {cartOpen && createPortal(
        <div
          className="menu-cart-backdrop fixed inset-0 z-[60] flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
          onClick={() => setCartOpen(false)}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="menu-cart-title"
            onClick={(event) => event.stopPropagation()}
            className="menu-cart-panel flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--surface)] shadow-[0_35px_120px_rgba(20,12,8,.62)]"
          >
            <header className="flex items-center justify-between border-b border-[var(--border)] px-5 py-4 sm:px-6">
              <div>
                <h2 id="menu-cart-title" className="text-xl font-black text-[var(--foreground)]">
                  {tableOrderSession
                    ? `Table ${tableOrderSession.table_number} · Cart`
                    : "Your cart"}
                </h2>
                <p className="mt-0.5 text-xs font-medium text-[var(--foreground-muted)]">
                  {cartCount} {cartCount === 1 ? "item" : "items"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                aria-label="Close cart"
                className="h-11 w-11 rounded-full border border-[var(--border)] bg-[var(--surface)] p-2 text-[var(--foreground)] transition-colors hover:bg-[var(--surface-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
              >
                <X className="h-4 w-4" />
              </button>
            </header>

            {orderConfirmation ? (
              <div className="flex flex-1 flex-col items-center justify-center px-6 py-12 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
                  <Check className="h-7 w-7" />
                </div>
                <h3 className="mt-4 text-lg font-extrabold text-[var(--foreground)]">
                  Order sent
                </h3>
                <p className="mt-1 text-sm leading-6 text-[var(--foreground-muted)]">
                  Order <strong>{orderConfirmation}</strong> was sent to the cashier and kitchen.
                </p>
              </div>
            ) : cartItems.length > 0 ? (
              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 sm:p-5">
                {cartItems.map((item) => (
                  <article
                    key={item.id}
                    className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex min-w-0 flex-1 items-start gap-3">
                        <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--accent-soft)] text-[var(--accent)] shadow-sm">
                          {item.imageUrl || primaryImages[item.productId] ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={item.imageUrl || primaryImages[item.productId] || ""}
                              alt={item.name}
                              loading="lazy"
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <Coffee className="h-6 w-6" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--accent)]">
                            {item.categoryName}
                          </div>
                          <h3 className="mt-1 line-clamp-2 text-base font-extrabold leading-snug text-[var(--foreground)]">
                            {item.name}
                          </h3>
                          {item.options.length > 0 && (
                            <p className="mt-1 text-xs leading-5 text-[var(--foreground-muted)]">
                              {item.options.join(" · ")}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="text-sm font-black tabular-nums text-[var(--accent)]">
                          {formatMoney(item.unitPrice * item.quantity)}
                        </div>
                        {item.quantity > 1 && (
                          <div className="mt-0.5 text-[10px] text-[var(--foreground-muted)]">
                            {formatMoney(item.unitPrice)} each
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="mt-3 flex items-center justify-between border-t border-[var(--border)] pt-3">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--foreground-muted)]">
                        Quantity
                      </span>
                      <div className="inline-flex items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-1">
                        <button
                          type="button"
                          onClick={() => changeCartQuantity(item.id, -1)}
                          aria-label={`Decrease quantity of ${item.name}`}
                          className="h-11 w-11 rounded-lg p-1.5 text-[var(--foreground)] transition-colors hover:bg-[var(--surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="min-w-4 text-center text-xs font-black tabular-nums text-[var(--foreground)]">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => changeCartQuantity(item.id, 1)}
                          aria-label={`Increase quantity of ${item.name}`}
                          className="h-11 w-11 rounded-lg p-1.5 text-[var(--foreground)] transition-colors hover:bg-[var(--surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center px-6 py-12 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
                  <ShoppingCart className="h-6 w-6" />
                </div>
                <h3 className="mt-4 text-base font-extrabold text-[var(--foreground)]">
                  Your cart is empty
                </h3>
                <p className="mt-1 text-sm text-[var(--foreground-muted)]">
                  Choose something from the menu to get started.
                </p>
              </div>
            )}

            <footer className="menu-cart-safe-footer border-t border-[var(--border)] bg-[var(--surface)] px-5 py-4 sm:px-6">
              {orderError && (
                <p role="alert" className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                  {orderError}
                </p>
              )}
              {cartItems.length > 0 && !orderConfirmation ? (
                <>
                  <div className="mb-3 flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-[var(--foreground-muted)]">
                      Cart total
                    </span>
                    <span className="text-xl font-black tabular-nums text-[var(--accent)]">
                      {formatMoney(cartTotal)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void submitTableOrder()}
                    disabled={orderSubmitting || !canOrderFromTable}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-3 text-xs font-black text-white shadow-sm transition-colors hover:bg-[var(--accent-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <ShoppingCart className="h-4 w-4" />
                    {orderSubmitting ? "Sending order…" : "Send order to cashier & kitchen"}
                  </button>
                  {!canOrderFromTable && !tableSessionLoading && (
                    <p className="mt-2 text-center text-xs font-medium text-rose-700">
                      This table session is closed or expired. Please ask staff for help.
                    </p>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setCartOpen(false)}
                  className="w-full rounded-xl bg-[var(--accent)] px-5 py-3 text-xs font-black text-white shadow-sm transition-colors hover:bg-[var(--accent-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2"
                >
                  {orderConfirmation ? "Done" : "Continue browsing"}
                </button>
              )}
            </footer>
          </section>
        </div>,
        document.body
      )}

      {/* Cafe signature footer */}
      <footer dir={dir} className="relative mt-14 w-full overflow-hidden bg-[var(--sidebar-bg)] text-[var(--sidebar-fg)]">
        <div className="pointer-events-none absolute -end-24 -top-28 h-72 w-72 rounded-full border border-[var(--accent)]/20" />
        <div className="pointer-events-none absolute -end-12 -top-16 h-48 w-48 rounded-full border border-[var(--accent)]/15" />
        <div className="menu-shell relative mx-auto px-5 py-10 sm:px-6 md:px-8 md:py-12">
          <div className="grid gap-8 md:grid-cols-[1fr_auto] md:items-center">
            <div className="flex items-center gap-5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={LOGO_URL}
                alt={profile.name || "Leggero Cafe"}
                className="h-16 w-16 rounded-full border-2 border-[#d9ad73]/35 object-cover sm:h-20 sm:w-20"
              />
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-[var(--accent-soft)]">Leggero Cafe</p>
                <h2 className="mt-1 text-xl font-semibold sm:text-2xl">{profile.name || "Leggero Cafe"}</h2>
                <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-[var(--sidebar-muted)]">
                  <span><strong className="font-semibold text-[var(--sidebar-fg)]">Sat–Thu</strong> · 11 AM – 2 AM</span>
                  <span><strong className="font-semibold text-[var(--sidebar-fg)]">Friday</strong> · 2 PM – 2 AM</span>
                </div>
              </div>
            </div>

            <div className="border-t border-white/10 pt-6 md:min-w-[19rem] md:border-s md:border-t-0 md:ps-8 md:pt-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-[var(--accent-soft)]">A note for us</p>
              <button
                type="button"
                onClick={() => setFeedbackOpen(true)}
                className="group mt-3 flex w-full items-center justify-between rounded-2xl border border-[var(--accent)]/35 bg-white/[0.04] px-4 py-3.5 text-start transition hover:border-[var(--accent)]/75 hover:bg-white/[0.08]"
              >
                <span className="flex items-center gap-3">
                  <span className="grid h-9 w-9 place-items-center rounded-full bg-[var(--accent)] text-white">
                    <Star className="h-4 w-4 fill-current" />
                  </span>
                  <span>
                    <span className="block text-sm font-bold">{t("menu.rating.title", "Rate your visit")}</span>
                    <span className="mt-0.5 block text-[11px] text-[var(--sidebar-muted)]">{t("menu.rating.cta", "Share feedback")}</span>
                  </span>
                </span>
                <span className="text-lg text-[var(--accent-soft)] transition group-hover:translate-x-1">→</span>
              </button>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <a
                  href="https://www.instagram.com/leggero.duhok/"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Leggero Cafe on Instagram"
                  className="group flex items-center gap-2.5 rounded-2xl border border-white/10 bg-white/[0.04] px-3.5 py-3 text-xs font-bold text-[var(--sidebar-fg)] transition hover:border-[var(--accent)]/60 hover:bg-white/[0.08]"
                >
                  <span className="grid h-8 w-8 place-items-center rounded-full bg-gradient-to-br from-[#f9ce34] via-[#ee2a7b] to-[#6228d7] text-white">
                    <Camera className="h-4 w-4" />
                  </span>
                  <span className="truncate">Instagram</span>
                </a>
                <a
                  href="https://wa.me/9647511684420"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Contact Leggero Cafe on WhatsApp"
                  className="group flex items-center gap-2.5 rounded-2xl border border-white/10 bg-white/[0.04] px-3.5 py-3 text-xs font-bold text-[var(--sidebar-fg)] transition hover:border-emerald-400/60 hover:bg-emerald-400/[0.08]"
                >
                  <span className="grid h-8 w-8 place-items-center rounded-full bg-[#25D366] text-white">
                    <MessageCircle className="h-4 w-4" />
                  </span>
                  <span className="truncate">WhatsApp</span>
                </a>
              </div>
            </div>
          </div>

          <div className="mt-8 flex flex-col gap-2 border-t border-white/10 pt-5 text-[11px] text-[var(--sidebar-muted)] sm:flex-row sm:items-center sm:justify-between">
            <span>{t("menu.footer.iqd", "All prices are in Iraqi Dinar (IQD)")}</span>
            <span>
              {t("menu.footer.designedBy", "Designed & Developed by")}{" "}
              <a href={DEV_LINK} target="_blank" rel="noopener noreferrer" className="font-semibold text-[var(--accent-soft)] hover:text-white">Ali Shamal</a>
            </span>
          </div>
        </div>
      </footer>
      <MenuFeedbackModal open={feedbackOpen} onClose={() => setFeedbackOpen(false)} />
    </div>
  );
}
