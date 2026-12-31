"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  FolderTree,
  Coffee,
  Layers,
  ListPlus,
  PlusCircle,
  BookOpen,
  Image as ImageIcon,
  Tag,
  Plus,
  Pencil,
  Trash2,
  X,
  RefreshCw,
  Search,
  CheckCircle2,
  AlertCircle,
  Upload,
  Star,
  Database,
  LayoutGrid,
} from "lucide-react";
import { api } from "@/lib/api";
import { formatMoney } from "@/lib/currency";
import { compressImageToAvifDataUrl } from "@/lib/image";
import { getModuleById } from "@/lib/tables";
import { translateModule, translateTableLabel, useLanguage } from "@/lib/i18n";
import { DataTableManager } from "@/components/DataTableManager";
import { lockPageScroll } from "@/lib/scrollLock";

type Row = Record<string, unknown>;

type TabId =
  | "categories"
  | "products"
  | "variants"
  | "addon_groups"
  | "addons"
  | "recipes"
  | "images"
  | "prices";

const TABS: Array<{ id: TabId; tableName: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: "categories", tableName: "categories", icon: FolderTree },
  { id: "products", tableName: "products", icon: Coffee },
  { id: "variants", tableName: "product_variants", icon: Layers },
  { id: "addon_groups", tableName: "product_addon_groups", icon: ListPlus },
  { id: "addons", tableName: "product_addons", icon: PlusCircle },
  { id: "recipes", tableName: "product_recipes", icon: BookOpen },
  { id: "images", tableName: "product_images", icon: ImageIcon },
  { id: "prices", tableName: "product_prices", icon: Tag },
];

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9\u0600-\u06ff]+/g, "-")
      .replace(/^-+|-+$/g, "") || "item"
  );
}

