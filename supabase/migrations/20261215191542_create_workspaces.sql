-- One row per user holding the whole Flowlane state as JSON.
-- `revision` lets the app detect that another device saved first.
create table public.workspaces (
  user_id    uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  data       jsonb not null check (octet_length(data::text) <= 5000000),
  revision   integer not null default 1,
  updated_at timestamptz not null default now()
);

alter table public.workspaces enable row level security;

revoke all on public.workspaces from anon, authenticated;
grant select, insert, update on public.workspaces to authenticated;

create policy "Users read their own workspace" on public.workspaces
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users create their own workspace" on public.workspaces
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Users update their own workspace" on public.workspaces
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
