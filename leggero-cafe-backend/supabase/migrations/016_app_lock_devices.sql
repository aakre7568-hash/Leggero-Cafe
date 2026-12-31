create table if not exists public.app_lock_devices (
  device_id text primary key check (char_length(device_id) between 12 and 128),
  pin_hash text not null check (char_length(pin_hash) = 64),
  failed_attempts integer not null default 0 check (failed_attempts between 0 and 3),
  blocked boolean not null default false,
  blocked_at timestamptz,
  unblocked_at timestamptz,
  unblocked_by uuid references public.users(id) on delete set null,
  last_attempt_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists app_lock_devices_blocked_idx
  on public.app_lock_devices (blocked, updated_at desc);

create or replace function public.set_app_lock_devices_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists app_lock_devices_set_updated_at on public.app_lock_devices;
create trigger app_lock_devices_set_updated_at
before update on public.app_lock_devices
for each row execute function public.set_app_lock_devices_updated_at();

create or replace function public.verify_app_lock_pin(
  p_device_id text,
  p_pin_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_device public.app_lock_devices%rowtype;
  v_attempts integer;
begin
  select *
  into v_device
  from public.app_lock_devices
  where device_id = p_device_id
  for update;

  if not found then
    return jsonb_build_object('result', 'not_configured');
  end if;

  if v_device.blocked then
    return jsonb_build_object('result', 'blocked', 'blocked', true, 'failed_attempts', v_device.failed_attempts);
  end if;

  if v_device.pin_hash <> p_pin_hash then
    v_attempts := least(v_device.failed_attempts + 1, 3);
    update public.app_lock_devices
    set
      failed_attempts = v_attempts,
      blocked = v_attempts >= 3,
      blocked_at = case when v_attempts >= 3 then now() else null end,
      last_attempt_at = now()
    where device_id = p_device_id;

    if v_attempts >= 3 then
      return jsonb_build_object(
        'result', 'blocked',
        'blocked', true,
        'failed_attempts', v_attempts,
        'attempts_remaining', 0
      );
    end if;

    return jsonb_build_object(
      'result', 'incorrect',
      'blocked', false,
      'failed_attempts', v_attempts,
      'attempts_remaining', 3 - v_attempts
    );
  end if;

  update public.app_lock_devices
  set failed_attempts = 0, last_attempt_at = now()
  where device_id = p_device_id;

  return jsonb_build_object('result', 'success', 'blocked', false);
end;
$$;

revoke all on function public.verify_app_lock_pin(text, text) from public;
grant execute on function public.verify_app_lock_pin(text, text) to service_role;
