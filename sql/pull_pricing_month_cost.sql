-- Cost structure per month for the pricing simulator, from the actual P&L table data_dev.gm_merchant_monthly (months from __FROM__ on).
-- Read by: scripts/build_pricing.py --month-cost. A month that is not in the table uses the latest month that is (see the script);
-- months before __FROM__ keep the September 2026 profitability file that came with the simulator export.
-- One line per merchant and month, fields joined by '~' (amounts in EGP, before VAT, fulfillment out of scope):
--   id (sender_id), month (YYYY-MM), orders (total_delivered_parcels: delivered + returned, the simulator's "orders"),
--   successful, returned (total_returned), cod_amount,
--   fm, lm_fixed, materials (total_fm_cost, total_lm_fc_cost, total_materials_fixed_cost: per merchant, divided by orders in the script),
--   lm_var, hub, comm, reverse, cod_cost (total_lm_vc_cost, total_hub_cost, total_communication_cost, total_reverse_cost, total_cod_cost:
--   added up over all merchants of the month to give the network rates: LM variable per successful order, hub and communication
--   per order, reverse per returned order, cash collection as a share of the COD amount).
-- Middle mile is not here: the table has no cost per governorate, so the simulator keeps the middle-mile cost per leg from the mm tab.
-- Lines are packed 500 per output row (joined by '^') for tools that cap rows.
with l as (
  select sender_id || '~' || to_char(period, 'YYYY-MM') || '~' || cast(nvl(total_delivered_parcels, 0) as varchar) || '~' || cast(nvl(successful, 0) as varchar) || '~' ||
         cast(nvl(total_returned, 0) as varchar) || '~' || cast(nvl(cod_amount, 0) as varchar) || '~' ||
         cast(nvl(total_fm_cost, 0) as varchar) || '~' || cast(nvl(total_lm_fc_cost, 0) as varchar) || '~' || cast(nvl(total_materials_fixed_cost, 0) as varchar) || '~' ||
         cast(nvl(total_lm_vc_cost, 0) as varchar) || '~' || cast(nvl(total_hub_cost, 0) as varchar) || '~' || cast(nvl(total_communication_cost, 0) as varchar) || '~' ||
         cast(nvl(total_reverse_cost, 0) as varchar) || '~' || cast(nvl(total_cod_cost, 0) as varchar) as s,
         row_number() over (order by period, sender_id) as rn
  from data_dev.gm_merchant_monthly
  where period >= '__FROM__' and sender_id is not null
)
select 'MONTHCOST_V1' as src_name, (rn - 1) / 500 as bucket, count(*) as n, listagg(s, '^') within group (order by rn) as packed
from l group by 2 order by 2
