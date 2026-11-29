-- Rate card for the pricing simulator, packed for tools that cap rows (Metabase: 2,000 rows).
-- Source: mart.v_pricing_rate_card (replaces the pricing Google Sheet). Read by: scripts/refresh_pricing.py --rate-file.
-- One output row = up to 250 rate rows joined by '^'. Fields joined by '~' in this order (the RATE_COLS of the script, without loaded_at):
-- plan, plan_type, service, dest, od, pbf, plbf, dp, sp, normal, lb, hb, large, xlarge, white, ato, ato_on, flex, xcod, xcod_lim, xcod_on, nd, nd_min, nd_on
-- Check: the sum of n must equal  select count(*) from mart.v_pricing_rate_card where is_deleted = false
with r as (
  select nvl(price_plan,'')||'~'||nvl(plan_type,'')||'~'||nvl(service_type_key,'')||'~'||nvl(cast(destination_sector_id as varchar),'')||'~'||
         case when is_origin_dependent then '1' else '0' end||'~'||
         nvl(cast(platform_base_fee as varchar),'')||'~'||nvl(cast(plan_base_fee as varchar),'')||'~'||nvl(cast(destination_price as varchar),'')||'~'||nvl(cast(service_price as varchar),'')||'~'||
         nvl(cast(normal_price as varchar),'')||'~'||nvl(cast(light_bulky_price as varchar),'')||'~'||nvl(cast(heavy_bulky_price as varchar),'')||'~'||
         nvl(cast(large_size_cost as varchar),'')||'~'||nvl(cast(xlarge_size_cost as varchar),'')||'~'||nvl(cast(white_bag_size_cost as varchar),'')||'~'||
         nvl(cast(opening_package_fee_amount as varchar),'')||'~'||case when opening_package_fee_is_applied then '1' else '0' end||'~'||nvl(cast(flex_ship_fee_amount as varchar),'')||'~'||
         nvl(cast(extra_cod_fee_percentage as varchar),'')||'~'||nvl(cast(extra_cod_fee_cod_threshold as varchar),'')||'~'||case when extra_cod_fee_is_applied then '1' else '0' end||'~'||
         nvl(cast(expedite_fee_percentage as varchar),'')||'~'||nvl(cast(expedite_fee_min_charge as varchar),'')||'~'||case when expedite_fee_is_applied then '1' else '0' end as s,
         row_number() over (order by price_plan, service_type_key, destination_sector_id) as rn
  from mart.v_pricing_rate_card where is_deleted = false)
select 'RATECARD_V1' as src_name, (rn - 1) / 250 as bucket, count(*) as n, listagg(s, '^') within group (order by rn) as packed
from r group by 2 order by 2
