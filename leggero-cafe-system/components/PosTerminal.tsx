"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import {
  Search,
  Plus,
  Minus,
  Trash2,
  ShoppingBag,
  CheckCircle2,
  AlertCircle,
  Printer,
  X,
  Coffee,
  Armchair,
  Users,
  Banknote,
  CreditCard,
  Globe,
  StickyNote,
  ArrowLeft,
  Clock,
  ChefHat,
  SlidersHorizontal,
  RefreshCw,
  Pencil,
} from "lucide-react";
import { api } from "@/lib/api";
import { formatMoney } from "@/lib/currency";
import { pushNotification } from "@/lib/notifications";
import { ProfessionalLoadingScreen } from "@/components/ProfessionalLoadingScreen";
import { useLanguage } from "@/lib/i18n";
import {
  posApi,
  type PosOrderItem,
  type PosSessionState,
  type PosTableOverview,
} from "@/lib/posApi";
import { getStoredJson, setStoredJson } from "@/lib/offlineStore";
import { lockPageScroll } from "@/lib/scrollLock";

type Row = Record<string, unknown>;

interface PaymentLeg {
  id: string;
  payment_method_id: string;
  amount: string;
  reference_number: string;
}

interface Receipt {
  sale_number: string;
  order_number: string;
  sold_at: string;
  tableLabel: string;
  items: PosOrderItem[];
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  paid: number;
  balanceDue: number;
  changeDue: number;
  fullyPaid: boolean;
  isPrePaymentBill?: boolean;
  customerName?: string;
}

const ACTIVE_TABLE_KEY = "leggero:pos:activeTableId";
const CAFE_LOGO_URL =
  "https://talabat.dhmedia.io/image/talabat/restaurants/2639191957098386148.jpg?width=180";

const ITEM_STATUS_STYLES = {
  pending: "border-amber-300 bg-amber-50 text-amber-800",
  preparing: "border-blue-200 bg-blue-50 text-blue-700",
  ready: "border-emerald-300 bg-emerald-50 text-emerald-700",
  served: "border-teal-200 bg-teal-50 text-teal-800",
  cancelled: "border-rose-200 bg-rose-50 text-rose-700",
} as const;

const ITEM_STATUS_KEYS = [
  { status: "pending", key: "pos.newUnsent" },
  { status: "preparing", key: "pos.preparing" },
  { status: "ready", key: "pos.ready" },
  { status: "served", key: "pos.served" },
  { status: "cancelled", key: "pos.cancelled" },
] as const;

function itemStatusBadge(item: PosOrderItem, translate: (key: string) => string) {
  if (item.status === "cancelled") {
    return {
      label: translate("pos.cancelled"),
      cls: ITEM_STATUS_STYLES.cancelled,
    };
  }
  if (item.status === "pending") {
    return {
      label: translate("pos.newUnsent"),
      cls: ITEM_STATUS_STYLES.pending,
    };
  }
  if (item.status === "ready") {
    return {
      label: translate("pos.ready"),
      cls: ITEM_STATUS_STYLES.ready,
    };
  }
  if (item.status === "served") {
    return {
      label: translate("pos.served"),
      cls: ITEM_STATUS_STYLES.served,
    };
  }
  if (item.status === "preparing") {
    return {
      label: translate("pos.preparing"),
      cls: ITEM_STATUS_STYLES.preparing,
    };
  }
  return {
    label: item.status,
    cls: "border-[var(--border)] bg-[var(--surface-muted)] text-[var(--foreground-muted)]",
  };
}

