"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bike,
  Plus,
  Minus,
  RefreshCw,
  Clock,
  MapPin,
  Phone,
  User,
  CheckCircle2,
  AlertCircle,
  X,
  Coffee,
  Radio,
  ArrowRight,
  Search,
  PackageCheck,
  Flame,
} from "lucide-react";
import { api } from "@/lib/api";
import { findBlockedPhone, normalizePhone } from "@/lib/blockedPhones";
import { formatMoney } from "@/lib/currency";
import { lockPageScroll } from "@/lib/scrollLock";
import { pushNotification } from "@/lib/notifications";
import { useLanguage } from "@/lib/i18n";
import { posApi } from "@/lib/posApi";
import { getStoredJson } from "@/lib/offlineStore";

type Row = Record<string, unknown>;

const STATUS_COLS: Array<{
  id: string;
  label: string;
  statuses: string[];
  nextStatus?: string;
  nextLabel?: string;
  accent: string;
  badge: string;
}> = [
  {
    id: "pending",
    label: "New / Pending",
    statuses: ["pending", "confirmed"],
    nextStatus: "preparing",
    nextLabel: "Start Preparing",
    accent: "border-t-amber-400",
    badge: "bg-amber-100 text-amber-800 border-amber-200",
  },
  {
    id: "preparing",
    label: "Preparing",
    statuses: ["preparing"],
    nextStatus: "ready",
    nextLabel: "Ready for Rider",
    accent: "border-t-blue-500",
    badge: "bg-blue-100 text-blue-800 border-blue-200",
  },
  {
    id: "ready",
    label: "Out for Delivery",
    statuses: ["ready", "served"],
    nextStatus: "completed",
    nextLabel: "Mark Delivered",
    accent: "border-t-emerald-500",
    badge: "bg-emerald-100 text-emerald-800 border-emerald-200",
  },
  {
    id: "completed",
    label: "Delivered",
    statuses: ["completed"],
    accent: "border-t-[var(--accent)]",
    badge: "bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--border)]",
  },
  {
    id: "cancelled",
    label: "Cancelled",
    statuses: ["cancelled"],
    accent: "border-t-rose-500",
    badge: "bg-rose-100 text-rose-800 border-rose-200",
  },
];

export interface DeliveryHubProps {
  compact?: boolean;
  onActiveCountChange?: (count: number) => void;
}

