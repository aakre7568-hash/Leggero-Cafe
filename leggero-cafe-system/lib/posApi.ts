import { API_BASE_URL } from "./api";
import { getAuthHeaders } from "./auth";

export interface PosTableOverview {
  id: string;
  table_number: string;
  capacity: number;
  status: string;
  branch_id?: string | null;
  area_id?: string | null;
  area_name: string;
  active_session: {
    id: string;
    opened_at: string;
    guest_count: number;
  } | null;
  active_order: {
    id: string;
    order_number: string;
    status: string;
    item_count: number;
    total_amount: number;
    paid_amount: number;
    remaining_balance: number;
  } | null;
}

export interface PosOrderItem {
  id: string;
  order_id: string;
  product_id: string | null;
  variant_id: string | null;
  product_name: string;
  quantity: number;
  unit_price: number;
  discount_amount: number;
  total_price: number;
  status: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
  kitchen_submitted: boolean;
  kitchen_item_id: string | null;
  kitchen_order_id: string | null;
}

export interface PosOrderSummary {
  subtotal: number;
  discount_amount: number;
  tax_amount: number;
  total_amount: number;
  paid_amount: number;
  remaining_balance: number;
  unsent_count: number;
  item_count: number;
}

export interface PosSessionState {
  table: Record<string, unknown>;
  session: Record<string, unknown> | null;
  order: Record<string, unknown> | null;
  items: PosOrderItem[];
  kitchenOrders: Record<string, unknown>[];
  sale: Record<string, unknown> | null;
  payments: Record<string, unknown>[];
  summary: PosOrderSummary | null;
  ticket?: Record<string, unknown> | null;
  sentCount?: number;
  fullyPaid?: boolean;
  sessionClosed?: boolean;
  changeAmount?: number;
}

export interface PosReadyOrder {
  id: string;
  order_number: string;
  status: string;
  order_type: string;
  table_id: string | null;
  created_at: string;
  total_amount: number;
  notes: string | null;
}

export interface PosOrderHistoryRecord extends PosReadyOrder {
  can_edit: boolean;
  table_number: string | number | null;
  status_history: Array<{
    id: string;
    previous_status: string | null;
    new_status: string;
    changed_by: string | null;
    notes: string | null;
    created_at: string;
  }>;
  items: Array<{
    id: string;
    product_name: string;
    quantity: number;
    unit_price: number;
    total_price: number;
    status: string;
    notes: string | null;
  }>;
  sales: Array<{
    id: string;
    sale_number: string;
    cashier_id: string | null;
    payment_status: string;
    status: string;
    paid_amount: number;
    sold_at: string;
  }>;
}

export interface PosOrderHistoryPage {
  orders: PosOrderHistoryRecord[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface PosReportOrder {
  id: string;
  order_number: string;
  created_at: string;
  cancelled_at: string | null;
  order_type: string;
  status: string;
  total_amount: number;
  discount_amount: number;
  tax_amount: number;
  branch_id: string | null;
  branch_name: string | null;
  payment_status: string;
  cashier_name: string;
  items: Array<{ product_name: string; quantity: number; status: string }>;
}

export interface PosReportResponse {
  range: { from: string | null; to: string | null };
  summary: {
    recognized_sales: number;
    collected_amount: number;
    completed_order_count: number;
    cancelled_order_count: number;
    sales_count: number;
    average_sale: number;
    discounts: number;
    tax: number;
  };
  period_totals: Array<{
    period: string;
    sales: number;
    collected: number;
    orders: number;
  }>;
  period_totals_limited: boolean;
  payment_methods: Array<{ method: string; amount: number }>;
  top_products: Array<{ product_name: string; quantity: number; amount: number }>;
  staff_breakdown: Array<{ staff_name: string; orders: number; amount: number }>;
  branch_breakdown: Array<{ branch_name: string; orders: number; amount: number }>;
  orders: {
    items: PosReportOrder[];
    page: number;
    page_size: number;
    total: number;
    total_pages: number;
  };
}

async function posRequest<T>(path: string, options?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}/pos${path}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeaders(),
        ...options?.headers,
      },
      cache: "no-store",
    });
  } catch {
    throw new Error(
      `Cannot connect to POS backend at ${API_BASE_URL}/pos. Make sure leggero-cafe-backend is running.`
    );
  }

  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const message =
      (body && typeof body === "object" && "message" in body && String(body.message)) ||
      `POS request failed (${res.status})`;
    throw new Error(message);
  }
  return (body as { data: T }).data;
}