export function PosTerminal() {
  const { t, dir, lang } = useLanguage();
  const [tablesOverview, setTablesOverview] = useState<PosTableOverview[]>([]);
  const [activeTableId, setActiveTableId] = useState<string>("");
  const [sessionState, setSessionState] = useState<PosSessionState | null>(null);

  const [categories, setCategories] = useState<Row[]>([]);
  const [products, setProducts] = useState<Row[]>([]);
  const [variants, setVariants] = useState<Row[]>([]);
  const [addonGroups, setAddonGroups] = useState<Row[]>([]);
  const [addons, setAddons] = useState<Row[]>([]);
  const [productImages, setProductImages] = useState<Record<string, string>>({});
  const [customers, setCustomers] = useState<Row[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<Row[]>([]);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Product filter state
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [search, setSearch] = useState("");

  // Table floor filter state
  const [tableStatusFilter, setTableStatusFilter] = useState<string>("all");
  const [tableSearch, setTableSearch] = useState<string>("");
  const [statusUpdatingId, setStatusUpdatingId] = useState<string | null>(null);

  // Customize product modal (for variants, addons, notes, qty)
  const [customProduct, setCustomProduct] = useState<Row | null>(null);
  const [customVariantId, setCustomVariantId] = useState<string>("");
  const [customTemperatureVariantId, setCustomTemperatureVariantId] = useState<string>("");
  const [customAddonIds, setCustomAddonIds] = useState<string[]>([]);
  const [customQty, setCustomQty] = useState<number>(1);
  const [customNotes, setCustomNotes] = useState<string>("");
  const [customOptionsError, setCustomOptionsError] = useState<string | null>(null);

  // Edit existing order item modal
  const [editingItem, setEditingItem] = useState<PosOrderItem | null>(null);
  const [editQty, setEditQty] = useState<number>(1);
  const [editNotes, setEditNotes] = useState<string>("");

  // Order summary discount / tax inputs
  const [discountInput, setDiscountInput] = useState<string>("0");
  const [taxInput, setTaxInput] = useState<string>("0");

  // Payment modal state
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [paymentLegs, setPaymentLegs] = useState<PaymentLeg[]>([]);
  const [paying, setPaying] = useState(false);
  const [receipt, setReceipt] = useState<Receipt | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2800);
  }, []);

  useEffect(() => {
    if (!paymentOpen && !customProduct && !editingItem && !receipt) return;
    return lockPageScroll();
  }, [paymentOpen, customProduct, editingItem, receipt]);

  const refreshOverview = useCallback(async () => {
    const overview = await posApi.getTablesOverview();
    setTablesOverview(overview);
  }, []);

  const syncSummaryInputs = useCallback((state: PosSessionState | null) => {
    if (state?.summary) {
      setDiscountInput(String(state.summary.discount_amount ?? 0));
      setTaxInput(String(state.summary.tax_amount ?? 0));
    }
  }, []);

  // Initial load: catalog, tables overview, and restore persisted active table
  useEffect(() => {
    let active = true;
    const savedTableId = getStoredJson<string>(ACTIVE_TABLE_KEY, "");

    Promise.all([
      posApi.getTablesOverview().catch(() => []),
      api.list("categories", { limit: 100 }).catch(() => ({ data: [] })),
      api.list("products", { limit: 200 }).catch(() => ({ data: [] })),
      api.list("product_variants", { limit: 500 }).catch(() => ({ data: [] })),
      api.list("product_addon_groups", { limit: 200 }).catch(() => ({ data: [] })),
      api.list("product_addons", { limit: 500 }).catch(() => ({ data: [] })),
      api.list("product_images", { limit: 500 }).catch(() => ({ data: [] })),
      api.list("customers", { limit: 100 }).catch(() => ({ data: [] })),
      api.list("payment_methods", { limit: 50 }).catch(() => ({ data: [] })),
    ])
      .then(async ([overview, cats, prods, vars, groups, adds, imgs, custs, pms]) => {
        if (!active) return;
        setTablesOverview(overview);
        setCategories(cats.data || []);
        setProducts(prods.data || []);
        setVariants(vars.data || []);
        setAddonGroups(groups.data || []);
        setAddons(adds.data || []);
        setCustomers(custs.data || []);
        setPaymentMethods(pms.data || []);

        const imageMap: Record<string, string> = {};
        for (const p of prods.data || []) {
          const pid = String(p.id ?? "");
          const url = String(p.image_url ?? "");
          if (pid && url) imageMap[pid] = url;
        }
        for (const img of imgs.data || []) {
          const pid = String(img.product_id ?? "");
          const url = String(img.image_url ?? "");
          if (!pid || !url) continue;
          if (img.is_primary === true || !imageMap[pid]) {
            imageMap[pid] = url;
          }
        }
        setProductImages(imageMap);

        if (savedTableId && overview.some((t) => t.id === savedTableId)) {
          try {
            const state = await posApi.getTableSession(savedTableId);
            if (active && state.order) {
              setActiveTableId(savedTableId);
              setSessionState(state);
              syncSummaryInputs(state);
            } else {
              setStoredJson(ACTIVE_TABLE_KEY, "");
            }
          } catch {
            setStoredJson(ACTIVE_TABLE_KEY, "");
          }
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [syncSummaryInputs]);

  async function selectTable(table: PosTableOverview) {
    setBusy(true);
    setError(null);
    try {
      const state = await posApi.openOrGetSession(table.id, {
        branch_id: table.branch_id || undefined,
      });
      setActiveTableId(table.id);
      setStoredJson(ACTIVE_TABLE_KEY, table.id);
      setSessionState(state);
      syncSummaryInputs(state);
      pushNotification(
        `Table ${table.table_number} Opened`,
        state.order ? `Active order ${String(state.order.order_number)}` : "Ready for ordering.",
        "table",
        {
          ar: `تم فتح طاولة رقم ${table.table_number}`,
          ku: `مێزی ژمارە ${table.table_number} کرایەوە`,
          en: `Table ${table.table_number} opened`,
        }
      );
      await refreshOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to open table session");
    } finally {
      setBusy(false);
    }
  }

  async function backToTables() {
    const tableToRelease =
      activeTableId &&
      sessionState?.summary &&
      sessionState.summary.item_count === 0 &&
      sessionState.summary.paid_amount === 0
        ? activeTableId
        : "";

    setActiveTableId("");
    setSessionState(null);
    setStoredJson(ACTIVE_TABLE_KEY, "");

    if (tableToRelease) {
      await posApi.releaseTable(tableToRelease).catch(() => null);
    }
    refreshOverview().catch(() => null);
  }

  async function handleTableStatusChange(
    table: PosTableOverview,
    nextStatus: string,
    confirmIfActive = true
  ) {
    const isCancellingOrder =
      (nextStatus === "available" || nextStatus === "cleaning") &&
      Boolean(table.active_order);
    const isBusyWithItems =
      isCancellingOrder && (table.active_order?.item_count ?? 0) > 0;

    if (confirmIfActive && isBusyWithItems) {
      const ok = window.confirm(
        `Table ${table.table_number} has active order ${table.active_order?.order_number} (${table.active_order?.item_count} items). Cancel this order and set the table to ${nextStatus}?`
      );
      if (!ok) return;
    }

    setStatusUpdatingId(table.id);
    setError(null);
    try {
      await posApi.setTableStatus(table.id, {
        status: nextStatus,
        cancelActiveOrder: isCancellingOrder,
        reason: isCancellingOrder
          ? `Order cancelled by cashier — table set to ${nextStatus}`
          : `Changed via POS to ${nextStatus}`,
      });

      if (isCancellingOrder && activeTableId === table.id) {
        setActiveTableId("");
        setSessionState(null);
        setStoredJson(ACTIVE_TABLE_KEY, "");
      } else if (sessionState && String(sessionState.table?.id ?? "") === table.id) {
        setSessionState((prev) =>
          prev ? { ...prev, table: { ...prev.table, status: nextStatus } } : prev
        );
      }

      setTablesOverview((prev) =>
        prev.map((t) =>
          t.id === table.id
            ? {
                ...t,
                status: nextStatus,
                active_order: isCancellingOrder ? null : t.active_order,
                active_session: isCancellingOrder ? null : t.active_session,
              }
            : t
        )
      );

      showToast(
        isCancellingOrder
          ? `Table ${table.table_number} order cancelled & set to ${nextStatus}`
          : nextStatus === "available"
          ? `Table ${table.table_number} is now Available`
          : `Table ${table.table_number} set to ${nextStatus}`
      );
      pushNotification(
        `Table ${table.table_number} · ${nextStatus.charAt(0).toUpperCase() + nextStatus.slice(1)}`,
        isCancellingOrder
          ? "Active order removed and table is now free."
          : nextStatus === "available"
          ? "Table is free and ready for new guests."
          : `Table status updated to ${nextStatus}.`,
        "table",
        {
          ar:
            nextStatus === "available"
              ? `تم إلغاء الطلب وإتاحة طاولة رقم ${table.table_number}`
              : `تم تغيير حالة طاولة رقم ${table.table_number}`,
          ku:
            nextStatus === "available"
              ? `داواکاری هەڵوەشێنرایەوە و مێزی ژمارە ${table.table_number} ئێستا بەردەستە`
              : `دۆخی مێزی ژمارە ${table.table_number} گۆڕدرا`,
        }
      );
      await refreshOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to change table status");
    } finally {
      setStatusUpdatingId(null);
    }
  }

  const orderId = sessionState?.order ? String(sessionState.order.id) : "";

  const categoryCounts = useMemo(() => {
    const map: Record<string, number> = { all: 0 };
    for (const p of products) {
      if (p.is_available === false) continue;
      map.all += 1;
      const cid = String(p.category_id ?? "");
      if (cid) map[cid] = (map[cid] || 0) + 1;
    }
    return map;
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (p.is_available === false) return false;
      if (selectedCategory !== "all" && String(p.category_id ?? "") !== selectedCategory) {
        return false;
      }
      if (
        q &&
        !String(p.name ?? "").toLowerCase().includes(q) &&
        !String(p.sku ?? "").toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [products, selectedCategory, search]);

  async function quickAddProduct(product: Row) {
    if (!orderId) return;
    const pid = String(product.id);
    const productVariants = variants.filter(
      (variant) => String(variant.product_id) === pid && variant.is_active !== false
    );
    const productGroups = addonGroups.filter(
      (group) => !group.product_id || String(group.product_id) === pid
    );
    const hasAvailableAddons = productGroups.some((group) =>
      addons.some(
        (addon) =>
          String(addon.group_id) === String(group.id) && addon.is_available !== false
      )
    );

    if (productVariants.length > 0 || hasAvailableAddons) {
      openCustomizeModal(product);
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const next = await posApi.addItems(orderId, [
        {
          product_id: pid,
          product_name: String(product.name ?? "Item"),
          quantity: 1,
          unit_price: Number(product.base_price) || 0,
        },
      ]);
      setSessionState(next);
      showToast(`Added ${String(product.name)} to order`);
      pushNotification(
        "New Item Added",
        `Added 1× ${String(product.name)} to order.`,
        "item",
        {
          ar: `تمت إضافة ${String(product.name)} إلى الطلب`,
          ku: `${String(product.name)} زیادکرا بۆ داواکاری`,
          en: `Added ${String(product.name)}`,
        }
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add item");
    } finally {
      setBusy(false);
    }
  }

  function openCustomizeModal(product: Row) {
    setCustomProduct(product);
    setCustomVariantId("");
    setCustomTemperatureVariantId("");
    setCustomAddonIds([]);
    setCustomQty(1);
    setCustomNotes("");
    setCustomOptionsError(null);
  }

  async function submitCustomProduct(e: React.FormEvent) {
    e.preventDefault();
    if (!customProduct || !orderId) return;
    const pid = String(customProduct.id);
    const prodVariants = variants.filter(
      (v) => String(v.product_id) === pid && v.is_active !== false
    );
    const temperatureVariants = prodVariants.filter((v) =>
      /hot|cold|iced/i.test(String(v.name ?? ""))
    );
    const sizeVariants = prodVariants.filter(
      (v) => !/hot|cold|iced/i.test(String(v.name ?? ""))
    );
    if (sizeVariants.length > 0 && !sizeVariants.some((v) => String(v.id) === customVariantId)) {
      setCustomOptionsError("Choose a size or product option before adding this item.");
      return;
    }
    if (
      temperatureVariants.length > 0 &&
      !temperatureVariants.some((v) => String(v.id) === customTemperatureVariantId)
    ) {
      setCustomOptionsError("Choose a temperature before adding this item.");
      return;
    }

    const applicableGroups = addonGroups.filter(
      (group) => !group.product_id || String(group.product_id) === pid
    );
    for (const group of applicableGroups) {
      const groupAddonIds = addons
        .filter((addon) => String(addon.group_id) === String(group.id) && addon.is_available !== false)
        .map((addon) => String(addon.id));
      if (groupAddonIds.length === 0) continue;
      const selectedCount = customAddonIds.filter((id) => groupAddonIds.includes(id)).length;
      const minSelect = Math.max(Number(group.min_select) || 0, group.is_required === true ? 1 : 0);
      const maxSelect = Math.max(1, Number(group.max_select) || 1);
      if (selectedCount < minSelect || selectedCount > maxSelect) {
        setCustomOptionsError(
          `Choose ${minSelect === 1 ? "at least one option" : `at least ${minSelect} options`} for ${String(group.name)}.`
        );
        return;
      }
    }

    setCustomOptionsError(null);
    setBusy(true);
    setError(null);
    try {
      const chosenVariant = variants.find((v) => String(v.id) === customVariantId);
      const chosenTemperature = variants.find(
        (v) => String(v.id) === customTemperatureVariantId
      );
      const chosenAddons = addons.filter((a) => customAddonIds.includes(String(a.id)));

      const basePrice = Number(customProduct.base_price) || 0;
      const variantAdj = chosenVariant ? Number(chosenVariant.price_adjustment) || 0 : 0;
      const temperatureAdj = chosenTemperature
        ? Number(chosenTemperature.price_adjustment) || 0
        : 0;
      const addonsPrice = chosenAddons.reduce((s, a) => s + (Number(a.price) || 0), 0);
      const unitPrice = Math.max(0, basePrice + variantAdj + temperatureAdj + addonsPrice);

      const optionLabels = [chosenVariant?.name, chosenTemperature?.name]
        .filter(Boolean)
        .map(String);
      const displayName =
        optionLabels.length > 0
          ? `${String(customProduct.name)} (${optionLabels.join(" · ")})`
          : String(customProduct.name);

      const noteParts: string[] = [];
      if (chosenAddons.length > 0) {
        noteParts.push(`Extras: ${chosenAddons.map((a) => String(a.name)).join(", ")}`);
      }
      if (customNotes.trim()) {
        noteParts.push(customNotes.trim());
      }

      const next = await posApi.addItems(orderId, [
        {
          product_id: pid,
          variant_id: chosenVariant
            ? String(chosenVariant.id)
            : chosenTemperature
            ? String(chosenTemperature.id)
            : null,
          product_name: displayName,
          quantity: customQty,
          unit_price: unitPrice,
          notes: noteParts.join(" · ") || null,
        },
      ]);
      setSessionState(next);
      setCustomProduct(null);
      showToast(`Added ${customQty}× ${displayName}`);
      pushNotification(
        "New Item Added",
        `Added ${customQty}× ${displayName}.`,
        "item",
        {
          ar: `تمت إضافة ${customQty} ${displayName}`,
          ku: `${customQty} ${displayName} زیادکرا`,
          en: `Added ${customQty} ${displayName}`,
        }
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add customized item");
    } finally {
      setBusy(false);
    }
  }

  async function changeItemQty(item: PosOrderItem, delta: number) {
    if (!orderId) return;
    const nextQty = item.quantity + delta;
    if (nextQty <= 0) {
      await handleRemoveItem(item);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const next = await posApi.updateItem(orderId, item.id, { quantity: nextQty });
      setSessionState(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update quantity");
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveItem(item: PosOrderItem) {
    if (!orderId) return;
    setBusy(true);
    setError(null);
    try {
      const next = await posApi.removeItem(orderId, item.id);
      setSessionState(next);
      showToast(
        item.kitchen_submitted
          ? `Cancelled ${item.product_name} (kitchen notified)`
          : `Removed ${item.product_name}`
      );
      pushNotification(
        item.kitchen_submitted ? "Kitchen Item Cancelled" : "Item Removed",
        `${item.quantity}× ${item.product_name}`,
        "warning",
        {
          ar: `تم إلغاء ${item.product_name}`,
          ku: `${item.product_name} هەڵوەشێنرایەوە`,
          en: `Cancelled ${item.product_name}`,
        }
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to remove item");
    } finally {
      setBusy(false);
    }
  }

  async function submitEditItem(e: React.FormEvent) {
    e.preventDefault();
    if (!editingItem || !orderId) return;
    setBusy(true);
    setError(null);
    try {
      const next = await posApi.updateItem(orderId, editingItem.id, {
        quantity: editQty,
        notes: editNotes.trim() || null,
      });
      setSessionState(next);
      setEditingItem(null);
      showToast(`Updated ${editingItem.product_name}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save item changes");
    } finally {
      setBusy(false);
    }
  }

  async function handleSendToKitchen() {
    if (!orderId) return;
    setBusy(true);
    setError(null);
    try {
      const next = await posApi.sendToKitchen(orderId);
      setSessionState(next);
      showToast(
        next.sentCount
          ? `Sent ${next.sentCount} new item(s) to Kitchen`
          : "All active items are already in Kitchen"
      );
      if (next.sentCount) {
        const tblNo = String(next.table?.table_number ?? sessionState?.table?.table_number ?? "");
        pushNotification(
          "Sent to Kitchen",
          `${next.sentCount} new item(s) sent on ${String(next.ticket?.ticket_number ?? "ticket")}.`,
          "kitchen",
          {
            ar: tblNo
              ? `تم إرسال ${next.sentCount} طلب إلى المطبخ لطاولة ${tblNo}`
              : `تم إرسال ${next.sentCount} طلب إلى المطبخ`,
            ku: tblNo
              ? `${next.sentCount} داواکاری نێردرا بۆ چێشتخانە بۆ مێزی ${tblNo}`
              : `${next.sentCount} داواکاری نێردرا بۆ چێشتخانە`,
            en: `Sent ${next.sentCount} items to kitchen`,
          }
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send to kitchen");
    } finally {
      setBusy(false);
    }
  }

  async function applyDiscountAndTax(nextDiscount?: string, nextTax?: string) {
    if (!orderId) return;
    const d = Math.max(0, Number(nextDiscount ?? discountInput) || 0);
    const t = Math.max(0, Number(nextTax ?? taxInput) || 0);
    try {
      const next = await posApi.updateTotals(orderId, {
        discount_amount: d,
        tax_amount: t,
      });
      setSessionState(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update totals");
    }
  }

  async function handleCustomerChange(nextCustomerId: string) {
    if (!orderId) return;
    try {
      const next = await posApi.updateTotals(orderId, {
        customer_id: nextCustomerId || null,
      });
      setSessionState(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update customer");
    }
  }

  function openPaymentModal() {
    if (!sessionState?.summary) return;
    const remaining = sessionState.summary.remaining_balance;
    const defaultPm = paymentMethods[0]?.id ? String(paymentMethods[0].id) : "";
    setPaymentLegs([
      {
        id: `leg-${Date.now()}`,
        payment_method_id: defaultPm,
        amount: remaining.toFixed(2),
        reference_number: "",
      },
    ]);
    setPaymentOpen(true);
  }

  function openPrePaymentBill() {
    const summary = sessionState?.summary;
    if (!sessionState || !summary || summary.item_count === 0) return;
    const customerId = String(sessionState.order?.customer_id ?? "");
    const customer = customers.find((entry) => String(entry.id) === customerId);
    flushSync(() => {
      setReceipt({
        sale_number: "",
        order_number: String(sessionState.order?.order_number ?? ""),
        sold_at: new Date().toLocaleString(),
        tableLabel: `${t("pos.table")} ${String(sessionState.table?.table_number ?? "")}`,
        items: sessionState.items.filter((item) => item.status !== "cancelled"),
        subtotal: summary.subtotal,
        discount: summary.discount_amount,
        tax: summary.tax_amount,
        total: summary.total_amount,
        paid: summary.paid_amount,
        balanceDue: summary.remaining_balance,
        changeDue: 0,
        fullyPaid: false,
        isPrePaymentBill: true,
        customerName: customer ? String(customer.full_name) : undefined,
      });
    });
    printReceiptPage(() => setReceipt(null));
  }

  function printReceiptPage(afterPrint?: () => void) {
    const receiptElement = document.querySelector<HTMLElement>(".pos-receipt");
    if (!receiptElement) {
      throw new Error("Receipt content is unavailable for printing");
    }

    document.body.classList.add("printing-pos-receipt");
    const receiptHeightMm = Math.ceil(
      (receiptElement.getBoundingClientRect().height * 25.4) / 96 + 6
    );
    const printPageStyle = document.createElement("style");
    printPageStyle.textContent =
      `@media print { @page { size: 80mm ${receiptHeightMm}mm; margin: 3mm; } }`;
    document.head.appendChild(printPageStyle);
    const cleanup = () => {
      document.body.classList.remove("printing-pos-receipt");
      printPageStyle.remove();
      window.removeEventListener("afterprint", cleanup);
      afterPrint?.();
    };
    window.addEventListener("afterprint", cleanup);
    window.print();
  }

  function addPaymentLeg() {
    const remaining = sessionState?.summary?.remaining_balance ?? 0;
    const allocated = paymentLegs.reduce((s, l) => s + (Number(l.amount) || 0), 0);
    const left = Math.max(0, remaining - allocated);
    const fallbackPm =
      paymentMethods[1]?.id || paymentMethods[0]?.id || "";
    setPaymentLegs((prev) => [
      ...prev,
      {
        id: `leg-${Date.now()}-${prev.length}`,
        payment_method_id: String(fallbackPm),
        amount: left.toFixed(2),
        reference_number: "",
      },
    ]);
  }

  async function handleCompletePayment() {
    if (!orderId || paying) return;
    const validLegs = paymentLegs
      .map((l) => ({
        payment_method_id: l.payment_method_id || null,
        amount: Number(l.amount) || 0,
        reference_number: l.reference_number.trim() || null,
      }))
      .filter((l) => l.amount > 0);

    if (validLegs.length === 0) {
      setError("Enter a valid payment amount greater than zero.");
      return;
    }

    setPaying(true);
    setError(null);
    try {
      const result = await posApi.payOrder(orderId, {
        discount_amount: Math.max(0, Number(discountInput) || 0),
        tax_amount: Math.max(0, Number(taxInput) || 0),
        payments: validLegs,
      });

      const tableNum = String(result.table?.table_number ?? "");
      const custId = String(result.order?.customer_id ?? "");
      const cust = customers.find((c) => String(c.id) === custId);

      setPaymentOpen(false);

      if (result.fullyPaid) {
        pushNotification(
          `Payment Completed · Table ${tableNum}`,
          `Total ${formatMoney(result.summary?.total_amount)} paid. Table released.`,
          "payment",
          {
            ar: `تم إتمام الدفع لطاولة ${tableNum}`,
            ku: `پارەدان بۆ مێزی ${tableNum} تەواوبوو`,
            en: `Payment completed for table ${tableNum}`,
          }
        );
        setReceipt({
          sale_number: String(result.sale?.sale_number ?? ""),
          order_number: String(result.order?.order_number ?? ""),
          sold_at: new Date().toLocaleString(
            lang === "ar" ? "ar-IQ" : lang === "ku" ? "ku-IQ" : "en-US"
          ),
          tableLabel: `${t("pos.table")} ${tableNum}`,
          items: result.items.filter((i) => i.status !== "cancelled"),
          subtotal: result.summary?.subtotal ?? 0,
          discount: result.summary?.discount_amount ?? 0,
          tax: result.summary?.tax_amount ?? 0,
          total: result.summary?.total_amount ?? 0,
          paid: result.summary?.paid_amount ?? 0,
          balanceDue: result.summary?.remaining_balance ?? 0,
          changeDue: result.changeAmount ?? 0,
          fullyPaid: true,
          customerName: cust ? String(cust.full_name) : undefined,
        });
        setActiveTableId("");
        setSessionState(null);
        setStoredJson(ACTIVE_TABLE_KEY, "");
        await refreshOverview();
      } else {
        setSessionState(result);
        showToast(
          `Partial payment recorded. Remaining balance: ${formatMoney(
            result.summary?.remaining_balance
          )}`
        );
        pushNotification(
          "Partial Payment Recorded",
          `Remaining balance: ${formatMoney(result.summary?.remaining_balance)}`,
          "payment",
          {
            ar: "تم تسجيل دفعة جزئية",
            ku: "پارەدانی بەشەکی تۆمارکرا",
            en: "Partial payment recorded",
          }
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Payment failed");
    } finally {
      setPaying(false);
    }
  }

  function getPaymentIcon(pm: Row) {
    const key = String(pm.code ?? pm.name ?? "").toLowerCase();
    if (key.includes("card")) return CreditCard;
    if (key.includes("online")) return Globe;
    return Banknote;
  }

  // =========================================================================
  // VIEW 1: TABLE FLOOR SELECTION SCREEN
  // =========================================================================
  if (!activeTableId || !sessionState?.order) {
    const occupiedCount = tablesOverview.filter((t) => t.status === "occupied" || t.active_order).length;
    const availableCount = tablesOverview.filter((t) => t.status === "available" && !t.active_order).length;
    const reservedCount = tablesOverview.filter((t) => t.status === "reserved" && !t.active_order).length;
    const cleaningCount = tablesOverview.filter((t) => t.status === "cleaning" && !t.active_order).length;

    const filteredTables = tablesOverview.filter((tbl) => {
      const effectiveStatus = tbl.active_order ? "occupied" : tbl.status;
      if (tableStatusFilter !== "all" && effectiveStatus !== tableStatusFilter) return false;
      const q = tableSearch.trim().toLowerCase();
      if (
        q &&
        !tbl.table_number.toLowerCase().includes(q) &&
        !tbl.area_name.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    const filterPills = [
      { id: "all", label: "All", count: tablesOverview.length },
      { id: "available", label: t("pos.available"), count: availableCount },
      { id: "occupied", label: t("pos.occupied"), count: occupiedCount },
      { id: "reserved", label: t("floor.reserved", "Reserved"), count: reservedCount },
      { id: "cleaning", label: t("floor.cleaning", "Cleaning"), count: cleaningCount },
    ];

    return (
      <div className="space-y-4">
        {toast && (
          <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 shadow-lg">
            <CheckCircle2 className="h-4 w-4" />
            <span>{toast}</span>
          </div>
        )}

        <div className="flex flex-col gap-3 rounded-2xl border border-[var(--border)] bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#1a120d]">
                {t("pos.selectTableTitle")}
              </h2>
              <p className="text-xs text-[#7c6a5c]">
                {availableCount} {t("pos.available")} · {occupiedCount} {t("pos.activeOccupied")}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute start-2.5 top-2.5 h-3.5 w-3.5 text-[#9a897a]" />
                <input
                  value={tableSearch}
                  onChange={(e) => setTableSearch(e.target.value)}
                  placeholder="Search table or area..."
                  className="w-44 rounded-xl border border-[var(--border)] bg-[var(--background)] py-1.5 ps-8 pe-3 text-xs outline-none focus:border-[var(--accent)] sm:w-52"
                />
              </div>
              <button
                type="button"
                disabled={loading || busy}
                onClick={() => refreshOverview()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--accent-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--accent)] hover:opacity-90"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
                {t("pos.refreshTables")}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {filterPills.map((pill) => {
              const active = tableStatusFilter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setTableStatusFilter(pill.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                    active
                      ? "border-[var(--accent)] bg-[var(--accent)] text-white shadow-sm"
                      : "border-[var(--border)] bg-[#faf7f2] text-[#5e4d3f] hover:border-[var(--accent)]/50"
                  }`}
                >
                  <span>{pill.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold ${
                      active ? "bg-white/25 text-white" : "bg-black/5 text-[#4a372a]"
                    }`}
                  >
                    {pill.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <ProfessionalLoadingScreen message="Loading dining tables" />
        ) : filteredTables.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border)] bg-white p-14 text-center">
            <Armchair className="mx-auto h-10 w-10 text-[#b5a799]" />
            <p className="mt-3 text-sm font-semibold text-[#1a120d]">
              {tablesOverview.length === 0 ? t("pos.noTables") : "No tables match this filter"}
            </p>
            <p className="mt-1 text-xs text-[#7c6a5c]">
              {tablesOverview.length === 0
                ? t("pos.noTablesHint")
                : "Try selecting another status filter or clearing the search."}
            </p>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {filteredTables.map((tbl) => {
              const isOccupied = tbl.status === "occupied" || Boolean(tbl.active_order);
              const isReserved = tbl.status === "reserved" && !isOccupied;
              const isCleaning = tbl.status === "cleaning" && !isOccupied;
              const isAvailable = tbl.status === "available" && !isOccupied;
              const isUpdating = statusUpdatingId === tbl.id;
              const effectiveStatus = isOccupied ? "occupied" : tbl.status;

              const cardStyle = isOccupied
                ? "border-rose-200 border-t-rose-500 bg-gradient-to-b from-rose-50/80 to-white hover:border-rose-400"
                : isReserved
                ? "border-amber-200 border-t-amber-400 bg-gradient-to-b from-amber-50/80 to-white hover:border-amber-400"
                : isCleaning
                ? "border-sky-200 border-t-sky-400 bg-gradient-to-b from-sky-50/80 to-white hover:border-sky-400"
                : "border-emerald-200 border-t-emerald-500 bg-gradient-to-b from-emerald-50/60 to-white hover:border-[var(--accent)]";
              const badgeStyle = isOccupied
                ? "bg-rose-100 text-rose-700"
                : isReserved
                ? "bg-amber-100 text-amber-800"
                : isCleaning
                ? "bg-sky-100 text-sky-700"
                : "bg-emerald-100 text-emerald-700";

              return (
                <div
                  key={tbl.id}
                  className={`flex flex-col justify-between overflow-hidden rounded-2xl border border-t-4 p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md ${cardStyle}`}
                >
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => selectTable(tbl)}
                    className="w-full text-start disabled:opacity-60"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-lg font-bold text-[#1a120d]">
                          {t("pos.table")} {tbl.table_number}
                        </div>
                        <div className="text-xs text-[#7c6a5c]">{tbl.area_name}</div>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold capitalize ${badgeStyle}`}
                      >
                        {isOccupied ? t("pos.occupied") : t(`floor.${tbl.status}`, tbl.status)}
                      </span>
                    </div>

                    {tbl.active_order ? (
                      <div className="mt-3 space-y-1 rounded-xl border border-rose-200/80 bg-white/95 p-2.5 text-xs">
                        <div className="flex items-center justify-between font-semibold text-[#1a120d]">
                          <span className="font-mono">{tbl.active_order.order_number}</span>
                          <span className="font-bold text-[var(--accent)]">
                            {formatMoney(tbl.active_order.total_amount)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-[#7c6a5c]">
                          <span>
                            {tbl.active_order.item_count} {t("pos.items")}
                          </span>
                          <span className="font-semibold text-rose-700">
                            {t("pos.continueEditing")}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="mt-3 flex items-center justify-between border-t border-black/5 pt-2.5 text-xs text-[#6c5848]">
                        <span className="inline-flex items-center gap-1">
                          <Users className="h-3.5 w-3.5" />
                          {tbl.capacity} {t("pos.seats")}
                        </span>
                        <span className="font-semibold text-[var(--accent)]">
                          {t("pos.openTable")}
                        </span>
                      </div>
                    )}
                  </button>

                  {/* Quick Table Status Controls (Change busy status / Make Available) */}
                  <div className="mt-3 flex items-center gap-1.5 border-t border-black/5 pt-2.5">
                    {!isAvailable && (
                      <button
                        type="button"
                        disabled={isUpdating}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleTableStatusChange(tbl, "available");
                        }}
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-600 px-2 py-1.5 text-[11px] font-bold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        {isUpdating ? "..." : "Make Available"}
                      </button>
                    )}
                    <select
                      aria-label={`Change status for Table ${tbl.table_number}`}
                      disabled={isUpdating}
                      value={effectiveStatus}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => {
                        e.stopPropagation();
                        void handleTableStatusChange(tbl, e.target.value);
                      }}
                      className={`${
                        isAvailable ? "w-full" : "w-28"
                      } rounded-lg border border-[var(--border)] bg-white px-2 py-1.5 text-[11px] font-semibold text-[#4a372a] outline-none focus:border-[var(--accent)] disabled:opacity-50`}
                    >
                      <option value="available">Available</option>
                      <option value="occupied">Busy / Occupied</option>
                      <option value="reserved">Reserved</option>
                      <option value="cleaning">Cleaning</option>
                    </select>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Receipt Modal after closing table */}
        {receipt && createPortal(
          <div className="pos-receipt-modal fixed inset-0 z-50 flex items-center justify-center bg-[var(--sidebar-bg)]/65 p-4 backdrop-blur-sm">
            <div
              className="pos-receipt w-full max-w-md overflow-hidden rounded-[26px] border border-[var(--border)] bg-[var(--surface)] shadow-[0_28px_90px_-28px_rgba(27,18,12,0.8)]"
              dir={dir}
              role="dialog"
              aria-modal="true"
              aria-label={t("pos.receipt")}
            >
              <div className="pos-receipt-modal-header flex items-start justify-between gap-4 bg-[var(--sidebar-bg)] px-5 py-5 text-[var(--sidebar-fg)] sm:px-6">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="pos-receipt-logo relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-white/20 bg-[var(--accent-soft)] shadow-inner">
                    <span className="pos-receipt-logo-fallback text-center text-[10px] font-black leading-tight text-[var(--sidebar-bg)]">
                      Leggero
                      <br />
                      Cafe
                    </span>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={CAFE_LOGO_URL}
                      alt="Leggero Cafe"
                      className="absolute inset-0 h-full w-full object-cover"
                      onError={(event) => {
                        event.currentTarget.style.display = "none";
                      }}
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-lg font-bold tracking-tight">{t("app.name")}</div>
                  </div>
                </div>
                <div className="flex shrink-0 items-start gap-2">
                  <div className={`pos-receipt-status flex max-w-[150px] items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[11px] font-semibold leading-tight ${receipt.isPrePaymentBill ? "border-amber-300/30 bg-amber-400/10 text-amber-100" : "border-emerald-300/25 bg-emerald-400/10 text-[#d1f3dc]"}`}>
                    {receipt.isPrePaymentBill ? (
                      <AlertCircle className="h-4 w-4 shrink-0" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                    )}
                    <span>{t(receipt.isPrePaymentBill ? "pos.paymentPending" : "pos.paymentComplete")}</span>
                  </div>
                  <button
                    type="button"
                    aria-label={t("common.close")}
                    onClick={() => setReceipt(null)}
                    className="pos-receipt-close rounded-lg p-1.5 text-white/70 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <article className="pos-receipt-paper max-h-[min(64vh,560px)] overflow-y-auto px-5 py-5 text-[13px] leading-relaxed text-[var(--foreground)] sm:px-6">
                <header className="pos-receipt-brand flex items-center justify-between border-b border-dashed border-[var(--border)] pb-3">
                  <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[var(--accent)]">
                    {t(receipt.isPrePaymentBill ? "pos.orderBill" : "pos.receipt")}
                  </div>
                  <div className="text-xs font-medium text-[var(--foreground-muted)]">{receipt.sold_at}</div>
                </header>

                <div className="pos-receipt-meta mt-4 rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]/70 p-3.5">
                  <div className="grid grid-cols-2 gap-3">
                    {receipt.sale_number && (
                      <div className="min-w-0">
                        <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--foreground-muted)]">
                          {t("pos.saleNumber")}
                        </div>
                        <div className="mt-0.5 truncate font-mono text-sm font-semibold text-[var(--foreground)]">
                          {receipt.sale_number}
                        </div>
                      </div>
                    )}
                    {receipt.order_number && (
                      <div className="min-w-0">
                        <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--foreground-muted)]">
                          {t("pos.orderNumber")}
                        </div>
                        <div className="mt-0.5 truncate font-mono text-sm font-semibold text-[var(--foreground)]">
                          {receipt.order_number}
                        </div>
                      </div>
                    )}
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-[var(--border)] pt-2.5 text-xs font-medium text-[var(--foreground-muted)]">
                    <span>{receipt.tableLabel}</span>
                    {receipt.customerName && (
                      <>
                        <span className="text-[var(--foreground-muted)]" aria-hidden="true">·</span>
                        <span>{t("pos.customer")}: {receipt.customerName}</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="pos-receipt-items mt-4 space-y-0">
                  {receipt.items.map((item) => (
                    <div key={item.id} className="flex items-start justify-between gap-4 border-b border-[var(--border)] py-2.5 last:border-0">
                      <span className="min-w-0">
                        <span className="me-2 inline-flex min-w-6 justify-center rounded-md bg-[var(--accent-soft)] px-1.5 py-0.5 text-[11px] font-bold text-[var(--accent)]">
                          {item.quantity}×
                        </span>
                        <span className="font-medium text-[var(--foreground)]">{item.product_name}</span>
                      </span>
                      <span className="shrink-0 pt-0.5 font-mono text-xs font-semibold tabular-nums text-[var(--foreground)]">
                        {formatMoney(item.total_price)}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="pos-receipt-totals mt-3 space-y-1.5 border-t border-dashed border-[var(--border)] pt-3">
                  <div className="flex justify-between text-xs text-[var(--foreground-muted)]">
                    <span>{t("pos.subtotal")}</span>
                    <span>{formatMoney(receipt.subtotal)}</span>
                  </div>
                  {receipt.discount > 0 && (
                    <div className="flex justify-between text-xs text-[var(--foreground-muted)]">
                      <span>{t("pos.discount")}</span>
                      <span>-{formatMoney(receipt.discount)}</span>
                    </div>
                  )}
                  {receipt.tax > 0 && (
                    <div className="flex justify-between text-xs text-[var(--foreground-muted)]">
                      <span>{t("pos.tax")}</span>
                      <span>{formatMoney(receipt.tax)}</span>
                    </div>
                  )}
                  {receipt.isPrePaymentBill && receipt.paid > 0 && (
                    <div className="flex justify-between text-xs text-[var(--foreground-muted)]">
                      <span>{t("pos.paidAmount")}</span>
                      <span>{formatMoney(receipt.paid)}</span>
                    </div>
                  )}
                  <div className="pos-receipt-grand-total flex items-center justify-between gap-3 rounded-xl bg-[var(--sidebar-bg)] px-4 py-3 text-[var(--sidebar-fg)] shadow-sm">
                    <span className="text-sm font-semibold">
                      {t(receipt.isPrePaymentBill ? "pos.amountDue" : "pos.totalPaid")}
                    </span>
                    <span className="shrink-0 font-mono text-lg font-bold tabular-nums">
                      {formatMoney(receipt.isPrePaymentBill ? receipt.balanceDue : receipt.total)}
                    </span>
                  </div>
                  {receipt.changeDue > 0 && (
                    <div className="flex justify-between px-1 pt-1 text-xs font-semibold text-emerald-800">
                      <span>{t("pos.changeDue")}</span>
                      <span>{formatMoney(receipt.changeDue)}</span>
                    </div>
                  )}
                </div>

                <footer className="pos-receipt-footer mt-4 border-t border-dashed border-[var(--border)] pt-3 text-center text-xs font-semibold text-[var(--foreground-muted)]">
                  {t("pos.thankYou")}
                </footer>
              </article>

              <div className="pos-receipt-modal-actions flex gap-3 border-t border-[var(--border)] bg-[var(--surface)] px-5 py-4 sm:px-6">
                <button
                  type="button"
                  onClick={() => printReceiptPage(receipt.isPrePaymentBill ? () => setReceipt(null) : undefined)}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-3 text-sm font-bold text-white shadow-[0_5px_14px_-5px_rgba(55,35,22,0.6)] transition-colors hover:bg-[var(--accent-hover)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                >
                  <Printer className="h-4 w-4" />
                  {t("common.print")}
                </button>
                <button
                  type="button"
                  onClick={() => setReceipt(null)}
                  className="flex flex-1 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-sm font-semibold text-[var(--foreground)] transition-colors hover:bg-[var(--accent-soft)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                >
                  {t("common.done")}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
      </div>
    );
  }

  // =========================================================================
  // VIEW 2: ACTIVE PERSISTENT TABLE SCREEN (3 SECTIONS: A, B, C)
  // =========================================================================
  const summary = sessionState.summary!;
  const activeItems = sessionState.items || [];
  const tableNumber = String(sessionState.table?.table_number ?? "");
  const orderNumber = String(sessionState.order?.order_number ?? "");
  const openedAt = sessionState.session?.opened_at
    ? new Date(String(sessionState.session.opened_at)).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";

  return (
    <div className="space-y-4">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 shadow-lg">
          <CheckCircle2 className="h-4 w-4" />
          <span>{toast}</span>
        </div>
      )}

      {/* Persistent Session Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--sidebar-bg)] px-5 py-3.5 text-white shadow-md">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={backToTables}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-xs font-semibold text-white hover:bg-white/20"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {t("pos.allTables")}
          </button>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-base font-bold">
                {t("pos.table")} {tableNumber}
              </span>
              <span className="rounded-full bg-[var(--accent)] px-2.5 py-0.5 font-mono text-[11px] font-semibold">
                {orderNumber}
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  summary.item_count > 0
                    ? "bg-rose-500/20 text-rose-200"
                    : "bg-emerald-500/20 text-emerald-300"
                }`}
              >
                {summary.item_count > 0 ? t("pos.activeSession") : t("pos.availableNoItems")}
              </span>
            </div>
            <div className="mt-0.5 flex items-center gap-2 text-[11px] text-[#cbbcae]">
              {openedAt && (
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3 w-3" /> {t("pos.opened")} {openedAt}
                </span>
              )}
              <span>&middot;</span>
              <span>{t("pos.autoSaved")}</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Active table status"
            value={String(sessionState.table?.status ?? "available")}
            disabled={statusUpdatingId === activeTableId}
            onChange={(e) => {
              const found = tablesOverview.find((tb) => tb.id === activeTableId);
              const target: PosTableOverview = found || {
                id: activeTableId,
                table_number: tableNumber,
                capacity: Number(sessionState.table?.capacity) || 4,
                status: String(sessionState.table?.status ?? "available"),
                area_name: "",
                active_session: null,
                active_order: summary.item_count
                  ? {
                      id: orderId,
                      order_number: orderNumber,
                      status: String(sessionState.order?.status ?? "pending"),
                      item_count: summary.item_count,
                      total_amount: summary.total_amount,
                      paid_amount: summary.paid_amount,
                      remaining_balance: summary.remaining_balance,
                    }
                  : null,
              };
              void handleTableStatusChange(target, e.target.value);
            }}
            className="rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-xs font-semibold text-white outline-none"
          >
            <option value="available" className="text-black">
              Available
            </option>
            <option value="occupied" className="text-black">
              Busy / Occupied
            </option>
            <option value="reserved" className="text-black">
              Reserved
            </option>
            <option value="cleaning" className="text-black">
              Cleaning
            </option>
          </select>

          {String(sessionState.table?.status ?? "") !== "available" && (
            <button
              type="button"
              disabled={statusUpdatingId === activeTableId}
              onClick={() => {
                const found = tablesOverview.find((tb) => tb.id === activeTableId);
                const target: PosTableOverview = found || {
                  id: activeTableId,
                  table_number: tableNumber,
                  capacity: Number(sessionState.table?.capacity) || 4,
                  status: String(sessionState.table?.status ?? "occupied"),
                  area_name: "",
                  active_session: null,
                  active_order: summary.item_count
                    ? {
                        id: orderId,
                        order_number: orderNumber,
                        status: String(sessionState.order?.status ?? "pending"),
                        item_count: summary.item_count,
                        total_amount: summary.total_amount,
                        paid_amount: summary.paid_amount,
                        remaining_balance: summary.remaining_balance,
                      }
                    : null,
                };
                void handleTableStatusChange(target, "available");
              }}
              className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Make Available
            </button>
          )}

          <select
            value={String(sessionState.order?.customer_id ?? "")}
            onChange={(e) => handleCustomerChange(e.target.value)}
            className="rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-xs font-medium text-white outline-none"
            aria-label="Customer"
          >
            <option value="" className="text-black">
              {t("pos.walkIn")}
            </option>
            {customers.map((c) => (
              <option key={String(c.id)} value={String(c.id)} className="text-black">
                {String(c.full_name)}
              </option>
            ))}
          </select>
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

      {/* THREE CLEAR SECTIONS: A (Current Order) | B (Product Selection) | C (Order Summary) */}
      <div className="grid gap-4 xl:grid-cols-[340px_1fr_320px]">
        {/* =============================================================== */}
        {/* SECTION A: CURRENT ORDER                                        */}
        {/* =============================================================== */}
        <section className="flex flex-col overflow-hidden rounded-2xl border border-[#e3d8c9] bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-[#e3d8c9] bg-[#f8f4ee] px-4 py-3">
            <div>
              <h2 className="text-sm font-bold text-[#1a120d]">{t("pos.sectionA")}</h2>
              <p className="text-[11px] text-[#7c6a5c]">
                {summary.item_count} {t("pos.activeItems")} · {summary.unsent_count} {t("pos.unsent")}
              </p>
            </div>
            {summary.unsent_count > 0 && (
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                {summary.unsent_count} {t("pos.new")}
              </span>
            )}
          </div>

          <div className="space-y-1.5 border-b border-[var(--border)] bg-[var(--surface)] px-4 py-2.5">
            <p className="text-[10px] font-bold uppercase tracking-wide text-[var(--foreground-muted)]">
              {t("pos.itemStatuses")}
            </p>
            <div className="flex flex-wrap gap-1">
              {ITEM_STATUS_KEYS.map(({ status, key }) => (
                <span
                  key={status}
                  className={`rounded-full border px-2 py-0.5 text-[9px] font-semibold ${ITEM_STATUS_STYLES[status]}`}
                >
                  {t(key)}
                </span>
              ))}
            </div>
          </div>

          <div className="max-h-[540px] flex-1 divide-y divide-[#f0e9df] overflow-y-auto px-4">
            {activeItems.length === 0 ? (
              <div className="py-16 text-center">
                <ShoppingBag className="mx-auto h-8 w-8 text-[#d2c4b1]" />
                <p className="mt-2 text-xs font-medium text-[#7c6a5c]">
                  {t("pos.noItemsYet")}
                </p>
              </div>
            ) : (
              activeItems.map((item) => {
                const badge = itemStatusBadge(item, t);
                const isLocked = item.status === "served" || item.status === "cancelled";
                return (
                  <div
                    key={item.id}
                    className={`py-3 ${item.status === "cancelled" ? "opacity-55" : ""}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div
                          className={`text-sm font-semibold text-[#1a120d] ${
                            item.status === "cancelled" ? "line-through" : ""
                          }`}
                        >
                          {item.product_name}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badge.cls}`}
                          >
                            {badge.label}
                          </span>
                          <span className="text-[11px] text-[#7c6a5c]">
                            {formatMoney(item.unit_price)} ea
                          </span>
                        </div>
                        {item.notes && (
                          <div className="mt-1 rounded-lg bg-[#faf7f2] px-2 py-1 text-[11px] text-[#5e3f2a]">
                            {item.notes}
                          </div>
                        )}
                      </div>

                      <div className="text-right font-bold text-[#6f4e37] text-sm">
                        {formatMoney(item.total_price)}
                      </div>
                    </div>

                    {!isLocked && (
                      <div className="mt-2 flex items-center justify-between">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => changeItemQty(item, -1)}
                            className="rounded-lg border border-[#e3d8c9] p-1 hover:bg-[#efe8dd] disabled:opacity-40"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="w-7 text-center text-xs font-bold">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => changeItemQty(item, 1)}
                            className="rounded-lg border border-[#e3d8c9] p-1 hover:bg-[#efe8dd] disabled:opacity-40"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setEditingItem(item);
                              setEditQty(item.quantity);
                              setEditNotes(item.notes || "");
                            }}
                            className="rounded-lg p-1.5 text-[#6c5848] hover:bg-[#efe8dd]"
                            title="Edit notes & quantity"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleRemoveItem(item)}
                            className="rounded-lg p-1.5 text-[#6c5848] hover:bg-rose-50 hover:text-rose-600"
                            title={item.kitchen_submitted ? "Cancel item" : "Remove item"}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* =============================================================== */}
        {/* SECTION B: PRODUCT SELECTION                                    */}
        {/* =============================================================== */}
        <section className="space-y-3">
          <div className="rounded-2xl border border-[#e3d8c9] bg-white p-4 shadow-sm">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#1a120d]">{t("pos.sectionB")}</h2>
              <span className="text-[11px] text-[#7c6a5c]">
                {t("pos.tapToAdd")}
              </span>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9a897a]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("pos.searchMenu")}
                className="w-full rounded-xl border border-[#e3d8c9] bg-[#f6f1ea] py-2 pl-10 pr-3 text-sm outline-none focus:border-[#6f4e37]"
              />
            </div>

            <div className="mt-3 flex gap-2 overflow-x-auto pb-0.5">
              <button
                type="button"
                onClick={() => setSelectedCategory("all")}
                className={`shrink-0 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                  selectedCategory === "all"
                    ? "border-[#6f4e37] bg-[#6f4e37] text-white"
                    : "border-[#e3d8c9] bg-[#faf7f2] text-[#4a372a] hover:bg-[#efe8dd]"
                }`}
              >
                {t("common.all")} ({categoryCounts.all || 0})
              </button>
              {categories.map((cat) => {
                const id = String(cat.id);
                const active = selectedCategory === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setSelectedCategory(id)}
                    className={`shrink-0 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                      active
                        ? "border-[#6f4e37] bg-[#6f4e37] text-white"
                        : "border-[#e3d8c9] bg-[#faf7f2] text-[#4a372a] hover:bg-[#efe8dd]"
                    }`}
                  >
                    {String(cat.name)} ({categoryCounts[id] || 0})
                  </button>
                );
              })}
            </div>
          </div>

          {filteredProducts.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#d6cab9] bg-white p-12 text-center">
              <Coffee className="mx-auto h-8 w-8 text-[#b5a799]" />
              <p className="mt-2 text-sm font-medium text-[#1a120d]">No products found</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {filteredProducts.map((product) => {
                const pid = String(product.id);
                const imageUrl = productImages[pid];
                const optionCount = variants.filter(
                  (v) => String(v.product_id) === pid && v.is_active !== false
                ).length;
                const hasAddons = addonGroups.some(
                  (group) =>
                    (!group.product_id || String(group.product_id) === pid) &&
                    addons.some(
                      (addon) =>
                        String(addon.group_id) === String(group.id) &&
                        addon.is_available !== false
                    )
                );
                const hasOptions = optionCount > 0 || hasAddons;
                return (
                  <div
                    key={pid}
                    className="group flex flex-col justify-between overflow-hidden rounded-2xl border border-[#e3d8c9] bg-white shadow-sm transition-all hover:border-[#b9a189] hover:shadow-md"
                  >
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void quickAddProduct(product)}
                      className="text-left"
                    >
                      <div className="relative h-28 w-full overflow-hidden bg-gradient-to-br from-[#f3ede3] to-[#e9dfd0]">
                        {imageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={imageUrl}
                            alt={String(product.name)}
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-[#6f4e37]/70">
                            <Coffee className="h-8 w-8" />
                          </div>
                        )}
                        {hasOptions && (
                          <span className="absolute end-2 top-2 rounded-full bg-[var(--accent)] px-2 py-0.5 text-[10px] font-bold text-white shadow">
                            Customize
                          </span>
                        )}
                      </div>
                      <div className="px-3 pt-2.5">
                        <div className="line-clamp-2 text-sm font-semibold text-[#1a120d]">
                          {String(product.name)}
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center justify-between px-3 pb-3 pt-2">
                      <span className="text-sm font-bold text-[#6f4e37]">
                        {formatMoney(product.base_price)}
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => openCustomizeModal(product)}
                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)] text-white shadow-sm transition hover:bg-[var(--accent-hover)] hover:shadow-md disabled:opacity-50"
                        title="Customize item"
                        aria-label={`Customize ${String(product.name)}`}
                      >
                        <SlidersHorizontal className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* =============================================================== */}
        {/* SECTION C: ORDER SUMMARY & ACTIONS                              */}
        {/* =============================================================== */}
        <section className="flex h-fit flex-col overflow-hidden rounded-2xl border border-[#e3d8c9] bg-white shadow-md xl:sticky xl:top-20">
          <div className="border-b border-[#e3d8c9] bg-[#f8f4ee] px-4 py-3">
            <h2 className="text-sm font-bold text-[#1a120d]">{t("pos.sectionC")}</h2>
            <p className="text-[11px] text-[#7c6a5c]">
              {t("pos.liveTotals")}
            </p>
          </div>

          <div className="space-y-4 p-4 text-xs">
            {/* Discount & Tax controls */}
            <div className="grid grid-cols-2 gap-2.5">
              <label className="block">
                <span className="mb-1 block font-semibold text-[#6c5848]">{t("pos.discount")}</span>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={discountInput}
                  onChange={(e) => setDiscountInput(e.target.value)}
                  onBlur={() => applyDiscountAndTax()}
                  className="w-full rounded-xl border border-[#e3d8c9] bg-[#f6f1ea] px-3 py-2 text-sm outline-none focus:border-[#6f4e37]"
                />
              </label>
              <label className="block">
                <span className="mb-1 block font-semibold text-[#6c5848]">{t("pos.tax")}</span>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={taxInput}
                  onChange={(e) => setTaxInput(e.target.value)}
                  onBlur={() => applyDiscountAndTax()}
                  className="w-full rounded-xl border border-[#e3d8c9] bg-[#f6f1ea] px-3 py-2 text-sm outline-none focus:border-[#6f4e37]"
                />
              </label>
            </div>

            {/* Financial Breakdown */}
            <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-3.5 text-sm">
              <div className="flex justify-between text-[var(--foreground-muted)]">
                <span>{t("pos.subtotal")}</span>
                <span>{formatMoney(summary.subtotal)}</span>
              </div>
              <div className="flex justify-between text-[var(--foreground-muted)]">
                <span>{t("pos.discounts")}</span>
                <span>-{formatMoney(summary.discount_amount)}</span>
              </div>
              <div className="flex justify-between text-[var(--foreground-muted)]">
                <span>{t("pos.taxes")}</span>
                <span>{formatMoney(summary.tax_amount)}</span>
              </div>
              <div className="flex justify-between border-t border-[var(--border)] pt-2 text-base font-bold text-[var(--foreground)]">
                <span>{t("pos.total")}</span>
                <span>{formatMoney(summary.total_amount)}</span>
              </div>
              <div className="flex justify-between text-xs text-[var(--accent)]">
                <span>{t("pos.paidAmount")}</span>
                <span>{formatMoney(summary.paid_amount)}</span>
              </div>
              <div className="flex justify-between border-t border-dashed border-[var(--border)] pt-2 text-base font-bold text-[var(--accent)]">
                <span>{t("pos.remainingBalance")}</span>
                <span>{formatMoney(summary.remaining_balance)}</span>
              </div>
            </div>

            {/* Kitchen Sync Button */}
            <button
              type="button"
              disabled={busy || summary.unsent_count === 0}
              onClick={handleSendToKitchen}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--accent)] bg-[var(--accent-soft)] py-3 text-xs font-bold text-[var(--accent)] hover:bg-[var(--surface-muted)] disabled:opacity-45"
            >
              <ChefHat className="h-4 w-4" />
              {summary.unsent_count > 0
                ? `${t("pos.sendKitchen")} (${summary.unsent_count})`
                : t("pos.allSentKitchen")}
            </button>

            <button
              type="button"
              disabled={busy || summary.item_count === 0}
              onClick={openPrePaymentBill}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-white py-3 text-sm font-semibold text-[var(--foreground)] hover:bg-[var(--surface-muted)] disabled:opacity-40"
            >
              <Printer className="h-4 w-4" />
              {t("pos.printBill")}
            </button>

            {/* Proceed to Payment Button */}
            <button
              type="button"
              disabled={busy || summary.item_count === 0}
              onClick={openPaymentModal}
              className="w-full rounded-xl bg-[var(--accent)] py-3.5 text-sm font-bold text-white shadow-md hover:bg-[var(--accent-hover)] disabled:opacity-40"
            >
              {t("pos.proceedPayment")} · {formatMoney(summary.remaining_balance)}
            </button>
          </div>
        </section>
      </div>

      {/* ================================================================= */}
      {/* CUSTOMIZE PRODUCT MODAL (Variants, Grouped Addons, Qty, Notes)    */}
      {/* ================================================================= */}
      {customProduct && (() => {
        const cpid = String(customProduct.id);
        const prodVariants = variants.filter(
          (v) => String(v.product_id) === cpid && v.is_active !== false
        );
        const temperatureVariants = prodVariants.filter((v) =>
          /hot|cold|iced/i.test(String(v.name ?? ""))
        );
        const sizeVariants = prodVariants.filter(
          (v) => !/hot|cold|iced/i.test(String(v.name ?? ""))
        );
        const chosenVariant = sizeVariants.find((v) => String(v.id) === customVariantId);
        const chosenTemperature = temperatureVariants.find(
          (v) => String(v.id) === customTemperatureVariantId
        );
        const basePrice = Number(customProduct.base_price) || 0;
        const variantAdj = chosenVariant ? Number(chosenVariant.price_adjustment) || 0 : 0;
        const temperatureAdj = chosenTemperature
          ? Number(chosenTemperature.price_adjustment) || 0
          : 0;

        const applicableGroups = addonGroups
          .filter((g) => !g.product_id || String(g.product_id) === cpid)
          .map((g) => ({
            group: g,
            items: addons.filter(
              (a) => String(a.group_id) === String(g.id) && a.is_available !== false
            ),
          }))
          .filter((entry) => entry.items.length > 0);

        const ungroupedAddons = addons.filter(
          (a) => a.is_available !== false && !a.group_id
        );

        const addonsTotal = addons
          .filter((a) => customAddonIds.includes(String(a.id)))
          .reduce((s, a) => s + (Number(a.price) || 0), 0);
        const unitTotal = Math.max(0, basePrice + variantAdj + temperatureAdj + addonsTotal);
        const grandTotal = unitTotal * customQty;

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[1px]">
            <form
              onSubmit={submitCustomProduct}
              className="w-full max-w-lg overflow-hidden rounded-2xl border border-[var(--border)] bg-white shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--sidebar-bg)] px-5 py-4 text-white">
                <div>
                  <h3 className="text-base font-semibold">{String(customProduct.name)}</h3>
                  <p className="text-xs text-[#cbbcae]">
                    Base price: {formatMoney(basePrice)}
                    {variantAdj !== 0 && ` · Option: ${variantAdj > 0 ? "+" : ""}${formatMoney(variantAdj)}`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCustomProduct(null)}
                  className="rounded-lg p-1 text-[#cbbcae] hover:bg-white/10"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="max-h-[65vh] space-y-4 overflow-y-auto p-5 text-sm">
                {/* Size / variant options */}
                {sizeVariants.length > 0 && (
                  <div>
                    <label className="mb-1.5 flex items-center justify-between text-xs font-semibold text-[#4a372a]">
                      <span>Size / Option</span>
                      <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--accent)]">
                        Choose 1
                      </span>
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {sizeVariants.map((v) => {
                        const vid = String(v.id);
                        const active = customVariantId === vid;
                        const adj = Number(v.price_adjustment) || 0;
                        const resulting = Math.max(0, basePrice + adj);
                        return (
                          <button
                            key={vid}
                            type="button"
                            onClick={() => {
                              setCustomVariantId(vid);
                              setCustomOptionsError(null);
                            }}
                            className={`rounded-xl border px-3 py-2.5 text-start text-xs font-semibold transition-all ${
                              active
                                ? "border-[var(--accent)] bg-[var(--accent)] text-white shadow-sm"
                                : "border-[var(--border)] bg-[#faf7f2] text-[#4a372a] hover:border-[var(--accent)]/60"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span>{String(v.name)}</span>
                              <span className={active ? "text-white/95" : "text-[var(--accent)]"}>
                                {formatMoney(resulting)}
                              </span>
                            </div>
                            {adj !== 0 && (
                              <div className={`mt-0.5 text-[10px] ${active ? "text-white/80" : "text-[#7c6a5c]"}`}>
                                {adj > 0 ? `+${formatMoney(adj)}` : `-${formatMoney(Math.abs(adj))}`}
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Temperature options are kept in a separate control */}
                {temperatureVariants.length > 0 && (
                  <div>
                    <label className="mb-1.5 flex items-center justify-between text-xs font-semibold text-[#4a372a]">
                      <span>Hot / Cold</span>
                      <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--accent)]">
                        Choose 1
                      </span>
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {temperatureVariants.map((v) => {
                        const vid = String(v.id);
                        const active = customTemperatureVariantId === vid;
                        const adj = Number(v.price_adjustment) || 0;
                        const resulting = Math.max(0, basePrice + adj);
                        return (
                          <button
                            key={vid}
                            type="button"
                            onClick={() => {
                              setCustomTemperatureVariantId(vid);
                              setCustomOptionsError(null);
                            }}
                            className={`rounded-xl border px-3 py-2.5 text-xs font-semibold ${
                              active
                                ? "border-[var(--accent)] bg-[var(--accent)] text-white shadow-sm"
                                : "border-[var(--border)] bg-[#faf7f2] text-[#4a372a] hover:border-[var(--accent)]/60"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span>{String(v.name)}</span>
                              <span className={active ? "text-white/95" : "text-[var(--accent)]"}>
                                {formatMoney(resulting)}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Grouped Multi-Choice Add-on Groups */}
                {applicableGroups.map(({ group, items }) => {
                  const gid = String(group.id);
                  const maxSelect = Math.max(1, Number(group.max_select) || 1);
                  const minSelect = Math.max(Number(group.min_select) || 0, group.is_required === true ? 1 : 0);
                  const isSingle = maxSelect === 1;
                  const groupItemIds = items.map((a) => String(a.id));
                  const selectedInGroup = customAddonIds.filter((id) => groupItemIds.includes(id));

                  return (
                    <div key={gid}>
                      <label className="mb-1.5 flex items-center justify-between text-xs font-semibold text-[#4a372a]">
                        <span>
                          {String(group.name)}
                          {minSelect > 0 && (
                            <span className="ms-1 text-rose-600">*</span>
                          )}
                        </span>
                        <span className="rounded-full bg-[#f3ede3] px-2 py-0.5 text-[10px] font-semibold text-[#6c5848]">
                          {isSingle
                            ? `${minSelect > 0 ? "Choose" : "Optional"} 1`
                            : `${minSelect > 0 ? `Choose ${minSelect}–${maxSelect}` : `Up to ${maxSelect}`} (${selectedInGroup.length}/${maxSelect})`}
                        </span>
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        {items.map((a) => {
                          const aid = String(a.id);
                          const checked = customAddonIds.includes(aid);
                          const price = Number(a.price) || 0;
                          return (
                            <button
                              key={aid}
                              type="button"
                              onClick={() => {
                                setCustomOptionsError(null);
                                setCustomAddonIds((prev) => {
                                  if (isSingle) {
                                    const withoutGroup = prev.filter((id) => !groupItemIds.includes(id));
                                    return checked ? withoutGroup : [...withoutGroup, aid];
                                  }
                                  if (checked) return prev.filter((id) => id !== aid);
                                  if (selectedInGroup.length >= maxSelect) return prev;
                                  return [...prev, aid];
                                });
                              }}
                              className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs transition-all ${
                                checked
                                  ? "border-[var(--accent)] bg-[var(--accent-soft)] font-semibold text-[var(--accent)]"
                                  : "border-[var(--border)] bg-[#faf7f2] text-[#4a372a] hover:border-[var(--accent)]/50"
                              }`}
                            >
                              <span className="truncate">{String(a.name)}</span>
                              <span className="shrink-0 font-semibold">
                                {price > 0 ? `+${formatMoney(price)}` : "Free"}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}

                {/* Fallback ungrouped add-ons */}
                {ungroupedAddons.length > 0 && (
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-[#4a372a]">
                      Extras &amp; Modifiers
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {ungroupedAddons.slice(0, 12).map((a) => {
                        const aid = String(a.id);
                        const checked = customAddonIds.includes(aid);
                        const price = Number(a.price) || 0;
                        return (
                          <button
                            key={aid}
                            type="button"
                            onClick={() => {
                              setCustomOptionsError(null);
                              setCustomAddonIds((prev) =>
                                checked ? prev.filter((id) => id !== aid) : [...prev, aid]
                              );
                            }}
                            className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                              checked
                                ? "border-[var(--accent)] bg-[var(--accent-soft)] font-semibold text-[var(--accent)]"
                                : "border-[var(--border)] bg-[#faf7f2] text-[#4a372a]"
                            }`}
                          >
                            <span className="truncate">{String(a.name)}</span>
                            <span className="shrink-0">
                              {price > 0 ? `+${formatMoney(price)}` : "Free"}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Quantity */}
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#4a372a]">
                    Quantity
                  </label>
                  <div className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[#faf7f2] p-1">
                    <button
                      type="button"
                      onClick={() => setCustomQty((q) => Math.max(1, q - 1))}
                      className="rounded-lg bg-white p-2 hover:bg-[#efe8dd]"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="w-8 text-center font-bold">{customQty}</span>
                    <button
                      type="button"
                      onClick={() => setCustomQty((q) => q + 1)}
                      className="rounded-lg bg-white p-2 hover:bg-[#efe8dd]"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Special Instructions */}
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#4a372a]">
                    Special Instructions / Notes
                  </label>
                  <div className="relative">
                    <StickyNote className="pointer-events-none absolute start-3 top-3 h-4 w-4 text-[#9a897a]" />
                    <input
                      type="text"
                      value={customNotes}
                      onChange={(e) => setCustomNotes(e.target.value)}
                      placeholder="Hot / Cold, Double shot, Less ice, Oat milk..."
                      className="w-full rounded-xl border border-[var(--border)] bg-[#f6f1ea] py-2.5 ps-9 pe-3 text-sm outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-[var(--border)] bg-[#f8f4ee] px-5 py-3.5">
                <div className="text-xs text-[#6c5848]">
                  Unit: <strong className="text-[#1a120d]">{formatMoney(unitTotal)}</strong>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCustomProduct(null)}
                    className="rounded-xl border border-[var(--border)] bg-white px-4 py-2 text-xs font-semibold text-[#4a372a]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded-xl bg-[var(--accent)] px-5 py-2 text-xs font-bold text-white shadow-sm hover:bg-[var(--accent-hover)] disabled:opacity-50"
                  >
                    {busy ? "Adding..." : `Add to Order · ${formatMoney(grandTotal)}`}
                  </button>
                </div>
              </div>
              {customOptionsError && (
                <p role="alert" className="border-t border-rose-100 bg-rose-50 px-5 py-2.5 text-xs font-medium text-rose-700">
                  {customOptionsError}
                </p>
              )}
            </form>
          </div>
        );
      })()}

      {/* ================================================================= */}
      {/* EDIT EXISTING ORDER ITEM MODAL                                    */}
      {/* ================================================================= */}
      {editingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[1px]">
          <form
            onSubmit={submitEditItem}
            className="w-full max-w-sm overflow-hidden rounded-2xl border border-[#e3d8c9] bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#e3d8c9] bg-[#f8f4ee] px-5 py-4">
              <h3 className="text-sm font-semibold text-[#1a120d]">
                Edit {editingItem.product_name}
              </h3>
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="rounded-lg p-1 text-[#7c6a5c] hover:bg-[#e5dccf]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-4 p-5">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#4a372a]">
                  Quantity
                </label>
                <input
                  type="number"
                  min={1}
                  value={editQty}
                  onChange={(e) => setEditQty(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full rounded-xl border border-[#e3d8c9] bg-[#f6f1ea] px-3 py-2 text-sm font-semibold outline-none focus:border-[#6f4e37]"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#4a372a]">
                  Notes / Modifiers
                </label>
                <textarea
                  rows={3}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full rounded-xl border border-[#e3d8c9] bg-[#f6f1ea] px-3 py-2 text-sm outline-none focus:border-[#6f4e37]"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-[#e3d8c9] bg-[#f8f4ee] px-5 py-3.5">
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="rounded-xl border border-[#e3d8c9] bg-white px-4 py-2 text-xs font-semibold text-[#4a372a]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-[#6f4e37] px-5 py-2 text-xs font-semibold text-white hover:bg-[#573c29]"
              >
                {busy ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ================================================================= */}
      {/* PAYMENT MODAL (Cash, Card, Split & Partial Payments)              */}
      {/* ================================================================= */}
      {paymentOpen && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[1px]">
          <div className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[#e3d8c9] bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#e3d8c9] bg-[#1e1612] px-6 py-4 text-white">
              <div>
                <h3 className="text-base font-semibold">
                  {t("pos.checkout")} · {t("pos.table")} {tableNumber}
                </h3>
                <p className="text-xs text-[#cbbcae]">
                  {t("pos.remainingBalance")}: {formatMoney(summary.remaining_balance)} ({t("pos.total")}{" "}
                  {formatMoney(summary.total_amount)})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPaymentOpen(false)}
                className="rounded-lg p-1 text-[#cbbcae] hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-6">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-[#6c5848]">
                  {t("pos.paymentLegs")}
                </span>
                <button
                  type="button"
                  onClick={addPaymentLeg}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#e3d8c9] bg-[#faf7f2] px-2.5 py-1 text-xs font-semibold text-[#6f4e37] hover:bg-[#efe8dd]"
                >
                  <Plus className="h-3 w-3" />
                  {t("pos.addSplit")}
                </button>
              </div>

              <div className="space-y-3">
                {paymentLegs.map((leg, idx) => (
                  <div
                    key={leg.id}
                    className="space-y-2.5 rounded-xl border border-[#e3d8c9] bg-[#faf7f2] p-3.5"
                  >
                    <div className="flex items-center justify-between text-xs font-semibold text-[#4a372a]">
                      <span>Payment #{idx + 1}</span>
                      {paymentLegs.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setPaymentLegs((prev) => prev.filter((l) => l.id !== leg.id))
                          }
                          className="text-rose-600 hover:underline"
                        >
                          Remove
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-1.5">
                      {paymentMethods.map((pm) => {
                        const Icon = getPaymentIcon(pm);
                        const active = leg.payment_method_id === String(pm.id);
                        return (
                          <button
                            key={String(pm.id)}
                            type="button"
                            onClick={() =>
                              setPaymentLegs((prev) =>
                                prev.map((l) =>
                                  l.id === leg.id
                                    ? { ...l, payment_method_id: String(pm.id) }
                                    : l
                                )
                              )
                            }
                            className={`flex items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-semibold ${
                              active
                                ? "border-[#6f4e37] bg-[#6f4e37] text-white"
                                : "border-[#e3d8c9] bg-white text-[#4a372a]"
                            }`}
                          >
                            <Icon className="h-3.5 w-3.5" />
                            {String(pm.name)}
                          </button>
                        );
                      })}
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="mb-1 block text-[10px] font-semibold uppercase text-[#7c6a5c]">
                          Amount (IQD)
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={leg.amount}
                          onChange={(e) =>
                            setPaymentLegs((prev) =>
                              prev.map((l) =>
                                l.id === leg.id ? { ...l, amount: e.target.value } : l
                              )
                            )
                          }
                          className="w-full rounded-lg border border-[#e3d8c9] bg-white px-3 py-2 text-sm font-bold outline-none focus:border-[#6f4e37]"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[10px] font-semibold uppercase text-[#7c6a5c]">
                          Reference # (optional)
                        </label>
                        <input
                          type="text"
                          value={leg.reference_number}
                          onChange={(e) =>
                            setPaymentLegs((prev) =>
                              prev.map((l) =>
                                l.id === leg.id
                                  ? { ...l, reference_number: e.target.value }
                                  : l
                              )
                            )
                          }
                          placeholder="Card auth / note"
                          className="w-full rounded-lg border border-[#e3d8c9] bg-white px-3 py-2 text-sm outline-none focus:border-[#6f4e37]"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-[#e3d8c9] bg-[#f8f4ee] px-6 py-4">
              <button
                type="button"
                onClick={() => setPaymentOpen(false)}
                className="rounded-xl border border-[#e3d8c9] bg-white px-4 py-2.5 text-sm font-medium text-[#4a372a] hover:bg-[#efe8dd]"
              >
                {t("pos.backToOrder")}
              </button>
              <button
                type="button"
                disabled={paying}
                onClick={handleCompletePayment}
                className="rounded-xl bg-[var(--accent)] px-6 py-2.5 text-sm font-bold text-white shadow-md hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                {paying
                  ? "..."
                  : `${t("pos.confirmPayment")} (${formatMoney(
                      paymentLegs.reduce((s, l) => s + (Number(l.amount) || 0), 0)
                    )})`}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
