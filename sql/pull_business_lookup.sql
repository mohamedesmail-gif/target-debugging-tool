-- Business lookup for the search box of the sales view (who is free to approach).
-- One line per business of public.businesses, packed for Metabase (row cap): id~name~website~last_pickup~assigned, lines joined by '^',
-- __PER__ businesses per output row (keep each packed row under the 65,535-byte LISTAGG limit). Optional paging: buckets __B0__ to __B1__.
--   id          = public.businesses.business_id
--   name        = public.businesses.name (first 80 characters; ~ ^ and line breaks removed)
--   website     = public.businesses.website in lower case without https://, www., the query and the last '/' (the path stays, so a
--                 facebook.com/<page> link can be found by the page name); first 80 characters
--   last_pickup = last day with at least one pickup (ecomm + fulfillment + box pickups > 0) in mart.v_merchant_daily_wide;
--                 empty when the business never picked up. Left empty for assigned businesses: the search only says "Assigned" for them.
--   assigned    = 1 when account_manager_name or sales_manager_name is set (not empty, not 'None'), else 0
with lp as (
  select business_id, max(date) as last_pu
  from mart.v_merchant_daily_wide
  where coalesce(ecomm_pickups, 0) + coalesce(fulfillment_pickups, 0) + coalesce(box_pickups, 0) > 0
  group by 1
),
b as (
  select b.business_id,
    left(regexp_replace(coalesce(b.name, ''), '[~^\r\n\t]', ' '), 80) as name,
    left(rtrim(regexp_replace(split_part(regexp_replace(lower(trim(coalesce(b.website, ''))), '^[^a-z0-9]*(https?://)?(www\\.)?', ''), '?', 1), '[~^\r\n\t ]', ''), '/'), 80) as web,
    case when nullif(nullif(trim(b.account_manager_name), ''), 'None') is not null
           or nullif(nullif(trim(b.sales_manager_name), ''), 'None') is not null then 1 else 0 end as assigned,
    lp.last_pu
  from public.businesses b
  left join lp on lp.business_id = b.business_id
),
x as (
  select business_id || '~' || name || '~' || web || '~' || case when assigned = 0 and last_pu is not null then to_char(last_pu, 'YYYY-MM-DD') else '' end || '~' || cast(assigned as varchar) as s,
    row_number() over (order by business_id) as rn
  from b
),
k as (select s, rn, (rn - 1) / __PER__ as bucket from x)
select 'BIZ_V1' as src_name, bucket, count(*) as n, listagg(s, '^') within group (order by rn) as packed
from k
where bucket between __B0__ and __B1__
group by 2
order by 2
