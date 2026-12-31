-- Run this once in Supabase SQL Editor only.
-- It deletes operational/application data and keeps public.users.
-- User role/branch links are cleared before roles and branches are deleted.

do $$
declare
  table_name text;
begin
  for table_name in
    select t.tablename
    from pg_tables t
    where t.schemaname = 'public'
      and t.tablename not in ('users', 'roles', 'branches', 'permissions')
  loop
    execute format('truncate table public.%I restart identity cascade', table_name);
  end loop;
end;
$$;

update public.users
set role_id = null,
    default_branch_id = null;

delete from public.role_permissions;
delete from public.permissions;
delete from public.branches;
delete from public.roles;
