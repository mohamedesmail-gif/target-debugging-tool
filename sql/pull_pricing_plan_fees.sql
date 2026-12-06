-- Fee parameters per price plan for the pricing simulator, read once per plan: MAX() across all of that plan's rate card rows
-- (each plan carries the same values on every row). Source: mart.v_pricing_rate_card. Read by: scripts/build_pricing.py --plan-fees.
-- Columns: plan, zone_fee (dropoff_zone_fee_max, NULL -> 0), xcod_on, xcod_pct (fraction, 0.01 = 1%), xcod_thr, xcod_min,
--          codfee_on, codfee (cod_fee_amount), ato_on, ato (opening_package_fee_amount). Fees are before VAT.
select price_plan as plan,
  nvl(max(dropoff_zone_fee_max), 0) as zone_fee,
  max(case when extra_cod_fee_is_applied then 1 else 0 end) as xcod_on,
  nvl(max(extra_cod_fee_percentage), 0) as xcod_pct,
  nvl(max(extra_cod_fee_cod_threshold), 0) as xcod_thr,
  nvl(max(extra_cod_fee_min_charge), 0) as xcod_min,
  max(case when cod_fee_is_applied then 1 else 0 end) as codfee_on,
  nvl(max(cod_fee_amount), 0) as codfee,
  max(case when opening_package_fee_is_applied then 1 else 0 end) as ato_on,
  nvl(max(opening_package_fee_amount), 0) as ato
from mart.v_pricing_rate_card
where is_deleted = false
group by 1
order by 1
