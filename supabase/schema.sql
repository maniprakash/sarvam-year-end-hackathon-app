create extension if not exists pgcrypto;

create table if not exists public.abandoned_carts (
  id uuid primary key default gen_random_uuid(),
  customer_name text not null,
  phone text not null,
  preferred_language text not null,
  items jsonb not null check (jsonb_typeof(items) = 'array'),
  cart_total numeric(12, 2) not null check (cart_total >= 0),
  status text not null default 'pending'
    check (status in ('pending', 'called', 'recovered', 'callback')),
  created_at timestamptz not null default now()
);

create table if not exists public.recovery_calls (
  id uuid primary key default gen_random_uuid(),
  cart_id uuid not null references public.abandoned_carts(id) on delete cascade,
  transcript jsonb not null default '[]'::jsonb
    check (jsonb_typeof(transcript) = 'array'),
  outcome text not null default 'called'
    check (outcome in ('called', 'recovered', 'callback')),
  summary text not null default '',
  discount_offered text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists recovery_calls_cart_id_idx
  on public.recovery_calls (cart_id);

-- Only users explicitly added by an administrator can use this shared demo.
create table if not exists public.authorized_users (
  user_id uuid primary key references auth.users(id) on delete cascade
);
create table if not exists public.recovery_rate_limits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  window_start timestamptz not null,
  request_count integer not null
);
alter table public.recovery_rate_limits enable row level security;
alter table public.authorized_users enable row level security;
alter table public.abandoned_carts enable row level security;
alter table public.recovery_calls enable row level security;

drop policy if exists "demo carts select" on public.abandoned_carts;
drop policy if exists "demo carts update" on public.abandoned_carts;
drop policy if exists "demo calls select" on public.recovery_calls;
drop policy if exists "demo calls insert" on public.recovery_calls;
drop policy if exists "demo calls update" on public.recovery_calls;

revoke all on public.authorized_users, public.abandoned_carts, public.recovery_calls from anon;
revoke all on public.authorized_users from authenticated;
revoke all on public.recovery_rate_limits from public, anon, authenticated;
grant usage on schema public to authenticated;
grant select on public.authorized_users to authenticated;
grant select, update on public.abandoned_carts to authenticated;
grant select, insert, update on public.recovery_calls to authenticated;

drop policy if exists "read own authorization" on public.authorized_users;
create policy "read own authorization" on public.authorized_users
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists "authorized carts select" on public.abandoned_carts;
create policy "authorized carts select" on public.abandoned_carts for select to authenticated
  using (exists (select 1 from public.authorized_users where user_id = (select auth.uid())));
drop policy if exists "authorized carts update" on public.abandoned_carts;
create policy "authorized carts update" on public.abandoned_carts for update to authenticated
  using (exists (select 1 from public.authorized_users where user_id = (select auth.uid())))
  with check (exists (select 1 from public.authorized_users where user_id = (select auth.uid())));
drop policy if exists "authorized calls select" on public.recovery_calls;
create policy "authorized calls select" on public.recovery_calls for select to authenticated
  using (exists (select 1 from public.authorized_users where user_id = (select auth.uid())));
drop policy if exists "authorized calls insert" on public.recovery_calls;
create policy "authorized calls insert" on public.recovery_calls for insert to authenticated
  with check (exists (select 1 from public.authorized_users where user_id = (select auth.uid())));
drop policy if exists "authorized calls update" on public.recovery_calls;
create policy "authorized calls update" on public.recovery_calls for update to authenticated
  using (exists (select 1 from public.authorized_users where user_id = (select auth.uid())))
  with check (exists (select 1 from public.authorized_users where user_id = (select auth.uid())));

-- A server-side per-account limit applies across all Vercel instances.
create or replace function public.consume_recovery_rate_limit()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  current_count integer;
begin
  if current_user_id is null or not exists (
    select 1 from public.authorized_users where user_id = current_user_id
  ) then
    return false;
  end if;
  insert into public.recovery_rate_limits (user_id, window_start, request_count)
  values (current_user_id, now(), 1)
  on conflict (user_id) do update
  set window_start = case
        when public.recovery_rate_limits.window_start <= now() - interval '1 minute'
        then now() else public.recovery_rate_limits.window_start end,
      request_count = case
        when public.recovery_rate_limits.window_start <= now() - interval '1 minute'
        then 1 else public.recovery_rate_limits.request_count + 1 end
  returning request_count into current_count;
  return current_count <= 10;
end;
$$;
revoke all on function public.consume_recovery_rate_limit() from public, anon;
grant execute on function public.consume_recovery_rate_limit() to authenticated;

-- Persist each turn and its cart status together in a single transaction.
create or replace function public.save_recovery_turn(
  p_cart_id uuid,
  p_call_id uuid,
  p_transcript jsonb,
  p_outcome text,
  p_summary text,
  p_discount_offered text
) returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  saved_call_id uuid;
begin
  if p_call_id is null then
    insert into public.recovery_calls
      (cart_id, transcript, outcome, summary, discount_offered)
    values
      (p_cart_id, p_transcript, p_outcome, p_summary, p_discount_offered)
    returning id into saved_call_id;
  else
    update public.recovery_calls
    set transcript = p_transcript, outcome = p_outcome,
        summary = p_summary, discount_offered = p_discount_offered
    where id = p_call_id and cart_id = p_cart_id
    returning id into saved_call_id;
    if saved_call_id is null then
      raise exception 'Recovery call not found for this cart';
    end if;
  end if;

  update public.abandoned_carts set status = p_outcome where id = p_cart_id;
  if not found then
    raise exception 'Cart not found';
  end if;
  return saved_call_id;
end;
$$;

revoke all on function public.save_recovery_turn(uuid, uuid, jsonb, text, text, text) from public;
revoke execute on function public.save_recovery_turn(uuid, uuid, jsonb, text, text, text) from anon;
grant execute on function public.save_recovery_turn(uuid, uuid, jsonb, text, text, text)
  to authenticated;

insert into public.abandoned_carts
  (id, customer_name, phone, preferred_language, items, cart_total, status)
values
  ('10000000-0000-4000-8000-000000000001', 'Ananya Sharma', '+919000000001', 'hi-IN',
   '[{"name":"Cotton kurta set","qty":1,"price":1499},{"name":"Silver jhumka earrings","qty":1,"price":499}]',
   1998, 'pending'),
  ('10000000-0000-4000-8000-000000000002', 'Karthik Raman', '+919000000002', 'ta-IN',
   '[{"name":"Stainless steel filter coffee maker","qty":1,"price":899},{"name":"Filter coffee powder 500 g","qty":2,"price":325}]',
   1549, 'pending'),
  ('10000000-0000-4000-8000-000000000003', 'Priya Mehta', '+919000000003', 'en-IN',
   '[{"name":"Wireless earbuds","qty":1,"price":2499},{"name":"USB-C charging cable","qty":1,"price":349}]',
   2848, 'pending')
on conflict (id) do nothing;
