# Where every number comes from

The app file contains **no data**. It loads `payload.json` ({data, org, store}), which `jobs/refresh_payload.py` builds from the warehouse with the SQL in `sql/`.
Status: **MART** = read from the `mart` schema. **TARGETS** = `public.commercial_monthly_targets` (as requested). **NOT MART** = read from `public.*`, no `mart` equivalent found. **NO TABLE** = no table in the warehouse has it.

| Data in the app | Source | Status |
|---|---|---|
| Targets: pickups, ASP, retention, churn, fresh pickups per head / team leader / AM / sales | `public.commercial_monthly_targets` (236 rows for October: all matched the workbook-derived values exactly) | TARGETS |
| Merchant roster (merchant to AM), merchant name, segment, joining date, last activity | `mart.v_merchant_monthly_wide` (account_manager, segment, joining_date), `mart.dim_merchant_period` (business_name), `mart.v_merchant_daily_wide` | MART |
| Monthly packs per merchant (volumes, revenue, VAS by type, DSR, ASR, RTO, lost, damaged, compensation, delivery zones) | `mart.v_merchant_monthly_wide` | MART |
| Daily packs per merchant | `mart.v_merchant_daily_wide` | MART |
| Portfolio packs per AM (monthly, daily) | aggregated from the two tables above | MART |
| Working days elapsed / in the month | `mart.v_bosta_calendar` (Fridays excluded) | MART |
| Parcel issues of the month (fake attempts, RTO without attempt, lost, damaged, compensated) with hubs, stars, liability, amounts | `mart.v_parcel_lifecycle` | MART |
| Creation source, its share and the two main pickup locations | `mart.v_parcel_lifecycle` (creation_source, pickup_city, pickup_zone), last 90 days. Rule defined in `sql/pull_merchant_profile_mart.sql`; on a 40-merchant sample the dominant source equals the old (copied) value for 38 | MART |
| Website, parent account, number of sub-accounts | `public.businesses`, `public.business_invitations` | NOT MART |
| Support tickets of the month | `public.freshdesk_tickets_enriched` | NOT MART |
| Failed delivery attempts by reason, per merchant and day, and the latest ten | `public.deliveries_attempts` (the mart only has totals: `total_attempts`, fake-attempt counts) | NOT MART |
| Sales cohorts: new merchants of the month and last month's new merchants, per sales rep | `public.businesses` (sales_manager_name, firstpickuppickedupat), `public.businesses_monthly_snapshot`. The mart has `sales_manager` and `joining_date` per merchant, so this could move to mart, but I did not validate that it gives the same cohorts | NOT MART (candidate) |
| Who reports to whom (head, team leader, AM, sales), team of each person | the targets workbook (sheets Managers, Team Leaders, AMs, Sales) | NO TABLE |
| Scoring weights per role and team (e.g. 50 / 25 / 25), the Hajar Bahaa Eldin exception, which Startups column is churn | targets workbook / `scripts/build_org.py` | NO TABLE |
| Display names of heads and team leaders | `DISPLAY_NAMES` in `scripts/build_org.py` | NO TABLE |
| Emails for sign-in (login is off for now) | targets workbook; `sql/app_user_access.sql` + `data/user_access.sql` define the user table, not created yet | NO TABLE |
| The VP (name) | constant in the code | NO TABLE |

## Meaning to confirm in the targets table
- Sales reps: the new-pickups target is stored with the type `fresh pickups`.
- Sales `churn` for Growth and Key holds the raw sheet value (0.81 to 0.86). The app reads it as retention (maximum churn = 1 - value); for Startups the value is the churn target as it is. Is that right, or does 0.86 mean "at most 86% may leave"? A separate type (for example `sales retention`) would remove the doubt.

## Business rules that are constants in the code (not warehouse data)
Merchant own target = September pickups x 1.60 / 26 (growth 60%); growth status thresholds; low DSR = at or below 65%; minimum 30 parcels for ASP and VAS lists; status bands (Achieved / On track / At risk within 10% / Behind); the ASP gap formula. Month constants for the current month (`MP_CUR_LABEL`, `MP_CUR_NAME`, `MP_MONTH_KEYS`, `MP_DAILY_START`, `MP_CUR_MONTH_START` in `src/head.jsx`) and `WD_BY_MONTH` in `src/tracker.jsx` are still fixed values and should be derived from the calendar.

---

# Pricing calculator and Pricing tab

Added 2026-11-10. Engine `src/pricing_engine.js`, UI `src/m11_pricing.jsx`, pack `scripts/build_pricing.py`,
tests `tests/pricing.mjs`. The engine is a faithful port of the Merchant Pricing Simulator (v66, data 2026-11-02):
the formulas were not re-derived, so its validated results carry over. `npm run test:pricing` re-checks that on
every build.

