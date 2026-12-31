alter table public.product_recipes
  add column if not exists stock_item_id uuid references public.stock_items(id) on delete restrict;

alter table public.product_recipes
  alter column ingredient_id drop not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'product_recipes_source_check'
      and conrelid = 'public.product_recipes'::regclass
  ) then
    alter table public.product_recipes
      add constraint product_recipes_source_check
      check (
        (case when ingredient_id is not null then 1 else 0 end)
        + (case when stock_item_id is not null then 1 else 0 end) = 1
      );
  end if;
end;
$$;

create or replace function public.deduct_order_recipe_stock(
  p_order_id uuid,
  p_sale_id uuid,
  p_cashier_id uuid default null
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  stock_row record;
  deducted_count integer := 0;
begin
  if exists (
    select 1
    from public.stock_movements
    where movement_type = 'sale_out'
      and reference_type = 'sale'
      and reference_id = p_sale_id::text
  ) then
    return 0;
  end if;

  for stock_row in
    with recipe_totals as (
      select
        pr.stock_item_id,
        sum(oi.quantity * pr.quantity) as quantity
      from public.order_items oi
      join public.product_recipes pr
        on pr.product_id = oi.product_id
       and (pr.variant_id is null or pr.variant_id = oi.variant_id)
      where oi.order_id = p_order_id
        and oi.status <> 'cancelled'
        and pr.stock_item_id is not null
      group by pr.stock_item_id
    )
    select stock_item_id, quantity
    from recipe_totals
  loop
    insert into public.stock_movements (
      movement_number,
      stock_item_id,
      movement_type,
      quantity,
      reference_type,
      reference_id,
      notes,
      created_by
    )
    values (
      'SALE-' || replace(p_sale_id::text, '-', '') || '-' || replace(stock_row.stock_item_id::text, '-', ''),
      stock_row.stock_item_id,
      'sale_out',
      stock_row.quantity,
      'sale',
      p_sale_id::text,
      'Automatic recipe stock deduction for paid order',
      p_cashier_id
    );
    deducted_count := deducted_count + 1;
  end loop;

  return deducted_count;
end;
$$;

create or replace function public.check_order_recipe_stock(p_order_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  stock_row record;
  checked_count integer := 0;
begin
  for stock_row in
    with recipe_totals as (
      select
        pr.stock_item_id,
        sum(oi.quantity * pr.quantity) as quantity
      from public.order_items oi
      join public.product_recipes pr
        on pr.product_id = oi.product_id
       and (pr.variant_id is null or pr.variant_id = oi.variant_id)
      where oi.order_id = p_order_id
        and oi.status <> 'cancelled'
        and pr.stock_item_id is not null
      group by pr.stock_item_id
    )
    select
      rt.stock_item_id,
      rt.quantity,
      si.name,
      si.quantity_on_hand
    from recipe_totals rt
    join public.stock_items si on si.id = rt.stock_item_id
  loop
    if stock_row.quantity_on_hand < stock_row.quantity then
      raise exception 'INSUFFICIENT_STOCK: % available %, requested %',
        stock_row.name, stock_row.quantity_on_hand, stock_row.quantity;
    end if;
    checked_count := checked_count + 1;
  end loop;

  return checked_count;
end;
$$;

revoke all on function public.deduct_order_recipe_stock(uuid, uuid, uuid) from public;
grant execute on function public.deduct_order_recipe_stock(uuid, uuid, uuid) to service_role;
revoke all on function public.check_order_recipe_stock(uuid) from public;
grant execute on function public.check_order_recipe_stock(uuid) to service_role;
