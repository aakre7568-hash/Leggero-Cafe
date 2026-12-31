create index if not exists orders_created_status_report_idx
  on public.orders (created_at desc, status);
alter table public.orders
  add column if not exists cancelled_at timestamptz;
update public.orders
set cancelled_at = coalesce(updated_at, created_at)
where status = 'cancelled'
  and cancelled_at is null;
update public.sales s
set status = 'voided'
where s.payment_status = 'unpaid'
  and coalesce(s.paid_amount, 0) <= 0.01
  and s.order_id in (
    select o.id
    from public.orders o
    where o.status = 'cancelled'
  )
  and not exists (
    select 1
    from public.payments p
    where p.sale_id = s.id
      and p.status = 'completed'
  );
create index if not exists orders_cancelled_at_report_idx
  on public.orders (cancelled_at desc)
  where status = 'cancelled';
create index if not exists sales_sold_status_report_idx
  on public.sales (sold_at desc, status);
create index if not exists sales_order_id_report_idx
  on public.sales (order_id);
create index if not exists payments_sale_paid_report_idx
  on public.payments (sale_id, paid_at)
  where status = 'completed';
create index if not exists sale_items_sale_id_report_idx
  on public.sale_items (sale_id);

create or replace function public.cancel_pos_order(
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
  v_paid_amount numeric(12, 2);
  v_cancelled_status_id uuid;
  v_already_cancelled boolean;
  v_reason text;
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

  select coalesce(sum(p.amount), 0)
  into v_paid_amount
  from public.payments p
  join public.sales s on s.id = p.sale_id
  where s.order_id = p_order_id
    and p.status = 'completed';

  if not v_already_cancelled and (
    v_paid_amount > 0.01
    or exists (
      select 1
      from public.sales s
      where s.order_id = p_order_id
        and (
          coalesce(s.paid_amount, 0) > 0.01
          or s.payment_status in ('partial', 'paid', 'refunded', 'partially_refunded')
        )
    )
  ) then
    raise exception using errcode = 'P0001', message = 'ORDER_HAS_PAYMENTS';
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

  update public.sales s
  set status = 'voided'
  where s.order_id = p_order_id
    and s.payment_status = 'unpaid'
    and coalesce(s.paid_amount, 0) <= 0.01
    and not exists (
      select 1
      from public.payments p
      where p.sale_id = s.id
        and p.status = 'completed'
    );

  return jsonb_build_object(
    'id', v_order.id,
    'order_number', v_order.order_number,
    'status', 'cancelled',
    'already_cancelled', v_already_cancelled
  );
end;
$$;

revoke all on function public.cancel_pos_order(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.cancel_pos_order(uuid, uuid, text) to service_role;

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
    raise exception using errcode = 'P0001', message = 'ORDER_IS_CANCELLED';
  end if;

  return new;
end;
$$;

drop trigger if exists sales_require_open_order on public.sales;
create trigger sales_require_open_order
  before insert or update of order_id on public.sales
  for each row execute function public.guard_sales_for_cancelled_orders();

create or replace function public.guard_payments_for_cancelled_orders()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order_id uuid;
  v_order_status text;
begin
  if new.status <> 'completed' then
    return new;
  end if;

  select order_id into v_order_id
  from public.sales
  where id = new.sale_id;

  if v_order_id is null then
    return new;
  end if;

  select status into v_order_status
  from public.orders
  where id = v_order_id
  for update;

  if v_order_status = 'cancelled' then
    raise exception using errcode = 'P0001', message = 'ORDER_IS_CANCELLED';
  end if;

  return new;
end;
$$;

drop trigger if exists payments_require_open_order on public.payments;
create trigger payments_require_open_order
  before insert or update of sale_id, status on public.payments
  for each row execute function public.guard_payments_for_cancelled_orders();

create or replace function public.get_pos_report(
  p_from_date date default null,
  p_to_date date default null,
  p_granularity text default 'day',
  p_page integer default 1,
  p_page_size integer default 25,
  p_search text default null,
  p_status text default 'all'
)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
with reportable_sales as (
  select s.*
  from public.sales s
  where s.status = 'completed'
    and (
      s.order_id is null
      or not exists (
        select 1
        from public.orders o
        where o.id = s.order_id
          and o.status = 'cancelled'
      )
    )
),
filtered_sales as (
  select s.*
  from reportable_sales s
  where
    (p_from_date is null or (s.sold_at at time zone 'Asia/Baghdad')::date >= p_from_date)
    and (p_to_date is null or (s.sold_at at time zone 'Asia/Baghdad')::date <= p_to_date)
),
filtered_orders as (
  select o.*
  from public.orders o
  where (p_from_date is null or (
      (case when p_status = 'cancelled' and o.status = 'cancelled'
        then coalesce(o.cancelled_at, o.updated_at, o.created_at)
        else o.created_at
      end) at time zone 'Asia/Baghdad'
    )::date >= p_from_date)
    and (p_to_date is null or (
      (case when p_status = 'cancelled' and o.status = 'cancelled'
        then coalesce(o.cancelled_at, o.updated_at, o.created_at)
        else o.created_at
      end) at time zone 'Asia/Baghdad'
    )::date <= p_to_date)
    and (
      coalesce(p_status, 'all') = 'all'
      or (p_status = 'cancelled' and o.status = 'cancelled')
      or (p_status = 'active' and o.status <> 'cancelled')
    )
    and (
      nullif(trim(p_search), '') is null
      or o.order_number ilike '%' || trim(p_search) || '%'
      or coalesce(o.notes, '') ilike '%' || trim(p_search) || '%'
      or exists (
        select 1
        from public.order_items oi
        where oi.order_id = o.id
          and oi.product_name ilike '%' || trim(p_search) || '%'
      )
      or exists (
        select 1
        from public.sales sx
        where sx.order_id = o.id
          and sx.sale_number ilike '%' || trim(p_search) || '%'
      )
    )
),
sales_summary as (
  select
    coalesce(sum(s.total_amount), 0)::numeric(12, 2) as recognized_sales,
    count(*)::integer as sales_count,
    coalesce(sum(s.discount_amount), 0)::numeric(12, 2) as discounts,
    coalesce(sum(s.tax_amount), 0)::numeric(12, 2) as tax
  from filtered_sales s
),
collection_summary as (
  select coalesce(sum(p.amount), 0)::numeric(12, 2) as collected_amount
  from public.payments p
  join reportable_sales s on s.id = p.sale_id
  where p.status = 'completed'
    and (p_from_date is null or (p.paid_at at time zone 'Asia/Baghdad')::date >= p_from_date)
    and (p_to_date is null or (p.paid_at at time zone 'Asia/Baghdad')::date <= p_to_date)
),
order_summary as (
  select
    count(*) filter (where o.status = 'completed'
      and (p_from_date is null or (o.created_at at time zone 'Asia/Baghdad')::date >= p_from_date)
      and (p_to_date is null or (o.created_at at time zone 'Asia/Baghdad')::date <= p_to_date)
    )::integer as completed_order_count,
    count(*) filter (where o.status = 'cancelled'
      and (p_from_date is null or (coalesce(o.cancelled_at, o.updated_at, o.created_at) at time zone 'Asia/Baghdad')::date >= p_from_date)
      and (p_to_date is null or (coalesce(o.cancelled_at, o.updated_at, o.created_at) at time zone 'Asia/Baghdad')::date <= p_to_date)
    )::integer as cancelled_order_count
  from public.orders o
),
sales_by_period as (
  select
    case when p_granularity = 'month'
      then date_trunc('month', s.sold_at at time zone 'Asia/Baghdad')::date
      else date_trunc('day', s.sold_at at time zone 'Asia/Baghdad')::date
    end as period_start,
    sum(s.total_amount)::numeric(12, 2) as sales,
    count(distinct coalesce(s.order_id, s.id))::integer as orders
  from filtered_sales s
  group by 1
),
collections_by_period as (
  select
    case when p_granularity = 'month'
      then date_trunc('month', p.paid_at at time zone 'Asia/Baghdad')::date
      else date_trunc('day', p.paid_at at time zone 'Asia/Baghdad')::date
    end as period_start,
    sum(p.amount)::numeric(12, 2) as collected
  from public.payments p
  join reportable_sales s on s.id = p.sale_id
  where p.status = 'completed'
    and (p_from_date is null or (p.paid_at at time zone 'Asia/Baghdad')::date >= p_from_date)
    and (p_to_date is null or (p.paid_at at time zone 'Asia/Baghdad')::date <= p_to_date)
  group by 1
),
period_rows as (
  select coalesce(s.period_start, c.period_start) as period_start,
    coalesce(s.sales, 0)::numeric(12, 2) as sales,
    coalesce(c.collected, 0)::numeric(12, 2) as collected,
    coalesce(s.orders, 0)::integer as orders
  from sales_by_period s
  full outer join collections_by_period c using (period_start)
),
limited_period_rows as (
  select *
  from period_rows
  order by period_start desc
  limit (case when p_granularity = 'month' then 120 else 366 end)
),
period_limit_info as (
  select count(*) > (case when p_granularity = 'month' then 120 else 366 end) as limited
  from period_rows
),
period_totals as (
  select coalesce(jsonb_agg(jsonb_build_object(
    'period',
    case when p_granularity = 'month' then to_char(period_start, 'YYYY-MM')
      else to_char(period_start, 'YYYY-MM-DD') end,
    'sales', sales,
    'collected', collected,
    'orders', orders
  ) order by period_start), '[]'::jsonb) as rows
  from limited_period_rows
),
payment_totals as (
  select coalesce(jsonb_agg(jsonb_build_object(
    'method', method,
    'amount', amount
  ) order by amount desc), '[]'::jsonb) as rows
  from (
    select coalesce(pm.name, 'Other') as method,
      sum(p.amount)::numeric(12, 2) as amount
    from public.payments p
    join reportable_sales s on s.id = p.sale_id
    left join public.payment_methods pm on pm.id = p.payment_method_id
    where p.status = 'completed'
      and (p_from_date is null or (p.paid_at at time zone 'Asia/Baghdad')::date >= p_from_date)
      and (p_to_date is null or (p.paid_at at time zone 'Asia/Baghdad')::date <= p_to_date)
    group by pm.name
  ) method_rows
),
top_products as (
  select coalesce(jsonb_agg(jsonb_build_object(
    'product_name', product_name,
    'quantity', quantity,
    'amount', amount
  ) order by quantity desc, amount desc), '[]'::jsonb) as rows
  from (
    select si.product_name, sum(si.quantity)::integer as quantity,
      sum(si.total_price)::numeric(12, 2) as amount
    from public.sale_items si
    join filtered_sales s on s.id = si.sale_id
    group by si.product_name
    order by quantity desc, amount desc
    limit 10
  ) product_rows
),
staff_totals as (
  select coalesce(jsonb_agg(jsonb_build_object(
    'staff_name', staff_name,
    'orders', orders,
    'amount', amount
  ) order by amount desc), '[]'::jsonb) as rows
  from (
    select coalesce(nullif(trim(u.full_name), ''), 'Unassigned') as staff_name,
      count(distinct coalesce(s.order_id, s.id))::integer as orders,
      sum(s.total_amount)::numeric(12, 2) as amount
    from filtered_sales s
    left join public.users u on u.id = s.cashier_id
    group by coalesce(nullif(trim(u.full_name), ''), 'Unassigned')
    order by amount desc
    limit 20
  ) staff_rows
),
branch_totals as (
  select coalesce(jsonb_agg(jsonb_build_object(
    'branch_name', branch_name,
    'orders', orders,
    'amount', amount
  ) order by amount desc), '[]'::jsonb) as rows
  from (
    select coalesce(nullif(trim(b.name), ''), 'Unassigned') as branch_name,
      count(distinct coalesce(s.order_id, s.id))::integer as orders,
      sum(s.total_amount)::numeric(12, 2) as amount
    from filtered_sales s
    left join public.branches b on b.id = s.branch_id
    group by coalesce(nullif(trim(b.name), ''), 'Unassigned')
    order by amount desc
    limit 20
  ) branch_rows
),
order_total as (
  select count(*)::integer as total
  from filtered_orders
),
order_page as (
  select
    o.id,
    o.order_number,
    o.created_at,
    o.cancelled_at,
    o.order_type,
    o.status,
    o.total_amount,
    o.discount_amount,
    o.tax_amount,
    o.branch_id,
    b.name as branch_name,
    coalesce(s.payment_status, 'unpaid') as payment_status,
    coalesce(nullif(trim(u.full_name), ''), '—') as cashier_name,
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'product_name', oi.product_name,
        'quantity', oi.quantity,
        'status', oi.status
      ) order by oi.created_at)
      from public.order_items oi
      where oi.order_id = o.id
    ), '[]'::jsonb) as items
  from filtered_orders o
  left join lateral (
    select s.cashier_id, s.payment_status
    from public.sales s
    where s.order_id = o.id and s.status <> 'voided'
    order by s.sold_at desc
    limit 1
  ) s on true
  left join public.users u on u.id = s.cashier_id
  left join public.branches b on b.id = o.branch_id
  order by o.created_at desc, o.id
  limit least(greatest(coalesce(p_page_size, 25), 1), 100)
  offset (greatest(coalesce(p_page, 1), 1) - 1) * least(greatest(coalesce(p_page_size, 25), 1), 100)
)
select jsonb_build_object(
  'range', jsonb_build_object('from', p_from_date, 'to', p_to_date),
  'summary', jsonb_build_object(
    'recognized_sales', sales_summary.recognized_sales,
    'collected_amount', collection_summary.collected_amount,
    'completed_order_count', order_summary.completed_order_count,
    'cancelled_order_count', order_summary.cancelled_order_count,
    'sales_count', sales_summary.sales_count,
    'average_sale', case when sales_summary.sales_count = 0 then 0
      else round(sales_summary.recognized_sales / sales_summary.sales_count, 2) end,
    'discounts', sales_summary.discounts,
    'tax', sales_summary.tax
  ),
  'period_totals', period_totals.rows,
  'period_totals_limited', period_limit_info.limited,
  'payment_methods', payment_totals.rows,
  'top_products', top_products.rows,
  'staff_breakdown', staff_totals.rows,
  'branch_breakdown', branch_totals.rows,
  'orders', jsonb_build_object(
    'items', coalesce((select jsonb_agg(to_jsonb(order_page)) from order_page), '[]'::jsonb),
    'page', greatest(coalesce(p_page, 1), 1),
    'page_size', least(greatest(coalesce(p_page_size, 25), 1), 100),
    'total', order_total.total,
    'total_pages', case when order_total.total = 0 then 0
      else ceil(order_total.total::numeric / least(greatest(coalesce(p_page_size, 25), 1), 100))::integer end
  )
)
from sales_summary
cross join order_summary
cross join collection_summary
cross join period_totals
cross join period_limit_info
cross join payment_totals
cross join top_products
cross join staff_totals
cross join branch_totals
cross join order_total;
$$;

revoke all on function public.get_pos_report(date, date, text, integer, integer, text, text) from public, anon, authenticated;
grant execute on function public.get_pos_report(date, date, text, integer, integer, text, text) to service_role;
