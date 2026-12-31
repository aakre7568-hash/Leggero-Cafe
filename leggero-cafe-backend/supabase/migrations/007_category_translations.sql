alter table public.categories
  add column if not exists name_en text,
  add column if not exists name_ar text,
  add column if not exists name_ku text;

update public.categories
set
  name_en = coalesce(name_en, name),
  name_ar = coalesce(name_ar, name),
  name_ku = coalesce(name_ku, name);
