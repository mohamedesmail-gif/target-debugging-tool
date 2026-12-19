# Metric dictionary and decisions

## Definitions
| Metric | Definition |
|---|---|
| Working days | Days excluding Fridays. October: 26. |
| Merchant pickups target (average daily) | (September e-commerce + fulfillment pickups x 1.60) / 26. Factor 1.49 until September, 1.60 from October. |
| Target (the 80% bar) | 80% of the AM's monthly pickups target. The achievement bar is pickups only. |
| ASP | Delivery revenue total / parcels delivered. Targets from the sheet, no growth factor. Shipping ASP = (revenue - VAS) / delivered, VAS ASP = VAS revenue / delivered. |
| Portfolio ASP | SUM(revenue) / SUM(delivered); never the average of merchant ASPs. |
| ASP Gap Contribution | Parcel Share x (Merchant ASP - Target ASP); adds up to Portfolio ASP - Target. |
| Revenue Gap to Target | (Target ASP - Merchant ASP) x merchant parcels. A benchmark, not a forecast. |
| Merchant Group | Parcel Share >= median of eligible merchants = High Volume; ASP >= target = High ASP. Eligible = at least one delivered parcel. |
| Retention (AM) | Merchants with September pickups that have a pickup this month / merchants with September pickups. Provisional until month end. |
| New acquisition | The merchant's first pickup is in the month (`public.businesses.firstpickuppickedupat` = mart `joining_date`), with a sales owner. Not the sign-up date. |
| Sales churn | Last month's first-pickup merchants (owner from the end-of-month snapshot) with no pickup yet this month / cohort size. |
| DSR / ASR | numerator / denominator from the mart; complete periods only; weighted by pickups when merchants are combined (DSR exact; ASR approximate before October). |
| Same-length comparison | Month-to-date vs the same days of the previous month; week-to-date vs the same days of the previous week. |
| Growth status | Grower >= +15%, Dropper <= -15% (first N days of the month vs the same N days of last month, pickups per working day); otherwise Stable. |
| Monthly target | Every achievement figure (VP to AM and sales, bars, cards, tables) is measured against the monthly target of the targets sheet. There is no separate "Target" and no percentage of it. |
| Run rate | Pickups so far + the current daily average x the remaining working days (the old "estimated month-end"). Required daily average = what is still missing / the remaining working days; target pace = monthly target / working days of the month. |
| VP ASP target | The sheet has none: the average of the AMs' ASP targets weighted by their pickups targets (78.95 for October; the five heads' targets give 78.93). |
| Standing status (leadership views) | Achieved: pickups so far reach the monthly target. On track: the run rate reaches it. At risk: the run rate is within 10% below it. Behind: further below. Sales reps are judged against their new-pickups target as given. |
| Base (leadership views) | Portfolio = merchants of the AMs in scope; active = a pickup this month so far; churned = active in September with no pickup yet; retention / churn rate over the September-active base. |
| Fresh sales contribution | Fresh pickups / (portfolio pickups + fresh pickups of merchants that are not in an AM portfolio). 3 of the 30 fresh merchants are also in an AM portfolio. |
| Merchant categories | New (first pickup this month), Churned (no pickup yet), Reactivation (none in September, active before and now), Existing. |

## Decisions log
- Sales "Churn%" (Growth/Key, 0.81-0.86) is read as retention: max churn = 1 - value. The unlabelled Startups 0.25 is max churn. To confirm.
- AM "Retention Target" is a minimum. No combined weighted score yet: caps and the churn scoring rule are not agreed.
- Hajar Bahaa Eldin is under Mohamed Samir (TL targets only add up that way).
- Seasonality: "Coming soon" (the derived heuristic was removed). Facebook ads: "Coming soon".
- DSR/ASR for partial periods are not shown (cohort immaturity).
- Daily views skip Fridays.
- Merchant profile entry points were removed from the tracker table; a merchant is reached through the portfolio overview filter.
- Current-month parcel, ticket and failed-attempt detail is embedded (about 0.8 MB compressed); history is not. Failed-attempt rows are limited to the latest 10 per merchant.

## Known sheet inconsistencies
Fashion head fresh-sales target 27,600 vs 23,000 for the five listed Fashion sales; Startups TL targets only add up with Hajar Bahaa Eldin under Mohamed Samir.

## Known data caveats
- Ownership drifts: the embedded roster is as of Oct 5 (4,641 merchants); the warehouse showed 4,885 by Oct 9.
- Revenue in the packs treats a missing value as 0, so missing and zero are indistinguishable.
- Fake attempts and RTO without attempt in the parcel tables are proxies (591 vs 407 and 2,026 vs 5,064 for Trend Hub in September). Lost and compensation match the mart exactly; damaged is within a couple of parcels.
- About half of the tickets can be linked to a merchant.
- The mart's Oct 5 partial data is in the monthly Oct row; the daily packs end on Oct 4.

