# Bosta Target Tracker

Sales performance tracker for Bosta, built as one React component:

- **Leadership views**: VP (company cards, then Totals and one tab per segment head), Heads (one tab per segment), team leaders. Every level shows Pickups, ASP and Retention cards first, then Activity analysis (month to date, clickable cards with the merchants behind them) and Top 10 / Bottom 10 rankings. Each head tab has Totals + team leader tabs; each team leader tab has a Team member drop-down. Permission model: VP all, head his team, team leader his AMs and sales, AM / sales their own view. New merchants are counted from the 25th of last month to the 25th of this month.
- **AM Target Tracker**: pickups achievement, hit / missed merchants, merchant table with a Pickups view and an ASP view (portfolio ASP gap analysis with scenarios per merchant).
- **AM portfolio overview**: merchant filter, same-length period comparisons, charts, issues (parcels, tickets, failed attempts), opportunities.

Status: working prototype with the data embedded (snapshot as of 2026-10-04). Next step: Redshift + API + AWS (see `docs/ARCHITECTURE.md`).

## Repository layout
```
src/        component source in parts (tracker.jsx, head.jsx, m1..m7), assembled into one file
scripts/    assemble.py, org / derived-data / expectation builders, ingest, SQL renderer
sql/        pull templates, analysis queries, proposed `app` schema (see sql/README.md)
tests/      149-check smoke suite (jsdom) and diagnostic scripts
web/        Vite host app (static build of the component)
docs/       ARCHITECTURE, SCREENS, METRICS, DEPLOYMENT, DATA_PIPELINE, OPEN_QUESTIONS
data/       PRIVATE data pack, not in git (see data/README.md)
```

## Quick start
```bash
# unpack the private data pack into data/ first
pip install openpyxl
npm install
npm test             # assemble -> bundle -> 149 checks
npm run web:dev      # local preview
npm run web:build    # static site in dist-web/
```
Output of the assembler: `dist/target_tracker.jsx` (single file, about 7.6 MB, data embedded) which can also be dropped into an existing React / Next.js app as a component.

## Data policy
Merchant names and ids, revenue, tickets and AM targets are commercial data: they are **never committed**. `data/` is git-ignored; keep the pack in a private bucket.

## Docs
- `docs/SCREENS.md` every screen and section with its logic
- `docs/METRICS.md` metric dictionary, decisions, caveats
- `docs/ARCHITECTURE.md` technical parts for the live system
- `docs/DEPLOYMENT.md` local, AWS (S3 + CloudFront / container), CI
- `docs/DATA_PIPELINE.md` how the data is built and refreshed
- `docs/OPEN_QUESTIONS.md` questions for the data engineer

## Data and hosting
The app has no embedded data: `docs/DATA_SOURCES.md` lists every data point and its source (mart or not), `docs/AWS_DEPLOYMENT.md` the hosting, `jobs/refresh_payload.py` the refresh job.

## Also in this repo
- `sql/data_points.sql`: one self-contained query per data point (section tags show which are mart tables and which are not).
- `docs/org-chart/`: the commercial team structure (VP, heads, team leaders, AMs, sales) as SVG and PNG.

## Live section (new)
Every view starts with a Live block (parcels created and picked up today, from `fact.deliveries_live`), above the targets. Feed: `jobs/refresh_live.py` writes `live.json` every minute; the page reads it. Details and rules: `docs/LIVE.md`.

## Latest changes (Dec 19)
- **VP view fixes** (`src/m15_vp.jsx`, `src/theme.js`):
  - Tables stay normal tables (the row-card layout was tried and removed the same day). They fit the page on a computer; on a phone they scroll sideways with a fixed first column.
  - The first column of any table that still scrolls (phone) has a solid background, so numbers no longer show through the names.
  - New Run rate card: run rate against last month's full month and against the target. The team table has a run rate column.
  - Box and No segment are two more team filters (actuals only: no targets, AMs or sales reps).
