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

alter table public.recovery_calls
  add column if not exists turn_count integer not null default 0;
alter table public.recovery_calls
  add column if not exists intent_tag text,
  add column if not exists completed_at timestamptz;
update public.recovery_calls
set turn_count = greatest(turn_count, least(8, (
  select count(*)::integer
  from jsonb_array_elements(transcript) as message
  where message->>'role' = 'assistant'
)));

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
revoke update on public.recovery_calls from authenticated;
revoke insert on public.recovery_calls from authenticated;
grant select on public.recovery_calls to authenticated;
grant insert (cart_id, transcript, outcome, summary, discount_offered) on public.recovery_calls to authenticated;
grant update (transcript, outcome, summary, discount_offered, intent_tag, completed_at) on public.recovery_calls to authenticated;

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

-- Reserve each model turn atomically, even across concurrent function invocations.
create or replace function public.reserve_recovery_turn(p_cart_id uuid, p_call_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  reserved_count integer;
begin
  if not exists (
    select 1 from public.authorized_users where user_id = auth.uid()
  ) then
    raise exception 'Not authorized';
  end if;
  update public.recovery_calls
  set turn_count = turn_count + 1
  where id = p_call_id and cart_id = p_cart_id and turn_count < 8
  returning turn_count into reserved_count;
  return reserved_count;
end;
$$;
revoke all on function public.reserve_recovery_turn(uuid, uuid) from public, anon;
grant execute on function public.reserve_recovery_turn(uuid, uuid) to authenticated;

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

create or replace function public.recovery_analytics()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'total_value', coalesce((select sum(cart_total) from public.abandoned_carts), 0),
    'completed_calls', (select count(*) from public.recovery_calls where completed_at is not null),
    'recovered_count', (select count(*) from public.abandoned_carts where status = 'recovered'),
    'recovered_value', coalesce((select sum(cart_total) from public.abandoned_carts where status = 'recovered'), 0),
    'recovery_rate', coalesce((select round(100.0 * count(*) filter (where status = 'recovered') / nullif(count(*), 0), 1) from public.abandoned_carts), 0),
    'latest_intents', coalesce((
      select jsonb_object_agg(cart_id::text, intent_tag)
      from (
        select distinct on (cart_id) cart_id, intent_tag
        from public.recovery_calls
        where completed_at is not null
        order by cart_id, completed_at desc, id desc
      ) latest
    ), '{}'::jsonb)
  );
$$;
revoke all on function public.recovery_analytics() from public, anon;
grant execute on function public.recovery_analytics() to authenticated;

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

insert into public.abandoned_carts
  (id, customer_name, phone, preferred_language, items, cart_total, status)
values
  ('10000000-0000-4000-8000-000000000004', 'Anusha Rao', '+919000000004', 'kn-IN',
   '[{"name":"Mysore silk scarf","qty":1,"price":1299},{"name":"Sandalwood soap","qty":2,"price":120}]',
   1539, 'pending'),
  ('10000000-0000-4000-8000-000000000005', 'Sai Reddy', '+919000000005', 'te-IN',
   '[{"name":"Stainless steel lunch box","qty":1,"price":749},{"name":"Water bottle","qty":2,"price":299}]',
   1347, 'pending'),
  ('10000000-0000-4000-8000-000000000006', 'Meera Nair', '+919000000006', 'ml-IN',
   '[{"name":"Coconut hair oil","qty":2,"price":275},{"name":"Cotton bath towel","qty":1,"price":599}]',
   1149, 'pending'),
  ('10000000-0000-4000-8000-000000000007', 'Rupam Das', '+919000000007', 'as-IN',
   '[{"name":"Assam tea 500 g","qty":1,"price":499},{"name":"Ceramic tea mug","qty":2,"price":249}]',
   997, 'pending'),
  ('10000000-0000-4000-8000-000000000008', 'Ananya Mohanty', '+919000000008', 'od-IN',
   '[{"name":"Handloom cotton saree","qty":1,"price":2199},{"name":"Cotton tote bag","qty":1,"price":349}]',
   2548, 'pending')
on conflict (id) do nothing;