## Where the pricing numbers come from

| Data | Source | Status |
|---|---|---|
| Merchant-month records: orders, RTO, shipping revenue, allow to open, flexship, next day, extra COD, insurance, COD fee, discounts, compensation, customer colour counts (47 fields) | `public.deliveries`, last 3 full months, Sep 2026 onwards | NOT MART |
| Order mix per merchant: order type x pickup zone x drop-off zone x size, with orders and shipping fee | `public.deliveries` | NOT MART |
| Price plans: ~320 plans, price per type / lane / size, plus the allow to open, flexship, next day and extra COD rules | `mart.v_pricing_rate_card` (daily load) and, for the 3 origin dependent plans, `dim.pricing_transit_costs`. Loaded into the packs by `scripts/refresh_pricing.py`. The Google Sheet (Esraa, finance) is no longer the source. | table |
| Per-merchant cost: first mile, last mile fixed, packaging materials per order | Sep 2026 profitability file | NO TABLE |
| Network cost rates: middle mile per governorate, hub, last mile variable, communication, reverse, cash collection | Sep 2026 profitability file, some entered by hand | NO TABLE |
| Expected GM2 % by monthly orders range (14 bands, 29.3% down to 13.7%) | Sep 2026 actual P&L | NO TABLE |
| Cost overrides saved by the simulator's owner (communication 0.8, last mile variable 20.1, reverse 4.2, saved 2026-11-04) | the simulator page's own store | NO TABLE |

Nothing here has a `mart` source today. That is the main thing to settle with the data engineer: the merchant-month
records and the order mix are the two that most plausibly belong in `mart`, because they are derived from
`public.deliveries` the same way the existing merchant views are. The rate card, the cost file and the GM2 bands are
finance inputs, not warehouse facts, so they need tables of their own (the shape of `public.commercial_monthly_targets`
is a good precedent: one row per key, loaded on a schedule, with a `loaded_at`).

## What is fixed, and when it goes stale
- Costs and the GM2 benchmark are frozen at **September 2026**. They do not move until someone reloads them.
- The rate card comes from `mart.v_pricing_rate_card` (loaded **2026-11-29 05:15 UTC** in the current packs); the merchant data was refreshed on **2026-11-02**.
- The pack has no refresh job yet. `jobs/refresh_payload.py` should build it once the sources above are agreed;
  until then it is rebuilt by hand from a simulator export.

## Who sees margin
Account managers and sales reps see **volume, revenue and ASP only**. Cost and GM2 are for the VP, heads and team
leaders (`prcCanSeeMargin()` in `src/m11_pricing.jsx`).

**This is not yet enforced.** The pack is downloaded into the browser, so hiding cost in the UI does not stop an
account manager from reading it. Two things make it real, and both are needed:
1. `python3 scripts/build_pricing.py` (the default) builds the pack with every cost input removed. It keeps revenue
   and ASP exact and cannot produce a GM2 at all (`tests/pricing.mjs` checks this).
2. The API must choose which pack to serve from the signed-in person's role. Until login is on and there is an
   endpoint in front of the data, one pack is served to everyone and the gate is cosmetic.

Until then, either serve the `--no-cost` pack to everyone (nobody sees GM2 in the portal), or accept that the full
pack is readable by anyone who can open the page. The second is only safe once access is restricted.

## Simulator features ported on 2026-11-29 (to match the Merchant Pricing Simulator)
- **New merchant**: industry (Merchant profile), size mix, **peer reference** (the 5 most used plans of main accounts with similar
  monthly orders, all industries) and **selected peer KPIs** (DSR, allow to open, flexship, insurance, next day COD against peers,
  filtered by peer industry). Peers' GM2 %, this merchant's GM2 % per plan, losing plans and recommended plans are shown to margin
  viewers only (VP and heads); team leaders see the plans, shares and Cairo rates.
- **Existing merchants**: Settings (keep the merchant's current RTO discount, keep its current promo discount; compensation per order
  as the selected month or the 3-month average, margin viewers only); merchant data adds segment, industry and the price plans used.
- **How it's calculated** tab (cost, GM2 and profit rules only for margin viewers) and **Export PDF** (the browser's print dialog,
  "Save as PDF").
- **Cost assumptions** (VP): every value can be changed. There is no server to share the changes, so they are kept in the VP's browser
  (`localStorage`, key `tt_pricing_cost_overrides_v1`) and apply to every tab in that browser. "Reset to defaults" clears them. Sharing
  them with every user needs a small API, like the artifact's shared database.
- Data: `scripts/build_pricing.py` now also keeps `seg` (segment), `ind` (from `data/industry.json`: industries per account) and `peers`
  (from `data/peers.json`: aggregates by volume group, industry and plan, last 3 months). In the no-cost pack, the peers' file cost,
  middle-mile cost and compensation are set to 0, so the peers' GM2 cannot be computed from it.
