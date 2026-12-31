-- ============================================================================
-- Migration 002: Add image_url column directly on public.products
-- Run once in: Supabase Dashboard -> SQL Editor
-- ============================================================================

alter table public.products
  add column if not exists image_url text;
