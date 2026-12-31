alter function public.delete_order_with_operational_children(uuid) owner to postgres;

grant usage on schema public to service_role;
revoke all on function public.delete_order_with_operational_children(uuid)
  from public, anon, authenticated;
grant execute on function public.delete_order_with_operational_children(uuid)
  to service_role;

notify pgrst, 'reload schema';
