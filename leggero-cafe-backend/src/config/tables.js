/**
 * Registry of all 76 Leggero Cafe tables across 10 modules.
 * Used to generate full CRUD endpoints (GET, POST, PATCH/PUT, DELETE) under /api/<table>.
 */
export const TABLES = [
  // 1. Users & Employees (8)
  { name: 'users', module: 'users', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'roles', module: 'users', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'permissions', module: 'users', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'role_permissions', module: 'users', primaryKey: ['role_id', 'permission_id'], defaultOrder: 'created_at' },
  { name: 'employees', module: 'users', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'employee_attendance', module: 'users', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'employee_salaries', module: 'users', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'employee_shifts', module: 'users', primaryKey: 'id', defaultOrder: 'created_at' },

  // 2. Products & Categories (8)
  { name: 'categories', module: 'products', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'products', module: 'products', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'product_variants', module: 'products', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'product_addons', module: 'products', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'product_addon_groups', module: 'products', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'product_recipes', module: 'products', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'product_images', module: 'products', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'product_prices', module: 'products', primaryKey: 'id', defaultOrder: 'created_at' },

  // 3. POS & Sales (12)
  { name: 'sales', module: 'pos', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'sale_items', module: 'pos', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'sale_item_addons', module: 'pos', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'payments', module: 'pos', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'payment_methods', module: 'pos', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'refunds', module: 'pos', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'refund_items', module: 'pos', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'discounts', module: 'pos', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'sale_discounts', module: 'pos', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'cash_registers', module: 'pos', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'cash_sessions', module: 'pos', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'cash_movements', module: 'pos', primaryKey: 'id', defaultOrder: 'created_at' },

  // 4. Tables & Reservations (5)
  { name: 'dining_tables', module: 'tables', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'dining_areas', module: 'tables', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'table_reservations', module: 'tables', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'table_sessions', module: 'tables', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'table_status_history', module: 'tables', primaryKey: 'id', defaultOrder: 'created_at' },

  // 5. Orders & Kitchen (7)
  { name: 'orders', module: 'orders', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'order_items', module: 'orders', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'order_status_history', module: 'orders', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'kitchen_orders', module: 'orders', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'kitchen_order_items', module: 'orders', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'kitchen_stations', module: 'orders', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'kitchen_item_status', module: 'orders', primaryKey: 'id', defaultOrder: 'created_at' },

  // 6. Inventory & Stock (11)
  { name: 'ingredients', module: 'inventory', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'inventory', module: 'inventory', primaryKey: 'id', defaultOrder: 'updated_at' },
  { name: 'inventory_transactions', module: 'inventory', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'stock_adjustments', module: 'inventory', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'stock_transfers', module: 'inventory', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'units', module: 'inventory', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'warehouses', module: 'inventory', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'suppliers', module: 'inventory', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'purchase_orders', module: 'inventory', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'purchase_order_items', module: 'inventory', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'goods_receipts', module: 'inventory', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'stock_items', module: 'inventory', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'stock_movements', module: 'inventory', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'stock_counts', module: 'inventory', primaryKey: 'id', defaultOrder: 'created_at' },

  // 7. Customers & Loyalty (6)
  { name: 'customers', module: 'customers', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'customer_addresses', module: 'customers', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'loyalty_points', module: 'customers', primaryKey: 'id', defaultOrder: 'updated_at' },
  { name: 'loyalty_transactions', module: 'customers', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'loyalty_rewards', module: 'customers', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'customer_feedback', module: 'customers', primaryKey: 'id', defaultOrder: 'created_at' },

  // 8. Accounting & Expenses (8)
  { name: 'expenses', module: 'accounting', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'expense_categories', module: 'accounting', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'income_records', module: 'accounting', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'accounts', module: 'accounting', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'transactions', module: 'accounting', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'invoices', module: 'accounting', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'tax_rates', module: 'accounting', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'financial_periods', module: 'accounting', primaryKey: 'id', defaultOrder: 'created_at' },

  // 9. Branch Management (5)
  { name: 'branches', module: 'branches', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'branch_users', module: 'branches', primaryKey: ['branch_id', 'user_id'], defaultOrder: 'created_at' },
  { name: 'branch_products', module: 'branches', primaryKey: ['branch_id', 'product_id'], defaultOrder: 'created_at' },
  { name: 'branch_inventory', module: 'branches', primaryKey: ['branch_id', 'ingredient_id'], defaultOrder: 'updated_at' },
  { name: 'branch_settings', module: 'branches', primaryKey: 'id', defaultOrder: 'updated_at' },

  // 10. Notifications & System (6)
  { name: 'notifications', module: 'system', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'activity_logs', module: 'system', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'audit_logs', module: 'system', primaryKey: 'id', defaultOrder: 'created_at' },
  { name: 'system_settings', module: 'system', primaryKey: 'id', defaultOrder: 'updated_at' },
  { name: 'app_settings', module: 'system', primaryKey: 'id', defaultOrder: 'updated_at' },
  { name: 'attachments', module: 'system', primaryKey: 'id', defaultOrder: 'created_at' },
];
