/**
 * Maps foreign-key field names to their source table and display label columns.
 * Used by DataTableManager to render human-readable <select> dropdowns instead of raw UUID inputs.
 */
export interface RelationConfig {
  table: string;
  labelKeys: string[];
  valueKey?: string;
}

export const FIELD_RELATIONS: Record<string, RelationConfig> = {
  role_id: { table: "roles", labelKeys: ["name"] },
  permission_id: { table: "permissions", labelKeys: ["code", "module"] },
  branch_id: { table: "branches", labelKeys: ["name", "code"] },
  default_branch_id: { table: "branches", labelKeys: ["name", "code"] },
  user_id: { table: "users", labelKeys: ["full_name", "username"] },
  employee_id: { table: "employees", labelKeys: ["first_name", "last_name", "employee_code"] },
  category_id: { table: "categories", labelKeys: ["name"] },
  product_id: { table: "products", labelKeys: ["name", "sku"] },
  variant_id: { table: "product_variants", labelKeys: ["name"] },
  group_id: { table: "product_addon_groups", labelKeys: ["name"] },
  addon_id: { table: "product_addons", labelKeys: ["name"] },
  ingredient_id: { table: "ingredients", labelKeys: ["name", "sku"] },
  unit_id: { table: "units", labelKeys: ["name", "symbol"] },
  warehouse_id: { table: "warehouses", labelKeys: ["name", "code"] },
  from_warehouse_id: { table: "warehouses", labelKeys: ["name", "code"] },
  to_warehouse_id: { table: "warehouses", labelKeys: ["name", "code"] },
  supplier_id: { table: "suppliers", labelKeys: ["name"] },
  customer_id: { table: "customers", labelKeys: ["full_name", "phone"] },
  table_id: { table: "dining_tables", labelKeys: ["table_number"] },
  area_id: { table: "dining_areas", labelKeys: ["name"] },
  order_id: { table: "orders", labelKeys: ["order_number"] },
  kitchen_order_id: { table: "kitchen_orders", labelKeys: ["ticket_number"] },
  station_id: { table: "kitchen_stations", labelKeys: ["name"] },
  status_id: { table: "kitchen_item_status", labelKeys: ["name"] },
  sale_id: { table: "sales", labelKeys: ["sale_number"] },
  sale_item_id: { table: "sale_items", labelKeys: ["product_name"] },
  payment_method_id: { table: "payment_methods", labelKeys: ["name"] },
  discount_id: { table: "discounts", labelKeys: ["name", "code"] },
  register_id: { table: "cash_registers", labelKeys: ["name", "code"] },
  cash_session_id: { table: "cash_sessions", labelKeys: ["status", "opened_at"] },
  refund_id: { table: "refunds", labelKeys: ["refund_number"] },
  purchase_order_id: { table: "purchase_orders", labelKeys: ["po_number"] },
  account_id: { table: "accounts", labelKeys: ["name", "code"] },
  financial_period_id: { table: "financial_periods", labelKeys: ["name"] },
  reward_id: { table: "loyalty_rewards", labelKeys: ["name"] },
};

export function formatRelationLabel(
  row: Record<string, unknown>,
  labelKeys: string[]
): string {
  const parts = labelKeys
    .map((k) => row[k])
    .filter((v) => v !== null && v !== undefined && String(v).trim() !== "")
    .map((v) => String(v));
  return parts.length > 0 ? parts.join(" — ") : String(row.id ?? "");
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
