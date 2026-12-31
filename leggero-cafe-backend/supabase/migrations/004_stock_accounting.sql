create table if not exists public.stock_items (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references public.branches(id) on delete set null,
  sku text not null unique,
  name text not null,
  category text,
  unit text not null default 'piece',
  quantity_on_hand numeric(14,3) not null default 0,
  average_unit_cost numeric(14,4) not null default 0,
  reorder_level numeric(14,3) not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  movement_number text not null unique,
  stock_item_id uuid not null references public.stock_items(id) on delete restrict,
  movement_type text not null check (movement_type in (
    'opening', 'purchase_in', 'sale_out', 'waste_out', 'adjustment_in',
    'adjustment_out', 'transfer_in', 'transfer_out', 'return_in'
  )),
  quantity numeric(14,3) not null check (quantity > 0),
  unit_cost numeric(14,4),
  total_cost numeric(14,4),
  balance_quantity numeric(14,3),
  balance_unit_cost numeric(14,4),
  balance_value numeric(14,4),
  reference_type text,
  reference_id text,
  notes text,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.stock_counts (
  id uuid primary key default gen_random_uuid(),
  count_number text not null unique,
  stock_item_id uuid not null references public.stock_items(id) on delete restrict,
  system_quantity numeric(14,3) not null,
  counted_quantity numeric(14,3) not null,
  difference_quantity numeric(14,3) not null,
  unit_cost numeric(14,4) not null,
  status text not null default 'draft' check (status in ('draft', 'approved', 'cancelled')),
  notes text,
  counted_by uuid references public.users(id) on delete set null,
  approved_by uuid references public.users(id) on delete set null,
  counted_at timestamptz not null default now(),
  approved_at timestamptz,
  created_at timestamptz not null default now()
);

create or replace function public.apply_stock_movement()
returns trigger
language plpgsql
as $$
declare
  item public.stock_items%rowtype;
  incoming boolean := new.movement_type in ('opening', 'purchase_in', 'adjustment_in', 'transfer_in', 'return_in');
  new_qty numeric(14,3);
  effective_cost numeric(14,4);
begin
  select * into item from public.stock_items where id = new.stock_item_id for update;
  if not found then
    raise exception 'Stock item not found';
  end if;

  if incoming then
    effective_cost := coalesce(new.unit_cost, item.average_unit_cost);
    new_qty := item.quantity_on_hand + new.quantity;
    if new_qty > 0 then
      effective_cost := case
        when item.quantity_on_hand <= 0 then effective_cost
        else ((item.quantity_on_hand * item.average_unit_cost) + (new.quantity * effective_cost)) / new_qty
      end;
    end if;
  else
    if item.quantity_on_hand < new.quantity then
      raise exception 'Insufficient stock: available %, requested %', item.quantity_on_hand, new.quantity;
    end if;
    effective_cost := item.average_unit_cost;
    new_qty := item.quantity_on_hand - new.quantity;
  end if;

  new.unit_cost := effective_cost;
  new.total_cost := new.quantity * effective_cost;
  new.balance_quantity := new_qty;
  new.balance_unit_cost := effective_cost;
  new.balance_value := new_qty * effective_cost;

  update public.stock_items
    set quantity_on_hand = new_qty,
        average_unit_cost = effective_cost,
        updated_at = now()
    where id = new.stock_item_id;

  return new;
end;
$$;

drop trigger if exists stock_movement_apply on public.stock_movements;
create trigger stock_movement_apply
before insert on public.stock_movements
for each row execute function public.apply_stock_movement();