- **AMs and Sales views rebuilt** (`src/m16_person.jsx`) in this order: Live, 1 Where we stand, 2 Reports, 3 Comparison, 4 Actions (coming soon), then the Merchant detail table, unchanged.
  - Reports: Total portfolio MTD (open by default), Merchant activity analysis (with a status filter), Overall consignee score. Daily, weekly or to date; total or merchant level. At merchant level the days or weeks are columns. Every report downloads as Excel. People can build their own reports (kept in their browser).
  - Comparison: any report measure, day vs day, day vs the same day last week, week vs week, month vs month; total or merchant level.
  - Rules and sources: `docs/METRICS.md`, "AMs and Sales home (2026-12-19)".
- **Consignee scores** now carry the number of consignees per merchant, month and colour (`sql/pull_consignee_scores.sql`).
- **Heads and team leaders views rebuilt** as the VP page (`src/m15_vp.jsx`, `LeadHome`): Live, 1 Where we stand, 2 Merchant activity, 3 Sales & AMs (team leader: My team), 4 New base, 5 Merchants to watch. The team tabs of the Heads view stay. The filter is the head's team leaders (plus "Directly under the head") or the team leader's AMs and sales reps, with a button to open that person's own view.
- **Team leaders: Reports and "Build your own report"** (section 6 of the team leader page, `TeamReports` in `src/m16_person.jsx`): the AMs and Sales reports on the merchants of the page's filter (whole team, one AM or one sales rep), calendar month to date. Saved reports are kept per team leader in the browser.
- **Total portfolio and active merchants**: a card and two table columns in the VP, Heads and Team leaders views.
- **Calendar months outside the sales views**: the 25th-to-24th rule now applies to the sales views only. In the AM, team leader, head and VP views a new merchant is one with a first pickup this calendar month, a reactivation has no pickup last calendar month, and every number counts from the 1st (`scripts/build_tracker_data.py`, `scripts/build_derived_data.py`). Past months in the month filter were built with the old rule.
- **Drop-down lists** have one style everywhere (`src/theme.js`). The VP team filter scrolls sideways on one line again.
- **Comparison** has an Include filter for the measures.
- **Pricing simulator**:
  - The plan lists show only plans whose name ends in "Dynamic" or "V2" (23 plans, added to the packs from `mart.v_pricing_rate_card` on 2026-12-19; no other plan changed).
  - Middle mile = a merchant's legs × the rate of each governorate for the selected month, from `data_dev.gm_MM_GOVERNORATE_MONTHLY` (`sql/pull_pricing_mm_governorate.sql`). It is within 0.1% of the P&L table's middle mile line.
  - The GM2 box now says only "Change doesn't need management approval" (green) or "Change needs management approval" (yellow or red).

## Latest changes (Dec 13)
- **VP view rebuilt** (`src/m15_vp.jsx`) as one page in this order: Live (as before), 1 Where we stand, 2 Merchant activity, 3 Sales & AMs, 4 New base.
  - One team filter drives sections 1 to 4. It works on phones and on the web.
  - The VP view has no merchant lists and no Daily analysis button.
  - Cards show numbers only; every explanation is behind an info icon.
  - The Pricing simulator button stays at the top right.
  - Rules: `docs/METRICS.md`, "VP home (2026-12-13)".
- **Pricing simulator:**
  - Cost comes line by line from `data_dev.gm_merchant_monthly`.
  - The GM2 range has GM2 before and after compensation, and no expected value is below 20%.
  - No P&L, cost or GM2 lines for anyone. Heads and the VP get a verdict that compares the simulated GM2 after compensation with the range.
  - The Cost assumptions tab follows the selected month.
  - Details: `docs/DATA_SOURCES.md`, "Simulator changes of 2026-12-13".

