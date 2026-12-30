# KPI dictionary

One KPI, one definition, one number, wherever it appears. Every number on the portal follows this page.
Rule for changes: change this page first, then `src/kpi.js` (the page formulas) or the data job, then open a pull request that lists each KPI that changes, with its number before and after.

Source of every number: `mart.v_merchant_daily_wide` and `mart.v_merchant_monthly_wide` (Redshift), targets from `public.commercial_monthly_targets`.

## Periods

| Period | Definition | Code |
|---|---|---|
| Calendar month | Day 1 to the month end. Used by the AM, team leader, head and VP views. | `scripts/periods.py` |
| Sales month M | Merchants new or back from the 25th of M-1 to the 24th of M, counted from the 25th of M-1 to the last day of M. Used by the sales views and by New base. | `scripts/periods.py` `new_window`, `sales_window` |
| Current sales month | From the 25th, the next month's sales month (sales views). The calendar views keep the sales month of their calendar month (`DATA.calSales`). | `scripts/assemble.py` `_cal_sales` |
| Same days | Day 1 to the same day number of last month, cut at last month's end when it is shorter (31 Dec → 1–30 Nov). | `scripts/periods.py` `same_days` |
| Working days | Every day except Fridays. | `kpiWorkingDays` in `src/kpi.js` |

## KPIs

| KPI | Definition | Code |
|---|---|---|
| Pickups | `sum(parcels_picked)` of the view's merchants in the period. Includes e-commerce, fulfillment, Box and Bosta Jet. | `kpiPickups` |
| Active merchant | At least one pickup in the period. | `kpiActive` |
| ASP | `sum(delivery_revenue_total) / sum(parcels_delivered)` of the same merchants and days. Revenue includes shipping, VAS and bundles. | `kpiAsp` |
| Retention | Merchants active last month that also picked up this month ÷ merchants active last month. | `kpiRetention` |
| Run rate | So far + average per working day so far × working days left. A sales rep uses the working days of the sales month. | `kpiRunRate` |
| Change | (this period ÷ the same merchants' compared period − 1) × 100. | `kpiChangePct` |
| Merchant activity | Average pickups per working day in the period vs the same days of the period before, 15% limit. Groups, in this order: Fresh churn (no pickup now, picked up last month), Churned (none now nor last month, picked up before), New or back (nothing in the days compared), Stopper (none in the last 3 working days, one in the last 30 days), Grower (≥ 15% above), Dropper (≥ 15% below), Stable. | `kpiActivity` |
| New base share | New base pickups ÷ every pickup of the view's merchants in the same days (the sales month so far, from the 25th). | `vpNewBase` in `src/m15_vp.jsx` |

## The merchants of a view

| View | Merchants |
|---|---|
| VP | Every merchant in the data (company total): AM portfolios, sales reps' merchants, Box, No segment, No AM, Other segments. Includes merchants active only last month, and merchants with revenue but no pickups. |
| Head | Its AMs' portfolios + the merchants of its sales reps that are in no AM portfolio. Each merchant is counted once across the heads, so the five teams + the VP groups add up to the VP total. |
| Team leader | Its AMs' portfolios + every merchant of its sales reps (new, last month's new, reactivated), also those now in an AM portfolio. A team leader with only sales reps has no pickups target: its new pickups go against the fresh target in New base. |
| AM | Its portfolio (today's owner in `public.businesses`). |
| Sales rep | Its new and reactivated merchants of the sales month (the merchants of New pickups and ASP). |

Main rule: a comparison uses the same merchants and matching days on both sides. A sales rep's merchants are new or back, so they are not compared with the days before they joined.

## Last month and closed months

- "Last month" in head, team leader and AM views is today's portfolio: the same merchants as this month.
- "Closed <month>" is that month's own figure, built once from that month's portfolios and people (`scripts/closed_month.py`). The month's own view and the "Closed" line of the next month show the same number.
- VP pickups and active merchants always use the company total.
- VP ASP: the main number is the AM portfolios (the target is theirs), with a line for all merchants.

## Targets

- A target outside its range is left out and reported, never changed by the portal: retention and churn must be above 0 and at most 1 (0.955 = 95.5%), ASP above 0 and below 1,000, pickups 0 or more (`scripts/build_org.py`, `kpiTargetOk`).
- Totals that do not add up (head vs its AMs, team leader vs its AMs, head fresh vs its sales reps) are reported to the VP and in the build log. They do not block the build.
- The page shows when the targets table was loaded.

## Checks before publishing

`scripts/check_payload.py` runs after every build. The page is not published unless:
1. VP pickups, active merchants, delivered parcels and revenue equal the warehouse (revenue within 0.01%: each merchant-day is rounded to whole pounds).
2. Each merchant appears once, and the teams + groups add up to the VP total.
3. Last month in this month's view equals last month's closed figures.
4. Each past month's VP pickups and active merchants equal the warehouse.

Unit tests on made-up data: `npm run test:unit` (`tests/kpi.mjs`, `tests/test_periods_closed.py`), also run on every pull request (`.github/workflows/unit-tests.yml`).
