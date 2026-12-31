-- ============================================================================
-- Leggero Cafe System - Initial Lookup Seed Data (idempotent)
-- Run after 001_initial_schema.sql in Supabase Dashboard -> SQL Editor
-- ============================================================================

-- Default branch
insert into public.branches (code, name, is_active)
values ('MAIN', 'Leggero Cafe - Main Branch', true)
on conflict (code) do nothing;

-- Roles
insert into public.roles (name, description, is_system) values
  ('Super Admin', 'Unrestricted system access', true),
  ('Admin', 'Full system access', true),
  ('Manager', 'Branch and operations management', true),
  ('Cashier', 'POS sales and cash sessions', true),
  ('Waiter', 'Table service and orders', true),
  ('Chef', 'Kitchen preparation and tickets', true)
on conflict (name) do nothing;

-- Default Super Admin account. Change this password after first login.
insert into public.users (
  role_id,
  default_branch_id,
  username,
  email,
  password_hash,
  pin_code_hash,
  full_name,
  is_active
)
select
  r.id,
  b.id,
  'superadmin',
  'superadmin@leggerocafe.local',
  'scrypt:0689545e044735e559dd0757ad497e48:87b4fbf224345ea80d0edc1cc0e02c45b035f7e4b00d2e2e507a7e0426bcaf3d8a9320259831e1b726e768438d30e4766fa0360bf6601ef16ba434640834b033',
  'scrypt:7ba813298e40017fbd07708072911f54:a8718d62c4509133689eb90ceb50d249c86d7ea8a733b18818a85accc6ab3c392433c431fbed7750632c26ab9ddfd96cea9aaaf03c70915e314cca48f9371da8',
  'Leggero Super Admin',
  true
from public.roles r
cross join public.branches b
where r.name = 'Super Admin'
  and b.code = 'MAIN'
on conflict (username) do update
set
  role_id = excluded.role_id,
  default_branch_id = excluded.default_branch_id,
  email = excluded.email,
  password_hash = excluded.password_hash,
  pin_code_hash = excluded.pin_code_hash,
  full_name = excluded.full_name,
  is_active = true;

-- Grant every currently seeded permission to Super Admin.
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
cross join public.permissions p
where r.name = 'Super Admin'
on conflict (role_id, permission_id) do nothing;

-- Product categories (English / Arabic / Kurdish)
insert into public.categories (name, name_en, name_ar, name_ku, slug, sort_order) values
  ('Coffee', 'Coffee', 'قهوة', 'قاوە', 'coffee', 1),
  ('Tea', 'Tea', 'شاي', 'چای', 'tea', 2),
  ('Cold Drinks', 'Cold Drinks', 'مشروبات باردة', 'خواردنەوەی سارد', 'cold-drinks', 3),
  ('Desserts', 'Desserts', 'حلويات', 'شیرینی', 'desserts', 4),
  ('Food', 'Food', 'طعام', 'خواردن', 'food', 5)
on conflict (slug) do update set
  name_en = excluded.name_en,
  name_ar = excluded.name_ar,
  name_ku = excluded.name_ku,
  name = excluded.name,
  sort_order = excluded.sort_order,
  updated_at = now();

-- Payment methods
insert into public.payment_methods (code, name, is_online, sort_order) values
  ('cash', 'Cash', false, 1),
  ('card', 'Card', false, 2),
  ('online', 'Online', true, 3)
on conflict (code) do nothing;

-- Units
insert into public.units (name, symbol, unit_type, conversion_factor) values
  ('Kilogram', 'kg', 'weight', 1000),
  ('Gram', 'g', 'weight', 1),
  ('Liter', 'L', 'volume', 1000),
  ('Milliliter', 'ml', 'volume', 1),
  ('Piece', 'pcs', 'quantity', 1)
on conflict (name) do nothing;

-- Kitchen stations
insert into public.kitchen_stations (code, name) values
  ('coffee', 'Coffee'),
  ('kitchen', 'Kitchen'),
  ('bakery', 'Bakery')
on conflict (code) do nothing;

-- Kitchen item statuses
insert into public.kitchen_item_status (code, name, sort_order, color_hex) values
  ('pending', 'Pending', 1, '#F59E0B'),
  ('preparing', 'Preparing', 2, '#3B82F6'),
  ('ready', 'Ready', 3, '#10B981'),
  ('served', 'Served', 4, '#6B7280'),
  ('cancelled', 'Cancelled', 5, '#EF4444')
on conflict (code) do nothing;

-- Dining areas for default branch. Fixed IDs keep integrations, exports, and
-- table assignments stable across database restores.
insert into public.dining_areas (id, branch_id, name, description, sort_order, is_active)
select
  a.id,
  b.id,
  a.name,
  a.description,
  a.sort_order,
  true
