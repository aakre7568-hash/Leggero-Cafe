grant usage on schema public to service_role;
grant execute on function public.delete_order_with_operational_children(uuid)
  to service_role;

notify pgrst, 'reload schema';
