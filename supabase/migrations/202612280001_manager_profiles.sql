create table if not exists public.manager_profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  profile jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.manager_profiles enable row level security;
grant select, insert, update, delete on public.manager_profiles to authenticated;

drop policy if exists "Managers can read their own profile" on public.manager_profiles;
create policy "Managers can read their own profile"
  on public.manager_profiles for select to authenticated
  using ((select auth.uid()) = id);

drop policy if exists "Managers can create their own profile" on public.manager_profiles;
create policy "Managers can create their own profile"
  on public.manager_profiles for insert to authenticated
  with check ((select auth.uid()) = id);

drop policy if exists "Managers can update their own profile" on public.manager_profiles;
create policy "Managers can update their own profile"
  on public.manager_profiles for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

drop policy if exists "Managers can delete their own profile" on public.manager_profiles;
create policy "Managers can delete their own profile"
  on public.manager_profiles for delete to authenticated
  using ((select auth.uid()) = id);
