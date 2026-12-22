-- =============================================================================
-- MacroLens — Supabase PostgreSQL Schema & Row Level Security (RLS)
-- =============================================================================
-- Run this script once in the Supabase Dashboard → SQL Editor to provision the
-- database tables, indexes, and per-user Row Level Security policies required
-- by MacroLens.
--
-- This script is idempotent and safe to re-run when updating an existing setup.
--
-- Tables created:
--   1. public.user_goals — Daily calorie and macronutrient targets per user.
--   2. public.meals      — Logged meals with JSONB ingredient items (supporting
--                          both 'g' and 'pieces' units) and precomputed totals.
-- =============================================================================

-- Ensure pgcrypto is available for gen_random_uuid() on older Postgres versions.
create extension if not exists pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. public.user_goals
-- -----------------------------------------------------------------------------
-- Stores one row per authenticated user containing daily target calories and
-- macronutrient goals (protein, carbs, fat in grams).
create table if not exists public.user_goals (
  user_id uuid primary key references auth.users (id) on delete cascade,
  calories integer not null default 2200 check (calories >= 0),
  protein_g integer not null default 165 check (protein_g >= 0),
  carbs_g integer not null default 230 check (carbs_g >= 0),
  fat_g integer not null default 68 check (fat_g >= 0)
);

comment on table public.user_goals is
  'Daily calorie and macronutrient targets scoped to an authenticated Supabase user.';

-- -----------------------------------------------------------------------------
-- 2. public.meals
-- -----------------------------------------------------------------------------
-- Stores each finalized meal logged by a user on a specific local calendar date
-- (`logged_date`). Individual ingredients (including `unit`, `quantity`,
-- `grams_per_piece`, `grams`, and immutable `per100g` density baselines) are
-- persisted in the `items` JSONB array so meals can be inspected, reloaded for
-- editing, or re-logged without re-scanning barcodes or photos.
create table if not exists public.meals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  meal_name text not null,
  logged_date date not null default current_date,
  items jsonb not null default '[]'::jsonb,
  total_calories numeric not null default 0 check (total_calories >= 0),
  total_protein_g numeric not null default 0 check (total_protein_g >= 0),
  total_carbs_g numeric not null default 0 check (total_carbs_g >= 0),
  total_fat_g numeric not null default 0 check (total_fat_g >= 0),
  created_at timestamptz not null default now()
);

comment on table public.meals is
  'User-logged meals with dual-unit (grams/pieces) ingredient payloads and precomputed totals.';

-- Indexes for fast per-day dashboard queries and recent-meals history lookup.
create index if not exists meals_user_logged_date_idx
  on public.meals (user_id, logged_date desc, created_at desc);

create index if not exists meals_user_created_at_idx
  on public.meals (user_id, created_at desc);

-- -----------------------------------------------------------------------------
-- 3. Table Privileges (Required for Supabase Data API access)
-- -----------------------------------------------------------------------------
-- Supabase stopped automatically granting Data API privileges to `anon` and
-- `authenticated` on newly created tables in 2026. Without explicit GRANTs,
-- Postgres rejects queries with SQLSTATE 42501 ("permission denied for table")
-- BEFORE Row Level Security (RLS) policies are even evaluated.
--
-- Grant least-privilege access strictly to `authenticated` (plus `service_role`
-- for server/admin maintenance) while keeping `anon` revoked; RLS below enforces
-- per-user row isolation.
grant usage on schema public to authenticated;

revoke all on table public.user_goals from anon;
revoke all on table public.meals from anon;

grant select, insert, update, delete on table public.user_goals to authenticated;
grant select, insert, update, delete on table public.meals to authenticated;

grant all on table public.user_goals to service_role;
grant all on table public.meals to service_role;

-- -----------------------------------------------------------------------------
-- 4. Row Level Security (RLS)
-- -----------------------------------------------------------------------------
-- Enable RLS on both tables so authenticated users can read, insert, update,
-- and delete strictly their own rows (matched via `(select auth.uid())`).
alter table public.user_goals enable row level security;
alter table public.meals enable row level security;

-- user_goals policies
drop policy if exists "Users can view their own goals" on public.user_goals;
create policy "Users can view their own goals"
  on public.user_goals
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert their own goals" on public.user_goals;
create policy "Users can insert their own goals"
  on public.user_goals
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own goals" on public.user_goals;
create policy "Users can update their own goals"
  on public.user_goals
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete their own goals" on public.user_goals;
create policy "Users can delete their own goals"
  on public.user_goals
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- meals policies
drop policy if exists "Users can view their own meals" on public.meals;
create policy "Users can view their own meals"
  on public.meals
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert their own meals" on public.meals;
create policy "Users can insert their own meals"
  on public.meals
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own meals" on public.meals;
create policy "Users can update their own meals"
  on public.meals
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete their own meals" on public.meals;
create policy "Users can delete their own meals"
  on public.meals
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);