## Periods: sales month vs calendar month (rule from 1 Dec 2026)
- **Sales views** (the sales rep screen, its portfolio overview and merchant view, and the sales panels inside the team leader and head views) run on the **sales month M**:
  - a merchant belongs to M when its **first pickup** (new) or its **return** (reactivation) falls from the **25th of M-1 to the 24th of M**;
  - its pickups, delivered parcels, revenue and ASP count from the **25th of M-1 to the last day of M**.
  - Example, November 2026: new / back 25 Oct – 24 Nov, counted 25 Oct – 30 Nov (32 working days). A merchant whose first pickup is on 27 Nov belongs to December (counted 25 Nov – 31 Dec).
  - The **current** sales month is the one whose 25th-to-24th window holds the as-of day, so **from the 25th on it is the next month** (data to 30 Nov: December, 5 of 32 working days). The month before stays in the Sales month filter and keeps counting to its last day.
  - Code: `sales_window()` / `sales_month_end()` / `sales_month_info()` in `scripts/build_tracker_data.py`; the app reads `DATA.sales` (`start` .. `end` = counted days, `newFrom` .. `newTo` = first pickup / return days).
  - Before 1 Dec 2026 the sales month counted only to the 24th.
- Reactivation = first pickup before the previous sales month, no pickup in the previous sales month (25th of M-2 to the 24th of M-1), back (pickups) from the 25th of M-1 to the 24th of M. Churn base = last sales month's new merchants (first pickup 25th of M-2 to 24th of M-1); churned = no pickup yet in this sales month (25th of M-1 to the as-of day). Daily average and run rate use the working days from the 25th of M-1 to the last day of M (Fridays excluded).
- Sales views show only New, Reactivations and Churned merchants (last sales month's new merchants that are still active are not listed), no comparison with last month, and Daily / Weekly views only (weeks are 7-day blocks from the 25th). The Daily analysis button is not shown on the sales view. The Customers and Opportunities tabs are hidden in sales mode (their data is by calendar month).
- Sales targets come from the targets table of the sales month (`SALES_TARGETS_MONTH`); while that month has no rows, the targets of the AM month are used and the sales views say so.
- **AM views** (and the AM-based cards in the VP, head and team leader views: pickups so far, ASP, retention) keep the **calendar month** (1st to month end). New and reactivated merchants there keep the 25th window of the calendar month and count from the 25th of last month, as before. "Fresh sales pickups" in the VP, head and team leader views follows the sales month.

## Month filter (home views, from 28 Nov 2026)
- Every home view (VP, Heads, Team leaders, Sales, AMs) has a **Month** filter: the current month and the 3 months before. Target cards, Activity analysis, Top 10 / Bottom 10, team tables and merchant detail tables all switch to the chosen month. Live, Daily analysis, the portfolio overview and the merchant profile stay on the current month (in a past month the portfolio and profile screens say "Current month only").
- Every level lists the **month name only** (for example "November 2026").
  - **AMs, VP, Heads, Team leaders:** calendar months (1st to last day).
  - **Sales level:** sales months, on the 25th rule above. A past key holds both months of the same name, e.g. October = AM 1–31 Oct + sales new 25 Sep – 24 Oct, counted 25 Sep – 31 Oct.
- A past month is **closed**: numbers for the whole month; merchants in the portfolio of the AM who owned them **at the end of that month** (`public.businesses_monthly_snapshot`, `snapshot_month` = that month); sales cohorts with the sales owner of the snapshot of the month the sales month ended in (live owner when the snapshot has none); targets from `public.commercial_monthly_targets` of that month (no rows = "no target"); **today's team structure** (who reports to whom).
- From the 25th on, the current sales month is the next month, so the Sales level also gets the AM month itself as a sales month (key `YYYY-MM-sales`, counted to the as-of day, at most its last day). Example on 1 Dec 2026 (data to 30 Nov): AMs, VP, Heads and Team leaders list November (current), October, September, August; Sales lists December (current), November, October, September.
- Build: `jobs/refresh_payload.py` step 8 pulls each past month (`sql/pull_roster_history.sql`, `sql/pull_sales_cohorts.sql` with that month's dates, `sql/pull_roster_by_ids.sql`, `sql/pull_prev_window_active.sql`, the targets table) and `scripts/build_history.py` builds `dist/payload-<key>.json` with the same scripts as the current month (`build_tracker_data.py`, `build_derived_data.py`, run with `TT_DATA_DIR=data/history/<key>`). `data/history/index.json` lists the months; `scripts/assemble.py` puts it in `payload.json` as `history`. The app fetches `payload-<key>.json` (next to `payload.json`) the first time a past month is chosen. Set `HISTORY=0` to skip step 8.
- Month names in labels are worked out at run time from the payload (`CUR_MONTH_NAME`, `PREV_MONTH_NAME`, `CUR_MTD` in `src/tracker.jsx`), so one build of the code serves every month.

## Pickups so far vs Total pickups (leadership views, rule from 1 Dec 2026)
- "Pickups so far" (Pickups section) and "Total pickups" (Activity analysis) are the same number, in every view.
- VP: every business. The VP pool = the AM portfolios + every other business that picked up this month: Box, No segment, Other segments and "No AM" (merchants in the five segments whose AM is empty or not an AM of the roster). New and reactivated merchants count from the 25th of last month, so the VP total can be a little above the company's calendar-month total (30 Nov: 4,977,781 vs 4,969,251).
- Head and team leader: the merchants of the AMs of the team plus the new, reactivated and last-month-new merchants of the team's sales reps.
- AM and sales rep: their own merchants.
- Past months: the history roster holds only the AM pool, so a past month's VP total does not yet include the merchants outside it.

## Cards and info icons (from 1 Dec 2026)
A card shows its label, its value (and a progress bar where there is one). Every other text that belonged to the card (target, share of merchants, previous period, "provisional", "no target") is in the card's info icon, in bold, above the explanation.

## Check a business (sales view)
- Source: `public.businesses` (id, name, website) and `mart.v_merchant_daily_wide` (last pickup = the last day with ecomm + fulfillment + box pickups > 0).
- Assigned = `account_manager_name` or `sales_manager_name` is set (not empty, not 'None'). The search shows only "Assigned" for these; the file holds no last pickup day for them.
- Search: business ID, any part of the name or of the website (lower case; https://, www. and a last / are ignored), 3 characters or more; an exact ID comes first; at most 20 rows.
- 30 Nov 2026: 284,016 businesses, 6,242 assigned.

## ASP (all views)

ASP = (shipping revenue + VAS revenue) ÷ delivered parcels. No view shows a shipping-only or VAS-only ASP any more. Portfolio ASP = sum of revenue ÷ sum of delivered parcels, never an average of merchant ASPs.


## Merchant groups (AM, team leader, head and VP views)

Growers / Droppers / Stable (GR % vs the same days of last month, ±15%), Churned (picked up before, no pickup this month yet), Not activated yet (from 6 Dec 2026: never had a parcel picked up, meaning no first pickup date, no pickups this year or this month and no last activity; these were counted as churned before), New (first pickup from the 25th of last month to the 25th of this month; its pickups, delivered parcels, revenue, ASP and average per working day count from the 25th of last month, not from the 1st, and are part of every total) and Reactivations (on 25th-to-25th months: no pickup from the 25th of two months ago to the 24th of last month, pickups since the 25th of last month, active before that; counted from the 25th of last month like new merchants). Each merchant is in exactly one group; the groups add up to the portfolio.


## VP home (2026-12-13)

The page shows the VP's whole scope (every business) or one of the five teams (the team filter).
- **Where we stand:**
  - Pickups, ASP and retention against target, from the same scorecards as before (`orgScore`).
  - Previous month, pickups: the same merchants' pickups in the same days of last month (`ptd`) and in the full month (`prevPicked`).
  - Previous month, ASP and retention: last month's scorecard (`data/history/<YYYY-MM>/expected_org.json`, per head, mapped to the team), added to
    the data as `DATA.prevOrg` by `scripts/assemble.py`.
- **Merchant activity:** each merchant is in at most one group.
  - Fresh churn: no pickup this month, picked up last month. Pickups = −(same days of last month).
  - Churned: no pickup this month or last month, picked up before. Pickups = −(its last active month × working days gone ÷ working days in the month).
  - Stopper: an existing merchant with pickups this month and a pickup in the last 30 days, but none in the last 3 working days (Fridays are
    not working days). Pickups = this month − same days of last month.
  - Grower or dropper: the existing rule (average per working day ±15% against the same days of last month). Pickups = this month − same days of last month.
  - Stable, new, reactivated and not-activated merchants are in no group.
  - Net change = the sum of the five groups.
- **Sales & AMs:**
  - Pace = pickups ÷ (target × share of the month's working days gone). Sales reps use new pickups and the sales month.
  - Top 10 ranks by pace. The team table counts On track (includes Achieved), At risk and Behind with the scorecard status rule. Open a team to see each person.
- **New base:** the sales reps' new merchants and reactivations of the sales month.
  - Share of pickups = their pickups ÷ every pickup of the view.
  - ASP contribution = the ASP of every merchant of the view minus their ASP without the new base, in EGP and as a share of that ASP.
- **Not shown:** a comparison with yesterday. The data holds no copy of yesterday's groups.


## AMs and Sales home (2026-12-19)
Code: `src/m16_person.jsx`. Tests: `tests/smoke.mjs` (search "2026-12-19").

**Period.** AM view: the calendar month to date, against the same day numbers of last month. Sales view: the sales month to date (from the 25th), against the same day numbers of the previous sales month. A day that does not exist in the shorter month has no match.

**Daily data.** The merchant profile store (`profile_store`, built from `sql/pull_daily_packs.sql`, `mart.v_merchant_daily_wide`): one row per merchant per day from the 1st of last month to the as-of day. Fridays are included.

**Measures** (summed over days and merchants):
- Pickups = parcels picked. Revenue = delivery revenue total (shipping + VAS), EGP. ASP = revenue ÷ delivered parcels.
- DSR = sum of DSR numerators ÷ sum of DSR denominators. ASR the same with the ASR numerator and denominator.
- Lost, Damaged = parcels. Compensations = EGP.
- Reports count calendar days, so a new merchant's pickups from the 25th of last month to the month end are in "Where we stand" but not in the reports. This is why the two pickups totals can differ a little.

**Where we stand.**
- Run rate = pickups so far + (pickups so far ÷ working days gone) × working days left.
- AM: last month same days = sum of `ptd`; last month full = sum of `prevPicked`; last month ASP = sum `pRev` ÷ sum `pDlv` (same days); last month retention = merchants with pickups two months ago and last month ÷ merchants with pickups two months ago (monthly packs, same portfolio).
- Sales: new pickups, run rate, ASP of fresh sales and churn against the sales-month targets. No previous-month numbers.

**Merchant activity groups**, per period (day, week or to date), comparing pickups with the same days one month back:
- Growers: at least 15% more. Droppers: at least 15% fewer, still picking up. Stable: in between.
- New or back: pickups now, none in the same days one month back.
- Fresh churned: no pickup in the period, pickups in the previous month (or previous sales month).
- Churned: no pickup in the period or in the previous month, pickups earlier this year.

**Consignee score** (`data/consignee_scores.json`, `sql/pull_consignee_scores.sql`): parcels by the month of their first confirmed delivery attempt and by the colour of the consignee's phone. Red: success rate below 40% (0% included). Yellow: 40% to below 70%. Green: 70% or more. No history: no score. Consignees = distinct phones per merchant; a phone shared by two merchants counts once for each. Phone search is not in this build: it needs a lookup service.

**Comparison.** Day vs day; a day vs the same day one week earlier; week vs week (7-day blocks from the start of each period); month to date vs last month (same days or full month).

**My reports** are kept in the browser (`localStorage`, key `cp_my_reports_v1:<person>`). They do not follow a person to another device until a server keeps them.

**VP changes of the same day.** Run rate card (vs last month full month and target), run rate column in the team table, Box and No segment filters (rows of `DATA.vpExtra`; no targets, no people, no new base), tables that fit the page on a computer and scroll sideways on a phone, with a solid fixed first column (the row-card layout was removed the same day).


## Calendar months outside the sales views (2026-12-19)
- AM, team leader, head and VP views: **New** = first pickup this calendar month. **Reactivation** = not new, no pickup last calendar month, pickups this month, and active before (first pickup before last month, or pickups in an earlier month). Every merchant's numbers count from the 1st.
- Sales views keep the sales month: new and reactivated from the 25th of last month to the 24th, counted to the month end. The "New base" section of the VP, Heads and Team leaders pages uses the sales month too.
- Code: `scripts/build_tracker_data.py` (flags and `mtd`), `scripts/build_derived_data.py` (ASP and retention inputs). Tests: `tests/smoke.mjs`, "calendar months".

## Heads and team leaders home (2026-12-19)
- Same page as the VP home (`VpBody` in `src/m15_vp.jsx`), with a filter: a head's team leaders (and "Directly under the head" for people with no team leader: actuals only, no target row), or a team leader's AMs and sales reps (a sales rep's pickups are new pickups of the sales month).
- **Total portfolio** = every merchant of the view (the same merchants as Pickups). **Active merchants** = those with a pickup this month. Last month active = merchants of the same portfolio with a pickup last month.
- **Merchants to watch**: the 10 merchants with the most pickups gained and the 10 with the most lost (this month minus the same days of last month). The VP page has no merchant lists.

- **Team leader Reports** (section 6): the three AMs and Sales reports and "Build your own report", on the merchants of the filter (whole team, one AM or one sales rep), calendar month to date against the same day numbers of last month. Saved reports: browser storage, key `cp_my_reports_v1:tl:<team leader id>`.
