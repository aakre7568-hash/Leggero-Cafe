create table if not exists public.login_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.users(id) on delete set null,
  customer_id uuid references public.customers(id) on delete set null,
  login_method text not null check (
    login_method in ('staff_password', 'staff_pin', 'customer_password', 'customer_signup')
  ),
  success boolean not null,
  outcome text not null,
  ip_address inet not null,
  created_at timestamptz not null default now(),
  check (user_id is null or customer_id is null)
);

create table if not exists public.blocked_ips (
  id uuid primary key default gen_random_uuid(),
  ip_address inet not null unique,
  reason text not null default 'Blocked by administrator',
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists login_history_created_at_idx
  on public.login_history (created_at desc);
create index if not exists login_history_ip_address_idx
  on public.login_history (ip_address, created_at desc);

create or replace function public.block_ip_with_audit(
  p_ip_address text,
  p_reason text,
  p_user_id uuid
)
returns public.blocked_ips
language plpgsql
security definer
set search_path = public
as $$
declare
  v_block public.blocked_ips;
begin
  insert into public.blocked_ips (ip_address, reason, created_by)
  values (
    p_ip_address::inet,
    coalesce(nullif(left(btrim(p_reason), 500), ''), 'Blocked by administrator'),
    p_user_id
  )
  returning * into v_block;

  insert into public.audit_logs (
    user_id, table_name, record_id, action, new_values
  )
  values (
    p_user_id,
    'blocked_ips',
    v_block.id,
    'INSERT',
    jsonb_build_object(
      'ip_address', v_block.ip_address,
      'reason', v_block.reason,
      'status', 'blocked',
      'blocked_at', v_block.created_at
    )
  );

  return v_block;
end;
$$;

create or replace function public.unblock_ip_with_audit(
  p_block_id uuid,
  p_user_id uuid
)
returns public.blocked_ips
language plpgsql
security definer
set search_path = public
as $$
declare
  v_block public.blocked_ips;
begin
  delete from public.blocked_ips
  where id = p_block_id
  returning * into v_block;

  if not found then
    raise exception 'Blocked IP not found' using errcode = 'P0002';
  end if;

  insert into public.audit_logs (
    user_id, table_name, record_id, action, old_values, new_values
  )
  values (
    p_user_id,
    'blocked_ips',
    v_block.id,
    'DELETE',
    jsonb_build_object(
      'ip_address', v_block.ip_address,
      'reason', v_block.reason,
      'status', 'blocked'
    ),
    jsonb_build_object('ip_address', v_block.ip_address, 'status', 'unblocked')
  );

  return v_block;
end;
$$;

revoke all on public.login_history, public.blocked_ips
  from public, anon, authenticated;
grant select, insert, update, delete on public.login_history, public.blocked_ips
  to service_role;

revoke all on function public.block_ip_with_audit(text, text, uuid)
  from public, anon, authenticated;
revoke all on function public.unblock_ip_with_audit(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.block_ip_with_audit(text, text, uuid)
  to service_role;
grant execute on function public.unblock_ip_with_audit(uuid, uuid)
  to service_role;