export function ProductsWorkspace() {
  const mod = getModuleById("products");
  const { lang, t } = useLanguage();
  const [mode, setMode] = useState<"workspace" | "raw">("workspace");
  const [tab, setTab] = useState<TabId>("products");

  const [categories, setCategories] = useState<Row[]>([]);
  const [products, setProducts] = useState<Row[]>([]);
  const [variants, setVariants] = useState<Row[]>([]);
  const [addonGroups, setAddonGroups] = useState<Row[]>([]);
  const [addons, setAddons] = useState<Row[]>([]);
  const [recipes, setRecipes] = useState<Row[]>([]);
  const [images, setImages] = useState<Row[]>([]);
  const [prices, setPrices] = useState<Row[]>([]);
  const [ingredients, setIngredients] = useState<Row[]>([]);
  const [stockItems, setStockItems] = useState<Row[]>([]);
  const [units, setUnits] = useState<Row[]>([]);
  const [branches, setBranches] = useState<Row[]>([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [filterProductId, setFilterProductId] = useState("");
  const [filterCategoryId, setFilterCategoryId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Modal state
  const [modalTab, setModalTab] = useState<TabId | null>(null);
  const [editingRow, setEditingRow] = useState<Row | null>(null);
  const [form, setForm] = useState<Record<string, string | boolean>>({});

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [c, p, v, ag, ad, r, img, pr, ing, si, u, b] = await Promise.all([
        api.list("categories", { limit: 200 }).catch(() => ({ data: [] })),
        api.list("products", { limit: 300 }).catch(() => ({ data: [] })),
        api.list("product_variants", { limit: 500 }).catch(() => ({ data: [] })),
        api.list("product_addon_groups", { limit: 200 }).catch(() => ({ data: [] })),
        api.list("product_addons", { limit: 500 }).catch(() => ({ data: [] })),
        api.list("product_recipes", { limit: 500 }).catch(() => ({ data: [] })),
        api.list("product_images", { limit: 500 }).catch(() => ({ data: [] })),
        api.list("product_prices", { limit: 500 }).catch(() => ({ data: [] })),
        api.list("ingredients", { limit: 300 }).catch(() => ({ data: [] })),
        api.list("stock_items", { limit: 500 }).catch(() => ({ data: [] })),
        api.list("units", { limit: 100 }).catch(() => ({ data: [] })),
        api.list("branches", { limit: 100 }).catch(() => ({ data: [] })),
      ]);
      setCategories(c.data || []);
      setProducts(p.data || []);
      setVariants(v.data || []);
      setAddonGroups(ag.data || []);
      setAddons(ad.data || []);
      setRecipes(r.data || []);
      setImages(img.data || []);
      setPrices(pr.data || []);
      setIngredients(ing.data || []);
      setStockItems(si.data || []);
      setUnits(u.data || []);
      setBranches(b.data || []);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load catalog data");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t0 = window.setTimeout(() => void loadAll(), 0);
    return () => window.clearTimeout(t0);
  }, [loadAll]);

  useEffect(() => {
    if (!modalTab) return;
    return lockPageScroll();
  }, [modalTab]);

  // Lookup maps
  const categoryMap = useMemo(() => {
    const m: Record<string, string> = {};
    for (const c of categories) {
      const localized =
        lang === "ar" ? c.name_ar : lang === "ku" ? c.name_ku : c.name_en;
      m[String(c.id)] = String(localized || c.name || "");
    }
    return m;
  }, [categories, lang]);

  const productMap = useMemo(() => {
    const m: Record<string, string> = {};
    for (const p of products) m[String(p.id)] = String(p.name ?? "");
    return m;
  }, [products]);

  const variantMap = useMemo(() => {
    const m: Record<string, string> = {};
    for (const v of variants) m[String(v.id)] = String(v.name ?? "");
    return m;
  }, [variants]);

  const groupMap = useMemo(() => {
    const m: Record<string, string> = {};
    for (const g of addonGroups) m[String(g.id)] = String(g.name ?? "");
    return m;
  }, [addonGroups]);

  const ingredientMap = useMemo(() => {
    const m: Record<string, string> = {};
    for (const i of ingredients) m[String(i.id)] = String(i.name ?? "");
    return m;
  }, [ingredients]);

  const stockItemMap = useMemo(() => {
    const m: Record<string, string> = {};
    for (const item of stockItems) {
      m[String(item.id)] = String(item.name ?? item.sku ?? "");
    }
    return m;
  }, [stockItems]);

  const unitMap = useMemo(() => {
    const m: Record<string, string> = {};
    for (const u of units) m[String(u.id)] = String(u.abbreviation ?? u.name ?? "");
    return m;
  }, [units]);

  const branchMap = useMemo(() => {
    const m: Record<string, string> = {};
    for (const b of branches) m[String(b.id)] = String(b.name ?? "");
    return m;
  }, [branches]);

  const primaryImageByProduct = useMemo(() => {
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

  function openCreate(target: TabId) {
    setEditingRow(null);
    setModalTab(target);
    if (target === "categories") {
      setForm({
        name: "",
        name_en: "",
        name_ar: "",
        name_ku: "",
        slug: "",
        description: "",
        sort_order: "0",
        is_active: true,
      });
    } else if (target === "products") {
      setForm({
        name: "",
        slug: "",
        category_id: categories[0] ? String(categories[0].id) : "",
        sku: "",
        base_price: "0",
        cost_price: "0",
        image_url: "",
        product_type: "prepared",
        description: "",
        is_available: true,
        is_featured: false,
      });
    } else if (target === "variants") {
      setForm({
        product_id: products[0] ? String(products[0].id) : "",
        name: "",
        sku: "",
        price_adjustment: "0",
        cost_price: "0",
        is_default: false,
        is_active: true,
      });
    } else if (target === "addon_groups") {
      setForm({
        name: "",
        product_id: "",
        min_select: "0",
        max_select: "1",
        is_required: false,
      });
    } else if (target === "addons") {
      setForm({
        group_id: addonGroups[0] ? String(addonGroups[0].id) : "",
        name: "",
        price: "0",
        ingredient_id: "",
        is_available: true,
      });
    } else if (target === "recipes") {
      setForm({
        product_id: products[0] ? String(products[0].id) : "",
        variant_id: "",
        ingredient_id: ingredients[0] ? String(ingredients[0].id) : "",
        stock_item_id: "",
        unit_id: units[0] ? String(units[0].id) : "",
        quantity: "1",
      });
    } else if (target === "images") {
      setForm({
        product_id: products[0] ? String(products[0].id) : "",
        image_url: "",
        alt_text: "",
        is_primary: true,
        sort_order: "0",
      });
    } else if (target === "prices") {
      setForm({
        product_id: products[0] ? String(products[0].id) : "",
        variant_id: "",
        branch_id: branches[0] ? String(branches[0].id) : "",
        price_type: "regular",
        price: "0",
        currency_code: "IQD",
        is_active: true,
      });
    }
  }

  function openEdit(target: TabId, row: Row) {
    setEditingRow(row);
    setModalTab(target);
    const next: Record<string, string | boolean> = {};
    for (const [k, v] of Object.entries(row)) {
      if (typeof v === "boolean") next[k] = v;
      else if (v !== null && v !== undefined) next[k] = String(v);
      else next[k] = "";
    }
    if (target === "products" && !next.image_url) {
      next.image_url = primaryImageByProduct[String(row.id)] || "";
    }
    setForm(next);
  }

  async function handleFileUpload(file: File | undefined) {
    if (!file) return;
    try {
      const dataUrl = await compressImageToAvifDataUrl(file);
      setForm((prev) => ({ ...prev, image_url: dataUrl }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to process image");
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!modalTab) return;
    setSaving(true);
    setError(null);

    try {
      const tableMap: Record<TabId, string> = {
        categories: "categories",
        products: "products",
        variants: "product_variants",
        addon_groups: "product_addon_groups",
        addons: "product_addons",
        recipes: "product_recipes",
        images: "product_images",
        prices: "product_prices",
      };
      const tableName = tableMap[modalTab];
      const payload: Record<string, unknown> = {};

      if (modalTab === "categories") {
        const englishName = String(form.name_en || form.name || "").trim();
        payload.name = englishName;
        payload.name_en = englishName;
        payload.name_ar = String(form.name_ar || "").trim() || null;
        payload.name_ku = String(form.name_ku || "").trim() || null;
        payload.slug = String(form.slug || "").trim() || slugify(String(form.name || ""));
        payload.description = String(form.description || "").trim() || null;
        payload.sort_order = Number(form.sort_order) || 0;
        payload.is_active = Boolean(form.is_active);
      } else if (modalTab === "products") {
        payload.name = String(form.name || "").trim();
        payload.slug = String(form.slug || "").trim() || slugify(String(form.name || ""));
        payload.category_id = form.category_id ? String(form.category_id) : null;
        payload.sku = String(form.sku || "").trim() || null;
        payload.base_price = Number(form.base_price) || 0;
        payload.cost_price = Number(form.cost_price) || 0;
        payload.product_type = String(form.product_type || "prepared");
        payload.description = String(form.description || "").trim() || null;
        payload.is_available = Boolean(form.is_available);
        payload.is_featured = Boolean(form.is_featured);
        const imageUrl = String(form.image_url || "").trim();

        let savedId = editingRow ? String(editingRow.id) : "";
        if (editingRow) {
          try {
            await api.update("products", "id", editingRow, { ...payload, image_url: imageUrl || null });
          } catch {
            await api.update("products", "id", editingRow, payload);
          }
        } else {
          try {
            const res = await api.create("products", { ...payload, image_url: imageUrl || null });
            savedId = String(res.data?.id ?? "");
          } catch {
            const res = await api.create("products", payload);
            savedId = String(res.data?.id ?? "");
          }
        }

        // Always keep primary image synced in product_images as well
        if (imageUrl && savedId) {
          const existingPrimary = images.find(
            (img) => String(img.product_id) === savedId && img.is_primary === true
          );
          if (existingPrimary) {
            await api.update("product_images", "id", existingPrimary, {
              image_url: imageUrl,
              alt_text: String(payload.name),
            }).catch(() => null);
          } else {
            await api.create("product_images", {
              product_id: savedId,
              image_url: imageUrl,
              alt_text: String(payload.name),
              is_primary: true,
              sort_order: 0,
            }).catch(() => null);
          }
        }

        setModalTab(null);
        showToast(editingRow ? "Product updated" : "Product created");
        await loadAll();
        return;
      } else if (modalTab === "variants") {
        payload.product_id = String(form.product_id);
        payload.name = String(form.name || "").trim();
        payload.sku = String(form.sku || "").trim() || null;
        payload.price_adjustment = Number(form.price_adjustment) || 0;
        payload.cost_price = Number(form.cost_price) || 0;
        payload.is_default = Boolean(form.is_default);
        payload.is_active = Boolean(form.is_active);
      } else if (modalTab === "addon_groups") {
        payload.name = String(form.name || "").trim();
        payload.product_id = form.product_id ? String(form.product_id) : null;
        payload.min_select = Number(form.min_select) || 0;
        payload.max_select = Math.max(1, Number(form.max_select) || 1);
        payload.is_required = Boolean(form.is_required);
      } else if (modalTab === "addons") {
        payload.group_id = String(form.group_id);
        payload.name = String(form.name || "").trim();
        payload.price = Number(form.price) || 0;
        payload.ingredient_id = form.ingredient_id ? String(form.ingredient_id) : null;
        payload.is_available = Boolean(form.is_available);
      } else if (modalTab === "recipes") {
        payload.product_id = String(form.product_id);
        payload.variant_id = form.variant_id ? String(form.variant_id) : null;
        payload.stock_item_id = form.stock_item_id ? String(form.stock_item_id) : null;
        payload.ingredient_id = form.stock_item_id
          ? null
          : form.ingredient_id
          ? String(form.ingredient_id)
          : null;
        if (!payload.ingredient_id && !payload.stock_item_id) {
          throw new Error("Select an ingredient or a stock item for this recipe row");
        }
        payload.unit_id = form.unit_id ? String(form.unit_id) : null;
        payload.quantity = Number(form.quantity) || 1;
      } else if (modalTab === "images") {
        payload.product_id = String(form.product_id);
        payload.image_url = String(form.image_url || "").trim();
        payload.alt_text = String(form.alt_text || "").trim() || null;
        payload.is_primary = Boolean(form.is_primary);
        payload.sort_order = Number(form.sort_order) || 0;
      } else if (modalTab === "prices") {
        payload.product_id = String(form.product_id);
        payload.variant_id = form.variant_id ? String(form.variant_id) : null;
        payload.branch_id = form.branch_id ? String(form.branch_id) : null;
        payload.price_type = String(form.price_type || "regular");
        payload.price = Number(form.price) || 0;
        payload.currency_code = String(form.currency_code || "IQD");
        payload.is_active = Boolean(form.is_active);
      }

      if (editingRow) {
        await api.update(tableName, "id", editingRow, payload);
        showToast("Changes saved");
      } else {
        await api.create(tableName, payload);
        showToast("Created successfully");
      }
      setModalTab(null);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save record");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(tableName: string, row: Row, label: string) {
    if (!window.confirm(`Delete "${label}"?`)) return;
    setSaving(true);
    try {
      await api.remove(tableName, "id", row);
      showToast(`Deleted ${label}`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete");
    } finally {
      setSaving(false);
    }
  }

  async function toggleBool(tableName: string, row: Row, key: string) {
    try {
      await api.update(tableName, "id", row, { [key]: !Boolean(row[key]) });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update status");
    }
  }

  const q = search.trim().toLowerCase();

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 shadow-lg">
          <CheckCircle2 className="h-4 w-4" />
          <span>{toast}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--foreground)]">
            {translateModule(lang, "products", "title", mod.title)}
          </h1>
          <p className="mt-1 text-sm text-[#6c5848]">
            {translateModule(lang, "products", "description", mod.description)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadAll()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-white px-3 py-2 text-xs font-semibold text-[#4a372a] hover:bg-[var(--accent-soft)]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            {t("common.refresh")}
          </button>

          <div className="inline-flex rounded-xl border border-[var(--border)] bg-white p-1 shadow-sm">
            <button
              type="button"
              onClick={() => setMode("workspace")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                mode === "workspace"
                  ? "bg-[var(--accent)] text-white"
                  : "text-[#4a372a] hover:bg-[var(--accent-soft)]"
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              {t("products.workspace")}
            </button>
            <button
              type="button"
              onClick={() => setMode("raw")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                mode === "raw"
                  ? "bg-[var(--accent)] text-white"
                  : "text-[#4a372a] hover:bg-[var(--accent-soft)]"
              }`}
            >
              <Database className="h-3.5 w-3.5" />
              {t("products.rawTables")} ({mod.tables.length})
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError(null)}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {mode === "raw" ? (
        <DataTableManager tables={mod.tables} />
      ) : (
        <>
          {/* Live KPI Cards */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
            {[
              { id: "categories" as TabId, tableName: "categories", val: categories.length },
              { id: "products" as TabId, tableName: "products", val: products.length },
              { id: "variants" as TabId, tableName: "product_variants", val: variants.length },
              { id: "addon_groups" as TabId, tableName: "product_addon_groups", val: addonGroups.length },
              { id: "addons" as TabId, tableName: "product_addons", val: addons.length },
              { id: "recipes" as TabId, tableName: "product_recipes", val: recipes.length },
              { id: "images" as TabId, tableName: "product_images", val: images.length },
              { id: "prices" as TabId, tableName: "product_prices", val: prices.length },
            ].map((k) => (
              <button
                key={k.id}
                type="button"
                onClick={() => setTab(k.id)}
                className={`rounded-2xl border p-3 text-start transition-all ${
                  tab === k.id
                    ? "border-[var(--accent)] bg-[var(--accent-soft)] shadow-sm"
                    : "border-[var(--border)] bg-white hover:border-[var(--accent)]/40"
                }`}
              >
                <div className="text-[11px] font-semibold text-[#7c6a5c]">
                  {translateTableLabel(lang, k.tableName, k.tableName)}
                </div>
                <div className="mt-0.5 text-xl font-bold text-[#1a120d]">{k.val}</div>
              </button>
            ))}
          </div>

          {/* 8 Section Tabs */}
          <div className="flex flex-wrap gap-1.5 rounded-2xl border border-[var(--border)] bg-white p-1.5 shadow-sm">
            {TABS.map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setTab(t.id);
                    setSearch("");
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-colors ${
                    active
                      ? "bg-[var(--accent)] text-white shadow-sm"
                      : "text-[#4a372a] hover:bg-[var(--accent-soft)]"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{translateTableLabel(lang, t.tableName, t.tableName)}</span>
                </button>
              );
            })}
          </div>

          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute start-2.5 top-2.5 h-3.5 w-3.5 text-[#9a897a]" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t("products.search")}
                  className="w-52 rounded-xl border border-[var(--border)] bg-[var(--background)] py-1.5 ps-8 pe-3 text-xs outline-none focus:border-[var(--accent)]"
                />
              </div>

              {tab === "products" && (
                <select
                  value={filterCategoryId}
                  onChange={(e) => setFilterCategoryId(e.target.value)}
                  className="rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 text-xs font-medium outline-none"
                >
                  <option value="">{t("products.allCategories")}</option>
                  {categories.map((c) => (
                    <option key={String(c.id)} value={String(c.id)}>
                      {String(c.name)}
                    </option>
                  ))}
                </select>
              )}

              {(tab === "variants" || tab === "recipes" || tab === "images" || tab === "prices") && (
                <select
                  value={filterProductId}
                  onChange={(e) => setFilterProductId(e.target.value)}
                  className="rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 text-xs font-medium outline-none"
                >
                  <option value="">{t("products.allProducts")}</option>
                  {products.map((p) => (
                    <option key={String(p.id)} value={String(p.id)}>
                      {String(p.name)}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <button
              type="button"
              onClick={() => openCreate(tab)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-[var(--accent-hover)]"
            >
              <Plus className="h-4 w-4" />
              {t("common.addNew")}
            </button>
          </div>

          {/* ================= TAB 1: CATEGORIES ================= */}
          {tab === "categories" && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {categories
                .filter((c) => {
                  if (!q) return true;
                  const searchable = [c.name, c.name_en, c.name_ar, c.name_ku, c.slug]
                    .map((value) => String(value ?? "").toLowerCase())
                    .join(" ");
                  return searchable.includes(q);
                })
                .map((c) => {
                  const id = String(c.id);
                  const count = products.filter((p) => String(p.category_id) === id).length;
                  return (
                    <div
                      key={id}
                      className="flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-white p-4 shadow-sm"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-base font-bold text-[#1a120d]">{categoryMap[String(c.id)] || String(c.name)}</div>
                          <div className="mt-2 grid gap-1 text-[10px] text-[#7c6a5c]">
                            <span className="truncate"><b className="text-[#4a372a]">EN</b> · {String(c.name_en ?? "—")}</span>
                            <span className="truncate" dir="rtl"><b className="text-[#4a372a]">AR</b> · {String(c.name_ar ?? "—")}</span>
                            <span className="truncate" dir="rtl"><b className="text-[#4a372a]">KU</b> · {String(c.name_ku ?? "—")}</span>
                          </div>
                          <div className="font-mono text-[11px] text-[#7c6a5c]">{String(c.slug ?? "")}</div>
                          {Boolean(c.description) && (
                            <p className="mt-1 text-xs text-[#6c5848]">{String(c.description)}</p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => void toggleBool("categories", c, "is_active")}
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                            c.is_active !== false
                              ? "bg-emerald-100 text-emerald-700"
                              : "bg-slate-100 text-slate-500"
                          }`}
                        >
                          {c.is_active !== false ? "Active" : "Hidden"}
                        </button>
                      </div>
                      <div className="mt-4 flex items-center justify-between border-t border-[#f0e9df] pt-2.5 text-xs">
                        <span className="font-semibold text-[var(--accent)]">
                          {count} products · Order #{String(c.sort_order ?? 0)}
                        </span>
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit("categories", c)}
                            className="rounded-lg border border-[var(--border)] p-1.5 hover:bg-[var(--accent-soft)]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete("categories", c, String(c.name))}
                            className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
            </div>
          )}

          {/* ================= TAB 2: PRODUCTS ================= */}
          {tab === "products" && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {products
                .filter((p) => {
                  if (filterCategoryId && String(p.category_id) !== filterCategoryId) return false;
                  if (
                    q &&
                    !String(p.name ?? "").toLowerCase().includes(q) &&
                    !String(p.sku ?? "").toLowerCase().includes(q)
                  )
                    return false;
                  return true;
                })
                .map((p) => {
                  const id = String(p.id);
                  const imgUrl = primaryImageByProduct[id];
                  const basePrice = Number(p.base_price) || 0;
                  const costPrice = Number(p.cost_price) || 0;
                  return (
                    <article
                      key={id}
                      className="flex flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-white shadow-sm transition-shadow hover:shadow-md"
                    >
                      <div className="relative h-36 w-full bg-[var(--accent-soft)]">
                        {imgUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={imgUrl}
                            alt={String(p.name)}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-[var(--accent)]/50">
                            <Coffee className="h-10 w-10" />
                          </div>
                        )}
                        <span className="absolute start-2 top-2 rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-bold text-[#4a372a] shadow-sm">
                          {categoryMap[String(p.category_id)] || "Uncategorized"}
                        </span>
                        {p.is_featured === true && (
                          <span className="absolute end-2 top-2 rounded-full bg-amber-400 p-1 text-white shadow">
                            <Star className="h-3 w-3 fill-current" />
                          </span>
                        )}
                      </div>

                      <div className="flex flex-1 flex-col justify-between p-3.5">
                        <div>
                          <div className="line-clamp-1 text-sm font-bold text-[#1a120d]">
                            {String(p.name)}
                          </div>
                          <div className="mt-1 flex items-center justify-between">
                            <span className="text-sm font-bold text-[var(--accent)]">
                              {formatMoney(basePrice)}
                            </span>
                            {costPrice > 0 && (
                              <span className="text-[11px] text-[#7c6a5c]">
                                Cost: {formatMoney(costPrice)}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="mt-3 flex items-center justify-between border-t border-[#f0e9df] pt-2.5">
                          <button
                            type="button"
                            onClick={() => void toggleBool("products", p, "is_available")}
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                              p.is_available !== false
                                ? "bg-emerald-100 text-emerald-700"
                                : "bg-rose-100 text-rose-700"
                            }`}
                          >
                            {p.is_available !== false ? "Available" : "Out of Stock"}
                          </button>
                          <div className="flex gap-1">
                            <button
                              type="button"
                              onClick={() => openEdit("products", p)}
                              className="rounded-lg border border-[var(--border)] p-1.5 hover:bg-[var(--accent-soft)]"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDelete("products", p, String(p.name))}
                              className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
            </div>
          )}

          {/* ================= TAB 3: VARIANTS ================= */}
          {tab === "variants" && (
            <div className="overflow-x-auto rounded-2xl border border-[var(--border)] bg-white shadow-sm">
              <table className="w-full text-start text-xs">
                <thead className="bg-[var(--surface-muted)]/70 text-[11px] uppercase text-[#6c5848]">
                  <tr>
                    <th className="px-4 py-3 text-start">Product</th>
                    <th className="px-4 py-3 text-start">Variant / Size</th>
                    <th className="px-4 py-3 text-start">Price Adj (IQD)</th>
                    <th className="px-4 py-3 text-start">Cost (IQD)</th>
                    <th className="px-4 py-3 text-start">Default</th>
                    <th className="px-4 py-3 text-start">Status</th>
                    <th className="px-4 py-3 text-end">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f0e9df]">
                  {variants
                    .filter((v) => {
                      if (filterProductId && String(v.product_id) !== filterProductId) return false;
                      if (
                        q &&
                        !String(v.name ?? "").toLowerCase().includes(q) &&
                        !(productMap[String(v.product_id)] || "").toLowerCase().includes(q)
                      )
                        return false;
                      return true;
                    })
                    .map((v) => (
                      <tr key={String(v.id)} className="hover:bg-[#faf7f2]">
                        <td className="px-4 py-3 font-semibold">{productMap[String(v.product_id)] || "—"}</td>
                        <td className="px-4 py-3">{String(v.name)}</td>
                        <td className="px-4 py-3 font-bold text-[var(--accent)]">
                          +{formatMoney(v.price_adjustment)}
                        </td>
                        <td className="px-4 py-3">{formatMoney(v.cost_price)}</td>
                        <td className="px-4 py-3">{v.is_default ? "Yes" : "No"}</td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              v.is_active !== false
                                ? "bg-emerald-100 text-emerald-700"
                                : "bg-slate-100 text-slate-500"
                            }`}
                          >
                            {v.is_active !== false ? "Active" : "Inactive"}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-end">
                          <button
                            type="button"
                            onClick={() => openEdit("variants", v)}
                            className="me-1 rounded-lg border border-[var(--border)] p-1.5 hover:bg-[var(--accent-soft)]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete("product_variants", v, String(v.name))}
                            className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}

          {/* ================= TAB 4: ADDON GROUPS ================= */}
          {tab === "addon_groups" && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {addonGroups
                .filter((g) => !q || String(g.name ?? "").toLowerCase().includes(q))
                .map((g) => {
                  const id = String(g.id);
                  const count = addons.filter((a) => String(a.group_id) === id).length;
                  return (
                    <div
                      key={id}
                      className="rounded-2xl border border-[var(--border)] bg-white p-4 shadow-sm"
                    >
                      <div className="flex items-start justify-between">
                        <div>
                          <div className="text-base font-bold text-[#1a120d]">{String(g.name)}</div>
                          <div className="text-xs text-[#7c6a5c]">
                            {g.product_id ? productMap[String(g.product_id)] : "All Products (Global)"}
                          </div>
                        </div>
                        {g.is_required === true && (
                          <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                            Required
                          </span>
                        )}
                      </div>
                      <div className="mt-3 flex items-center justify-between border-t border-[#f0e9df] pt-2.5 text-xs">
                        <span className="text-[#6c5848]">
                          Select {String(g.min_select ?? 0)}–{String(g.max_select ?? 1)} ·{" "}
                          <strong className="text-[var(--accent)]">{count} add-ons</strong>
                        </span>
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit("addon_groups", g)}
                            className="rounded-lg border border-[var(--border)] p-1.5 hover:bg-[var(--accent-soft)]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete("product_addon_groups", g, String(g.name))}
                            className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
            </div>
          )}

          {/* ================= TAB 5: ADDONS ================= */}
          {tab === "addons" && (
            <div className="overflow-x-auto rounded-2xl border border-[var(--border)] bg-white shadow-sm">
              <table className="w-full text-start text-xs">
                <thead className="bg-[var(--surface-muted)]/70 text-[11px] uppercase text-[#6c5848]">
                  <tr>
                    <th className="px-4 py-3 text-start">Add-on Name</th>
                    <th className="px-4 py-3 text-start">Group</th>
                    <th className="px-4 py-3 text-start">Price (IQD)</th>
                    <th className="px-4 py-3 text-start">Ingredient / Stock</th>
                    <th className="px-4 py-3 text-start">Available</th>
                    <th className="px-4 py-3 text-end">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f0e9df]">
                  {addons
                    .filter((a) => !q || String(a.name ?? "").toLowerCase().includes(q))
                    .map((a) => (
                      <tr key={String(a.id)} className="hover:bg-[#faf7f2]">
                        <td className="px-4 py-3 font-semibold">{String(a.name)}</td>
                        <td className="px-4 py-3">{groupMap[String(a.group_id)] || "—"}</td>
                        <td className="px-4 py-3 font-bold text-[var(--accent)]">
                          {formatMoney(a.price)}
                        </td>
                        <td className="px-4 py-3">
                          {a.ingredient_id ? ingredientMap[String(a.ingredient_id)] : "—"}
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => void toggleBool("product_addons", a, "is_available")}
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              a.is_available !== false
                                ? "bg-emerald-100 text-emerald-700"
                                : "bg-rose-100 text-rose-700"
                            }`}
                          >
                            {a.is_available !== false ? "Yes" : "No"}
                          </button>
                        </td>
                        <td className="px-4 py-3 text-end">
                          <button
                            type="button"
                            onClick={() => openEdit("addons", a)}
                            className="me-1 rounded-lg border border-[var(--border)] p-1.5 hover:bg-[var(--accent-soft)]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete("product_addons", a, String(a.name))}
                            className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}

          {/* ================= TAB 6: RECIPES ================= */}
          {tab === "recipes" && (
            <div className="overflow-x-auto rounded-2xl border border-[var(--border)] bg-white shadow-sm">
              <table className="w-full text-start text-xs">
                <thead className="bg-[var(--surface-muted)]/70 text-[11px] uppercase text-[#6c5848]">
                  <tr>
                    <th className="px-4 py-3 text-start">Product</th>
                    <th className="px-4 py-3 text-start">Variant</th>
                    <th className="px-4 py-3 text-start">Ingredient</th>
                    <th className="px-4 py-3 text-start">Quantity</th>
                    <th className="px-4 py-3 text-end">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f0e9df]">
                  {recipes
                    .filter((r) => {
                      if (filterProductId && String(r.product_id) !== filterProductId) return false;
                      return true;
                    })
                    .map((r) => (
                      <tr key={String(r.id)} className="hover:bg-[#faf7f2]">
                        <td className="px-4 py-3 font-semibold">{productMap[String(r.product_id)] || "—"}</td>
                        <td className="px-4 py-3">{r.variant_id ? variantMap[String(r.variant_id)] : "All"}</td>
                        <td className="px-4 py-3">
                          {r.stock_item_id
                            ? `Stock: ${stockItemMap[String(r.stock_item_id)] || "—"}`
                            : ingredientMap[String(r.ingredient_id)] || "—"}
                        </td>
                        <td className="px-4 py-3 font-bold text-[var(--accent)]">
                          {String(r.quantity)} {r.unit_id ? unitMap[String(r.unit_id)] : ""}
                        </td>
                        <td className="px-4 py-3 text-end">
                          <button
                            type="button"
                            onClick={() => openEdit("recipes", r)}
                            className="me-1 rounded-lg border border-[var(--border)] p-1.5 hover:bg-[var(--accent-soft)]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete("product_recipes", r, "recipe item")}
                            className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}

          {/* ================= TAB 7: IMAGES ================= */}
          {tab === "images" && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {images
                .filter((img) => {
                  if (filterProductId && String(img.product_id) !== filterProductId) return false;
                  return true;
                })
                .map((img) => (
                  <div
                    key={String(img.id)}
                    className="overflow-hidden rounded-2xl border border-[var(--border)] bg-white shadow-sm"
                  >
                    <div className="relative h-40 w-full bg-[var(--accent-soft)]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={String(img.image_url)}
                        alt={String(img.alt_text ?? "")}
                        className="h-full w-full object-cover"
                      />
                      {img.is_primary === true && (
                        <span className="absolute start-2 top-2 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white shadow">
                          Primary
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between p-3 text-xs">
                      <span className="truncate font-semibold">
                        {productMap[String(img.product_id)] || "Product"}
                      </span>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit("images", img)}
                          className="rounded-lg border border-[var(--border)] p-1.5 hover:bg-[var(--accent-soft)]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete("product_images", img, "image")}
                          className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
            </div>
          )}

          {/* ================= TAB 8: PRICES ================= */}
          {tab === "prices" && (
            <div className="overflow-x-auto rounded-2xl border border-[var(--border)] bg-white shadow-sm">
              <table className="w-full text-start text-xs">
                <thead className="bg-[var(--surface-muted)]/70 text-[11px] uppercase text-[#6c5848]">
                  <tr>
                    <th className="px-4 py-3 text-start">Product</th>
                    <th className="px-4 py-3 text-start">Type</th>
                    <th className="px-4 py-3 text-start">Branch</th>
                    <th className="px-4 py-3 text-start">Price (IQD)</th>
                    <th className="px-4 py-3 text-start">Active</th>
                    <th className="px-4 py-3 text-end">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f0e9df]">
                  {prices
                    .filter((pr) => {
                      if (filterProductId && String(pr.product_id) !== filterProductId) return false;
                      return true;
                    })
                    .map((pr) => (
                      <tr key={String(pr.id)} className="hover:bg-[#faf7f2]">
                        <td className="px-4 py-3 font-semibold">{productMap[String(pr.product_id)] || "—"}</td>
                        <td className="px-4 py-3 capitalize">{String(pr.price_type ?? "regular")}</td>
                        <td className="px-4 py-3">{pr.branch_id ? branchMap[String(pr.branch_id)] : "All Branches"}</td>
                        <td className="px-4 py-3 font-bold text-[var(--accent)]">
                          {formatMoney(pr.price)}
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => void toggleBool("product_prices", pr, "is_active")}
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              pr.is_active !== false
                                ? "bg-emerald-100 text-emerald-700"
                                : "bg-slate-100 text-slate-500"
                            }`}
                          >
                            {pr.is_active !== false ? "Active" : "Off"}
                          </button>
                        </td>
                        <td className="px-4 py-3 text-end">
                          <button
                            type="button"
                            onClick={() => openEdit("prices", pr)}
                            className="me-1 rounded-lg border border-[var(--border)] p-1.5 hover:bg-[var(--accent-soft)]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete("product_prices", pr, "price rule")}
                            className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {/* ================= UNIFIED ADD / EDIT MODAL ================= */}
      {modalTab && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[1px]">
          <form
            onSubmit={handleSave}
            className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between bg-[var(--sidebar-bg)] px-5 py-4 text-white">
              <h2 className="text-base font-semibold">
                {editingRow ? "Edit" : "Create"} ·{" "}
                {modalTab
                  ? translateTableLabel(
                      lang,
                      TABS.find((item) => item.id === modalTab)?.tableName || modalTab,
                      modalTab
                    )
                  : ""}
              </h2>
              <button
                type="button"
                onClick={() => setModalTab(null)}
                className="rounded-lg p-1 text-[#cbbcae] hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-5 text-sm">
              {/* CATEGORY FIELDS */}
              {modalTab === "categories" && (
                <>
                  <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-4">
                    <div className="text-xs font-bold text-[var(--accent)]">Category identity</div>
                    <p className="mt-1 text-[11px] leading-relaxed text-[#7c6a5c]">Use a stable English name and slug; add localized names for menu display.</p>
                  </div>
                  <label className="block space-y-1.5">
                    <span className="text-xs font-bold text-[#4a372a]">Default / English name *</span>
                    <input
                      required
                      value={String(form.name_en ?? form.name ?? "")}
                      onChange={(e) => setForm((f) => ({
                        ...f,
                        name: e.target.value,
                        name_en: e.target.value,
                        slug: f.slug || slugify(e.target.value),
                      }))}
                      className="w-full rounded-xl border border-[var(--border)] px-3 py-2.5 outline-none focus:border-[var(--accent)]"
                    />
                  </label>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block space-y-1.5">
                      <span className="text-xs font-bold text-[#4a372a]">Arabic name</span>
                      <input
                        dir="rtl"
                        value={String(form.name_ar ?? "")}
                        onChange={(e) => setForm((f) => ({ ...f, name_ar: e.target.value }))}
                        className="w-full rounded-xl border border-[var(--border)] px-3 py-2.5 outline-none focus:border-[var(--accent)]"
                      />
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-xs font-bold text-[#4a372a]">Kurdish name</span>
                      <input
                        dir="rtl"
                        value={String(form.name_ku ?? "")}
                        onChange={(e) => setForm((f) => ({ ...f, name_ku: e.target.value }))}
                        className="w-full rounded-xl border border-[var(--border)] px-3 py-2.5 outline-none focus:border-[var(--accent)]"
                      />
                    </label>
                  </div>
                  <label className="block space-y-1.5">
                    <span className="text-xs font-bold text-[#4a372a]">Slug (URL key)</span>
                    <input
                      value={String(form.slug ?? "")}
                      onChange={(e) => setForm((f) => ({ ...f, slug: e.target.value }))}
                      className="w-full rounded-xl border border-[var(--border)] px-3 py-2.5 font-mono text-xs outline-none"
                    />
                  </label>
                  <textarea
                    rows={2}
                    placeholder="Description"
                    value={String(form.description ?? "")}
                    onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                    className="w-full rounded-xl border border-[var(--border)] px-3 py-2 outline-none"
                  />
                  <div className="flex items-center gap-4">
                    <input
                      type="number"
                      placeholder="Sort Order"
                      value={String(form.sort_order ?? "0")}
                      onChange={(e) => setForm((f) => ({ ...f, sort_order: e.target.value }))}
                      className="w-32 rounded-xl border border-[var(--border)] px-3 py-2 outline-none"
                    />
                    <label className="flex items-center gap-2 text-xs font-semibold">
                      <input
                        type="checkbox"
                        checked={Boolean(form.is_active)}
                        onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))}
                      />
                      Active
                    </label>
                  </div>
                </>
              )}

              {/* PRODUCT FIELDS */}
              {modalTab === "products" && (
                <>
                  <input
                    required
                    placeholder="Product Name *"
                    value={String(form.name ?? "")}
                    onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                    className="w-full rounded-xl border border-[var(--border)] px-3 py-2 outline-none focus:border-[var(--accent)]"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={String(form.category_id ?? "")}
                      onChange={(e) => setForm((f) => ({ ...f, category_id: e.target.value }))}
                      className="rounded-xl border border-[var(--border)] px-3 py-2 text-xs outline-none"
                    >
                      <option value="">No Category</option>
                      {categories.map((c) => (
                        <option key={String(c.id)} value={String(c.id)}>
                          {String(c.name)}
                        </option>
                      ))}
                    </select>
                    <input
                      placeholder="SKU (optional)"
                      value={String(form.sku ?? "")}
                      onChange={(e) => setForm((f) => ({ ...f, sku: e.target.value }))}
                      className="rounded-xl border border-[var(--border)] px-3 py-2 text-xs outline-none"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold">Base Price (IQD)</label>
                      <input
                        type="number"
                        required
                        min="0"
                        step="250"
                        value={String(form.base_price ?? "0")}
                        onChange={(e) => setForm((f) => ({ ...f, base_price: e.target.value }))}
                        className="w-full rounded-xl border border-[var(--border)] px-3 py-2 font-bold outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold">Cost Price (IQD)</label>
                      <input
                        type="number"
                        min="0"
                        step="250"
                        value={String(form.cost_price ?? "0")}
                        onChange={(e) => setForm((f) => ({ ...f, cost_price: e.target.value }))}
                        className="w-full rounded-xl border border-[var(--border)] px-3 py-2 outline-none"
                      />
                    </div>
                  </div>
                  <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[#faf7f2] p-3">
                    <label className="block text-xs font-semibold">Product Picture</label>
                    <div className="flex gap-2">
                      <input
                        placeholder="Paste image URL..."
                        value={String(form.image_url ?? "")}
                        onChange={(e) => setForm((f) => ({ ...f, image_url: e.target.value }))}
                        className="flex-1 rounded-xl border border-[var(--border)] bg-white px-3 py-2 text-xs outline-none"
                      />
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3 py-2 text-xs font-bold text-white hover:bg-[var(--accent-hover)]">
                        <Upload className="h-3.5 w-3.5" />
                        Upload
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => void handleFileUpload(e.target.files?.[0])}
                        />
                      </label>
                    </div>
                    {Boolean(form.image_url) && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={String(form.image_url)}
                        alt="Preview"
                        className="h-28 w-full rounded-lg object-cover"
                      />
                    )}
                  </div>
                  <textarea
                    rows={2}
                    placeholder="Description"
                    value={String(form.description ?? "")}
                    onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                    className="w-full rounded-xl border border-[var(--border)] px-3 py-2 text-xs outline-none"
                  />
                  <div className="flex gap-4 text-xs font-semibold">
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={Boolean(form.is_available)}
                        onChange={(e) => setForm((f) => ({ ...f, is_available: e.target.checked }))}
                      />
                      Available
                    </label>
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={Boolean(form.is_featured)}
                        onChange={(e) => setForm((f) => ({ ...f, is_featured: e.target.checked }))}
                      />
                      Featured
                    </label>
                  </div>
                </>
              )}

              {/* VARIANT FIELDS */}
              {modalTab === "variants" && (
                <>
                  <select
                    required
                    value={String(form.product_id ?? "")}
                    onChange={(e) => setForm((f) => ({ ...f, product_id: e.target.value }))}
                    className="w-full rounded-xl border border-[var(--border)] px-3 py-2 text-xs outline-none"
                  >
                    <option value="">Select Product *</option>
                    {products.map((p) => (
                      <option key={String(p.id)} value={String(p.id)}>
                        {String(p.name)}
                      </option>
                    ))}
                  </select>
                  <input
                    required
                    placeholder="Variant Name (e.g. Small, Medium, Large) *"
                    value={String(form.name ?? "")}
                    onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                    className="w-full rounded-xl border border-[var(--border)] px-3 py-2 outline-none"
                  />
                  <div>
                    <div className="mb-1.5 text-[11px] font-bold text-[#6c5848]">
                      Quick options
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {["Small", "Medium", "Large", "Hot", "Cold"].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setForm((f) => ({ ...f, name: preset }))}
                          className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors ${
                            String(form.name ?? "") === preset
                              ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                              : "border-[var(--border)] bg-white text-[#4a372a] hover:bg-[var(--accent-soft)]"
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold">Price Adjustment (IQD)</label>
                      <input
                        type="number"
                        step="250"
                        value={String(form.price_adjustment ?? "0")}
                        onChange={(e) => setForm((f) => ({ ...f, price_adjustment: e.target.value }))}
                        className="w-full rounded-xl border border-[var(--border)] px-3 py-2 font-bold outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold">Cost Price (IQD)</label>
                      <input
                        type="number"
                        step="250"
                        value={String(form.cost_price ?? "0")}
                        onChange={(e) => setForm((f) => ({ ...f, cost_price: e.target.value }))}
                        className="w-full rounded-xl border border-[var(--border)] px-3 py-2 outline-none"
                      />
                    </div>
                  </div>
                  <div className="flex gap-4 text-xs font-semibold">
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={Boolean(form.is_default)}
                        onChange={(e) => setForm((f) => ({ ...f, is_default: e.target.checked }))}
                      />
                      Default Size
                    </label>
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={Boolean(form.is_active)}
                        onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))}
                      />
                      Active
                    </label>
                  </div>
                </>
              )}

              {/* ADDON GROUP FIELDS */}
              {modalTab === "addon_groups" && (
                <>
                  <input
                    required
                    placeholder="Group Name (e.g. Milk Options, Extra Shots) *"
                    value={String(form.name ?? "")}
                    onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                    className="w-full rounded-xl border border-[var(--border)] px-3 py-2 outline-none"
                  />
                  <select
                    value={String(form.product_id ?? "")}
                    onChange={(e) => setForm((f) => ({ ...f, product_id: e.target.value }))}
                    className="w-full rounded-xl border border-[var(--border)] px-3 py-2 text-xs outline-none"
                  >
                    <option value="">All Products (Global)</option>
                    {products.map((p) => (
                      <option key={String(p.id)} value={String(p.id)}>
                        {String(p.name)}
                      </option>
                    ))}
                  </select>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold">Min Select</label>
                      <input
                        type="number"
                        min="0"
                        value={String(form.min_select ?? "0")}
                        onChange={(e) => setForm((f) => ({ ...f, min_select: e.target.value }))}
                        className="w-full rounded-xl border border-[var(--border)] px-3 py-2 outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold">Max Select</label>
                      <input
                        type="number"
                        min="1"
                        value={String(form.max_select ?? "1")}
                        onChange={(e) => setForm((f) => ({ ...f, max_select: e.target.value }))}
                        className="w-full rounded-xl border border-[var(--border)] px-3 py-2 outline-none"
                      />
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-xs font-semibold">
                    <input
                      type="checkbox"
                      checked={Boolean(form.is_required)}
                      onChange={(e) => setForm((f) => ({ ...f, is_required: e.target.checked }))}
                    />
                    Required
                  </label>
                </>
              )}

              {/* ADDON FIELDS */}
              {modalTab === "addons" && (
                <>
                  <select
                    required
                    value={String(form.group_id ?? "")}
                    onChange={(e) => setForm((f) => ({ ...f, group_id: e.target.value }))}
                    className="w-full rounded-xl border border-[var(--border)] px-3 py-2 text-xs outline-none"
                  >
                    <option value="">Select Add-on Group *</option>
                    {addonGroups.map((g) => (
                      <option key={String(g.id)} value={String(g.id)}>
                        {String(g.name)}
                      </option>
                    ))}
                  </select>
                  <input
                    required
                    placeholder="Add-on Name (e.g. Oat Milk, Extra Shot) *"
                    value={String(form.name ?? "")}
                    onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                    className="w-full rounded-xl border border-[var(--border)] px-3 py-2 outline-none"
                  />
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Price (IQD)</label>
                    <input
                      type="number"
                      min="0"
                      step="250"
                      value={String(form.price ?? "0")}
                      onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))}
                      className="w-full rounded-xl border border-[var(--border)] px-3 py-2 font-bold outline-none"
                    />
                  </div>
                  <select
                    value={String(form.ingredient_id ?? "")}
                    onChange={(e) => setForm((f) => ({ ...f, ingredient_id: e.target.value }))}
                    className="w-full rounded-xl border border-[var(--border)] px-3 py-2 text-xs outline-none"
                  >
                    <option value="">No Ingredient Link</option>
                    {ingredients.map((i) => (
                      <option key={String(i.id)} value={String(i.id)}>
                        {String(i.name)}
                      </option>
                    ))}
                  </select>
                  <label className="flex items-center gap-2 text-xs font-semibold">
                    <input
                      type="checkbox"
                      checked={Boolean(form.is_available)}
                      onChange={(e) => setForm((f) => ({ ...f, is_available: e.target.checked }))}
                    />
                    Available
                  </label>
                </>
              )}

              {/* RECIPE FIELDS */}
              {modalTab === "recipes" && (
                <>
                  <select
                    required
                    value={String(form.product_id ?? "")}
                    onChange={(e) => setForm((f) => ({ ...f, product_id: e.target.value }))}
                    className="w-full rounded-xl border border-[var(--border)] px-3 py-2 text-xs outline-none"
                  >
                    <option value="">Select Product *</option>
                    {products.map((p) => (
                      <option key={String(p.id)} value={String(p.id)}>
                        {String(p.name)}
                      </option>
                    ))}
                  </select>
                  <select
                    value={String(form.ingredient_id ?? "")}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, ingredient_id: e.target.value, stock_item_id: "" }))
                    }
                    className="w-full rounded-xl border border-[var(--border)] px-3 py-2 text-xs outline-none"
                  >
                    <option value="">Select Ingredient</option>
                    {ingredients.map((i) => (
                      <option key={String(i.id)} value={String(i.id)}>
                        {String(i.name)}
                      </option>
                    ))}
                  </select>
                  <select
                    value={String(form.stock_item_id ?? "")}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, stock_item_id: e.target.value, ingredient_id: "" }))
                    }
                    className="w-full rounded-xl border border-[var(--border)] px-3 py-2 text-xs outline-none"
                  >
                    <option value="">No Stock Item Link</option>
                    {stockItems.map((item) => (
                      <option key={String(item.id)} value={String(item.id)}>
                        Stock: {String(item.name)} ({String(item.sku)})
                      </option>
                    ))}
                  </select>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      required
                      min="0.01"
                      step="any"
                      placeholder="Quantity *"
                      value={String(form.quantity ?? "1")}
                      onChange={(e) => setForm((f) => ({ ...f, quantity: e.target.value }))}
                      className="rounded-xl border border-[var(--border)] px-3 py-2 outline-none"
                    />
                    <select
                      value={String(form.unit_id ?? "")}
                      onChange={(e) => setForm((f) => ({ ...f, unit_id: e.target.value }))}
                      className="rounded-xl border border-[var(--border)] px-3 py-2 text-xs outline-none"
                    >
                      <option value="">Unit</option>
                      {units.map((u) => (
                        <option key={String(u.id)} value={String(u.id)}>
                          {String(u.name)} ({String(u.abbreviation ?? "")})
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}

              {/* IMAGE FIELDS */}
              {modalTab === "images" && (
                <>
                  <select
                    required
                    value={String(form.product_id ?? "")}
                    onChange={(e) => setForm((f) => ({ ...f, product_id: e.target.value }))}
                    className="w-full rounded-xl border border-[var(--border)] px-3 py-2 text-xs outline-none"
                  >
                    <option value="">Select Product *</option>
                    {products.map((p) => (
                      <option key={String(p.id)} value={String(p.id)}>
                        {String(p.name)}
                      </option>
                    ))}
                  </select>
                  <div className="flex gap-2">
                    <input
                      required
                      placeholder="Paste image URL..."
                      value={String(form.image_url ?? "")}
                      onChange={(e) => setForm((f) => ({ ...f, image_url: e.target.value }))}
                      className="flex-1 rounded-xl border border-[var(--border)] px-3 py-2 text-xs outline-none"
                    />
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3 py-2 text-xs font-bold text-white hover:bg-[var(--accent-hover)]">
                      <Upload className="h-3.5 w-3.5" />
                      Upload
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => void handleFileUpload(e.target.files?.[0])}
                      />
                    </label>
                  </div>
                  {Boolean(form.image_url) && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={String(form.image_url)}
                      alt="Preview"
                      className="h-36 w-full rounded-xl object-cover"
                    />
                  )}
                  <input
                    placeholder="Alt Text"
                    value={String(form.alt_text ?? "")}
                    onChange={(e) => setForm((f) => ({ ...f, alt_text: e.target.value }))}
                    className="w-full rounded-xl border border-[var(--border)] px-3 py-2 text-xs outline-none"
                  />
                  <label className="flex items-center gap-2 text-xs font-semibold">
                    <input
                      type="checkbox"
                      checked={Boolean(form.is_primary)}
                      onChange={(e) => setForm((f) => ({ ...f, is_primary: e.target.checked }))}
                    />
                    Set as Primary Image
                  </label>
                </>
              )}

              {/* PRICE FIELDS */}
              {modalTab === "prices" && (
                <>
                  <select
                    required
                    value={String(form.product_id ?? "")}
                    onChange={(e) => setForm((f) => ({ ...f, product_id: e.target.value }))}
                    className="w-full rounded-xl border border-[var(--border)] px-3 py-2 text-xs outline-none"
                  >
                    <option value="">Select Product *</option>
                    {products.map((p) => (
                      <option key={String(p.id)} value={String(p.id)}>
                        {String(p.name)}
                      </option>
                    ))}
                  </select>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={String(form.price_type ?? "regular")}
                      onChange={(e) => setForm((f) => ({ ...f, price_type: e.target.value }))}
                      className="rounded-xl border border-[var(--border)] px-3 py-2 text-xs outline-none"
                    >
                      <option value="regular">Regular</option>
                      <option value="dine_in">Dine In</option>
                      <option value="takeaway">Takeaway</option>
                      <option value="delivery">Delivery</option>
                      <option value="happy_hour">Happy Hour</option>
                      <option value="wholesale">Wholesale</option>
                    </select>
                    <select
                      value={String(form.branch_id ?? "")}
                      onChange={(e) => setForm((f) => ({ ...f, branch_id: e.target.value }))}
                      className="rounded-xl border border-[var(--border)] px-3 py-2 text-xs outline-none"
                    >
                      <option value="">All Branches</option>
                      {branches.map((b) => (
                        <option key={String(b.id)} value={String(b.id)}>
                          {String(b.name)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Price (IQD)</label>
                    <input
                      type="number"
                      required
                      min="0"
                      step="250"
                      value={String(form.price ?? "0")}
                      onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))}
                      className="w-full rounded-xl border border-[var(--border)] px-3 py-2 font-bold outline-none"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-xs font-semibold">
                    <input
                      type="checkbox"
                      checked={Boolean(form.is_active)}
                      onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))}
                    />
                    Active
                  </label>
                </>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[var(--border)] bg-[#faf7f2] px-5 py-3.5">
              <button
                type="button"
                onClick={() => setModalTab(null)}
                className="rounded-xl border border-[var(--border)] bg-white px-4 py-2 text-xs font-semibold text-[#4a372a]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-[var(--accent)] px-5 py-2 text-xs font-bold text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                {saving ? "Saving..." : "Save"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
