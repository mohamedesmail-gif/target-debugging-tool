-- Merchant-month records for the pricing simulator: the 47 fields of store.fields, plus the plans used, the pickup and drop-off legs by
-- governorate, the cash on delivery amount above each extra COD limit, and the account's name, current plan, main account and segment.
-- One month at a time: orders with confirmed_delivery_at in [__FROM__, __TO__) (public.deliveries keeps Cairo time), is_deleted false,
-- state_code <> 48. Same definitions as the Merchant Pricing Simulator data (its pipeline/agg.sql, data of 2026-11-02); checked on
-- October 2026 against the records already in the pricing packs (docs/DATA_SOURCES.md, "November 2026 data").
-- Customer colour = public.consignees_fraud_score.delivery_success_rate of the receiver's phone: below 40 Red, below 70 Yellow, else Green;
-- no score row, or no delivered or returned orders, = No history.
-- Accounts are split into __PARTS__ parts by FNV_HASH(sender_id); this run returns part __PART__ (one Metabase call each).
-- Internal accounts left out, as in the simulator: HnRWYTmEgoBELeiPd, FvKp58Cfn1dNQUcyScXZB, CxuLkRiLJLSXhpNL5.
-- Output: one line per account, fields joined by '~' (sender_id, month, the 47 fields in store.fields order, plans, legs, xc, name, current plan,
-- main account id, main account name, segment), lines joined by '^' into rows of at most ~45 KB (LISTAGG is capped at 64 KB).
-- Read by: scripts/build_pricing.py add_month_records (scripts/patch_pricing_pack.py --records).
WITH d AS (
  SELECT TO_CHAR(DATE_TRUNC('month', x.confirmed_delivery_at), 'YYYY-MM') AS m, x.*,
         CASE WHEN LEFT(x.receiver_phone, 1) = '0' THEN '+2' || x.receiver_phone ELSE '+' || x.receiver_phone END AS ph
  FROM public.deliveries x
  WHERE x.confirmed_delivery_at >= '__FROM__' AND x.confirmed_delivery_at < '__TO__'
    AND x.is_deleted IS FALSE AND COALESCE(x.state_code, 0) <> 48
    AND x.sender_id NOT IN ('HnRWYTmEgoBELeiPd', 'FvKp58Cfn1dNQUcyScXZB', 'CxuLkRiLJLSXhpNL5')
    AND MOD(ABS(FNV_HASH(x.sender_id)), __PARTS__) = __PART__
),
dc AS (
  SELECT d.*, CASE WHEN f.consignee_phone IS NULL OR f.delivered_deliveries_count + f.returned_deliveries_count = 0 THEN 'N'
                   WHEN f.delivery_success_rate < 40 THEN 'R' WHEN f.delivery_success_rate < 70 THEN 'Y' ELSE 'G' END AS col
  FROM d LEFT JOIN public.consignees_fraud_score f ON f.consignee_phone = d.ph
),
agg AS (
  SELECT m, sender_id,
    COUNT(*) AS orders,
    SUM(CASE WHEN type = 'RTO' THEN 1 ELSE 0 END) AS rto_orders,
    SUM(CASE WHEN COALESCE(pricing_bundlediscount_amount, 0) > 0 THEN 1 ELSE 0 END) AS bundle_orders,
    ROUND(SUM(COALESCE(pricing_shippingfee, 0)), 2) AS ship_rev,
    SUM(CASE WHEN allow_to_open_package THEN 1 ELSE 0 END) AS ato_flag,
    SUM(CASE WHEN COALESCE(pricing_openingpackagefee_amount, 0) > 0 THEN 1 ELSE 0 END) AS ato_chg,
    ROUND(SUM(COALESCE(pricing_openingpackagefee_amount, 0)), 2) AS ato_rev,
    SUM(CASE WHEN type = 'RTO' AND flexshippinginfo_isordereligible THEN 1 ELSE 0 END) AS flex_elig,
    SUM(CASE WHEN COALESCE(pricing_flexshipfee_amount, 0) > 0 THEN 1 ELSE 0 END) AS flex_coll,
    ROUND(SUM(COALESCE(pricing_flexshipfee_amount, 0)), 2) AS flex_rev,
    SUM(CASE WHEN COALESCE(pricing_expeditefees_amount, 0) > 0 THEN 1 ELSE 0 END) AS exp_n,
    ROUND(SUM(COALESCE(pricing_expeditefees_amount, 0)), 2) AS exp_rev,
    SUM(CASE WHEN COALESCE(pricing_extracodfee_amount, 0) > 0 THEN 1 ELSE 0 END) AS xcod_n,
    ROUND(SUM(COALESCE(pricing_extracodfee_amount, 0)), 2) AS xcod_rev,
    SUM(CASE WHEN COALESCE(pricing_insurancefee_amount, 0) > 0 THEN 1 ELSE 0 END) AS ins_n,
    ROUND(SUM(COALESCE(pricing_insurancefee_amount, 0)), 2) AS ins_rev,
    SUM(CASE WHEN COALESCE(pricing_fulfillmentfee_amount, 0) > 0 THEN 1 ELSE 0 END) AS ful_n,
    ROUND(SUM(COALESCE(pricing_fulfillmentfee_amount, 0)), 2) AS ful_rev,
    SUM(CASE WHEN COALESCE(pricing_codfee_amount, 0) > 0 THEN 1 ELSE 0 END) AS codfee_n,
    ROUND(SUM(COALESCE(pricing_codfee_amount, 0)), 2) AS codfee_rev,
    ROUND(SUM(COALESCE(pricing_posfee_amount, 0)), 2) AS pos_rev,
    ROUND(SUM(COALESCE(pricing_bundlediscount_amount, 0)), 2) AS disc_bundle,
    ROUND(SUM(COALESCE(pricing_promotion_amount, 0)), 2) AS disc_promo,
    ROUND(SUM(COALESCE(pricing_rtodiscount_amount, 0)), 2) AS disc_rto,
    ROUND(SUM(COALESCE(pricing_zerocoddiscount, 0)), 2) AS disc_zcod,
    ROUND(SUM(COALESCE(pricing_before_vat, 0)), 2) AS before_vat,
    SUM(CASE WHEN COALESCE(cod_amount, 0) > 0 THEN 1 ELSE 0 END) AS cod_orders,
    ROUND(SUM(COALESCE(cod_amount, 0)), 0) AS cod_amt,
    SUM(CASE WHEN col = 'R' THEN 1 ELSE 0 END) AS o_r, SUM(CASE WHEN col = 'Y' THEN 1 ELSE 0 END) AS o_y,
    SUM(CASE WHEN col = 'G' THEN 1 ELSE 0 END) AS o_g, SUM(CASE WHEN col = 'N' THEN 1 ELSE 0 END) AS o_n,
    SUM(CASE WHEN col = 'R' AND type = 'RTO' THEN 1 ELSE 0 END) AS r_r, SUM(CASE WHEN col = 'Y' AND type = 'RTO' THEN 1 ELSE 0 END) AS r_y,
    SUM(CASE WHEN col = 'G' AND type = 'RTO' THEN 1 ELSE 0 END) AS r_g, SUM(CASE WHEN col = 'N' AND type = 'RTO' THEN 1 ELSE 0 END) AS r_n,
    -- cash on delivery above each extra COD limit, summed over orders (1000 ... 50000 EGP)
    CAST(ROUND(SUM(GREATEST(COALESCE(cod_amount, 0) - 1000, 0))) AS BIGINT)::VARCHAR || '|' || CAST(ROUND(SUM(GREATEST(COALESCE(cod_amount, 0) - 1500, 0))) AS BIGINT)::VARCHAR || '|' ||
    CAST(ROUND(SUM(GREATEST(COALESCE(cod_amount, 0) - 2000, 0))) AS BIGINT)::VARCHAR || '|' || CAST(ROUND(SUM(GREATEST(COALESCE(cod_amount, 0) - 2500, 0))) AS BIGINT)::VARCHAR || '|' ||
    CAST(ROUND(SUM(GREATEST(COALESCE(cod_amount, 0) - 3000, 0))) AS BIGINT)::VARCHAR || '|' || CAST(ROUND(SUM(GREATEST(COALESCE(cod_amount, 0) - 3500, 0))) AS BIGINT)::VARCHAR || '|' ||
    CAST(ROUND(SUM(GREATEST(COALESCE(cod_amount, 0) - 4000, 0))) AS BIGINT)::VARCHAR || '|' || CAST(ROUND(SUM(GREATEST(COALESCE(cod_amount, 0) - 4500, 0))) AS BIGINT)::VARCHAR || '|' ||
    CAST(ROUND(SUM(GREATEST(COALESCE(cod_amount, 0) - 5000, 0))) AS BIGINT)::VARCHAR || '|' || CAST(ROUND(SUM(GREATEST(COALESCE(cod_amount, 0) - 6000, 0))) AS BIGINT)::VARCHAR || '|' ||
    CAST(ROUND(SUM(GREATEST(COALESCE(cod_amount, 0) - 7000, 0))) AS BIGINT)::VARCHAR || '|' || CAST(ROUND(SUM(GREATEST(COALESCE(cod_amount, 0) - 8000, 0))) AS BIGINT)::VARCHAR || '|' ||
    CAST(ROUND(SUM(GREATEST(COALESCE(cod_amount, 0) - 9000, 0))) AS BIGINT)::VARCHAR || '|' || CAST(ROUND(SUM(GREATEST(COALESCE(cod_amount, 0) - 10000, 0))) AS BIGINT)::VARCHAR || '|' ||
    CAST(ROUND(SUM(GREATEST(COALESCE(cod_amount, 0) - 15000, 0))) AS BIGINT)::VARCHAR || '|' || CAST(ROUND(SUM(GREATEST(COALESCE(cod_amount, 0) - 20000, 0))) AS BIGINT)::VARCHAR || '|' ||
    CAST(ROUND(SUM(GREATEST(COALESCE(cod_amount, 0) - 30000, 0))) AS BIGINT)::VARCHAR || '|' || CAST(ROUND(SUM(GREATEST(COALESCE(cod_amount, 0) - 50000, 0))) AS BIGINT)::VARCHAR AS xc
  FROM dc GROUP BY 1, 2
),
plans AS (
  SELECT m, sender_id, LISTAGG(pricing_tier_name || ':' || n, '|') WITHIN GROUP (ORDER BY n DESC, pricing_tier_name) AS plans
  FROM (SELECT m, sender_id, COALESCE(pricing_tier_name, '(none)') AS pricing_tier_name, COUNT(*) AS n FROM d GROUP BY 1, 2, 3) GROUP BY 1, 2
),
legs AS (
  SELECT m, sender_id, LISTAGG(k || ':' || n, '|') WITHIN GROUP (ORDER BY k) AS legs
  FROM (
    SELECT m, sender_id, k, SUM(n) AS n FROM (
      SELECT m, sender_id, 'P' || COALESCE(pickupaddress_city_name, '?') AS k, COUNT(*) AS n FROM d GROUP BY 1, 2, 3
      UNION ALL
      SELECT m, sender_id, 'D' || COALESCE(dropoffaddress_city_name, '?') AS k, COUNT(*) AS n FROM d GROUP BY 1, 2, 3
    ) GROUP BY 1, 2, 3
  ) GROUP BY 1, 2
),
wide AS (   -- compensation and delivered parcels of the month, and their 3-month sums (this month and the 2 before)
  SELECT business_id, TO_CHAR(date, 'YYYY-MM') AS m, segment, compensation_amount, parcels_delivered,
         SUM(COALESCE(compensation_amount, 0)) OVER (PARTITION BY business_id ORDER BY date ROWS BETWEEN 2 PRECEDING AND CURRENT ROW) AS comp_3m,
         SUM(COALESCE(parcels_delivered, 0)) OVER (PARTITION BY business_id ORDER BY date ROWS BETWEEN 2 PRECEDING AND CURRENT ROW) AS parcels_3m
  FROM mart.v_merchant_monthly_wide
  WHERE date >= DATEADD(month, -2, '__FROM__'::date) AND date < '__TO__'
),
rm AS (     -- bundles, packaging materials, packaging delivery and pickup revenue from the revenue model
  SELECT TO_CHAR(DATE_TRUNC('month', period), 'YYYY-MM') AS m, merchants AS sender_id,
         SUM(COALESCE(bundles_revenues, 0)) AS bundle_rev, SUM(COALESCE(materialsrevenues, 0)) AS mat_rev,
         SUM(COALESCE(materialsdeliveryrevenues, 0)) AS matdel_rev, SUM(COALESCE(pickuprevenues, 0)) AS pickup_rev,
         SUM(COALESCE(total_delivered_parcels, 0)) AS rm_parcels, SUM(COALESCE(total_allowtoopenparcels, 0)) AS rm_ato_parcels,
         SUM(COALESCE(total_flexshipparcels, 0)) AS rm_flex_parcels
  FROM public.revenue_models
  WHERE period >= '__FROM__' AND period < '__TO__' AND merchants IS NOT NULL
  GROUP BY 1, 2
),
amap AS (   -- main account of a sub-account: its latest business invitation
  SELECT sub_business_id AS sub_account, business_id AS main_account
  FROM (SELECT business_id, sub_business_id, ROW_NUMBER() OVER (PARTITION BY sub_business_id ORDER BY updatedat DESC) rn FROM public.business_invitations) WHERE rn = 1
),
n AS (      -- a value as text: integers without decimals, others as stored (rounded above); empty when null
  SELECT a.*, p.plans, l.legs, w.segment, w.compensation_amount AS comp, w.parcels_delivered AS wide_parcels, w.comp_3m, w.parcels_3m,
         r.bundle_rev, r.mat_rev, r.matdel_rev, r.pickup_rev, r.rm_parcels, r.rm_ato_parcels, r.rm_flex_parcels,
         TRANSLATE(COALESCE(b.name, ''), '~^|', '   ') AS business_name, TRANSLATE(COALESCE(b.pricing_tier_name, ''), '~^|', '   ') AS current_plan,
         COALESCE(am.main_account, a.sender_id) AS main_account_id, TRANSLATE(COALESCE(mb.name, ''), '~^|', '   ') AS main_account_name
  FROM agg a
  LEFT JOIN plans p ON p.m = a.m AND p.sender_id = a.sender_id
  LEFT JOIN legs l ON l.m = a.m AND l.sender_id = a.sender_id
  LEFT JOIN wide w ON w.m = a.m AND w.business_id = a.sender_id
  LEFT JOIN rm r ON r.m = a.m AND r.sender_id = a.sender_id
  LEFT JOIN public.businesses b ON b.business_id = a.sender_id
  LEFT JOIN amap am ON am.sub_account = a.sender_id
  LEFT JOIN public.businesses mb ON mb.business_id = COALESCE(am.main_account, a.sender_id)
),
l AS (
  SELECT sender_id || '~' || m || '~' ||
         orders || '~' || rto_orders || '~' || bundle_orders || '~' || ship_rev || '~' || ato_flag || '~' || ato_chg || '~' || ato_rev || '~' ||
         flex_elig || '~' || flex_coll || '~' || flex_rev || '~' || exp_n || '~' || exp_rev || '~' || xcod_n || '~' || xcod_rev || '~' ||
         ins_n || '~' || ins_rev || '~' || ful_n || '~' || ful_rev || '~' || codfee_n || '~' || codfee_rev || '~' || pos_rev || '~' ||
         disc_bundle || '~' || disc_promo || '~' || disc_rto || '~' || disc_zcod || '~' || before_vat || '~' || cod_orders || '~' || cod_amt || '~' ||
         o_r || '~' || o_y || '~' || o_g || '~' || o_n || '~' || r_r || '~' || r_y || '~' || r_g || '~' || r_n || '~' ||
         COALESCE(comp::VARCHAR, '') || '~' || COALESCE(wide_parcels::VARCHAR, '') || '~' || COALESCE(comp_3m::VARCHAR, '') || '~' || COALESCE(parcels_3m::VARCHAR, '') || '~' ||
         COALESCE(bundle_rev::VARCHAR, '') || '~' || COALESCE(mat_rev::VARCHAR, '') || '~' || COALESCE(matdel_rev::VARCHAR, '') || '~' || COALESCE(pickup_rev::VARCHAR, '') || '~' ||
         COALESCE(rm_parcels::VARCHAR, '') || '~' || COALESCE(rm_ato_parcels::VARCHAR, '') || '~' || COALESCE(rm_flex_parcels::VARCHAR, '') || '~' ||
         COALESCE(plans, '') || '~' || COALESCE(legs, '') || '~' || COALESCE(xc, '') || '~' ||
         business_name || '~' || current_plan || '~' || main_account_id || '~' || main_account_name || '~' || TRANSLATE(COALESCE(segment, ''), '~^|', '   ') AS s
  FROM n
),
k AS (SELECT s, SUM(OCTET_LENGTH(s) + 1) OVER (ORDER BY s ROWS UNBOUNDED PRECEDING) AS run FROM l)
SELECT 'MONTHREC_V1' AS src_name, FLOOR(run / 45000) AS bucket, COUNT(*) AS n, LISTAGG(s, '^') WITHIN GROUP (ORDER BY s) AS packed
FROM k GROUP BY 2 ORDER BY 2
