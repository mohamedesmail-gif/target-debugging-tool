-- Order mix of each merchant-month for the pricing simulator, with the order-level RTO discount groups and the drop-off zone fees.
-- One month at a time: orders with confirmed_delivery_at in [__FROM__, __TO__) (public.deliveries keeps Cairo time), is_deleted false,
-- state_code <> 48. Same definitions as the Merchant Pricing Simulator data (its pipeline/grain.sql, rto_disc.sql and zone_fee.sql,
-- data of 2026-11-02); checked on October 2026 against the records already in the pricing packs.
-- Per account:
--   g  order mix tokens "S11N0-36" = order type, pickup sector, drop-off sector, size, bundle (1 = bundle discount > 0), customer colour of
--      returns (R / Y / G / N, '-' for other order types), orders; most orders first
--   Y  shipping fee by order type "S:1309229|R:279801"
--   D  RTO discount groups of orders with a discount "R15L:3:0.9:24.3" = type, pickup sector, drop-off sector, size : orders :
--      sum of (discount / shipping fee) : sum of discount (orders with a shipping fee only)
--   Z  drop-off zone fees by order type "S:568|R:36"
-- Accounts are split into __PARTS__ parts by FNV_HASH(sender_id); this run returns part __PART__. Internal accounts left out (see
-- sql/pull_pricing_month_records.sql). Output lines "sender_id~month~g~Y~D~Z" joined by '^' into rows of at most ~45 KB.
-- Read by: scripts/build_pricing.py add_month_records (scripts/patch_pricing_pack.py --mix).
WITH o AS (
  SELECT TO_CHAR(DATE_TRUNC('month', d.confirmed_delivery_at), 'YYYY-MM') AS m, d.sender_id,
         CASE d.type WHEN 'SEND' THEN 'S' WHEN 'FXF_SEND' THEN 'F' WHEN 'RTO' THEN 'R' WHEN 'EXCHANGE' THEN 'E'
              WHEN 'CUSTOMER_RETURN_PICKUP' THEN 'C' WHEN 'CASH_COLLECTION' THEN 'K' WHEN 'SIGN_AND_RETURN' THEN 'G'
              WHEN 'PICK_AND_CHOOSE' THEN 'P' ELSE 'O' END AS t,
         -- sectors 1 to 7 are the simulator's zones; anything else (no sector, or a code such as 102 seen on 3 orders in November 2026)
         -- is 0, which has no price in the rate card, so those orders show as orders without a price
         CASE WHEN d.pickupaddress_city_sector BETWEEN 1 AND 7 THEN d.pickupaddress_city_sector ELSE 0 END AS p,
         CASE WHEN d.dropoffaddress_city_sector BETWEEN 1 AND 7 THEN d.dropoffaddress_city_sector ELSE 0 END AS s,
         CASE d.pricing_size_name WHEN 'Normal' THEN 'N' WHEN 'Large' THEN 'L' WHEN 'X-Large' THEN 'X' WHEN 'White Bag' THEN 'W'
              WHEN 'Light Bulky' THEN 'B' WHEN 'Heavy Bulky' THEN 'H' ELSE 'N' END AS z,
         CASE WHEN COALESCE(d.pricing_bundlediscount_amount, 0) > 0 THEN 1 ELSE 0 END AS b,
         CASE WHEN d.type <> 'RTO' THEN '-'
              WHEN f.consignee_phone IS NULL OR f.delivered_deliveries_count + f.returned_deliveries_count = 0 THEN 'N'
              WHEN f.delivery_success_rate < 40 THEN 'R' WHEN f.delivery_success_rate < 70 THEN 'Y' ELSE 'G' END AS c,
         COALESCE(d.pricing_shippingfee, 0) AS sh,
         COALESCE(d.pricing_rtodiscount_amount, 0) AS rd,
         COALESCE(d.pricing_dropoffzonefees, 0) AS zf
  FROM public.deliveries d
  LEFT JOIN public.consignees_fraud_score f
    ON f.consignee_phone = CASE WHEN LEFT(d.receiver_phone, 1) = '0' THEN '+2' || d.receiver_phone ELSE '+' || d.receiver_phone END
  WHERE d.confirmed_delivery_at >= '__FROM__' AND d.confirmed_delivery_at < '__TO__'
    AND d.is_deleted IS FALSE AND COALESCE(d.state_code, 0) <> 48
    AND d.sender_id NOT IN ('HnRWYTmEgoBELeiPd', 'FvKp58Cfn1dNQUcyScXZB', 'CxuLkRiLJLSXhpNL5')
    AND MOD(ABS(FNV_HASH(d.sender_id)), __PARTS__) = __PART__
),
gr AS (SELECT m, sender_id, t || p || s || z || b || c || COUNT(*) AS tok, COUNT(*) AS n FROM o GROUP BY m, sender_id, t, p, s, z, b, c),
g AS (SELECT m, sender_id, LISTAGG(tok, ' ') WITHIN GROUP (ORDER BY n DESC, tok) AS g FROM gr GROUP BY 1, 2),
y AS (SELECT m, sender_id, LISTAGG(t || ':' || v, '|') WITHIN GROUP (ORDER BY t) AS y FROM (SELECT m, sender_id, t, ROUND(SUM(sh), 2) AS v FROM o GROUP BY 1, 2, 3) GROUP BY 1, 2),
dd AS (
  SELECT m, sender_id, LISTAGG(k || ':' || n || ':' || rq || ':' || rd, '|') WITHIN GROUP (ORDER BY k) AS dd
  FROM (SELECT m, sender_id, t || p || s || z AS k, COUNT(*) AS n,
               ROUND(SUM(CASE WHEN sh > 0 THEN rd / sh ELSE 0 END), 6) AS rq, ROUND(SUM(CASE WHEN sh > 0 THEN rd ELSE 0 END), 2) AS rd
        FROM o WHERE rd > 0 GROUP BY 1, 2, 3)
  GROUP BY 1, 2
),
zz AS (SELECT m, sender_id, LISTAGG(t || ':' || v, '|') WITHIN GROUP (ORDER BY t) AS zz FROM (SELECT m, sender_id, t, ROUND(SUM(zf), 2) AS v FROM o WHERE zf > 0 GROUP BY 1, 2, 3) GROUP BY 1, 2),
l AS (
  SELECT g.sender_id || '~' || g.m || '~' || g.g || '~' || COALESCE(y.y, '') || '~' || COALESCE(dd.dd, '') || '~' || COALESCE(zz.zz, '') AS s
  FROM g
  LEFT JOIN y ON y.m = g.m AND y.sender_id = g.sender_id
  LEFT JOIN dd ON dd.m = g.m AND dd.sender_id = g.sender_id
  LEFT JOIN zz ON zz.m = g.m AND zz.sender_id = g.sender_id
),
k AS (SELECT s, SUM(OCTET_LENGTH(s) + 1) OVER (ORDER BY s ROWS UNBOUNDED PRECEDING) AS run FROM l)
SELECT 'ORDERMIX_V1' AS src_name, FLOOR(run / 45000) AS bucket, COUNT(*) AS n, LISTAGG(s, '^') WITHIN GROUP (ORDER BY s) AS packed
FROM k GROUP BY 2 ORDER BY 2
