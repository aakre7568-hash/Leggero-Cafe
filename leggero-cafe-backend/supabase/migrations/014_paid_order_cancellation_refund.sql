create or replace function public.guard_sales_for_cancelled_orders()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order_status text;
begin
  if new.order_id is null then
    return new;
  end if;

  select status into v_order_status
  from public.orders
  where id = new.order_id
  for update;

  if v_order_status = 'cancelled' then
    if new.sale_number like 'REFUND-%'
      and new.total_amount < 0
      and new.payment_status = 'refunded'
    then
      return new;
    end;
    raise exception using errcode = 'P0001', message = 'ORDER_IS_CANCELLED';
  end if;

  return new;
end;
$$;

create or replace function public.cancel_pos_order_with_refund(
  p_order_id uuid,
  p_actor_id uuid default null,
  p_reason text default 'Order cancelled'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_cancelled_status_id uuid;
  v_already_cancelled boolean;
  v_reason text;
  v_sale public.sales%rowtype;
  v_sale_paid_amount numeric(12, 2);
  v_completed_payment_amount numeric(12, 2);
  v_refund_sale_number text;
  v_refund_number text;
begin
  select *
  into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'ORDER_NOT_FOUND';
  end if;

  v_already_cancelled := v_order.status = 'cancelled';
  if v_order.status = 'completed' then
    raise exception using errcode = 'P0001', message = 'ORDER_ALREADY_COMPLETED';
  end if;

  v_reason := coalesce(nullif(left(trim(p_reason), 500), ''), 'Order cancelled');

  if not v_already_cancelled then
    update public.orders
    set status = 'cancelled',
      cancelled_at = coalesce(cancelled_at, now())
    where id = p_order_id;

    insert into public.order_status_history (
      order_id, previous_status, new_status, changed_by, notes
    ) values (
      p_order_id, v_order.status, 'cancelled', p_actor_id, v_reason
    );
  elsif not exists (
    select 1
    from public.order_status_history h
    where h.order_id = p_order_id
      and h.new_status = 'cancelled'
  ) then
    update public.orders
    set cancelled_at = coalesce(cancelled_at, updated_at, created_at)
    where id = p_order_id;

    insert into public.order_status_history (
      order_id, previous_status, new_status, changed_by, notes
    ) values (
      p_order_id, null, 'cancelled', p_actor_id, v_reason
    );
  end if;

  for v_sale in
    select *
    from public.sales
    where order_id = p_order_id
    order by created_at
  loop
    select coalesce(sum(p.amount), 0)
    into v_completed_payment_amount
    from public.payments p
    where p.sale_id = v_sale.id
      and p.status = 'completed';

    v_sale_paid_amount := greatest(
      coalesce(v_sale.paid_amount, 0),
      coalesce(v_completed_payment_amount, 0)
    );

    if v_sale_paid_amount > 0.01 then
      update public.sales
      set payment_status = 'refunded',
        updated_at = now()
      where id = v_sale.id;

      v_refund_sale_number := 'REFUND-' || v_order.order_number || '-' || substr(v_sale.id::text, 1, 8);
      v_refund_number := 'REF-' || v_order.order_number || '-' || substr(v_sale.id::text, 1, 8);

      insert into public.sales (
        sale_number,
        branch_id,
        order_id,
        customer_id,
        cashier_id,
        sale_type,
        subtotal,
        discount_amount,
        tax_amount,
        tip_amount,
        total_amount,
        paid_amount,
        change_amount,
        payment_status,
        status,
        notes,
        sold_at
      ) values (
        v_refund_sale_number,
        v_sale.branch_id,
        p_order_id,
        v_sale.customer_id,
        v_sale.cashier_id,
        v_sale.sale_type,
        -v_sale_paid_amount,
        0,
        0,
        0,
        -v_sale_paid_amount,
        -v_sale_paid_amount,
        0,
        'refunded',
        'completed',
        'Refund for cancelled order ' || v_order.order_number,
        now()
      )
      on conflict (sale_number) do nothing;

      insert into public.refunds (
        refund_number,
        sale_id,
        branch_id,
        total_amount,
        reason,
        status,
        processed_by,
        refunded_at
      ) values (
        v_refund_number,
        v_sale.id,
        v_sale.branch_id,
        v_sale_paid_amount,
        v_reason,
        'completed',
        p_actor_id,
        now()
      )
      on conflict (refund_number) do nothing;
    else
      update public.sales
      set status = 'voided',
        updated_at = now()
      where id = v_sale.id
        and status <> 'voided';
    end;
  end loop;

  update public.order_items
  set status = 'cancelled'
  where order_id = p_order_id
    and status not in ('served', 'cancelled');

  if v_order.table_session_id is not null then
    update public.table_sessions
    set status = 'cancelled',
      closed_at = coalesce(closed_at, now()),
      closed_by = coalesce(closed_by, p_actor_id)
    where id = v_order.table_session_id
      and status = 'open';
  end if;

  update public.kitchen_orders
  set status = 'cancelled'
  where order_id = p_order_id
    and status not in ('served', 'cancelled');

  select id into v_cancelled_status_id
  from public.kitchen_item_status
  where code = 'cancelled'
  limit 1;

  if v_cancelled_status_id is not null then
    update public.kitchen_order_items ki
    set status_id = v_cancelled_status_id
    from public.kitchen_orders ko
    where ko.id = ki.kitchen_order_id
      and ko.order_id = p_order_id
      and (
        ki.status_id is null
        or ki.status_id not in (
          select id
          from public.kitchen_item_status
          where code in ('served', 'cancelled')
        )
      );
  end if;

  return jsonb_build_object(
    'id', v_order.id,
    'order_number', v_order.order_number,
    'status', 'cancelled',
    'already_cancelled', v_already_cancelled,
    'refund_created', true
  );
end;
$$;

revoke all on function public.cancel_pos_order_with_refund(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.cancel_pos_order_with_refund(uuid, uuid, text) to service_role;
