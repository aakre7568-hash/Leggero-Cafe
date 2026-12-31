alter table public.customers
  add column if not exists password_hash text;

alter table public.customers
  add column if not exists last_login_at timestamptz;
