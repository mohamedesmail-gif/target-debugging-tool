-- GM2 benchmark bands of the pricing simulator (src/pricing_engine.js, GM2_RANGE), from the September 2026 actual P&L.
-- Source: data_dev.gm_merchant_monthly, period 2026-09-01, one row per account (sender_id; main_account is the same id in this table).
-- Monthly orders = total_delivered_parcels (delivered + returned, the simulator's "orders"); accounts with 0 orders are left out.
-- GM2 before compensation % = sum(revenues - (cost_per_merchant - total_compensation_cost)) / sum(revenues)   <- used by the simulator
-- GM2 after compensation %  = sum(revenues - cost_per_merchant) / sum(revenues)                               <- for comparison only
-- cost_per_merchant = first mile + middle mile + last mile fixed + last mile variable + hub + reverse + cash collection
--                     + packaging materials (fixed and sold) + compensation + communication (checked on Rabih Ecommerce, Sep 2026).
-- revenues has no fulfillment fee and total_fulfillment_cost is 0, so fulfillment is out, as in the simulator.
-- Result on 2026-12-06: see docs/DATA_SOURCES.md, "Simulator fixes of 2026-12-06".
with m as (
  select sender_id, total_delivered_parcels as o, revenues as r, cost_per_merchant as c, total_compensation_cost as comp
  from data_dev.gm_merchant_monthly
  where period = '2026-09-01' and total_delivered_parcels > 0
),
b as (
  select *, case when o <= 99 then 1 when o <= 300 then 2 when o <= 600 then 3 when o <= 1000 then 4 when o <= 3000 then 5
    when o <= 5000 then 6 when o <= 7000 then 7 when o <= 10000 then 8 when o <= 16000 then 9 when o <= 21000 then 10
    when o <= 31000 then 11 when o <= 41000 then 12 when o <= 60000 then 13 else 14 end as band
  from m
)
select band, min(o) as min_orders, max(o) as max_orders, count(*) as accounts, sum(o) as orders, sum(r) as revenue,
  round(sum(r - c + comp) / nullif(sum(r), 0), 4) as gm2_before_comp_pct,
  round(sum(r - c) / nullif(sum(r), 0), 4) as gm2_after_comp_pct
from b group by 1 order by 1
