-- Additive migration: existing calls remain uncompleted until explicitly ended.
alter table public.recovery_calls
  add column if not exists intent_tag text,
  add column if not exists completed_at timestamptz;

grant update (intent_tag, completed_at) on public.recovery_calls to authenticated;

-- Invoker rights preserve the existing authorized_users row-level policies.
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
