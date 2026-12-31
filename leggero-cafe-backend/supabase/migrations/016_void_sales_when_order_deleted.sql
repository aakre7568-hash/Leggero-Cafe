create or replace function public.delete_order_with_operational_children(p_order_id uuid)
returns public.orders
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  deleted_order public.orders;
begin
  update public.sales
  set status = 'voided',
    updated_at = now()
  where order_id = p_order_id
    and status <> 'voided';

  delete from public.kitchen_order_items as kitchen_item
  using public.kitchen_orders as kitchen_order
  where kitchen_item.kitchen_order_id = kitchen_order.id
    and kitchen_order.order_id = p_order_id;

  delete from public.kitchen_order_items
  where order_item_id in (
    select id from public.order_items where order_id = p_order_id
  );

  delete from public.kitchen_orders where order_id = p_order_id;
  delete from public.order_status_history where order_id = p_order_id;
  delete from public.order_items where order_id = p_order_id;

  delete from public.orders
  where id = p_order_id
  returning * into deleted_order;

  if not found then
    raise exception using
      errcode = 'P0002',
      message = 'Order not found';
  end if;

  return deleted_order;
end;
$$;

revoke all on function public.delete_order_with_operational_children(uuid)
  from public, anon, authenticated;
grant execute on function public.delete_order_with_operational_children(uuid)
  to service_role;

update public.sales
set status = 'voided',
  updated_at = now()
where order_id is null
  and status = 'completed'
  and payment_status <> 'refunded'
  and sale_number not like 'REFUND-%';

notify pgrst, 'reload schema';