export const posApi = {
  getReadyOrders() {
    return posRequest<PosReadyOrder[]>("/ready-orders");
  },

  markOrderServed(orderId: string) {
    return posRequest<PosReadyOrder>(
      `/orders/${encodeURIComponent(orderId)}/served`,
      { method: "PATCH" }
    );
  },

  updateOrderStatus(orderId: string, status: string) {
    return posRequest<{ id: string; order_number: string; status: string }>(
      `/orders/${encodeURIComponent(orderId)}/status`,
      { method: "PATCH", body: JSON.stringify({ status }) }
    );
  },

  cancelOrder(orderId: string, reason?: string) {
    return posRequest<{ id: string; order_number: string; status: "cancelled"; already_cancelled: boolean }>(
      `/orders/${encodeURIComponent(orderId)}/cancel`,
      { method: "POST", body: JSON.stringify({ reason }) }
    );
  },

  getReport(params: {
    from?: string;
    to?: string;
    granularity?: "day" | "month";
    page?: number;
    pageSize?: number;
    search?: string;
    status?: "all" | "active" | "cancelled";
  } = {}) {
    const query = new URLSearchParams();
    if (params.from) query.set("from", params.from);
    if (params.to) query.set("to", params.to);
    if (params.granularity) query.set("granularity", params.granularity);
    if (params.page) query.set("page", String(params.page));
    if (params.pageSize) query.set("pageSize", String(params.pageSize));
    if (params.search) query.set("search", params.search);
    if (params.status) query.set("status", params.status);
    return posRequest<PosReportResponse>(`/report?${query.toString()}`);
  },

  getOrderHistory(page = 1, pageSize = 50) {
    const query = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
    return posRequest<PosOrderHistoryPage>(`/order-history?${query.toString()}`);
  },

  updateHistoryItem(
    orderId: string,
    itemId: string,
    patch: { quantity?: number; notes?: string }
  ) {
    return posRequest<PosOrderHistoryRecord["items"][number]>(
      `/order-history/${encodeURIComponent(orderId)}/items/${encodeURIComponent(itemId)}`,
      { method: "PATCH", body: JSON.stringify(patch) }
    );
  },

  getTablesOverview() {
    return posRequest<PosTableOverview[]>("/tables-overview");
  },

  getTableSession(tableId: string) {
    return posRequest<PosSessionState>(`/tables/${encodeURIComponent(tableId)}/session`);
  },

  openOrGetSession(
    tableId: string,
    payload?: { branch_id?: string; customer_id?: string; guest_count?: number; notes?: string }
  ) {
    return posRequest<PosSessionState>(`/tables/${encodeURIComponent(tableId)}/session`, {
      method: "POST",
      body: JSON.stringify(payload || {}),
    });
  },

  releaseTable(tableId: string) {
    return posRequest<{ released: boolean; table: Record<string, unknown> }>(
      `/tables/${encodeURIComponent(tableId)}/release`,
      { method: "POST" }
    );
  },

  setTableStatus(
    tableId: string,
    payload: { status: string; reason?: string; cancelActiveOrder?: boolean }
  ) {
    return posRequest<{
      table: Record<string, unknown>;
      previousStatus: string;
      closedEmptySession: boolean;
      cancelledOrdersCount?: number;
    }>(`/tables/${encodeURIComponent(tableId)}/status`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },

  addItems(
    orderId: string,
    items: Array<{
      product_id?: string | null;
      variant_id?: string | null;
      product_name: string;
      quantity: number;
      unit_price: number;
      discount_amount?: number;
      notes?: string | null;
    }>
  ) {
    return posRequest<PosSessionState>(`/orders/${encodeURIComponent(orderId)}/items`, {
      method: "POST",
      body: JSON.stringify({ items }),
    });
  },

  updateItem(
    orderId: string,
    itemId: string,
    patch: {
      quantity?: number;
      unit_price?: number;
      product_name?: string;
      variant_id?: string | null;
      notes?: string | null;
      status?: string;
    }
  ) {
    return posRequest<PosSessionState>(
      `/orders/${encodeURIComponent(orderId)}/items/${encodeURIComponent(itemId)}`,
      {
        method: "PATCH",
        body: JSON.stringify(patch),
      }
    );
  },

  removeItem(orderId: string, itemId: string, reason?: string) {
    const qs = reason ? `?reason=${encodeURIComponent(reason)}` : "";
    return posRequest<PosSessionState>(
      `/orders/${encodeURIComponent(orderId)}/items/${encodeURIComponent(itemId)}${qs}`,
      { method: "DELETE" }
    );
  },

  sendToKitchen(orderId: string) {
    return posRequest<PosSessionState>(`/orders/${encodeURIComponent(orderId)}/send-kitchen`, {
      method: "POST",
    });
  },

  updateTotals(
    orderId: string,
    patch: {
      discount_amount?: number;
      tax_amount?: number;
      customer_id?: string | null;
      notes?: string | null;
    }
  ) {
    return posRequest<PosSessionState>(`/orders/${encodeURIComponent(orderId)}/totals`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
  },

  payOrder(
    orderId: string,
    payload: {
      discount_amount?: number;
      tax_amount?: number;
      customer_id?: string | null;
      notes?: string | null;
      payments: Array<{
        payment_method_id?: string | null;
        amount: number;
        reference_number?: string | null;
        notes?: string | null;
      }>;
    }
  ) {
    return posRequest<PosSessionState>(`/orders/${encodeURIComponent(orderId)}/pay`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  getFinanceSummary(params?: { from?: string; to?: string }) {
    const qs = new URLSearchParams();
    if (params?.from) qs.set("from", params.from);
    if (params?.to) qs.set("to", params.to);
    const query = qs.toString();
    return posRequest<PosFinanceSummary>(`/finance-summary${query ? `?${query}` : ""}`);
  },
};

export interface PosFinanceSummary {
  range: { from: string | null; to: string | null };
  totals: {
    total_income: number;
    total_outflow: number;
    net_profit: number;
    active_tables_open_balance: number;
    active_tables_count: number;
    sales_total: number;
    sales_paid: number;
    sales_count: number;
    sales_discounts: number;
    sales_tax: number;
    other_income_total: number;
    cash_in_total: number;
    expenses_total: number;
    salaries_total: number;
    salaries_paid: number;
    salaries_pending: number;
    monthly_base_payroll: number;
    active_employees_count: number;
    refunds_total: number;
    purchases_total: number;
    cash_out_total: number;
  };
  by_payment_method: Array<{ method: string; amount: number }>;
  expenses_by_category: Array<{ category: string; amount: number }>;
  tables_breakdown: Array<{
    id: string;
    table_number: string;
    area_name: string;
    status: string;
    completed_orders: number;
    completed_revenue: number;
    active_orders: number;
    open_balance: number;
  }>;
  ledger: Array<{
    id: string;
    kind: "income" | "outflow";
    category: string;
    label: string;
    amount: number;
    date: string;
    status: string;
  }>;
}
