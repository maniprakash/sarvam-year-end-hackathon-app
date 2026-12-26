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

-- Demo-only policies: the anon key grants public access. Replace with
-- authenticated, tenant-scoped policies before using real customer data.
alter table public.abandoned_carts enable row level security;
alter table public.recovery_calls enable row level security;

drop policy if exists "demo carts select" on public.abandoned_carts;
create policy "demo carts select" on public.abandoned_carts
  for select to anon, authenticated using (true);
drop policy if exists "demo carts update" on public.abandoned_carts;
create policy "demo carts update" on public.abandoned_carts
  for update to anon, authenticated using (true) with check (true);
drop policy if exists "demo calls select" on public.recovery_calls;
create policy "demo calls select" on public.recovery_calls
  for select to anon, authenticated using (true);
drop policy if exists "demo calls insert" on public.recovery_calls;
create policy "demo calls insert" on public.recovery_calls
  for insert to anon, authenticated with check (true);
drop policy if exists "demo calls update" on public.recovery_calls;
create policy "demo calls update" on public.recovery_calls
  for update to anon, authenticated using (true) with check (true);

grant usage on schema public to anon, authenticated;
grant select, update on public.abandoned_carts to anon, authenticated;
grant select, insert, update on public.recovery_calls to anon, authenticated;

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
grant execute on function public.save_recovery_turn(uuid, uuid, jsonb, text, text, text)
  to anon, authenticated;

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
