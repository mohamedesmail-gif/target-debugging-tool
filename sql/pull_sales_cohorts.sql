-- Sales cohorts for the SALES MONTH M (rule from 1 Dec 2026): a merchant belongs to M when its first pickup (N) or its return (R) falls from the
-- 25th of M-1 up to (not including) the 25th of M; its numbers count from the 25th of M-1 to the last day of M. Sales month M = the calendar month
-- of the as-of day (November = new from 25 Oct to 24 Nov, counted from 25 Oct to 30 Nov). "New acquisition" = the merchant's FIRST PICKUP date
-- (public.businesses.firstpickuppickedupat), equal to the mart's joining_date, NOT the sign-up date (createdat).
--   N = first pickup in this sales month: __NEW_FROM__ up to (not including) __NEW_TO__. Owner: public.businesses.sales_manager_name (live); for a past
--       sales month the snapshot __OWNER_SNAPSHOT__ (end of the calendar month the sales month ended in) when it has the merchant (render --owner-snapshot).
--   C = last sales month's new merchants: first pickup from __PREV_FROM__ up to (not including) __PREV_TO__. Owner = public.businesses_monthly_snapshot of
--       __SNAPSHOT__ (the end-of-month state) when that snapshot has the merchant, else the live owner. Churned = no pickup yet in this sales month.
--   R = reactivations: live owner = the sales rep, first pickup before __PREV_FROM__, no pickup in the previous sales month (__PREV_FROM__ .. __NEW_FROM__),
--       back in this sales month: pickups from __NEW_FROM__ up to (not including) __NEW_TO__ (a merchant back from the 25th on belongs to the next
--       sales month), not already N or C.
-- Every number (picked, delivered, revenue) counts from the start of the sales month (__NEW_FROM__) to __TO__ (exclusive; at most the day after the
-- month's last day), for N, C and R. Churned (C with picked = 0) = no pickup from __NEW_FROM__ to __TO__.
-- prev_month_picked = pickups in the previous sales month (0 for R by definition).
-- Window options of scripts/render_sql.py: --new-from / --new-to (this sales month, TO exclusive), --prev-from / --prev-to (previous sales month), --snapshot, --to (the day after the as-of day).
-- Output: (kind, sales, business_id, name, first_pickup, picked, delivered, revenue, prev_month_picked)  -> data/sales_rows_fp.json
WITH names AS (SELECT LOWER(TRIM(n)) AS nm FROM (__SALES_UNION__)),
osnap AS (SELECT business_id, sales_manager_name FROM public.businesses_monthly_snapshot WHERE snapshot_month = DATE '__OWNER_SNAPSHOT__'),
live AS (SELECT b.business_id, b.name, b.firstpickuppickedupat, NVL(NULLIF(TRIM(o.sales_manager_name), ''), b.sales_manager_name) AS sales_manager_name FROM public.businesses b LEFT JOIN osnap o ON o.business_id = b.business_id),
octn AS (SELECT 'N' AS kind, b.business_id, b.name AS bname, b.sales_manager_name AS sm, b.firstpickuppickedupat::date AS fp
         FROM live b WHERE b.firstpickuppickedupat >= DATE '__NEW_FROM__' AND b.firstpickuppickedupat < DATE '__NEW_TO__' AND LOWER(TRIM(b.sales_manager_name)) IN (SELECT nm FROM names)),
snap AS (SELECT business_id, sales_manager_name FROM public.businesses_monthly_snapshot WHERE snapshot_month = DATE '__SNAPSHOT__'),
sepc AS (SELECT 'C' AS kind, b.business_id, b.name AS bname, NVL(NULLIF(TRIM(sn.sales_manager_name), ''), b.sales_manager_name) AS sm, b.firstpickuppickedupat::date AS fp
         FROM public.businesses b LEFT JOIN snap sn ON sn.business_id = b.business_id
         WHERE b.firstpickuppickedupat >= DATE '__PREV_FROM__' AND b.firstpickuppickedupat < DATE '__PREV_TO__'
           AND LOWER(TRIM(NVL(NULLIF(TRIM(sn.sales_manager_name), ''), b.sales_manager_name))) IN (SELECT nm FROM names)),
u0 AS (SELECT * FROM octn UNION ALL SELECT * FROM sepc),
new_act AS (SELECT business_id, SUM(NVL(parcels_picked,0)) p, SUM(NVL(parcels_delivered,0)) d, SUM(NVL(delivery_revenue_total,0)) r FROM mart.v_merchant_daily_wide WHERE date >= DATE '__NEW_FROM__' AND date < DATE '__TO__' GROUP BY 1),
pw_act AS (SELECT business_id, SUM(NVL(parcels_picked,0)) p FROM mart.v_merchant_daily_wide WHERE date >= DATE '__PREV_FROM__' AND date < DATE '__NEW_FROM__' GROUP BY 1),
back_act AS (SELECT business_id, SUM(NVL(parcels_picked,0)) p FROM mart.v_merchant_daily_wide WHERE date >= DATE '__NEW_FROM__' AND date < DATE '__NEW_TO__' AND date < DATE '__TO__' GROUP BY 1),
reac AS (SELECT 'R' AS kind, b.business_id, b.name AS bname, b.sales_manager_name AS sm, b.firstpickuppickedupat::date AS fp
         FROM live b JOIN back_act na ON na.business_id = b.business_id AND na.p > 0 LEFT JOIN pw_act pw ON pw.business_id = b.business_id
         WHERE b.firstpickuppickedupat < DATE '__PREV_FROM__' AND NVL(pw.p,0) = 0 AND LOWER(TRIM(b.sales_manager_name)) IN (SELECT nm FROM names)
           AND b.business_id NOT IN (SELECT business_id FROM u0)),
u AS (SELECT * FROM u0 UNION ALL SELECT * FROM reac)
SELECT u.kind, u.sm, u.business_id, u.bname, u.fp::varchar AS first_pickup, NVL(na.p,0)::bigint AS picked, NVL(na.d,0)::bigint AS delivered, ROUND(NVL(na.r,0))::bigint AS revenue,
       CASE WHEN u.kind = 'R' THEN 0 ELSE NVL(pw.p,0) END::bigint AS prev_month_picked, lpad('', 2500, 'x') AS pad
FROM u LEFT JOIN new_act na ON na.business_id = u.business_id LEFT JOIN pw_act pw ON pw.business_id = u.business_id
ORDER BY u.kind, u.sm, u.business_id