from public.branches b
cross join (values
  ('10000000-0000-4000-8000-000000000001'::uuid, 'Outdoor', 'Outdoor seating area', 1),
  ('10000000-0000-4000-8000-000000000002'::uuid, 'Indoor', 'Indoor dining area', 2),
  ('10000000-0000-4000-8000-000000000003'::uuid, 'Window', 'Window-side seating', 3),
  ('10000000-0000-4000-8000-000000000004'::uuid, 'Restaurant Center', 'Central restaurant seating', 4),
  ('10000000-0000-4000-8000-000000000005'::uuid, 'Below TV', 'Seating below the TV', 5),
  ('10000000-0000-4000-8000-000000000006'::uuid, 'Bar / Counter', 'Bar and counter seating', 6),
  ('10000000-0000-4000-8000-000000000007'::uuid, 'Entrance', 'Entrance-side seating', 7),
  ('10000000-0000-4000-8000-000000000008'::uuid, 'VIP', 'Private VIP seating', 8)
) as a(id, name, description, sort_order)
where b.code = 'MAIN'
on conflict (id) do update set
  branch_id = excluded.branch_id,
  name = excluded.name,
  description = excluded.description,
  sort_order = excluded.sort_order,
  is_active = true,
  updated_at = now();

-- Remove old duplicate named areas after fixed areas are in place.
delete from public.dining_areas da
where da.branch_id in (select id from public.branches where code = 'MAIN')
  and da.name in ('Outdoor', 'Indoor', 'Window', 'Restaurant Center', 'Below TV', 'Bar / Counter', 'Entrance', 'VIP')
  and da.id not in (
    '10000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000002',
    '10000000-0000-4000-8000-000000000003',
    '10000000-0000-4000-8000-000000000004',
    '10000000-0000-4000-8000-000000000005',
    '10000000-0000-4000-8000-000000000006',
    '10000000-0000-4000-8000-000000000007',
    '10000000-0000-4000-8000-000000000008'
  );

-- 15 default dining tables for the MAIN branch.
insert into public.dining_tables (
  id,
  branch_id,
  area_id,
  table_number,
  capacity,
  status,
  is_active
)
select
  t.id,
  b.id,
  t.area_id,
  t.table_number,
  t.capacity,
  'available',
  true
from public.branches b
cross join (values
  ('20000000-0000-4000-8000-000000000001'::uuid, '10000000-0000-4000-8000-000000000001'::uuid, 'T1', 4),
  ('20000000-0000-4000-8000-000000000002'::uuid, '10000000-0000-4000-8000-000000000001'::uuid, 'T2', 4),
  ('20000000-0000-4000-8000-000000000003'::uuid, '10000000-0000-4000-8000-000000000001'::uuid, 'T3', 2),
  ('20000000-0000-4000-8000-000000000004'::uuid, '10000000-0000-4000-8000-000000000002'::uuid, 'T4', 4),
  ('20000000-0000-4000-8000-000000000005'::uuid, '10000000-0000-4000-8000-000000000002'::uuid, 'T5', 4),
  ('20000000-0000-4000-8000-000000000006'::uuid, '10000000-0000-4000-8000-000000000002'::uuid, 'T6', 6),
  ('20000000-0000-4000-8000-000000000007'::uuid, '10000000-0000-4000-8000-000000000003'::uuid, 'T7', 2),
  ('20000000-0000-4000-8000-000000000008'::uuid, '10000000-0000-4000-8000-000000000003'::uuid, 'T8', 2),
  ('20000000-0000-4000-8000-000000000009'::uuid, '10000000-0000-4000-8000-000000000003'::uuid, 'T9', 4),
  ('20000000-0000-4000-8000-000000000010'::uuid, '10000000-0000-4000-8000-000000000004'::uuid, 'T10', 4),
  ('20000000-0000-4000-8000-000000000011'::uuid, '10000000-0000-4000-8000-000000000004'::uuid, 'T11', 6),
  ('20000000-0000-4000-8000-000000000012'::uuid, '10000000-0000-4000-8000-000000000005'::uuid, 'T12', 4),
  ('20000000-0000-4000-8000-000000000013'::uuid, '10000000-0000-4000-8000-000000000006'::uuid, 'T13', 2),
  ('20000000-0000-4000-8000-000000000014'::uuid, '10000000-0000-4000-8000-000000000007'::uuid, 'T14', 2),
  ('20000000-0000-4000-8000-000000000015'::uuid, '10000000-0000-4000-8000-000000000008'::uuid, 'T15', 8)
) as t(id, area_id, table_number, capacity)
where b.code = 'MAIN'
on conflict (branch_id, table_number) do update set
  area_id = excluded.area_id,
  capacity = excluded.capacity,
  is_active = true,
  updated_at = now();

-- Default tax rate
insert into public.tax_rates (name, rate_percent, is_inclusive, is_default)
values ('No Tax', 0, false, true)
on conflict (name) do nothing;

-- Expense categories
insert into public.expense_categories (name, description) values
  ('Ingredients & Supplies', 'Coffee beans, milk, syrups, packaging'),
  ('Rent', 'Branch rent'),
  ('Utilities', 'Electricity, water, internet'),
  ('Salaries', 'Staff payroll'),
  ('Maintenance', 'Equipment and facility repairs'),
  ('Marketing', 'Ads and promotions')
on conflict (name) do nothing;
