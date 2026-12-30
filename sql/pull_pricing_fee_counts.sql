-- Fee counts per merchant and month for the pricing simulator (allow to open, drop-off zone fee, COD fee, extra COD fee).
-- Source: public.deliveries (orders) and mart.v_pricing_rate_card (the extra COD parameter sets). Read by: scripts/build_pricing.py --fees.
-- Order scope (same as the fee rules): confirmed_delivery_at inside the month, is_deleted IS FALSE, state_code <> 48 (all final states in).
-- Months: confirmed_delivery_at from __FROM__ (inclusive) to __TO__ (exclusive), grouped by calendar month.
-- One output line per merchant and month, fields joined by '~':
--   id, month (YYYY-MM),
--   ato_att  = orders with allow_to_open_package = true and (attemptscount > 0 or delivered, state_code = 45)
--              (a delivered order was attempted even when attemptscount says 0; Rabih Ecommerce, Oct 2026 has one such order)
--   zone_n   = orders actually charged a drop-off zone fee (pricing_dropoffzonefees > 0)
--   cod_n    = orders with cod_amount > 0 (returned orders carry cod_amount = 0, so they never count)
--   xc       = extra COD fee per parameter set "percentage|threshold|min_charge=value,..." (only sets with a non-zero value):
--              sum over orders with cod_amount > threshold of GREATEST(min_charge, percentage x (cod_amount - threshold)).
--              The parameter sets are the distinct MAX() values per plan of the plans that apply extra COD.
-- Lines are packed 400 per output row (joined by '^') for tools that cap rows (Metabase: 2,000 rows).
with o as (
  select d.sender_id as id, to_char(d.confirmed_delivery_at, 'YYYY-MM') as mon, d.allow_to_open_package as ato, d.attemptscount as att,
    d.state_code as st, nvl(d.cod_amount, 0) as cod, nvl(d.pricing_dropoffzonefees, 0) as zf
  from public.deliveries d
  where d.confirmed_delivery_at >= '__FROM__' and d.confirmed_delivery_at < '__TO__'
    and d.is_deleted is false and d.state_code <> 48 and d.sender_id is not null
),
plan as (
  select price_plan, max(case when extra_cod_fee_is_applied then 1 else 0 end) as xon, max(extra_cod_fee_percentage) as xp,
    max(extra_cod_fee_cod_threshold) as xt, max(extra_cod_fee_min_charge) as xm
  from mart.v_pricing_rate_card where is_deleted = false group by 1
),
xs as (select distinct nvl(xp, 0) as xp, nvl(xt, 0) as xt, nvl(xm, 0) as xm from plan where xon = 1),
cnt as (
  select id, mon,
    sum(case when ato and (att > 0 or st = 45) then 1 else 0 end) as ato_att,
    sum(case when zf > 0 then 1 else 0 end) as zone_n,
    sum(case when cod > 0 then 1 else 0 end) as cod_n
  from o group by 1, 2
),
xc as (
  select o.id, o.mon, cast(xs.xp as varchar) || '|' || cast(xs.xt as varchar) || '|' || cast(xs.xm as varchar) as k,
    round(sum(greatest(xs.xm, xs.xp * (o.cod - xs.xt))), 2) as v
  from o join xs on o.cod > xs.xt
  group by 1, 2, 3
),
xcl as (select id, mon, listagg(k || '=' || cast(v as varchar), ',') within group (order by k) as xc from xc group by 1, 2),
line as (
  select c.id || '~' || c.mon || '~' || cast(c.ato_att as varchar) || '~' || cast(c.zone_n as varchar) || '~' || cast(c.cod_n as varchar) || '~' || nvl(x.xc, '') as s
  from cnt c left join xcl x on x.id = c.id and x.mon = c.mon
),
-- 2026-12-30: rows of at most ~45 KB by running byte length (400 lines a row passed LISTAGG's 64 KB limit in November 2026)
k as (select s, sum(octet_length(s) + 1) over (order by s rows unbounded preceding) as run from line)
select 'FEES_V1' as src_name, floor(run / 45000) as bucket, count(*) as n, listagg(s, '^') within group (order by s) as packed
from k group by 2 order by 2