export function DeliveryHub({ compact = false, onActiveCountChange }: DeliveryHubProps) {
  const { t } = useLanguage();
  const [orders, setOrders] = useState<Row[]>([]);
  const [orderItems, setOrderItems] = useState<Row[]>([]);
  const [products, setProducts] = useState<Row[]>([]);
  const [categories, setCategories] = useState<Row[]>([]);
  const [variants, setVariants] = useState<Row[]>([]);
  const [productImages, setProductImages] = useState<Record<string, string>>({});
  const [customers, setCustomers] = useState<Row[]>([]);
  const [customerAddresses, setCustomerAddresses] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");

  // New Delivery Order modal
  const [modalOpen, setModalOpen] = useState(false);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");

  useEffect(() => {
    if (!modalOpen) return;
    return lockPageScroll();
  }, [modalOpen]);
  const [address, setAddress] = useState("");
  const [deliveryFee, setDeliveryFee] = useState("2000");
  const [notes, setNotes] = useState("");
  const [menuSearch, setMenuSearch] = useState("");
  const [selectedCategoryId, setSelectedCategoryId] = useState("all");
  const [cart, setCart] = useState<
    Array<{ product_id: string; variant_id: string | null; option: "Hot" | "Cold" | null; name: string; price: number; qty: number }>
  >([]);
  const [selectedVariants, setSelectedVariants] = useState<Record<string, string>>({});
  const [selectedTemperatures, setSelectedTemperatures] = useState<Record<string, "Hot" | "Cold">>({});
  const [creating, setCreating] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2800);
  }, []);

  const loadDelivery = useCallback(
    async (isInit = false) => {
      if (isInit) setLoading(true);
      try {
        const [ordRes, itemRes, prodRes, categoryRes, variantRes, imageRes, customerRes, addressRes] = await Promise.all([
          api.list("orders", { limit: 200, orderBy: "created_at", order: "desc" }).catch(() => ({ data: [] })),
          api.list("order_items", { limit: 400 }).catch(() => ({ data: [] })),
          api.list("products", { limit: 200 }).catch(() => ({ data: [] })),
          api.list("categories", { limit: 100 }).catch(() => ({ data: [] })),
          api.list("product_variants", { limit: 500 }).catch(() => ({ data: [] })),
          api.list("product_images", { limit: 500 }).catch(() => ({ data: [] })),
          api.list("customers", { limit: 300 }).catch(() => ({ data: [] })),
          api.list("customer_addresses", { limit: 500 }).catch(() => ({ data: [] })),
        ]);
        const deliv = (ordRes.data || []).filter((o) => {
          const typ = String(o.order_type ?? "").toLowerCase();
          return typ === "delivery" || typ === "online";
        });
        setOrders(deliv);
        setOrderItems(itemRes.data || []);
        setProducts((prodRes.data || []).filter((p) => p.is_available !== false));
        setCategories(categoryRes.data || []);
        setVariants((variantRes.data || []).filter((v) => v.is_active !== false));
        const imageMap: Record<string, string> = {};
        for (const product of prodRes.data || []) {
          const productId = String(product.id ?? "");
          const imageUrl = String(product.image_url ?? "");
          if (productId && imageUrl) imageMap[productId] = imageUrl;
        }
        for (const image of imageRes.data || []) {
          const productId = String(image.product_id ?? "");
          const imageUrl = String(image.image_url ?? "");
          if (!productId || !imageUrl) continue;
          if (image.is_primary === true || !imageMap[productId]) imageMap[productId] = imageUrl;
        }
        setProductImages(imageMap);
        setCustomers(customerRes.data || []);
        setCustomerAddresses(addressRes.data || []);
        const activeCount = deliv.filter(
          (o) => !["completed", "cancelled"].includes(String(o.status ?? "").toLowerCase())
        ).length;
        onActiveCountChange?.(activeCount);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load delivery orders");
      } finally {
        setLoading(false);
      }
    },
    [onActiveCountChange]
  );

  useEffect(() => {
    const t0 = window.setTimeout(() => void loadDelivery(true), 0);
    return () => window.clearTimeout(t0);
  }, [loadDelivery]);

  useEffect(() => {
    if (!autoRefresh) return;
    const interval = window.setInterval(() => void loadDelivery(false), 10000);
    return () => window.clearInterval(interval);
  }, [autoRefresh, loadDelivery]);

  const itemsByOrder = useMemo(() => {
    const map: Record<string, Row[]> = {};
    for (const i of orderItems) {
      const oid = String(i.order_id ?? "");
      if (!oid) continue;
      if (!map[oid]) map[oid] = [];
      map[oid].push(i);
    }
    return map;
  }, [orderItems]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return orders;
    return orders.filter(
      (o) =>
        String(o.order_number ?? "").toLowerCase().includes(q) ||
        String(o.notes ?? "").toLowerCase().includes(q)
    );
  }, [orders, searchQuery]);

  const filteredProducts = useMemo(() => {
    const q = menuSearch.trim().toLowerCase();
    return products.filter((product) => {
      const categoryMatches =
        selectedCategoryId === "all" ||
        String(product.category_id ?? "") === selectedCategoryId;
      if (!categoryMatches) return false;
      if (!q) return true;
      return (
        String(product.name ?? "").toLowerCase().includes(q) ||
        String(product.sku ?? "").toLowerCase().includes(q)
      );
    });
  }, [products, menuSearch, selectedCategoryId]);

  const stats = useMemo(() => {
    let pending = 0;
    let active = 0;
    let outForDelivery = 0;
    let deliveredTotal = 0;
    for (const o of orders) {
      const st = String(o.status ?? "").toLowerCase();
      if (st === "pending" || st === "confirmed") pending += 1;
      if (st === "ready" || st === "served") outForDelivery += 1;
      if (st !== "completed" && st !== "cancelled") active += 1;
      if (st === "completed") deliveredTotal += Number(o.total_amount) || 0;
    }
    return { pending, active, outForDelivery, deliveredTotal };
  }, [orders]);

  const cartSubtotal = cart.reduce((sum, i) => sum + i.price * i.qty, 0);
  const feeNum = Math.max(0, Number(deliveryFee) || 0);
  const cartTotal = cartSubtotal + feeNum;

  function selectCustomerByName(name: string) {
    setCustomerName(name);
    const customer = customers.find(
      (item) => String(item.full_name ?? "").trim().toLowerCase() === name.trim().toLowerCase()
    );
    if (!customer) return;
    setCustomerPhone(String(customer.phone || ""));
  }

  function selectCustomerByPhone(phone: string) {
    setCustomerPhone(phone);
    const customer = customers.find(
      (item) => String(item.phone ?? "").trim() === phone.trim()
    );
    if (!customer) return;
    setCustomerName(String(customer.full_name || ""));
  }

  function addToCart(product: Row, temperature?: "Hot" | "Cold") {
    const id = String(product.id);
    const productVariants = variants.filter(
      (variant) => String(variant.product_id) === id && variant.is_active !== false
    );
    const defaultVariant =
      productVariants.find((variant) => variant.is_default === true) || productVariants[0];
    const chosenVariantId =
      selectedVariants[id] || (defaultVariant ? String(defaultVariant.id) : "");
    const chosenVariant = variants.find((v) => String(v.id) === chosenVariantId);
    const price =
      (Number(product.base_price) || 0) + (chosenVariant ? Number(chosenVariant.price_adjustment) || 0 : 0);
    const variantName = chosenVariant ? String(chosenVariant.name || "") : "";
    const optionLabels = [variantName, temperature].filter(Boolean);
    const displayName =
      optionLabels.length > 0
        ? `${String(product.name ?? "Item")} (${optionLabels.join(" · ")})`
        : String(product.name ?? "Item");
    setCart((prev) => {
      const found = prev.find(
        (i) =>
          i.product_id === id &&
          i.variant_id === (chosenVariant ? String(chosenVariant.id) : null) &&
          i.option === (temperature || null)
      );
      if (found) {
        return prev.map((i) =>
          i.product_id === id &&
          i.variant_id === (chosenVariant ? String(chosenVariant.id) : null) &&
          i.option === (temperature || null)
            ? { ...i, qty: i.qty + 1 }
            : i
        );
      }
      return [
        ...prev,
        {
          product_id: id,
          variant_id: chosenVariant ? String(chosenVariant.id) : null,
          option: temperature || null,
          name: displayName,
          price,
          qty: 1,
        },
      ];
    });
  }

  function changeQty(
    productId: string,
    variantId: string | null,
    option: "Hot" | "Cold" | null,
    delta: number
  ) {
    setCart((prev) =>
      prev
        .map((i) =>
          i.product_id === productId && i.variant_id === variantId && i.option === option
            ? { ...i, qty: i.qty + delta }
            : i
        )
        .filter((i) => i.qty > 0)
    );
  }

  function removeCartItem(
    productId: string,
    variantId: string | null,
    option: "Hot" | "Cold" | null
  ) {
    setCart((prev) =>
      prev.filter(
        (item) =>
          !(item.product_id === productId && item.variant_id === variantId && item.option === option)
      )
    );
  }

  function openNewDelivery() {
    const profile = getStoredJson<{ defaultDeliveryFee?: string }>(
      "leggero:cafeProfile",
      {}
    );
    const configuredFee = String(profile.defaultDeliveryFee ?? "2000");
    setDeliveryFee(/^\d+(\.\d+)?$/.test(configuredFee) ? configuredFee : "2000");
    setError(null);
    setModalOpen(true);
  }

  async function handleCreateDelivery(e: React.FormEvent) {
    e.preventDefault();
    if (cart.length === 0) {
      setError("Add at least one menu item for the delivery order.");
      return;
    }

    setCreating(true);
    setError(null);
    try {
      const blockedEntry = await findBlockedPhone(customerPhone);
      if (blockedEntry) {
        setError(
          `This phone number (${blockedEntry.phone}) is blocked: ${blockedEntry.reason}`
        );
        return;
      }

      const suffix = Date.now().toString().slice(-6);
      const orderNumber = `DLV-${suffix}`;
      const infoParts = [
        customerName.trim() && `Customer: ${customerName.trim()}`,
        customerPhone.trim() && `Phone: ${customerPhone.trim()}`,
        address.trim() && `Address: ${address.trim()}`,
        feeNum > 0 && `Delivery Fee: ${formatMoney(feeNum)}`,
        notes.trim() && `Note: ${notes.trim()}`,
      ].filter(Boolean);

      const orderRes = await api.createOnline("orders", {
        order_number: orderNumber,
        order_type: "delivery",
        status: "pending",
        customer_phone: normalizePhone(customerPhone),
        subtotal: cartSubtotal,
        tax_amount: 0,
        discount_amount: 0,
        total_amount: cartTotal,
        notes: infoParts.join(" · "),
      });
      const orderId = String(orderRes.data.id);

      await Promise.all(
        cart.map((item) =>
          api.create("order_items", {
            order_id: orderId,
            product_id: item.product_id,
            variant_id: item.variant_id,
            product_name: item.name,
            quantity: item.qty,
            unit_price: item.price,
            total_price: item.price * item.qty,
            status: "pending",
          })
        )
      );

      // Send ticket straight to Kitchen Board
      const ticketRes = await api.create("kitchen_orders", {
        ticket_number: `KDS-${suffix}`,
        order_id: orderId,
        status: "pending",
        notes: `Delivery: ${customerName.trim() || orderNumber}`,
      });
      if (ticketRes.data?.id) {
        await Promise.all(
          cart.map((item) =>
            api.create("kitchen_order_items", {
              kitchen_order_id: String(ticketRes.data.id),
              item_name: item.name,
              quantity: item.qty,
              notes: notes.trim() || null,
            })
          )
        );
      }

      pushNotification(
        `New Delivery · ${orderNumber}`,
        `${customerName.trim() || "Customer"} · ${formatMoney(cartTotal)}`,
        "kitchen",
        {
          ar: `طلب توصيل جديد رقم ${orderNumber}`,
          ku: `داواکاری گەیاندنی نوێ ژمارە ${orderNumber}`,
        }
      );

      setModalOpen(false);
      setCustomerName("");
      setCustomerPhone("");
      setAddress("");
      setNotes("");
      setMenuSearch("");
      setCart([]);
      showToast(`Created delivery order ${orderNumber}`);
      await loadDelivery(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create delivery order");
    } finally {
      setCreating(false);
    }
  }

  async function advanceOrder(order: Row, nextStatus: string) {
    const id = String(order.id);
    setUpdatingId(id);
    try {
      await api.update("orders", "id", order, { status: nextStatus });
      setOrders((prev) => {
        const updated = prev.map((o) => (String(o.id) === id ? { ...o, status: nextStatus } : o));
        const activeCount = updated.filter(
          (o) => !["completed", "cancelled"].includes(String(o.status ?? "").toLowerCase())
        ).length;
        onActiveCountChange?.(activeCount);
        return updated;
      });
      if (nextStatus === "completed") {
        pushNotification(
          `Delivered · ${String(order.order_number)}`,
          `Total: ${formatMoney(order.total_amount)}`,
          "payment",
          {
            ar: "تم توصيل الطلب بنجاح",
            ku: "داواکاری گەیاندن بە سەرکەوتوویی گەیشت",
          }
        );
      }
      showToast(`Order ${String(order.order_number ?? "")} moved to ${nextStatus}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update delivery status");
    } finally {
      setUpdatingId(null);
    }
  }

  async function cancelOrder(order: Row) {
    const status = String(order.status ?? "").toLowerCase();
    if (status === "completed" || status === "cancelled") return;
    if (!window.confirm(`Cancel delivery order ${String(order.order_number ?? "")}?`)) return;

    const id = String(order.id);
    setUpdatingId(id);
    try {
      await posApi.cancelOrder(id, "Cancelled from delivery board");
      setOrders((prev) => {
        const updated = prev.map((item) =>
          String(item.id) === id ? { ...item, status: "cancelled" } : item
        );
        const activeCount = updated.filter(
          (item) => !["completed", "cancelled"].includes(String(item.status ?? "").toLowerCase())
        ).length;
        onActiveCountChange?.(activeCount);
        return updated;
      });
      showToast(`Order ${String(order.order_number ?? "")} cancelled`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to cancel delivery order");
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <div className="space-y-5">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 shadow-lg">
          <CheckCircle2 className="h-4 w-4" />
          <span>{toast}</span>
        </div>
      )}

      {/* Summary KPIs */}
      {!compact && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex items-center gap-3 rounded-2xl border border-[var(--border)] bg-white p-4 shadow-sm">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <Clock className="h-5 w-5" />
            </div>
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[#7c6a5c]">
                {t("delivery.pending")}
              </div>
              <div className="text-xl font-bold text-[#1a120d]">{stats.pending}</div>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-2xl border border-[var(--border)] bg-white p-4 shadow-sm">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-100 text-blue-700">
              <Flame className="h-5 w-5" />
            </div>
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[#7c6a5c]">
                {t("delivery.active")}
              </div>
              <div className="text-xl font-bold text-[#1a120d]">{stats.active}</div>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-2xl border border-[var(--border)] bg-white p-4 shadow-sm">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <Bike className="h-5 w-5" />
            </div>
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[#7c6a5c]">
                {t("delivery.out")}
              </div>
              <div className="text-xl font-bold text-[#1a120d]">{stats.outForDelivery}</div>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-2xl border border-[var(--border)] bg-white p-4 shadow-sm">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
              <PackageCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[#7c6a5c]">
                {t("delivery.revenue")}
              </div>
              <div className="text-lg font-bold text-[var(--accent)]">
                {formatMoney(stats.deliveredTotal)}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#eadfd3] bg-white p-4 shadow-[0_10px_35px_rgba(73,51,34,.08)]">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#211812] text-[#e9b949]">
            <Bike className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-black tracking-tight text-[#211812]">
              {t("delivery.liveBoard")}
              <span className="ml-2 text-sm font-bold text-[#9a897a]">({orders.length})</span>
            </h2>
            <p className="text-xs text-[#7c6a5c]">
              Create, prepare, dispatch and deliver from one clear workflow
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute start-2.5 top-2.5 h-3.5 w-3.5 text-[#9a897a]" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search order / phone..."
              className="w-44 rounded-xl border border-[var(--border)] bg-[var(--background)] py-1.5 ps-8 pe-3 text-xs outline-none focus:border-[var(--accent)] sm:w-52"
            />
          </div>
          <button
            type="button"
            onClick={() => setAutoRefresh((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
              autoRefresh
                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                : "border-[var(--border)] bg-white text-[#6c5848]"
            }`}
          >
            <Radio className={`h-3.5 w-3.5 ${autoRefresh ? "animate-pulse" : ""}`} />
            Live {autoRefresh ? "ON" : "OFF"}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadDelivery(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-white px-3 py-2 text-xs font-semibold text-[#4a372a] hover:bg-[var(--accent-soft)]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            {t("common.refresh")}
          </button>
          <button
            type="button"
            onClick={openNewDelivery}
            className="inline-flex items-center gap-2 rounded-xl bg-[#e9b949] px-4 py-2.5 text-xs font-black text-[#211812] shadow-[0_8px_20px_rgba(233,185,73,.28)] hover:bg-[#f3ca67]"
          >
            <Plus className="h-4 w-4" />
            {t("delivery.newOrder")}
          </button>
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

      {/* Kanban Board */}
      <div className="grid gap-4 overflow-x-auto pb-2 md:grid-cols-2 xl:grid-cols-5">
        {STATUS_COLS.map((col) => {
          const colOrders = filteredOrders.filter((o) =>
            col.statuses.includes(String(o.status ?? "").toLowerCase())
          );
          return (
            <div
              key={col.id}
              className={`min-w-[260px] flex flex-col rounded-2xl border border-t-4 border-[#eadfd3] ${col.accent} bg-[#eee8e1]/70 p-3`}
            >
              <div className="mb-3 flex items-center justify-between px-1">
                <h3 className="text-sm font-bold text-[var(--foreground)]">
                  {t(`delivery.${col.id === "pending" ? "pending" : col.id === "preparing" ? "preparing" : col.id === "ready" ? "out" : col.id === "completed" ? "delivered" : "cancelled"}`)}
                </h3>
                <span className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${col.badge}`}>
                  {colOrders.length}
                </span>
              </div>

              <div className="space-y-3">
                {colOrders.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[var(--border)] bg-white/60 py-10 text-center text-xs text-[#9a897a]">
                    No orders
                  </div>
                ) : (
                  colOrders.map((ord) => {
                    const id = String(ord.id);
                    const items = itemsByOrder[id] || [];
                    const notesText = String(ord.notes ?? "");
                    const detail = (label: string) => {
                      const match = notesText.match(new RegExp(`${label}:([^·]+)`, "i"));
                      return match?.[1]?.trim() || "";
                    };
                    const customerName = detail("Customer");
                    const customerPhone = detail("Phone");
                    const deliveryAddress = detail("Address");
                    const itemCount = items.reduce(
                      (sum, item) => sum + (Number(item.quantity) || 0),
                      0
                    );
                    return (
                      <article
                        key={id}
                        className="overflow-hidden rounded-[18px] border border-[#ded1c2] bg-white shadow-[0_8px_26px_rgba(73,51,34,.10)] transition-all hover:-translate-y-0.5 hover:border-[#c9b49d] hover:shadow-[0_14px_34px_rgba(73,51,34,.16)]"
                      >
                        <div className="flex items-center justify-between border-b border-[#efe7dc] bg-[#fbf8f4] px-3.5 py-3">
                          <div className="min-w-0">
                            <div className="truncate font-mono text-sm font-black tracking-tight text-[#211812]">
                              #{String(ord.order_number ?? id.slice(0, 8))}
                            </div>
                            <div className="mt-1 flex items-center gap-1 text-[10px] font-semibold text-[#8a7869]">
                              <Clock className="h-3 w-3" />
                              {ord.created_at
                                ? new Date(String(ord.created_at)).toLocaleTimeString([], {
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  })
                                : "—"}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-[9px] font-bold uppercase tracking-[.12em] text-[#8a7869]">
                              Total
                            </div>
                            <div className="text-sm font-black text-[#9a633d]">
                              {formatMoney(ord.total_amount)}
                            </div>
                          </div>
                        </div>

                        <div className="space-y-3 p-3.5">
                          {(customerName || customerPhone || deliveryAddress) && (
                            <div className="rounded-xl border border-[#eee5da] bg-[#fcfaf7] p-2.5">
                              {customerName && (
                                <div className="truncate text-xs font-black text-[#211812]">
                                  {customerName}
                                </div>
                              )}
                              {customerPhone && (
                                <div className="mt-1 flex items-center gap-1.5 text-[11px] text-[#6f5d50]">
                                  <Phone className="h-3 w-3" />
                                  <span dir="ltr">{customerPhone}</span>
                                </div>
                              )}
                              {deliveryAddress && (
                                <div className="mt-1 flex items-start gap-1.5 text-[10px] leading-snug text-[#6f5d50]">
                                  <MapPin className="mt-0.5 h-3 w-3 shrink-0" />
                                  <span>{deliveryAddress}</span>
                                </div>
                              )}
                            </div>
                          )}

                          {items.length > 0 && (
                            <div>
                              <div className="mb-2 flex items-center justify-between">
                                <div className="text-[10px] font-black uppercase tracking-[.12em] text-[#8a7869]">
                                  Order items
                                </div>
                                <div className="rounded-full bg-[#f1eae1] px-2 py-0.5 text-[10px] font-bold text-[#6f5d50]">
                                  {itemCount} items
                                </div>
                              </div>
                              <div className="space-y-1.5">
                                {items.slice(0, 4).map((item) => (
                                  <div
                                    key={String(item.id)}
                                    className="flex items-center justify-between gap-2 rounded-lg bg-[#faf8f5] px-2 py-1.5"
                                  >
                                    <div className="flex min-w-0 items-center gap-2">
                                      <div className="h-9 w-9 shrink-0 overflow-hidden rounded-lg border border-[#e6dccf] bg-[#eee6dc]">
                                        {productImages[String(item.product_id)] ? (
                                          // eslint-disable-next-line @next/next/no-img-element
                                          <img
                                            src={productImages[String(item.product_id)]}
                                            alt=""
                                            className="h-full w-full object-cover"
                                          />
                                        ) : (
                                          <div className="flex h-full items-center justify-center text-[#a68f78]">
                                            <Coffee className="h-4 w-4" />
                                          </div>
                                        )}
                                      </div>
                                      <div className="min-w-0 truncate text-[11px] text-[#2d221c]">
                                        <strong className="mr-1 text-[#9a633d]">
                                          {String(item.quantity)}×
                                        </strong>
                                        {String(item.product_name)}
                                      </div>
                                    </div>
                                    <span className="shrink-0 text-[10px] font-bold text-[#5d4b3d]">
                                      {formatMoney(item.total_price)}
                                    </span>
                                  </div>
                                ))}
                                {items.length > 4 && (
                                  <div className="text-center text-[10px] font-semibold text-[#8a7869]">
                                    +{items.length - 4} more
                                  </div>
                                )}
                              </div>
                            </div>
                          )}

                          {String(ord.status ?? "").toLowerCase() !== "cancelled" &&
                            String(ord.status ?? "").toLowerCase() !== "completed" && (
                              <div className="grid grid-cols-[1fr_auto] gap-2 border-t border-[#efe7dc] pt-3">
                              {col.nextStatus && (
                                <button
                                  type="button"
                                  disabled={updatingId === id}
                                  onClick={() => void advanceOrder(ord, col.nextStatus!)}
                                  className="flex items-center justify-center gap-1.5 rounded-xl bg-[#211812] py-2.5 text-xs font-black text-white transition-colors hover:bg-[#493726] disabled:opacity-50"
                                >
                                  {updatingId === id ? "..." : col.nextLabel}
                                  <ArrowRight className="h-3.5 w-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={updatingId === id}
                                onClick={() => void cancelOrder(ord)}
                                className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-black text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                              >
                                Cancel
                              </button>
                              </div>
                            )}
                        </div>
                      </article>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* New Delivery Order Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[1px]">
          <form
            onSubmit={handleCreateDelivery}
            className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-[26px] border border-white/40 bg-[#f7f4ef] shadow-[0_30px_90px_rgba(25,16,10,.38)]"
          >
            <div className="flex items-center justify-between border-b border-white/10 bg-[#211812] px-5 py-4 text-white">
              <div className="flex items-center gap-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#e9b949] text-[#211812]">
                  <Bike className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold">{t("delivery.newDeliveryOrder")}</h2>
                  <p className="text-[10px] text-[#cdbdb1]">{t("delivery.chooseItems")}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-xl border border-white/10 p-2 text-[#d8ccc2] hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid flex-1 gap-5 overflow-y-auto p-4 sm:p-5 lg:grid-cols-[1.25fr_.75fr]">
              {/* Customer & Address */}
              <div className="order-2 space-y-3 lg:order-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#7c6a5c]">
                  {t("delivery.customerDetails")}
                </h3>
                <div className="relative">
                  <User className="pointer-events-none absolute start-3 top-3 h-4 w-4 text-[#9a897a]" />
                  <input
                    required
                    list="delivery-customer-names"
                    value={customerName}
                    onChange={(e) => selectCustomerByName(e.target.value)}
                    placeholder={`${t("delivery.customerName")} *`}
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] py-2.5 ps-9 pe-3 text-sm outline-none focus:border-[var(--accent)]"
                  />
                  <datalist id="delivery-customer-names">
                    {customers.map((customer) => (
                      <option key={String(customer.id)} value={String(customer.full_name || "")} />
                    ))}
                  </datalist>
                </div>
                <div className="relative">
                  <Phone className="pointer-events-none absolute start-3 top-3 h-4 w-4 text-[#9a897a]" />
                  <input
                    required
                    list="delivery-customer-phones"
                    value={customerPhone}
                    onChange={(e) => selectCustomerByPhone(e.target.value)}
                    placeholder={`${t("delivery.phoneNumber")} *`}
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] py-2.5 ps-9 pe-3 text-sm outline-none focus:border-[var(--accent)]"
                  />
                  <datalist id="delivery-customer-phones">
                    {customers.map((customer) => (
                      customer.phone ? (
                        <option key={String(customer.id)} value={String(customer.phone)} />
                      ) : null
                    ))}
                  </datalist>
                </div>
                <div className="relative">
                  <MapPin className="pointer-events-none absolute start-3 top-3 h-4 w-4 text-[#9a897a]" />
                  <input
                    required
                    list="delivery-addresses"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder={`${t("delivery.address")} *`}
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] py-2.5 ps-9 pe-3 text-sm outline-none focus:border-[var(--accent)]"
                  />
                  <datalist id="delivery-addresses">
                    {customerAddresses.map((savedAddress) => (
                      <option
                        key={String(savedAddress.id)}
                        value={[
                          savedAddress.address_line1,
                          savedAddress.area,
                          savedAddress.city,
                        ].filter(Boolean).join(", ")}
                      />
                    ))}
                  </datalist>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#4a372a]">
                      {t("delivery.deliveryFee")}
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="250"
                      list="delivery-fees"
                      value={deliveryFee}
                      onChange={(e) => setDeliveryFee(e.target.value)}
                      className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm font-bold outline-none focus:border-[var(--accent)]"
                    />
                    <datalist id="delivery-fees">
                      <option value="0" />
                      <option value="1000" />
                      <option value="2000" />
                      <option value="2500" />
                      <option value="3000" />
                      <option value="5000" />
                    </datalist>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#4a372a]">
                      {t("delivery.notes")}
                    </label>
                    <input
                      list="delivery-notes"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder={t("delivery.optional")}
                      className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
                    />
                    <datalist id="delivery-notes">
                      <option value="Call before arrival" />
                      <option value="Leave at door" />
                      <option value="No contact" />
                      <option value="Extra sauce" />
                      <option value="No onions" />
                    </datalist>
                  </div>
                </div>

                {/* Selected Cart */}
                <div className="rounded-xl border border-[var(--border)] bg-[#faf7f2] p-3">
                  <div className="mb-2 text-xs font-bold text-[#4a372a]">
                    {t("delivery.selectedItems")} ({cart.reduce((s, i) => s + i.qty, 0)})
                  </div>
                  {cart.length === 0 ? (
                    <p className="py-3 text-center text-xs text-[#8e7d70]">
                      Tap products on the right to add items.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {cart.map((item) => (
                        <div
                          key={`${item.product_id}-${item.variant_id || "base"}-${item.option || "none"}`}
                          className="flex items-center justify-between text-xs"
                        >
                          <span className="truncate font-semibold">{item.name}</span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => changeQty(item.product_id, item.variant_id, item.option, -1)}
                              className="rounded border border-[var(--border)] bg-white p-1"
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <span className="w-5 text-center font-bold">{item.qty}</span>
                            <button
                              type="button"
                              onClick={() => changeQty(item.product_id, item.variant_id, item.option, 1)}
                              className="rounded border border-[var(--border)] bg-white p-1"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => removeCartItem(item.product_id, item.variant_id, item.option)}
                              className="rounded-lg border border-rose-200 bg-rose-50 p-1 text-rose-700 hover:bg-rose-100"
                              aria-label={`Cancel ${item.name}`}
                              title="Cancel item"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      ))}
                      <div className="flex justify-between border-t border-[var(--border)] pt-2 text-sm font-bold text-[var(--accent)]">
                        <span>Total</span>
                        <span>{formatMoney(cartTotal)}</span>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Menu Picker */}
              <div className="order-1 space-y-3 lg:order-1">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-black text-[#211812]">
                    {t("delivery.menuItems")}
                  </h3>
                  <div className="relative flex-1 max-w-[260px]">
                    <Search className="pointer-events-none absolute start-2.5 top-2 h-3.5 w-3.5 text-[#9a897a]" />
                    <input
                      value={menuSearch}
                      onChange={(e) => setMenuSearch(e.target.value)}
                      placeholder={t("delivery.filterMenu")}
                      className="w-full rounded-xl border border-[#ddd1c4] bg-white py-2 ps-8 pe-3 text-xs outline-none focus:border-[#a47a57]"
                    />
                  </div>
                </div>
                <div className="flex gap-2 overflow-x-auto pb-1">
                  <button
                    type="button"
                    onClick={() => setSelectedCategoryId("all")}
                    className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-bold ${
                      selectedCategoryId === "all"
                        ? "border-[#211812] bg-[#211812] text-white"
                        : "border-[#ddd1c4] bg-white text-[#4a372a]"
                    }`}
                  >
                    All
                  </button>
                  {categories.map((category) => {
                    const categoryId = String(category.id);
                    const selected = selectedCategoryId === categoryId;
                    return (
                      <button
                        key={categoryId}
                        type="button"
                        onClick={() => setSelectedCategoryId(categoryId)}
                        className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-bold ${
                          selected
                            ? "border-[#211812] bg-[#211812] text-white"
                            : "border-[#ddd1c4] bg-white text-[#4a372a]"
                        }`}
                      >
                        {String(category.name || category.title || "Category")}
                      </button>
                    );
                  })}
                </div>
                <div className="grid max-h-[520px] grid-cols-2 gap-3 overflow-y-auto pe-1 sm:grid-cols-3">
                  {filteredProducts.map((p) => {
                    const productId = String(p.id);
                    const imageUrl = String(p.image_url || productImages[productId] || "");
                    const productVariants = variants.filter(
                      (variant) => String(variant.product_id) === productId
                    );
                    const defaultVariant =
                      productVariants.find((variant) => variant.is_default) || productVariants[0];
                    const selectedVariantId =
                      selectedVariants[productId] ||
                      (defaultVariant ? String(defaultVariant.id) : "");
                    const chosenVariant = productVariants.find(
                      (variant) => String(variant.id) === selectedVariantId
                    );
                    const displayedPrice =
                      (Number(p.base_price) || 0) +
                      (chosenVariant ? Number(chosenVariant.price_adjustment) || 0 : 0);
                    const matchedCategory = categories.find(
                      (category) => String(category.id) === String(p.category_id)
                    );
                    const categoryName = matchedCategory
                      ? String(matchedCategory.name || matchedCategory.title || "")
                      : "";
                    return (
                      <div
                        key={productId}
                        className="group overflow-hidden rounded-[20px] border border-[#ded2c4] bg-white shadow-[0_8px_24px_rgba(58,39,25,.10)] transition-all duration-200 hover:-translate-y-1 hover:border-[#c6ad91] hover:shadow-[0_14px_32px_rgba(58,39,25,.16)]"
                      >
                        <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#eee6dc]">
                          {imageUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={imageUrl}
                              alt={String(p.name)}
                              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                            />
                          ) : (
                            <div className="flex h-full items-center justify-center text-[#a68f78]">
                              <Coffee className="h-10 w-10" />
                            </div>
                          )}
                          <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/35 to-transparent" />
                          {categoryName && (
                            <div className="absolute start-2.5 top-2.5 rounded-full border border-white/50 bg-white/90 px-2 py-1 text-[9px] font-black text-[#4a372a] shadow-sm backdrop-blur">
                              {String(categoryName)}
                            </div>
                          )}
                        </div>
                        <div className="p-3.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="line-clamp-2 min-h-9 text-sm font-black leading-tight text-[#211812]">
                              {String(p.name)}
                            </div>
                            <div className="shrink-0 rounded-lg bg-[#f7eddf] px-2 py-1 text-xs font-black text-[#9a633d]">
                              {formatMoney(displayedPrice)}
                            </div>
                          </div>
                          {productVariants.length > 0 ? (
                            <div className="mt-3 grid grid-cols-2 gap-1.5 rounded-xl bg-[#f5f1ec] p-1">
                              {productVariants.map((variant) => {
                                const variantId = String(variant.id);
                                const selected = selectedVariantId === variantId;
                                return (
                                  <button
                                    key={variantId}
                                    type="button"
                                    onClick={() =>
                                      setSelectedVariants((prev) => ({
                                        ...prev,
                                        [productId]: variantId,
                                      }))
                                    }
                                    className={
                                      selected
                                        ? "rounded-lg bg-[#211812] px-2 py-1.5 text-[10px] font-black text-white shadow-sm"
                                        : "rounded-lg px-2 py-1.5 text-[10px] font-black text-[#69594c] hover:bg-white"
                                    }
                                  >
                                    {String(variant.name)}
                                  </button>
                                );
                              })}
                            </div>
                          ) : null}
                          {/coffee|tea|cold|drink/i.test(categoryName) && (
                              <div className="mt-3 grid grid-cols-2 gap-1.5 rounded-xl bg-[#f5f1ec] p-1">
                                {(["Hot", "Cold"] as const).map((temperature) => {
                                  if (/cold|drink/i.test(categoryName) && temperature === "Hot") return null;
                                  const current =
                                    selectedTemperatures[productId] ||
                                    (/cold|drink/i.test(categoryName) ? "Cold" : "Hot");
                                  const selected = current === temperature;
                                  return (
                                    <button
                                      key={temperature}
                                      type="button"
                                      onClick={() =>
                                        setSelectedTemperatures((prev) => ({
                                          ...prev,
                                          [productId]: temperature,
                                        }))
                                      }
                                      className={
                                        selected
                                          ? "rounded-lg bg-[#211812] px-2 py-1.5 text-[10px] font-black text-white shadow-sm"
                                          : "rounded-lg px-2 py-1.5 text-[10px] font-black text-[#69594c] hover:bg-white"
                                      }
                                    >
                                      {temperature}
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          <button
                            type="button"
                            onClick={() =>
                              addToCart(
                                p,
                                /coffee|tea|cold|drink/i.test(categoryName)
                                  ? selectedTemperatures[productId] ||
                                    (/cold|drink/i.test(categoryName) ? "Cold" : "Hot")
                                  : undefined
                              )
                            }
                            className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#211812] py-2.5 text-xs font-black text-white shadow-sm transition-colors hover:bg-[#493726]"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            {t("delivery.addItem")}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[var(--border)] bg-[#faf7f2] px-5 py-3.5">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-xl border border-[var(--border)] bg-white px-4 py-2 text-xs font-semibold text-[#4a372a]"
              >
                {t("delivery.cancel")}
              </button>
              <button
                type="submit"
                disabled={creating || cart.length === 0}
                className="rounded-xl bg-[var(--accent)] px-5 py-2 text-xs font-bold text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                {creating ? "Sending..." : `${t("delivery.createSend")} (${formatMoney(cartTotal)})`}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
