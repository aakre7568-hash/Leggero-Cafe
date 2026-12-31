-- ============================================================================
-- Leggero Cafe System - Initial Supabase (PostgreSQL) Schema
-- Covers all 76 tables across 10 domains, ordered by FK dependencies.
-- Run this file once in: Supabase Dashboard -> SQL Editor
-- ============================================================================

create extension if not exists pgcrypto;

-- Shared trigger function to auto-update updated_at columns
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ============================================================================
-- 9a. BRANCHES (created first because many tables reference branch_id)
-- ============================================================================
create table if not exists public.branches (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  phone text,
  email text,
  address text,
  city text,
  country text default 'IQ',
  timezone text not null default 'Asia/Baghdad',
  currency_code text not null default 'USD',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ============================================================================
-- 1. USERS & EMPLOYEES
-- ============================================================================
create table if not exists public.roles (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  description text,
  is_system boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.permissions (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  module text not null,
  description text,
  created_at timestamptz not null default now()
);

create table if not exists public.users (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique, -- Optional link to auth.users(id)
  role_id uuid references public.roles(id) on delete set null,
  default_branch_id uuid references public.branches(id) on delete set null,
  username text not null unique,
  email text not null unique,
  password_hash text,
  full_name text not null,
  phone text,
  avatar_url text,
  pin_code_hash text, -- Optional quick POS login PIN
  is_active boolean not null default true,
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.role_permissions (
  role_id uuid not null references public.roles(id) on delete cascade,
  permission_id uuid not null references public.permissions(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (role_id, permission_id)
);

create table if not exists public.employees (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references public.users(id) on delete set null,
  branch_id uuid references public.branches(id) on delete set null,
  employee_code text not null unique,
  first_name text not null,
  last_name text not null,
  phone text,
  email text,
  national_id text,
  job_title text not null,
  department text,
  hire_date date not null default current_date,
  termination_date date,
  employment_status text not null default 'active'
    check (employment_status in ('active', 'on_leave', 'suspended', 'terminated')),
  base_salary numeric(12, 2) not null default 0 check (base_salary >= 0),
  hourly_rate numeric(12, 2) not null default 0 check (hourly_rate >= 0),
  emergency_contact_name text,
  emergency_contact_phone text,
  address text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.employee_shifts (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references public.branches(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  shift_date date not null,
  start_time time not null,
  end_time time not null,
  break_minutes integer not null default 0 check (break_minutes >= 0),
  status text not null default 'scheduled'
    check (status in ('scheduled', 'completed', 'missed', 'cancelled')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.employee_attendance (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete set null,
  shift_id uuid references public.employee_shifts(id) on delete set null,
  attendance_date date not null default current_date,
  check_in_at timestamptz,
  check_out_at timestamptz,
  status text not null default 'present'
    check (status in ('present', 'late', 'absent', 'half_day', 'leave')),
  worked_minutes integer check (worked_minutes >= 0),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (employee_id, attendance_date)
);

create table if not exists public.employee_salaries (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete set null,
  period_start date not null,
  period_end date not null,
  base_amount numeric(12, 2) not null default 0 check (base_amount >= 0),
  overtime_amount numeric(12, 2) not null default 0 check (overtime_amount >= 0),
  bonus_amount numeric(12, 2) not null default 0 check (bonus_amount >= 0),
  deduction_amount numeric(12, 2) not null default 0 check (deduction_amount >= 0),
  net_amount numeric(12, 2) not null default 0,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'paid', 'cancelled')),
  paid_at timestamptz,
  paid_by uuid references public.users(id) on delete set null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ============================================================================
-- 6a. INVENTORY MASTER TABLES (created before products/recipes)
-- ============================================================================
create table if not exists public.units (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  symbol text not null unique,
  unit_type text not null default 'quantity'
    check (unit_type in ('weight', 'volume', 'quantity')),
  conversion_factor numeric(12, 6) not null default 1 check (conversion_factor > 0),
  created_at timestamptz not null default now()
);

create table if not exists public.warehouses (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references public.branches(id) on delete set null,
  code text not null unique,
  name text not null,
  location text,
  is_default boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  contact_name text,
  phone text,
  email text,
  address text,
  tax_number text,
  payment_terms text,
  notes text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ingredients (
  id uuid primary key default gen_random_uuid(),
  sku text unique,
  name text not null,
  unit_id uuid references public.units(id) on delete restrict,
  default_supplier_id uuid references public.suppliers(id) on delete set null,
  cost_per_unit numeric(12, 4) not null default 0 check (cost_per_unit >= 0),
  min_stock_level numeric(12, 3) not null default 0 check (min_stock_level >= 0),
  is_active boolean not null default true,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ============================================================================
-- 2. PRODUCTS & CATEGORIES
-- ============================================================================
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references public.categories(id) on delete set null,
  name text not null,
  slug text not null unique,
  description text,
  image_url text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  category_id uuid references public.categories(id) on delete set null,
  sku text unique,
  barcode text unique,
  name text not null,
  slug text not null unique,
  description text,
  product_type text not null default 'prepared'
    check (product_type in ('prepared', 'retail', 'combo')),
  base_price numeric(12, 2) not null default 0 check (base_price >= 0),
  cost_price numeric(12, 2) not null default 0 check (cost_price >= 0),
  image_url text,
  is_available boolean not null default true,
  is_featured boolean not null default false,
  track_inventory boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  sku text unique,
  name text not null, -- e.g. Small, Medium, Large, Iced, Hot
  price_adjustment numeric(12, 2) not null default 0,
  cost_price numeric(12, 2) not null default 0 check (cost_price >= 0),
  is_default boolean not null default false,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.product_addon_groups (
  id uuid primary key default gen_random_uuid(),
  product_id uuid references public.products(id) on delete cascade, -- Null = reusable global group
  name text not null, -- e.g. Milk Options, Syrups, Extra Toppings
  min_select integer not null default 0 check (min_select >= 0),
  max_select integer not null default 1 check (max_select >= 1),
  is_required boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.product_addons (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.product_addon_groups(id) on delete cascade,
  ingredient_id uuid references public.ingredients(id) on delete set null,
  name text not null,
  price numeric(12, 2) not null default 0 check (price >= 0),
  is_available boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.product_recipes (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  variant_id uuid references public.product_variants(id) on delete cascade,
  ingredient_id uuid not null references public.ingredients(id) on delete restrict,
  unit_id uuid references public.units(id) on delete restrict,
  quantity numeric(12, 3) not null check (quantity > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  image_url text not null,
  alt_text text,
  is_primary boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.product_prices (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  variant_id uuid references public.product_variants(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete cascade,
  price_type text not null default 'regular'
    check (price_type in ('regular', 'dine_in', 'takeaway', 'delivery', 'happy_hour', 'wholesale')),
  price numeric(12, 2) not null check (price >= 0),
  currency_code text not null default 'USD',
  effective_from timestamptz not null default now(),
  effective_to timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ============================================================================
-- 7. CUSTOMERS & LOYALTY
-- ============================================================================
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  customer_code text unique,
  full_name text not null,
  phone text unique,
  email text unique,
  birth_date date,
  gender text check (gender in ('male', 'female', 'other')),
  notes text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.customer_addresses (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  label text not null default 'Home',
  address_line1 text not null,
  address_line2 text,
  city text,
  area text,
  landmark text,
  latitude numeric(10, 7),
  longitude numeric(10, 7),
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.loyalty_points (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null unique references public.customers(id) on delete cascade,
  points_balance integer not null default 0 check (points_balance >= 0),
  lifetime_points integer not null default 0 check (lifetime_points >= 0),
  tier text not null default 'bronze'
    check (tier in ('bronze', 'silver', 'gold', 'platinum')),
  updated_at timestamptz not null default now()
);

create table if not exists public.loyalty_rewards (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  points_required integer not null check (points_required > 0),
  reward_type text not null default 'discount_fixed'
    check (reward_type in ('discount_fixed', 'discount_percent', 'free_product', 'voucher')),
  reward_value numeric(12, 2) not null default 0,
  product_id uuid references public.products(id) on delete set null,
  valid_from timestamptz,
  valid_to timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.loyalty_transactions (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  reward_id uuid references public.loyalty_rewards(id) on delete set null,
  reference_type text, -- e.g. 'sale', 'order', 'manual', 'reward'
  reference_id uuid,
  transaction_type text not null
    check (transaction_type in ('earn', 'redeem', 'expire', 'adjust')),
  points integer not null,
  description text,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.customer_feedback (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references public.customers(id) on delete set null,
  branch_id uuid references public.branches(id) on delete set null,
  order_id uuid, -- Linked logically to orders(id)
  rating integer not null check (rating between 1 and 5),
  comment text,
  status text not null default 'open'
    check (status in ('open', 'reviewed', 'resolved', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ============================================================================
-- 4. TABLES & RESERVATIONS
-- ============================================================================
create table if not exists public.dining_areas (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references public.branches(id) on delete cascade,
  name text not null, -- e.g. Indoor, Outdoor, VIP
  description text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.dining_tables (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references public.branches(id) on delete cascade,
  area_id uuid references public.dining_areas(id) on delete set null,
  table_number text not null,
  capacity integer not null default 2 check (capacity > 0),
  status text not null default 'available'
    check (status in ('available', 'occupied', 'reserved', 'cleaning', 'inactive')),
  qr_code text unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (branch_id, table_number)
);

create table if not exists public.table_reservations (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references public.branches(id) on delete cascade,
  table_id uuid references public.dining_tables(id) on delete set null,
  customer_id uuid references public.customers(id) on delete set null,
  guest_name text not null,
  guest_phone text,
  party_size integer not null check (party_size > 0),
  reserved_for timestamptz not null,
  duration_minutes integer not null default 90 check (duration_minutes > 0),
  status text not null default 'pending'
    check (status in ('pending', 'confirmed', 'seated', 'completed', 'cancelled', 'no_show')),
  notes text,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.table_sessions (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references public.branches(id) on delete cascade,
  table_id uuid not null references public.dining_tables(id) on delete cascade,
  customer_id uuid references public.customers(id) on delete set null,
  reservation_id uuid references public.table_reservations(id) on delete set null,
  opened_by uuid references public.users(id) on delete set null,
  closed_by uuid references public.users(id) on delete set null,
  guest_count integer not null default 1 check (guest_count > 0),
  status text not null default 'open'
    check (status in ('open', 'closed', 'cancelled')),
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.table_status_history (
  id uuid primary key default gen_random_uuid(),
  table_id uuid not null references public.dining_tables(id) on delete cascade,
  previous_status text,
  new_status text not null,
  changed_by uuid references public.users(id) on delete set null,
  reason text,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- 8a. TAX RATES & 3a. POS SUPPORT TABLES
-- ============================================================================
create table if not exists public.tax_rates (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  rate_percent numeric(6, 3) not null check (rate_percent >= 0 and rate_percent <= 100),
  is_inclusive boolean not null default false,
  is_default boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.payment_methods (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  is_online boolean not null default false,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.discounts (
  id uuid primary key default gen_random_uuid(),
  code text unique,
  name text not null,
  description text,
  discount_type text not null
    check (discount_type in ('percentage', 'fixed')),
  value numeric(12, 2) not null check (value >= 0),
  min_order_amount numeric(12, 2) not null default 0 check (min_order_amount >= 0),
  max_discount_amount numeric(12, 2),
  usage_limit integer,
  used_count integer not null default 0,
  valid_from timestamptz,
  valid_to timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.cash_registers (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references public.branches(id) on delete cascade,
  code text not null unique,
  name text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.cash_sessions (
  id uuid primary key default gen_random_uuid(),
  register_id uuid not null references public.cash_registers(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete set null,
  opened_by uuid references public.users(id) on delete set null,
  closed_by uuid references public.users(id) on delete set null,
  opening_balance numeric(12, 2) not null default 0,
  expected_closing_balance numeric(12, 2),
  actual_closing_balance numeric(12, 2),
  variance_amount numeric(12, 2),
  status text not null default 'open'
    check (status in ('open', 'closed')),
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.cash_movements (
  id uuid primary key default gen_random_uuid(),
  cash_session_id uuid not null references public.cash_sessions(id) on delete cascade,
  movement_type text not null
    check (movement_type in ('cash_in', 'cash_out', 'float', 'drop')),
  amount numeric(12, 2) not null check (amount > 0),
  reason text,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- 5. ORDERS & KITCHEN
-- ============================================================================
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  branch_id uuid references public.branches(id) on delete set null,
  table_id uuid references public.dining_tables(id) on delete set null,
  table_session_id uuid references public.table_sessions(id) on delete set null,
  customer_id uuid references public.customers(id) on delete set null,
  waiter_id uuid references public.users(id) on delete set null,
  order_type text not null default 'dine_in'
    check (order_type in ('dine_in', 'takeaway', 'delivery', 'online')),
  status text not null default 'pending'
    check (status in ('pending', 'confirmed', 'preparing', 'ready', 'served', 'completed', 'cancelled')),
  subtotal numeric(12, 2) not null default 0,
  discount_amount numeric(12, 2) not null default 0,
  tax_amount numeric(12, 2) not null default 0,
  total_amount numeric(12, 2) not null default 0,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Add FK on customer_feedback.order_id now that orders exists
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'customer_feedback_order_id_fkey'
  ) then
    alter table public.customer_feedback
      add constraint customer_feedback_order_id_fkey
      foreign key (order_id) references public.orders(id) on delete set null;
  end if;
end;
$$;

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  variant_id uuid references public.product_variants(id) on delete set null,
  product_name text not null,
  quantity integer not null check (quantity > 0),
  unit_price numeric(12, 2) not null check (unit_price >= 0),
  discount_amount numeric(12, 2) not null default 0,
  total_price numeric(12, 2) not null default 0,
  status text not null default 'pending'
    check (status in ('pending', 'preparing', 'ready', 'served', 'cancelled')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.order_status_history (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  previous_status text,
  new_status text not null,
  changed_by uuid references public.users(id) on delete set null,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.kitchen_stations (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references public.branches(id) on delete cascade,
  code text not null unique,
  name text not null, -- e.g. Coffee, Kitchen, Bakery
  printer_name text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.kitchen_item_status (
  id uuid primary key default gen_random_uuid(),
  code text not null unique, -- pending, preparing, ready, served, cancelled
  name text not null,
  sort_order integer not null default 0,
  color_hex text,
  created_at timestamptz not null default now()
);

create table if not exists public.kitchen_orders (
  id uuid primary key default gen_random_uuid(),
  ticket_number text not null unique,
  order_id uuid not null references public.orders(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete set null,
  station_id uuid references public.kitchen_stations(id) on delete set null,
  status text not null default 'pending'
    check (status in ('pending', 'preparing', 'ready', 'served', 'cancelled')),
  priority integer not null default 0,
  started_at timestamptz,
  completed_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.kitchen_order_items (
  id uuid primary key default gen_random_uuid(),
  kitchen_order_id uuid not null references public.kitchen_orders(id) on delete cascade,
  order_item_id uuid references public.order_items(id) on delete set null,
  status_id uuid references public.kitchen_item_status(id) on delete set null,
  item_name text not null,
  quantity integer not null check (quantity > 0),
  prepared_by uuid references public.users(id) on delete set null,
  started_at timestamptz,
  ready_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ============================================================================
-- 3b. POS & SALES TRANSACTIONS
-- ============================================================================
create table if not exists public.sales (
  id uuid primary key default gen_random_uuid(),
  sale_number text not null unique,
  branch_id uuid references public.branches(id) on delete set null,
  order_id uuid references public.orders(id) on delete set null,
  cash_session_id uuid references public.cash_sessions(id) on delete set null,
  customer_id uuid references public.customers(id) on delete set null,
  cashier_id uuid references public.users(id) on delete set null,
  tax_rate_id uuid references public.tax_rates(id) on delete set null,
  sale_type text not null default 'dine_in'
    check (sale_type in ('dine_in', 'takeaway', 'delivery', 'online')),
  subtotal numeric(12, 2) not null default 0,
  discount_amount numeric(12, 2) not null default 0,
  tax_amount numeric(12, 2) not null default 0,
  tip_amount numeric(12, 2) not null default 0,
  total_amount numeric(12, 2) not null default 0,
  paid_amount numeric(12, 2) not null default 0,
  change_amount numeric(12, 2) not null default 0,
  payment_status text not null default 'paid'
    check (payment_status in ('unpaid', 'partial', 'paid', 'refunded', 'partially_refunded')),
  status text not null default 'completed'
    check (status in ('draft', 'completed', 'voided', 'refunded')),
  notes text,
  sold_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.sale_items (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  variant_id uuid references public.product_variants(id) on delete set null,
  product_name text not null,
  quantity integer not null check (quantity > 0),
  unit_price numeric(12, 2) not null check (unit_price >= 0),
  discount_amount numeric(12, 2) not null default 0,
  tax_amount numeric(12, 2) not null default 0,
  total_price numeric(12, 2) not null default 0,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.sale_item_addons (
  id uuid primary key default gen_random_uuid(),
  sale_item_id uuid not null references public.sale_items(id) on delete cascade,
  addon_id uuid references public.product_addons(id) on delete set null,
  addon_name text not null,
  quantity integer not null default 1 check (quantity > 0),
  unit_price numeric(12, 2) not null default 0 check (unit_price >= 0),
  total_price numeric(12, 2) not null default 0 check (total_price >= 0),
  created_at timestamptz not null default now()
);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales(id) on delete cascade,
  payment_method_id uuid references public.payment_methods(id) on delete set null,
  cash_session_id uuid references public.cash_sessions(id) on delete set null,
  amount numeric(12, 2) not null check (amount > 0),
  currency_code text not null default 'USD',
  reference_number text,
  status text not null default 'completed'
    check (status in ('pending', 'completed', 'failed', 'refunded')),
  received_by uuid references public.users(id) on delete set null,
  paid_at timestamptz not null default now(),
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.sale_discounts (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales(id) on delete cascade,
  discount_id uuid references public.discounts(id) on delete set null,
  discount_name text not null,
  discount_type text not null check (discount_type in ('percentage', 'fixed')),
  discount_value numeric(12, 2) not null default 0,
  amount_applied numeric(12, 2) not null default 0 check (amount_applied >= 0),
  created_at timestamptz not null default now()
);

create table if not exists public.refunds (
  id uuid primary key default gen_random_uuid(),
  refund_number text not null unique,
  sale_id uuid not null references public.sales(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete set null,
  payment_method_id uuid references public.payment_methods(id) on delete set null,
  total_amount numeric(12, 2) not null check (total_amount > 0),
  reason text,
  status text not null default 'completed'
    check (status in ('pending', 'approved', 'completed', 'rejected')),
  processed_by uuid references public.users(id) on delete set null,
  refunded_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.refund_items (
  id uuid primary key default gen_random_uuid(),
  refund_id uuid not null references public.refunds(id) on delete cascade,
  sale_item_id uuid references public.sale_items(id) on delete set null,
  quantity integer not null check (quantity > 0),
  refund_amount numeric(12, 2) not null check (refund_amount >= 0),
  restock boolean not null default false,
  reason text,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- 6b. INVENTORY & PURCHASING
-- ============================================================================
create table if not exists public.inventory (
  id uuid primary key default gen_random_uuid(),
  warehouse_id uuid not null references public.warehouses(id) on delete cascade,
  ingredient_id uuid not null references public.ingredients(id) on delete cascade,
  quantity_on_hand numeric(12, 3) not null default 0,
  reorder_level numeric(12, 3) not null default 0,
  updated_at timestamptz not null default now(),
  unique (warehouse_id, ingredient_id)
);

create table if not exists public.inventory_transactions (
  id uuid primary key default gen_random_uuid(),
  warehouse_id uuid not null references public.warehouses(id) on delete cascade,
  ingredient_id uuid not null references public.ingredients(id) on delete cascade,
  transaction_type text not null
    check (transaction_type in ('purchase_in', 'sale_out', 'adjustment', 'transfer_in', 'transfer_out', 'waste', 'return')),
  quantity_change numeric(12, 3) not null,
  unit_cost numeric(12, 4),
  reference_type text,
  reference_id uuid,
  notes text,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.stock_adjustments (
  id uuid primary key default gen_random_uuid(),
  adjustment_number text not null unique,
  warehouse_id uuid not null references public.warehouses(id) on delete cascade,
  ingredient_id uuid not null references public.ingredients(id) on delete cascade,
  previous_quantity numeric(12, 3) not null,
  new_quantity numeric(12, 3) not null,
  difference numeric(12, 3) not null,
  reason text not null,
  approved_by uuid references public.users(id) on delete set null,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.stock_transfers (
  id uuid primary key default gen_random_uuid(),
  transfer_number text not null unique,
  from_warehouse_id uuid not null references public.warehouses(id) on delete restrict,
  to_warehouse_id uuid not null references public.warehouses(id) on delete restrict,
  ingredient_id uuid not null references public.ingredients(id) on delete restrict,
  quantity numeric(12, 3) not null check (quantity > 0),
  status text not null default 'pending'
    check (status in ('pending', 'in_transit', 'completed', 'cancelled')),
  requested_by uuid references public.users(id) on delete set null,
  approved_by uuid references public.users(id) on delete set null,
  transferred_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (from_warehouse_id <> to_warehouse_id)
);

create table if not exists public.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  po_number text not null unique,
  supplier_id uuid not null references public.suppliers(id) on delete restrict,
  warehouse_id uuid references public.warehouses(id) on delete set null,
  branch_id uuid references public.branches(id) on delete set null,
  status text not null default 'draft'
    check (status in ('draft', 'ordered', 'partially_received', 'received', 'cancelled')),
  order_date date not null default current_date,
  expected_date date,
  subtotal numeric(12, 2) not null default 0,
  tax_amount numeric(12, 2) not null default 0,
  total_amount numeric(12, 2) not null default 0,
  notes text,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.purchase_order_items (
  id uuid primary key default gen_random_uuid(),
  purchase_order_id uuid not null references public.purchase_orders(id) on delete cascade,
  ingredient_id uuid not null references public.ingredients(id) on delete restrict,
  unit_id uuid references public.units(id) on delete restrict,
  quantity_ordered numeric(12, 3) not null check (quantity_ordered > 0),
  quantity_received numeric(12, 3) not null default 0 check (quantity_received >= 0),
  unit_cost numeric(12, 4) not null check (unit_cost >= 0),
  total_cost numeric(12, 2) not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.goods_receipts (
  id uuid primary key default gen_random_uuid(),
  receipt_number text not null unique,
  purchase_order_id uuid not null references public.purchase_orders(id) on delete cascade,
  warehouse_id uuid references public.warehouses(id) on delete set null,
  received_by uuid references public.users(id) on delete set null,
  received_at timestamptz not null default now(),
  status text not null default 'received'
    check (status in ('received', 'partial', 'rejected')),
  notes text,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- 8b. ACCOUNTING & EXPENSES
-- ============================================================================
create table if not exists public.expense_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.accounts (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  account_type text not null
    check (account_type in ('asset', 'liability', 'equity', 'income', 'expense')),
  balance numeric(14, 2) not null default 0,
  currency_code text not null default 'USD',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.financial_periods (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  start_date date not null,
  end_date date not null,
  status text not null default 'open'
    check (status in ('open', 'closed', 'locked')),
  closed_by uuid references public.users(id) on delete set null,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  check (end_date >= start_date)
);

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references public.branches(id) on delete set null,
  category_id uuid references public.expense_categories(id) on delete set null,
  account_id uuid references public.accounts(id) on delete set null,
  financial_period_id uuid references public.financial_periods(id) on delete set null,
  reference_number text,
  title text not null,
  description text,
  amount numeric(12, 2) not null check (amount > 0),
  expense_date date not null default current_date,
  payment_method_id uuid references public.payment_methods(id) on delete set null,
  status text not null default 'recorded'
    check (status in ('draft', 'recorded', 'approved', 'voided')),
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.income_records (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references public.branches(id) on delete set null,
  account_id uuid references public.accounts(id) on delete set null,
  financial_period_id uuid references public.financial_periods(id) on delete set null,
  source text not null,
  description text,
  amount numeric(12, 2) not null check (amount > 0),
  income_date date not null default current_date,
  payment_method_id uuid references public.payment_methods(id) on delete set null,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references public.branches(id) on delete set null,
  account_id uuid not null references public.accounts(id) on delete restrict,
  financial_period_id uuid references public.financial_periods(id) on delete set null,
  transaction_type text not null
    check (transaction_type in ('debit', 'credit')),
  amount numeric(14, 2) not null check (amount > 0),
  currency_code text not null default 'USD',
  reference_type text,
  reference_id uuid,
  description text,
  occurred_at timestamptz not null default now(),
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  invoice_number text not null unique,
  invoice_type text not null
    check (invoice_type in ('sale', 'purchase')),
  branch_id uuid references public.branches(id) on delete set null,
  sale_id uuid references public.sales(id) on delete set null,
  purchase_order_id uuid references public.purchase_orders(id) on delete set null,
  customer_id uuid references public.customers(id) on delete set null,
  supplier_id uuid references public.suppliers(id) on delete set null,
  issue_date date not null default current_date,
  due_date date,
  subtotal numeric(12, 2) not null default 0,
  tax_amount numeric(12, 2) not null default 0,
  discount_amount numeric(12, 2) not null default 0,
  total_amount numeric(12, 2) not null default 0,
  status text not null default 'issued'
    check (status in ('draft', 'issued', 'paid', 'overdue', 'cancelled')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ============================================================================
-- 9b. BRANCH MANAGEMENT
-- ============================================================================
create table if not exists public.branch_users (
  branch_id uuid not null references public.branches(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  role_id uuid references public.roles(id) on delete set null,
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (branch_id, user_id)
);

create table if not exists public.branch_products (
  branch_id uuid not null references public.branches(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  is_available boolean not null default true,
  override_price numeric(12, 2) check (override_price >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (branch_id, product_id)
);

create table if not exists public.branch_inventory (
  branch_id uuid not null references public.branches(id) on delete cascade,
  ingredient_id uuid not null references public.ingredients(id) on delete cascade,
  quantity_on_hand numeric(12, 3) not null default 0,
  min_stock_level numeric(12, 3) not null default 0,
  updated_at timestamptz not null default now(),
  primary key (branch_id, ingredient_id)
);

create table if not exists public.branch_settings (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id) on delete cascade,
  setting_key text not null,
  setting_value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  unique (branch_id, setting_key)
);

-- ============================================================================
-- 10. NOTIFICATIONS & SYSTEM
-- ============================================================================
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.users(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete set null,
  title text not null,
  message text not null,
  notification_type text not null default 'info'
    check (notification_type in ('info', 'success', 'warning', 'error', 'order', 'inventory')),
  is_read boolean not null default false,
  read_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.users(id) on delete set null,
  branch_id uuid references public.branches(id) on delete set null,
  action text not null,
  entity_type text,
  entity_id uuid,
  description text,
  ip_address inet,
  user_agent text,
  created_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.users(id) on delete set null,
  branch_id uuid references public.branches(id) on delete set null,
  table_name text not null,
  record_id uuid,
  action text not null check (action in ('INSERT', 'UPDATE', 'DELETE', 'OTHER')),
  old_values jsonb,
  new_values jsonb,
  ip_address inet,
  created_at timestamptz not null default now()
);

create table if not exists public.system_settings (
  id uuid primary key default gen_random_uuid(),
  setting_key text not null unique,
  setting_value jsonb not null default '{}'::jsonb,
  description text,
  updated_by uuid references public.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.app_settings (
  id uuid primary key default gen_random_uuid(),
  app_name text not null default 'leggero-cafe',
  setting_key text not null,
  setting_value jsonb not null default '{}'::jsonb,
  is_public boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (app_name, setting_key)
);

create table if not exists public.attachments (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null,
  entity_id uuid not null,
  file_name text not null,
  file_url text not null,
  storage_path text,
  mime_type text,
  file_size_bytes bigint check (file_size_bytes >= 0),
  uploaded_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- INDEXES FOR COMMON QUERIES
-- ============================================================================
create index if not exists idx_users_role_id on public.users(role_id);
create index if not exists idx_employees_branch_id on public.employees(branch_id);
create index if not exists idx_employee_attendance_date on public.employee_attendance(attendance_date);
create index if not exists idx_products_category_id on public.products(category_id);
create index if not exists idx_product_variants_product_id on public.product_variants(product_id);
create index if not exists idx_orders_branch_status on public.orders(branch_id, status);
create index if not exists idx_orders_created_at on public.orders(created_at desc);
create index if not exists idx_order_items_order_id on public.order_items(order_id);
create index if not exists idx_kitchen_orders_status on public.kitchen_orders(status);
create index if not exists idx_sales_branch_sold_at on public.sales(branch_id, sold_at desc);
create index if not exists idx_sales_customer_id on public.sales(customer_id);
create index if not exists idx_sale_items_sale_id on public.sale_items(sale_id);
create index if not exists idx_payments_sale_id on public.payments(sale_id);
create index if not exists idx_inventory_transactions_ingredient on public.inventory_transactions(ingredient_id, created_at desc);
create index if not exists idx_expenses_branch_date on public.expenses(branch_id, expense_date desc);
create index if not exists idx_transactions_account_occurred on public.transactions(account_id, occurred_at desc);
create index if not exists idx_notifications_user_read on public.notifications(user_id, is_read);
create index if not exists idx_activity_logs_created_at on public.activity_logs(created_at desc);
create index if not exists idx_audit_logs_table_record on public.audit_logs(table_name, record_id);
create index if not exists idx_attachments_entity on public.attachments(entity_type, entity_id);

-- ============================================================================
-- AUTO-UPDATE updated_at TRIGGERS
-- ============================================================================
do $$
declare
  tbl text;
  tbls text[] := array[
    'branches', 'roles', 'users', 'employees', 'employee_shifts',
    'employee_attendance', 'employee_salaries', 'warehouses', 'suppliers',
    'ingredients', 'categories', 'products', 'product_variants',
    'product_addon_groups', 'product_addons', 'product_recipes',
    'product_prices', 'customers', 'customer_addresses', 'loyalty_points',
    'loyalty_rewards', 'customer_feedback', 'dining_areas', 'dining_tables',
    'table_reservations', 'table_sessions', 'tax_rates', 'discounts',
    'cash_registers', 'cash_sessions', 'orders', 'order_items',
    'kitchen_stations', 'kitchen_orders', 'kitchen_order_items', 'sales',
    'refunds', 'inventory', 'stock_transfers', 'purchase_orders',
    'accounts', 'expenses', 'income_records', 'invoices',
    'branch_products', 'branch_inventory', 'branch_settings',
    'system_settings', 'app_settings'
  ];
begin
  foreach tbl in array tbls loop
    if not exists (
      select 1 from pg_trigger where tgname = format('trg_%s_updated_at', tbl)
    ) then
      execute format(
        'create trigger trg_%I_updated_at before update on public.%I for each row execute function public.set_updated_at();',
        tbl, tbl
      );
    end if;
  end loop;
end;
$$;
