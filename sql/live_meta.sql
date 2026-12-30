-- Live section, step 1 of 2: the clock and the baseline weeks.
-- Source: fact.deliveries_live (one row per parcel). Business day: created_date / pickup_date roll over at 04:00 Cairo time (checked in the data), so "today" is
-- the newest created_date, and "the same minute yesterday" is the newest timestamp minus 1 day.
-- Returns one row: dt (today's business date), cut (newest timestamp in the table), bw_c / bw_p = how many of the last 4 same weekdays can be a baseline for
-- created / picked up. A baseline day counts only when the table holds at least __MIN_DAY__ parcels for it (the table is young: older days are partial).
-- y_c, y_p, yy_c, yy_p (2026-12-30, KPI fix issue 15) = parcels created / picked up yesterday and the day before. The live table keeps parcels
--   that are still moving, so an older day can be nearly empty (20 Dec: 41 picked up the day before vs 167,272 in the warehouse). A day with
--   fewer than __MIN_DAY__ parcels is not complete: the portal shows "—" for it instead of a wrong number and a wrong change.
-- Rows counted (every number): is_deleted = false, state_code <> 48 (Terminated), and the business is not excluded
--   (public.businesses.is_excluded is true). The CTE lv holds these rows; every count below reads lv, not the table.
with ex as (select distinct business_id from public.businesses where is_excluded is true and business_id is not null),
lv as (select business_id, created_at, created_date, pickup_at, pickup_date from fact.deliveries_live
  where is_deleted = false and state_code <> 48 and business_id not in (select business_id from ex)),
m as (select max(created_date) as dt, greatest(max(created_at), max(pickup_at)) as cut from lv),
k as (select 1 as n union all select 2 union all select 3 union all select 4),
cd as (select created_date as d, count(*) as c from lv where created_date >= dateadd(day, -28, (select dt from m)) group by 1),
pd as (select pickup_date as d, count(*) as c from lv where pickup_date >= dateadd(day, -28, (select dt from m)) group by 1)
select to_char((select dt from m), 'YYYY-MM-DD') as dt, to_char((select cut from m), 'YYYY-MM-DD HH24:MI:SS') as cut,
       (select count(*) from k join cd on cd.d = dateadd(day, -7 * k.n, (select dt from m))::date where cd.c >= __MIN_DAY__) as bw_c,
       (select count(*) from k join pd on pd.d = dateadd(day, -7 * k.n, (select dt from m))::date where pd.c >= __MIN_DAY__) as bw_p,
       (select nvl(sum(c), 0) from cd where d = dateadd(day, -1, (select dt from m))::date) as y_c,
       (select nvl(sum(c), 0) from pd where d = dateadd(day, -1, (select dt from m))::date) as y_p,
       (select nvl(sum(c), 0) from cd where d = dateadd(day, -2, (select dt from m))::date) as yy_c,
       (select nvl(sum(c), 0) from pd where d = dateadd(day, -2, (select dt from m))::date) as yy_p;
