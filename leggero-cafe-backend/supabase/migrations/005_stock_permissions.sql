grant usage on schema public to service_role, authenticated;

grant select, insert, update, delete on table public.stock_items to service_role, authenticated;
grant select, insert, update, delete on table public.stock_movements to service_role, authenticated;
grant select, insert, update, delete on table public.stock_counts to service_role, authenticated;

grant select, insert, update, delete on table public.stock_items to anon;
grant select, insert, update, delete on table public.stock_movements to anon;
grant select, insert, update, delete on table public.stock_counts to anon;
