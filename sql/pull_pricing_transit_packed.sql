-- Transit cost per origin sector x drop-off sector, only for the origin dependent plans (the rest of the table is not used).
-- Source: dim.pricing_transit_costs. Read by: scripts/refresh_pricing.py --transit-file.
-- One output row = up to 2,000 rows joined by '^'. Fields joined by '~': plan, origin sector, drop-off sector, cost.
with od as (select distinct price_plan from mart.v_pricing_rate_card where is_deleted = false and is_origin_dependent),
t as (select nvl(t.tier_name,'')||'~'||cast(t.origin_sector_id as varchar)||'~'||cast(t.destination_sector_id as varchar)||'~'||nvl(cast(t.cost as varchar),'') as s,
             row_number() over (order by t.tier_name, t.origin_sector_id, t.destination_sector_id) as rn
      from dim.pricing_transit_costs t join od on od.price_plan = t.tier_name where t.deleted = false)
select 'TRANSIT_V1' as src_name, (rn - 1) / 2000 as bucket, count(*) as n, listagg(s, '^') within group (order by rn) as packed
from t group by 2 order by 2
