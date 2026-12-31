"use client";

export type Row = Record<string, unknown>;

export interface QueuedMutation {
  id: string;
  table: string;
  method: "POST" | "PATCH" | "DELETE";
  path: string;
  primaryKey: string | string[];
  row?: Row;
  payload?: Row;
  createdAt: string;
}

const CACHE_PREFIX = "leggero:cache:";
const QUEUE_KEY = "leggero:queue";
const SYNC_EVENT = "leggero:offline-change";

function isBrowser(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

function notifyChange() {
  if (isBrowser()) {
    window.dispatchEvent(new Event(SYNC_EVENT));
  }
}

export function onOfflineStateChange(callback: () => void): () => void {
  if (!isBrowser()) return () => {};
  window.addEventListener(SYNC_EVENT, callback);
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener(SYNC_EVENT, callback);
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

export function getCachedTable(table: string): Row[] | null {
  if (!isBrowser()) return null;
  try {
    const raw = window.localStorage.getItem(`${CACHE_PREFIX}${table}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Row[]) : null;
  } catch {
    return null;
  }
}

export function setCachedTable(table: string, rows: Row[]) {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(`${CACHE_PREFIX}${table}`, JSON.stringify(rows));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

function matchesPrimaryKey(row: Row, primaryKey: string | string[], target: Row): boolean {
  if (Array.isArray(primaryKey)) {
    return primaryKey.every((k) => String(row[k] ?? "") === String(target[k] ?? ""));
  }
  return String(row[primaryKey] ?? "") === String(target[primaryKey] ?? "");
}

export function applyOptimisticCreate(table: string, row: Row) {
  const existing = getCachedTable(table) ?? [];
  setCachedTable(table, [row, ...existing]);
}

export function applyOptimisticUpdate(
  table: string,
  primaryKey: string | string[],
  targetRow: Row,
  patch: Row
) {
  const existing = getCachedTable(table) ?? [];
  setCachedTable(
    table,
    existing.map((r) => (matchesPrimaryKey(r, primaryKey, targetRow) ? { ...r, ...patch } : r))
  );
}

export function applyOptimisticDelete(
  table: string,
  primaryKey: string | string[],
  targetRow: Row
) {
  const existing = getCachedTable(table) ?? [];
  setCachedTable(
    table,
    existing.filter((r) => !matchesPrimaryKey(r, primaryKey, targetRow))
  );
}

export function applyOptimisticOrderDelete(targetRow: Row) {
  const orderId = String(targetRow.id ?? "");
  if (!orderId) {
    applyOptimisticDelete("orders", "id", targetRow);
    return;
  }

  applyOptimisticDelete("orders", "id", targetRow);

  const cachedOrderItems = getCachedTable("order_items");
  const orderItems = cachedOrderItems ?? [];
  const orderItemIds = new Set(
    orderItems
      .filter((row) => String(row.order_id ?? "") === orderId)
      .map((row) => String(row.id ?? ""))
      .filter(Boolean)
  );
  if (cachedOrderItems) {
    setCachedTable(
      "order_items",
      orderItems.filter((row) => String(row.order_id ?? "") !== orderId)
    );
  }

  const cachedKitchenOrders = getCachedTable("kitchen_orders");
  const kitchenOrders = cachedKitchenOrders ?? [];
  const kitchenOrderIds = new Set(
    kitchenOrders
      .filter((row) => String(row.order_id ?? "") === orderId)
      .map((row) => String(row.id ?? ""))
      .filter(Boolean)
  );
  if (cachedKitchenOrders) {
    setCachedTable(
      "kitchen_orders",
      kitchenOrders.filter((row) => String(row.order_id ?? "") !== orderId)
    );
  }

  const cachedKitchenItems = getCachedTable("kitchen_order_items");
  if (cachedKitchenItems) {
    setCachedTable(
      "kitchen_order_items",
      cachedKitchenItems.filter(
        (row) =>
          !kitchenOrderIds.has(String(row.kitchen_order_id ?? "")) &&
          !orderItemIds.has(String(row.order_item_id ?? ""))
      )
    );
  }

  const cachedStatusHistory = getCachedTable("order_status_history");
  if (cachedStatusHistory) {
    setCachedTable(
      "order_status_history",
      cachedStatusHistory.filter((row) => String(row.order_id ?? "") !== orderId)
    );
  }

  for (const table of ["sales", "customer_feedback"]) {
    const rows = getCachedTable(table);
    if (rows) {
      setCachedTable(
        table,
        rows.map((row) =>
          String(row.order_id ?? "") === orderId ? { ...row, order_id: null } : row
        )
      );
    }
  }

  notifyChange();
}

export function getOfflineQueue(): QueuedMutation[] {
  if (!isBrowser()) return [];
  try {
    const raw = window.localStorage.getItem(QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as QueuedMutation[]) : [];
  } catch {
    return [];
  }
}

export function enqueueMutation(entry: Omit<QueuedMutation, "id" | "createdAt">): QueuedMutation {
  const item: QueuedMutation = {
    ...entry,
    id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
  };
  if (isBrowser()) {
    const next = [...getOfflineQueue(), item];
    window.localStorage.setItem(QUEUE_KEY, JSON.stringify(next));
    notifyChange();
  }
  return item;
}

export function removeQueuedMutation(id: string) {
  if (!isBrowser()) return;
  const next = getOfflineQueue().filter((item) => item.id !== id);
  window.localStorage.setItem(QUEUE_KEY, JSON.stringify(next));
  notifyChange();
}

export function clearOfflineQueue() {
  if (!isBrowser()) return;
  window.localStorage.removeItem(QUEUE_KEY);
  notifyChange();
}

export function getStoredJson<T>(key: string, fallback: T): T {
  if (!isBrowser()) return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function setStoredJson<T>(key: string, value: T) {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}