- Not ported: the artifact's "Refresh pricing" button. It needs a server; the rate card is refreshed with `scripts/refresh_pricing.py`.

## Profit and loss card (2026-12-01, every line of the Merchant Pricing Simulator)
- Lines: Volume (orders, delivered, returned, delivery rate); Revenue (total; shipping before discounts by order type and the drop-off zone fees;
  bundles and discounts: bundle sales, bundle discount, RTO discount, promo discount, return discount by customer colour, promo engine discount,
  zero COD discount; VAS: allow to open, flexship, next day COD, extra COD, insurance, COD fee, packaging materials, packaging delivery, pickup fees);
  Cost (first mile, middle mile, last mile fixed and variable, hub, communication, reverse, cash collection, packaging materials, compensation, each
  tagged with its source: File = Sep 2026 cost file, Cost assumptions = defaults, Metabase = compensation); Profit (GM2, GM2 %).
- New merchant: no drop-off zone fees, bundles, discounts, extra COD, COD fee, packaging delivery or pickup fees (as in the original).
- Per order view = each money line ÷ orders. Change vs current = last column minus "Current plan (simulated)", with 3 or more columns.
- Team leaders: Volume and Revenue only ("Revenue breakdown"). Checked by `tests/simulator.mjs` (every line is there and the lines add up per column).
- Not ported: the original's unused bar chart code (revenue, cost and GM2 per order), which the original page never shows.

## Known limits, carried over from the simulator
- Drop-off zone fees stay as billed on any plan; in reality they depend on the plan, so moving a Cairo-outskirts
  merchant is slightly off.
- The next day COD minimum charge is not modelled, which understates next day revenue for low-COD merchants.
- Insurance, the COD fee and packaging never change with the plan.
- Customer colour uses today's success rate, not the rate at the time of the order.
- A merchant billed on two plans in one month cannot be re-priced on one plan; the calculator still runs, but the
  "current plan" column will not match what was billed.
- Orders on a lane or size the rate card does not cover are dropped from the simulated revenue. The calculator says
  so when it happens.

## Simulator fixes of 2026-12-06 (price plan change)
Requested by the commercial team. Engine `src/pricing_engine.js` (each change marked "2026-12-06"), screens `src/m12_simulator.jsx`.

How it was before (from the code on 2026-12-06, before the change):
- Allow to open (ATO) = T x the plan's `opening_package_fee_amount`, when `opening_package_fee_is_applied`. T came ready-made from the
  simulator export (record key `T`); the columns behind it are not in this repo. Fallbacks: charged orders (`ato_chg`), or flagged orders
  (`ato_flag`) x 0.9201. The fee came from the plan's first rate-card row. Rabih Ecommerce, Oct 2026: T = 17,382, 17,382 x 7 = 121,674.
- Promo discount = actual `disc_promo` / actual (shipping + ATO + flexship + next day + extra COD + insurance + COD fee), applied to the same
  base on the simulated plan, only with "Keep the merchant's current promo discount". The base is gross (before the bundle discount); the
  bundle discount is a separate line (simulated shipping of bundle orders), so the promo % is measured and applied on the same base and does
  not double count it. The Promo engine discount is a third line and already leaves bundle orders out.
- Drop-off zone fee and COD fee: actual kept on every plan. Extra COD: actual on the current plan, scaled by the plan's % on another plan.

What changed:
1. Fee counts from `public.deliveries` (`sql/pull_pricing_fee_counts.sql`), order scope: `confirmed_delivery_at` in the month,
   `is_deleted IS FALSE`, `state_code <> 48`. Fee parameters per plan with MAX() over its rows (`sql/pull_pricing_plan_fees.sql`).
   - ATO = orders with `allow_to_open_package` and (`attemptscount > 0` or delivered, `state_code = 45`) x the target plan's ATO fee.
     The delivered condition: Rabih Ecommerce, Oct 2026 has one delivered SEND order recorded with 0 attempts; without it the count is
     18,116 (126,812), with it 18,117 (126,819, the acceptance value).
   - Drop-off zone fee = orders with `pricing_dropoffzonefees > 0` x the target plan's `dropoff_zone_fee_max` (NULL -> 0).
   - Extra COD fee = sum over orders with `cod_amount` > threshold of GREATEST(min charge, % x (`cod_amount` - threshold)), when the plan
     applies it. Stored per parameter set (record key `XC`), matched to the plan's MAX() values.
   - COD fee = orders with `cod_amount > 0` x `cod_fee_amount`, when the plan applies it. Returned orders carry `cod_amount = 0`.
   - Fees are before VAT. Other lines with no source table stay as actual.
