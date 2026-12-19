-- Middle-mile cost per leg, per governorate and month (pricing simulator, from 2026-12-19).
-- Source: data_dev.gm_MM_GOVERNORATE_MONTHLY. "period" is stored in UTC (Cairo midnight of the 1st = 21:00 UTC the day before),
-- so the month is read in Cairo time. A merchant's middle-mile cost = its pickup and drop-off legs per governorate x that month's rate.
-- Checked 2026-12-19: legs x rate is within 0.1% of total_mm_cost of data_dev.gm_merchant_monthly (September and October 2026).
SELECT TO_CHAR(CONVERT_TIMEZONE('UTC', 'Africa/Cairo', period), 'YYYY-MM') AS month,
       governorate, mm_cost_per_leg, total_legs, final_mm_cost
FROM data_dev.gm_MM_GOVERNORATE_MONTHLY
ORDER BY 1, 2;