## Latest changes (Dec 8)
- Live section: every number now leaves out deleted parcels, Terminated parcels (`state_code` 48) and parcels of excluded businesses (`public.businesses.is_excluded`). Applies to all views, today, yesterday and the baseline. 7 Dec full day: created 181,141 -> 180,518, picked up 179,009 -> 178,436. `sql/live_meta.sql`, `sql/live_rows.sql`, `docs/LIVE.md`.

## Latest changes (Dec 6)
- Every download is an Excel file (.xlsx), not CSV: issue and ticket tables, failed attempts, the ASP gap table and Daily analysis. Built in the browser by `xlsxBytes` in `src/head.jsx` (no outside library): bold frozen header with a filter, numbers as numbers, IDs as text. Test: `node tests/xlsx_export.mjs` (reads the file back with openpyxl).
- Merchants that never had a parcel picked up (no first pickup date, no pickups this year or this month, no last activity) are "Not activated yet", not "Churned": own card, status filter and badge in the AM view, own card in the leadership Activity analysis, own bar in the portfolio chart. 85 merchants in the AM portfolios (data to 30 Nov), for example IJp9AZ0Pae1jEWTq4MdnQ (Farha Aly Saad).
- Pricing simulator, price plan change. Details and checks: `docs/DATA_SOURCES.md`, "Simulator fixes of 2026-12-06".
  - Allow to open = flagged orders with delivery attempts (or delivered) x the new plan's fee. Drop-off zone fee, COD fee and extra COD fee follow the new plan's rules, from order-level counts in `public.deliveries`.
  - GM2 before compensation in the P&L (above compensation) and in the summary. The GM2 benchmark uses it.
  - Monthly order target and incremental orders zone mix on the price plan change (the promo engine's inputs, reused).
  - GM2 bands recomputed from the September 2026 actual P&L with the accounts per band.
  - Cost follows the selected month (from October 2026: `data_dev.gm_merchant_monthly`).
- New SQL: `sql/pull_pricing_fee_counts.sql`, `sql/pull_pricing_plan_fees.sql`, `sql/pull_pricing_month_cost.sql`, `sql/gm2_bands_sep2026.sql`. New script: `scripts/patch_pricing_pack.py`.

## Latest changes (Dec 1)
- Sales views: new sales month rule. Sales month M = the calendar month of the data. A merchant belongs to M when its first pickup (new) or its return (reactivation) is from the 25th of M-1 to the 24th of M; its numbers count from the 25th of M-1 to the last day of M (November = new 25 Oct – 24 Nov, counted 25 Oct – 30 Nov). See docs/METRICS.md, "Periods".
- The current sales month follows the 25th rule: from the 25th it is the next month (data to 30 Nov: December, from 25 Nov). The Sales level's month filter lists sales months (December, November, October, September); every other level keeps calendar months (November, October, September, August).
- Month filter: every level shows the month name only ("November 2026"), no "· sales …" part.
- `scripts/render_sql.py --people-month`: the names of a past month when `--to` is the 1st of the next month.
- Targets: the sales views read the December targets from `public.commercial_monthly_targets` (sales month December). A sales rep with no row there shows "no target" (2 of 22: Ahmed Sayed Ahmed, Loay Khaled).
- Pickups so far = Total pickups (Activity analysis) in every leadership view. VP: every business (the VP pool now also holds five-segment merchants with no AM of the roster: group "No AM"). Head and team leader: the merchants of the AMs and sales reps of the team. AM and sales: their own merchants. Daily analysis has the "No AM" segment too.
- Cards: a card shows its label, its value and an info icon. The line that used to sit under the value (target, share, previous period, "provisional"...) is now inside the info icon, in bold, above the explanation (`cardTip` in `src/m1_prims.jsx`).
- Sales view: "Check a business" search box. Search every business of `public.businesses` by ID, name or website (3+ characters). No AM and no sales rep: ID, name and last pickup day. Otherwise: "Assigned" only. Data: `sql/pull_business_lookup.sql` -> `scripts/build_biz_lookup.py` -> `dist/biz_lookup.json` (about 15 MB, 8 MB gzip), fetched once on the first search from next to `payload.json` (or `PORTAL_CONFIG.bizLookupUrl`); the job uploads it gzip-compressed. Test: `node tests/biz_search.mjs`.
- Pricing simulator: the Profit and loss card has every line of the Merchant Pricing Simulator (Volume; revenue by order type, drop-off zone fees, bundles and each discount, each VAS line; the 10 cost lines with their source: File, Cost assumptions or Metabase; GM2, GM2 %), a Per order / Monthly total switch and a Change vs current column. Team leaders see the same card without cost and profit ("Revenue breakdown"). The summary adds total cost, GM2 per order and Change vs current; the step lines add orders and GM2 %; the customer colour table adds the delivered share; the promo target says where the extra orders come from; a note counts the orders of accounts missing from the cost file.

## Latest changes (Nov 29)
- Live, AM / team leader / head views: count by the business's owner today (read with the live numbers every minute), so new or reassigned merchants show at once and a head or team leader who owns merchants directly sees them. Each AM's total now equals the warehouse total of the businesses the AM owns. `docs/LIVE.md`.
- Pricing simulator: the rate card now comes from the table `mart.v_pricing_rate_card` (with `dim.pricing_transit_costs`), not the pricing Google Sheet. `build_pricing.py` refuses to run without it and the refresh job updates it on every run. See docs/DATA_SOURCES.md, "Rate card: the table replaced the pricing sheet".
- Live, VP view: adds up every business in the live file with no condition (any segment, with or without an AM, any account type), so it equals the warehouse total. Other views are unchanged. `docs/LIVE.md`.
- Pricing simulator brought in line with the Merchant Pricing Simulator: peer reference and selected peer KPIs, industry, size mix,
  Settings (keep RTO / promo discount, compensation basis), How it's calculated tab, Export PDF, editable Cost assumptions for the VP
  (kept in the VP's browser). Inputs are kept when switching tabs. Details: `docs/DATA_SOURCES.md`, "Simulator features ported on 2026-11-29".
  The pricing packs must be rebuilt (`npm run build:pricing`, with and without `--with-cost`) to carry the peers and industries.

## Latest changes (Nov 28)
- Month filter on every home view: current month + 3 months back (AM views: calendar months; Sales: sales months; VP / heads / team leaders: calendar month with its sales month). Past months use the owner at the end of that month, that month's targets ("no target" when none) and today's team structure. New: `scripts/build_history.py`, `sql/pull_roster_history.sql`, `tests/month_filter.mjs`; `jobs/refresh_payload.py` step 8 builds and uploads `payload-<key>.json`. Details: `docs/METRICS.md`, "Month filter".
- Sales views run on the sales month (25th of last month to the 24th; from the 25th on, the next month). Every sales card, table, chart and the portfolio / merchant views count from the 25th; no comparison with last month; merchants are New, Reactivations and Churned only; Daily and Weekly only. AM views keep the calendar month. Details: `docs/METRICS.md`, "Periods".
- `sql/pull_sales_cohorts.sql` pulls the sales month (N, C, R and their numbers from the start of the sales month); `jobs/refresh_payload.py` passes the sales-month windows and loads the sales month's targets when the table has them.

## Latest changes (Oct 27)
- Required daily average card removed everywhere; Achievement % column in the heads, team leaders, AMs and sales tables.
- Main view: New merchants (MTD) in Base, New base ASP in Activity.
- Top 10 / Bottom 10 dropdown: pickups MTD avg daily vs PMTD (GR %), ASP MTD vs PMTD (GR %), DSR, VAS.
- AM merchant table: MTD vs PMTD avg daily, Delta, GR %, MTD vs PMTD total volume, Run rate, Status.
- "Total eligible revenue" renamed "Total revenues". Sales view rebuilt on the AM layout.