2. GM2 before compensation (`gm2b`) = revenue - every cost line except compensation. P&L: Cost before compensation (9 lines), GM2 before
   compensation (and %), Compensation, GM2, GM2 %. The summary shows both. The benchmark compares GM2 before compensation.
3. The monthly order target and the incremental orders zone mix (the promo engine's inputs, one component `SimVolumeInputs`) also show on the
   price plan change. They set the volume of every new-plan column: same mix = every order line x target / current orders; one zone = the
   extra orders added in that drop-off zone, priced on its lanes, with add-on services following the order count. Volume drives shipping,
   every fee above (counts scale with volume), discounts and every cost line that depends on orders.
4. GM2 bands: all 14 recomputed on GM2 before compensation from `data_dev.gm_merchant_monthly`, period 2026-09-01
   (`sql/gm2_bands_sep2026.sql`), with the accounts per band. Bands with fewer than 10 accounts are marked as too few to rely on.
5. Cost follows the selected month. From 2026-10 on: the month's `data_dev.gm_merchant_monthly` (`sql/pull_pricing_month_cost.sql`): per account
   first mile, last mile fixed and packaging materials per order; network rates = month totals (last mile variable / successful, hub and
   communication / order, reverse / returned, cash collection / COD amount). A month not loaded yet uses the latest loaded month. Months before
   2026-10 keep the September 2026 profitability file. Middle mile keeps the cost per leg (mm tab). Only this browser's Cost assumptions edits
   apply on top of a month's own cost. October 2026: LM variable 20.16 / successful, hub 15.00 / order, communication 0.78 / order,
   reverse 5.20 / returned, cash collection 0.23% of COD, 8,165 accounts with their own cost in the pack.
6. Packs: `scripts/patch_pricing_pack.py` added the three inputs to the existing packs (the no-cost pack gets the fee counts and plan fees,
   never the month cost). `scripts/build_pricing.py` has the same options for a full build. `scripts/refresh_pricing.py` (job step 9) now
   reads the plan fees too, so a rate-card refresh keeps them.

Checks (`node tests/pricing.mjs`, Rabih Ecommerce, Oct 2026, 23,703 orders): EGY-6D zone 4,287 / extra COD 90.15 / COD fee 0 (= actual);
EGY-(-1A) zone 0 / extra COD 457.39 / ATO 126,819 = 18,117 x 7; AMAZON COD fee 119,804.30 = 15,559 x 7.7.
Effect on "current plan re-simulated vs actual, within 1%" (single-plan merchants, Oct 2026): 98.8% before, 97.6% after (7,431 of 7,611).
On the current plan the zone fee equals actual in total (228,974); extra COD is 1.5% lower (mostly AZADYA, billed extra COD although its
plan has it off); COD fee +2.7%; ATO +15%, mostly plans whose rate card has ATO on but whose October orders were not charged
(Warehousing-EGY-Traders, BRASHIA, EGY-6B-ND5). For merchants already charged ATO, the new count is 4.4% above the billed count
(1,130,523 against 1,073,931 orders).
Not in scope yet: Flash and Paymob revenue and cost.

## Simulator changes of 2026-12-13

**Cost from the P&L table, line by line.** `sql/pull_pricing_month_cost.sql` now also reads middle mile (`total_mm_cost`), sold packaging materials
(`total_materials_cost`) and compensation (`total_compensation_cost`) per account. `scripts/build_pricing.py` (`add_month_cost`) keeps, per account
and month, these per-order rates: first mile, last mile fixed, packaging materials (fixed + sold), middle mile, last mile variable, hub,
communication, reverse, cash collection, compensation. Together they make the table's `cost_per_merchant`.
- An existing merchant with a row for the selected month keeps its own cost lines, scaled with its volume (`base.tab` in `src/pricing_engine.js`).
  Check: Rabih Ecommerce, October 2026, actual cost 1,296,932.35 and compensation 14,690.00, the same as the table (`tests/pricing.mjs`).
- A merchant without a row, and every new merchant, uses the month's network rates (Cost assumptions tab).
- The table has September and October 2026, so `month_cost_from` is now 2026-09. A later month uses October, and August uses the September 2026 cost file.
- Pack totals: September 223,837,035 vs `sum(cost_per_merchant)` 223,734,837. October 239,631,647 vs 239,484,684. The 0.05% gap is about 370
  accounts per month where `cost_per_merchant` is not the sum of its lines in the table.
- How to refresh: run the SQL with `__FROM__` = `2026-09-01` and save the result. Then run
  `python3 scripts/patch_pricing_pack.py --pack data/pricing_store_full.b64 --month-cost <file> --month-cost-from 2026-09`.

**GM2 range.** `GM2_RANGE` has both GM2 before compensation and GM2 after compensation per band (September 2026, `sql/gm2_bands_sep2026.sql`).
- No expected value is below 20% (`GM2_FLOOR`). A band measured lower is set to 20%. The measured value is kept in the code (`GM2_RAW`) but not shown. The table on the Cost assumptions tab has no account counts (2026-12-13).
- Bands changed by the 20% floor:

| Orders a month | Before compensation (measured) | After compensation (measured) |
|---|---|---|
| 10,001–16,000 | 21.49% | 19.56% → 20% |
| 16,001–21,000 | 25.21% | 14.34% → 20% |
| 21,001–31,000 | 17.38% → 20% | 14.89% → 20% |
| 31,001–41,000 | 14.98% → 20% | 14.54% → 20% |
| 41,001–60,000 | 3.14% → 20% | 1.95% → 20% |
| 60,001+ | 9.74% → 20% | 8.30% → 20% |

**What people see.**
- Nobody sees the P&L, the cost lines or a GM2 number in the simulator, the VP included. The summary has orders, revenue and ASP, and the
  revenue breakdown has the revenue lines only.
- Heads and the VP also see the GM2 check. It compares the simulated GM2 after compensation % with the band's expected GM2 after
  compensation %. Only the verdict is shown (above, in line with, slightly below, below), coloured by the tolerance on the Cost assumptions tab.
- The Cost assumptions tab follows the month picked on the Existing merchants tab, and the New merchant tab uses that month's rates too.

## Rate card: the table replaced the pricing sheet (2026-11-29)
- The packs no longer use the pricing Google Sheet. `pricing`, `card` and `pricing_asof` come from `mart.v_pricing_rate_card` and, for the
  origin dependent plans (Ali's copy - 3-A, LC-Waikiki, Offline, SuperJet), `dim.pricing_transit_costs`. Each pack records `pricing_source`.
- `scripts/build_pricing.py` now refuses to run without the table (`--rate-db`, or `--rate-file`, `--transit-file` and `--asof`), so the
  export's copy of the sheet can never reach a pack again. `jobs/refresh_payload.py` step 9 refreshes the rate card of the packs from the table
  on every run (`PRICING=0` skips it; `PRICING_UPLOAD=1` also uploads both packs next to `payload.json`).
- How it was done on 2026-11-29 (no direct connection from the build sandbox): `sql/pull_pricing_rate_card_packed.sql` (20,223 rows in 81
  packed rows) and `sql/pull_pricing_transit_packed.sql` (196 rows) were run in Metabase, saved to `data/pricing_source/`, then
  `python3 scripts/refresh_pricing.py --rate-file data/pricing_source/rate_card.json --transit-file data/pricing_source/transit_costs.json --asof 2026-11-29`.
  Rebuilding both packs from the export with `build_pricing.py` and the same files gives identical packs.
- Sheet (2026-11-03) against table (2026-11-29): 295 plans against 321. 26 plans are new (for example EGY-4D-7K, the *-OP5 plans,
  HealthyPharma, HoneyBee), none was removed. Prices differ on 3 plans: Warehousing-EGY-Traders (send Cairo to sector 1-7: sheet
  45,49,56,69,69,84,102; table 50,54,58,71,71,86,104), LC-Waikiki (table has exact decimals, for example 44.94 instead of 45) and FX2B
  (exchange prices, for example 106 to 103). Fee rules differ on 15 plans: the table turns the allow to open fee on (5 EGP, 3 for BRASHIA)
  for BRASHIA, BS Derma, EGY-Bulky, EGY-TRADERS-1 to 4, LC-Waikiki, Nuqta, PALMA, TownTeam, VENDOOR, Warehousing-EGY-Traders and
  knife-2-COD5K-ND; Dubai Phone extra COD is 0.5% above 8,000 (sheet 1% above 3,000); LC-Waikiki extra COD threshold 5,000 (sheet 3,000).
- Effect on the check "current plan re-simulated vs actual October revenue" (`tests/pricing.mjs`): 99.5% of single-plan merchants within
  1% with the sheet, 98.8% with the table. The 45 merchants that moved are on VENDOOR (17), Warehousing-EGY-Traders (10), EGY-TRADERS-1 to 4
  (14), knife-2-COD5K-ND (2), BS Derma (1) and BRASHIA (1): October was billed without the allow to open fee that the table now applies.
  Either these plans changed after October, or `opening_package_fee_is_applied` means something else. To confirm with finance.

## Refreshing the rate card from Redshift (2026-11-16)
`python3 scripts/refresh_pricing.py --compare` prints how Redshift differs from the rate card in the pack (plans added or removed, plans whose
send price changed). Without `--compare` it rewrites `pricing`, `card` and `pricing_asof` in `data/pricing_store.b64` and
`data/pricing_store_full.b64`, then upload both next to `payload.json`. It needs the same four `REDSHIFT_*` variables as `jobs/refresh_payload.py`.
Logic test: `python3 tests/test_refresh_pricing.py`. The connection itself has not been run from the build sandbox.
Known differences found on 2026-11-16 against the sheet of 2026-11-03: 25 plans are new in Redshift, and `Warehousing-EGY-Traders` has a
different send price (sheet 50,54,61,74,74,89,107; Redshift 55,59,63,76,76,91,109). Run `--compare` before relying on the new card.

## Company daily pickups (VP Daily analysis)

- `sql/pull_company_daily.sql` sums parcels picked per day for the whole company from `mart.v_merchant_daily_wide`: total, ecommerce, fulfillment, box, and the number of active businesses.
- `jobs/refresh_payload.py` writes it to `data/company_daily.json` (one row per day, from the first day of last month to the as-of day). The file is not committed.
- Only the VP Daily analysis uses it. It shows all company pickups (box included, any account manager or segment) with an "Other pickups" card and "Other" and "Box" rows. "Other" = company total minus the target-segment merchants. Heads, team leaders, sales and AMs are unchanged.
- If the file is missing or does not cover every day of the merchant data, the VP view falls back to the target segments only.

## Consignee scores (Customers tab)

- `sql/pull_consignee_scores.sql` reads `public.delivery_attempts_asr` (one parcel = one tracking number, delivery attempts only) and joins the consignee phone to `public.consignees_fraud_score` on digits only (the score table stores `+20…`, the attempts table `20…`).
- A parcel's month = the month of its first `confirmed_date`. Delivered = at least one attempt with `attemptstatus = 1`.
- Consignee score from `delivery_success_rate` (0–100): 70 or more = High, 40 to below 70 = Medium, below 40 = Bad, 0 or no score = No data.
- `jobs/refresh_payload.py` writes `data/consignee_scores.json` (`{months, bands, p: {businessId: [[monthIdx, bandIdx, parcels, delivered, consignees], …]}}`; consignees = distinct phones, added 2026-12-19), same window as the merchant packs. Not committed.
- Check (1 Sep–15 Oct 2026, whole company): Sep High 2,892,665 / Medium 533,640 / Bad 169,130 / No data 136,671 parcels; the per-merchant file adds up to exactly these totals.


## Portfolio, VP-only merchants and reactivations (from the November 2026 build)

- **Portfolio of an account manager** = merchants whose `public.businesses.account_manager_name` is that AM (today's owner), for the AMs of the month's targets table, when the merchant's latest mart segment is one of the five target segments or empty. An empty segment takes the AM's team segment. Before, the owner was the latest `account_manager` in `mart.v_merchant_monthly_wide`.
- **VP-only merchants** (`sql/pull_roster_packs.sql`, scope `vp`): merchants with at least one pickup this month whose segment is Box, another segment outside the five, or empty without a target AM. They appear in the VP view only, grouped as "Box", "No segment" (empty or "Non") and "Other segments", with the same cards, lists and segment rows as the five segments. They are not in any AM, team leader or head view, and not in the targets scorecard.
- **Reactivation** (`scripts/build_tracker_data.py`, field `reactivated`), on the same 25th-to-25th months as new merchants: not a new merchant, no pickups from the 25th of two months ago to the 24th of last month, pickups since the 25th of last month, and active before that (first pickup before the 25th of two months ago, or pickups in an earlier month). The daily packs start on the 1st of last month, so the 25th .. end of two months ago comes from `sql/pull_prev_window_active.sql` (`data/prev_window_active.json`: merchants active in those days, who are therefore not reactivations). A reactivated merchant's pickups, delivered parcels, revenue, ASP and average per working day count from the 25th of last month (like a new merchant's) and are in every total; it is not in the retention base. Sales reps get their own reactivations (`sql/pull_sales_cohorts.sql`, kind R: live owner = the sales rep, same rule); their numbers count in the sales rep's new pickups, ASP and the fresh sales of the team.
- **Hierarchy of the month**: `data/commercial_monthly_targets_hierarchy_YYYY-MM.json` ([role, name, manager, team]) sets who reports to whom; `TARGETS_MONTH=YYYY-MM` picks the month (`jobs/refresh_payload.py` sets it from `--month`).
- **Current-month detail** (parcel issues, tickets, failed attempts) is shown only for the month it was pulled for. The November detail was not pulled (Metabase has no read access to `public.deliveries_attempts`, and the full month is too large to embed), so the Issues and CX tables say it is not loaded; the monthly trends are unaffected.
- **New merchants are measured from the 25th of last month** (`scripts/build_tracker_data.py`, `scripts/build_derived_data.py`): pickups, delivered parcels, revenue and ASP of a merchant with a first pickup in the window add the days from the 25th to the end of last month (from the daily pack, which starts on the 1st of last month). `mtd` is then "since the 25th", `mtdMonth` is this month only, `preNew` the days before the 1st, and the average per working day uses the working days since the 25th. These numbers are part of every total (pickups so far, ASP, activity analysis). The fresh sales cohort (`sql/pull_sales_cohorts.sql`, kind N) is summed from the 25th as well. A new merchant of this window is not in the retention base. The VP-only groups count a new merchant as active when it has pickups since the 25th. The portfolio overview's monthly charts stay on calendar months.
- **Sales reps' merchants in the team leader, head and VP views**: the merchants of a scope's sales reps (new, last month's new, reactivations) are added to its lists, cards, Live and Daily analysis. Those in no AM portfolio are pulled with `sql/pull_roster_by_ids.sql` (scope `sales`, `DATA.salesExtra`); the VP sees all of them. Pickups against the monthly pickups target stay the AM portfolios only. A team with sales reps only (e.g. a sales team leader) shows its fresh-sales numbers (new merchants + reactivations) under Pickups and ASP, against its fresh target.
- **Status filter**: the merchant detail tables of the AM and sales views filter by group (growers, droppers, stable, churned, new, reactivations).


## Simulator changes of 2026-12-19
- **Middle mile**: `data_dev.gm_MM_GOVERNORATE_MONTHLY` (`sql/pull_pricing_mm_governorate.sql`; `period` is UTC, read in Cairo time), kept in the cost packs as `month_cost[YYYY-MM].mm` = cost per leg per governorate (`scripts/patch_pricing_pack.py --mm data/pricing_source/mm_governorate.json`). A merchant's middle mile = its pickup and drop-off legs × the rate of the governorate for the selected month. Checked: within 0.1% of `total_mm_cost` of `data_dev.gm_merchant_monthly` (Sep and Oct 2026; Rabih Ecommerce Oct 86,155 vs 86,343).
- **Plans to simulate**: only names ending in "Dynamic" or "V2". These 23 plans (and 3 others new in the rate card) were added to the packs from `mart.v_pricing_rate_card` (loaded 2026-12-19 03:15 UTC); no existing plan was changed or removed, so current-plan checks are unchanged. The list is in `pricing_plans_added` inside each pack.
- **GM2 box**: green = "Change doesn't need management approval"; yellow or red = "Change needs management approval". The colour rule is unchanged (GM2 after compensation against the expected GM2 of the volume range, at least 20%, with the tolerances of the Cost assumptions tab).


## Simulator changes of 2026-12-30
Requested by the commercial team. Code: `src/m12_simulator.jsx`, `src/m11_pricing.jsx`, `src/pricing_engine.js`, `src/m9_auth.jsx`,
`scripts/assemble.py` (host session). Data: `scripts/build_pricing.py`, `scripts/patch_pricing_pack.py`, `scripts/build_plan_bands.py`, the new
`sql/pull_pricing_month_records.sql` and `sql/pull_pricing_order_mix.sql`. Tests: `tests/simulator.mjs`, `tests/pricing.mjs`.

- **Cost lines**: the breakdown shows the cost lines again (Total cost; first mile, middle mile, last mile fixed and variable, hub, communication,
  reverse, cash collection, packaging materials, compensation), per order and as a monthly total, titled "Revenue and cost". Shown to the VP, heads
  and anyone with the Leadership role, and only when the page knows who is viewing (`prcCanSeeCost`). Team leaders: revenue and ASP only. GM2 and
  GM2 % lines stay hidden; the summary and "What changes" have no cost or GM2. The page knows the viewer when sign-in is on, or when the host page
  sets `window.PORTAL_CONFIG.session` (see docs/ACCESS.md). With neither (today), the session is the assumed VP default and cost stays hidden.
- **Simulation type**: Price plan change and Promo engine discount. RTO colour discount and the RTO discount % column appear only when the plan
  being simulated is a Dynamic plan (name ending in "Dynamic"): the new plan when Price plan change is on, else the merchant's current plan.
- **RTO discount on Dynamic plans** (engine `dynRto`): for each customer colour, the return shipping fee of returns to that colour on the plan × the %
  entered; it replaces the merchant's own RTO discount when the merchant moves to the plan or the colour discount is applied, and shows on the
  "RTO discount" line. A merchant already on the Dynamic plan with no colour discount keeps its billed RTO discount. The separate "Return discount by
  customer colour" line is gone.
- **Customer colour table**: "Orders (share)" now reads the month's orders by colour (`o_r`, `o_y`, `o_g`, `o_n`), which add up to the orders, plus a
  total row and an amber note if they ever differ. Before, it added up the order mix rows by colour, but only returned orders carry a colour there, so
  it showed returns: 2m whites (2HbXt7G8zVHQiZm76Ci5C), October 2026, showed 30 + 69 + 67 + 0 = 166 (its returns) against 3,107 orders; it now shows
  50 + 283 + 2,774 + 0 = 3,107. The stored counts add up in every merchant-month of August to November 2026.
- **2027 bands** (New merchant tab, "Price plans for this volume (2027 bands)", replacing the peer reference): the plans of the band whose range holds
  the orders entered, from the "Price Plans Bands" tab of the Price Increase Tracker sheet. `scripts/build_plan_bands.py` turns the tab (saved as CSV
  or Sheets API values) into `store.bands`; `scripts/patch_pricing_pack.py --bands` adds it to the packs. Each plan is simulated as its 2027 version
  in the rate card: "EGY-3A" as EGY-3A-V2, "EGY-5A Dynamic" as EGY-5A-Dynamic. Checked 2026-12-30: all 30 plans are in the rate card and their Cairo
  to Cairo send price equals the sheet's 2027 Cairo price. The box shows the 2027 price and today's price of the plan without -V2 (none for new
  plans). Plans for exceptions only (EGY-7C, EGY-8C and their Dynamic versions) are listed with the Red band. Band 8 plans (EGY-8C-V2,
  EGY-8C-Dynamic, Cairo 55 EGP) show "needs management approval" wherever they are picked; this note did not exist before.
- **Industries**: from the commercial team's "Merchant Mapping - System Upload" sheet: tab "System upload" (3,982 merchants, one industry and one
  sub-industry each) and tab "Industries and subs" (17 industries, 55 sub-industries), read 2026-12-30, into `store.ind` (`--industries`). An account
  not in the sheet takes its main account's industry; others are not set. The sheet covers 82.6% of October 2026 orders. The warehouse still has the
  old 11 categories (`dim.industry_categories`, updated February 2026), so the sheet is the source until its system upload reaches
  `public.businesses`. The Selected peer KPIs groups are rebuilt with these industries over the last 3 months (`build_peers`); rebuilding the old
  peers this way gave the same numbers in all 365 groups.
- **November 2026 data**: merchant-month records from `sql/pull_pricing_month_records.sql` (4 parts) and `sql/pull_pricing_order_mix.sql`
  (2 parts), the same definitions as the original simulator's data. Check on October 2026 (one account in ten, 1,017 accounts) against the records
  already in the packs: every revenue, discount, fee and count field equal; only the customer colours differ (the fraud score table changes every
  day) and, by under 0.01%, the cash on delivery amount and the 3-month compensation. November: 10,471 accounts (1,181 new), 4,854,611 orders (the
  same as `data_dev.gm_merchant_monthly`), shipping fee 357,940,534 EGP. Fee counts, the month's cost and middle mile added for November.
  Months in the packs: November to August 2026; the simulator opens on November.
- **Found while adding November**: (1) `sql/pull_pricing_fee_counts.sql` packed 400 lines a row and passed LISTAGG's 64 KB limit; rows are now cut
  by size. (2) 3 November orders have drop-off sector 102; sectors outside 1–7 are read as 0 (no price). (3) The middle-mile table has no November
  rate for New Valley and North Coast; those legs use the September 2026 file rate. (4) With today's rate card, re-simulating the current plan lands
  within 1% of billed revenue for 93% of single-plan merchants in every month (99% with the rate card of 29 November): Box plans come out about 12%
  above billed and VENDOOR 18–25% above, so their rate card rows seem to have changed since November. `tests/pricing.mjs` expects 95% and fails.

How to rebuild the packs (commands of 2026-12-30; `W` = folder of the saved query results):
```
python3 scripts/build_pricing.py --export <simulator export v66> --rate-file $W/rate_card.json --transit-file $W/transit.json --asof 2026-12-30 --with-cost --out $W/base_full.b64
python3 scripts/patch_pricing_pack.py --pack $W/base_full.b64 --out data/pricing_store_full.b64 --no-cost-out data/pricing_store.b64 \
  --plan-fees $W/plan_fees.json --records $W/rec_p0.json $W/rec_p1.json $W/rec_p2.json $W/rec_p3.json --mix $W/mix_p0.json $W/mix_p1.json --month 2026-11 \
  --fees $W/fees_2026-08.json $W/fees_2026-09.json $W/fees_2026-10.json $W/fees_2026-11.json --month-cost $W/month_cost_sep_nov.json --month-cost-from 2026-09 \
  --mm $W/mm_governorate.json --industries <System upload tab> --industries-list <Industries and subs tab> --industries-read 2026-12-30 --bands <plan_bands_2027.json>
```
Queries: `python3 scripts/render_sql.py sql/pull_pricing_month_records.sql --from 2026-11-01 --to 2026-12-01 --parts 4 --part 0` (parts 0 to 3), the
same for `sql/pull_pricing_order_mix.sql` with `--parts 2`; fee counts per month; month cost one month at a time (`period < ` the next month added
to the rendered query, to keep each Metabase answer small). To add a month to the packs already served, give the served full pack as `--pack`.
