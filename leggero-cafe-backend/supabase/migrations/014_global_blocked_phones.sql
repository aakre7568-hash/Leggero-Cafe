create table if not exists public.blocked_phones (
  id uuid primary key default gen_random_uuid(),
  phone text not null unique check (phone ~ '^[0-9]{7,15}$'),
  reason text not null default 'Blocked by administrator',
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.orders
  add column if not exists customer_phone text;

update public.orders
set customer_phone = nullif(
  regexp_replace(
    btrim(substring(notes from 'Phone:([^·]+)')),
    '[^0-9]',
    '',
    'g'
  ),
  ''
)
where order_type in ('delivery', 'online')
  and customer_phone is null
  and notes like '%Phone:%'
  and length(
    regexp_replace(
      btrim(substring(notes from 'Phone:([^·]+)')),
      '[^0-9]',
      '',
      'g'
    )
  ) between 7 and 15;

create index if not exists orders_customer_phone_idx
  on public.orders (customer_phone)
  where customer_phone is not null;

create or replace function public.block_phone_with_audit(
  p_phone text,
  p_reason text,
  p_user_id uuid
)
returns public.blocked_phones
language plpgsql
security definer
set search_path = public
as $$
declare
  v_phone text;
  v_block public.blocked_phones;
begin
  v_phone := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
  if length(v_phone) not between 7 and 15 then
    raise exception 'Phone number must contain 7 to 15 digits'
      using errcode = '22023';
  end if;

  insert into public.blocked_phones (phone, reason, created_by)
  values (
    v_phone,
    coalesce(nullif(left(btrim(p_reason), 500), ''), 'Blocked by administrator'),
    p_user_id
  )
  returning * into v_block;

  insert into public.audit_logs (
    user_id, table_name, record_id, action, new_values
  )
  values (
    p_user_id,
    'blocked_phones',
    v_block.id,
    'INSERT',
    jsonb_build_object(
      'phone', v_block.phone,
      'reason', v_block.reason,
      'status', 'blocked',
      'blocked_at', v_block.created_at
    )
  );

  return v_block;
end;
$$;

create or replace function public.unblock_phone_with_audit(
  p_block_id uuid,
  p_user_id uuid
)
returns public.blocked_phones
language plpgsql
security definer
set search_path = public
as $$
declare
  v_block public.blocked_phones;
begin
  delete from public.blocked_phones
  where id = p_block_id
  returning * into v_block;

  if not found then
    raise exception 'Blocked phone not found' using errcode = 'P0002';
  end if;

  insert into public.audit_logs (
    user_id, table_name, record_id, action, old_values, new_values
  )
  values (
    p_user_id,
    'blocked_phones',
    v_block.id,
    'DELETE',
    jsonb_build_object(
      'phone', v_block.phone,
      'reason', v_block.reason,
      'status', 'blocked'
    ),
    jsonb_build_object('phone', v_block.phone, 'status', 'unblocked')
  );

  return v_block;
end;
$$;

create or replace function public.enforce_blocked_delivery_phone()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_phone text;
  v_reason text;
begin
  if tg_op = 'UPDATE'
     and new.order_type is not distinct from old.order_type
     and new.customer_phone is not distinct from old.customer_phone then
    return new;
  end if;

  if new.order_type not in ('delivery', 'online') then
    return new;
  end if;

  if new.customer_phone is null and new.notes like '%Phone:%' then
    new.customer_phone := substring(new.notes from 'Phone:([^·]+)');
  end if;
  if new.customer_phone is null then
    return new;
  end if;

  v_phone := regexp_replace(new.customer_phone, '[^0-9]', '', 'g');
  if length(v_phone) not between 7 and 15 then
    raise exception 'Delivery phone number must contain 7 to 15 digits'
      using errcode = '22023';
  end if;

  new.customer_phone := v_phone;
  select reason into v_reason
  from public.blocked_phones
  where phone = v_phone;

  if found then
    raise exception 'Delivery phone number is blocked: %', v_reason
      using errcode = 'P0001';
  end if;

  return new;
end;
$$;

drop trigger if exists enforce_blocked_delivery_phone on public.orders;
create trigger enforce_blocked_delivery_phone
before insert or update on public.orders
for each row execute function public.enforce_blocked_delivery_phone();

revoke all on public.blocked_phones from public, anon, authenticated;
grant select, insert, update, delete on public.blocked_phones to service_role;

revoke all on function public.block_phone_with_audit(text, text, uuid)
  from public, anon, authenticated;
revoke all on function public.unblock_phone_with_audit(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.block_phone_with_audit(text, text, uuid)
  to service_role;
grant execute on function public.unblock_phone_with_audit(uuid, uuid)
  to service_role;
