# Live section

The first block of every view (VP, heads, team leaders, AMs, sales), above the Pickups targets. It shows today's parcels from the warehouse table `fact.deliveries_live`.

## What it shows
| Item | Meaning |
|---|---|
| Created today | Parcels created today (`created_date` = today's business date). |
| Picked up today | Parcels picked up today (`pickup_date` = today's business date), whatever day they were created. |
| At same time yesterday | The same count for yesterday, up to the same minute (newest timestamp minus 1 day). The chip is today versus that. |
| vs baseline same minute | Average of the same weekday over the last 4 weeks, up to the same minute. Shown only when at least one past week is complete (see below). |
| Picked up of created today | Parcels created today that already have a pickup time, as a share of parcels created today; the rest is "remaining". |
| Yesterday button | The same card for the full day yesterday, compared with the day before. |
| Created / Picked up by merchant | List of merchants with Business ID, merchant, segment, account manager and counts. |

The **VP view adds up every business in the live file, with no other condition**: any segment, with or without an AM, any account type. So the VP's Created / Picked up equal the warehouse totals of the parcels that count (see "Rows counted" below). The other views add up only their own merchants, by the business's **owner today** (`public.businesses.account_manager_name`, read by the live job on every refresh, so a change shows within a minute):
- **AM**: the businesses the AM owns today, in any segment. A merchant assigned today, or with its first pickup today, counts at once; a merchant moved to another AM leaves at once.
- **Team leader**: the businesses owned by its AMs and by the team leader itself, plus the merchants of its sales reps (new, last month's new, reactivations), as in the targets views.
- **Head**: the businesses owned by its AMs, its team leaders and the head itself, plus the merchants of its sales reps.
- **Sales rep**: unchanged, the rep's merchants of the sales month (new, reactivations, churned from last sales month's new).
- Owner names are matched without case or extra spaces. Businesses with no owner, or owned by someone who is not in the org (on 28 Nov 2026: Sondos Saied, ahmed salama, Shereen wael, Mohamed Salem, rania Abdelnasser Ahmed), count only in the VP view.
- A file without the owner column (v1, for example an old snapshot) falls back to the portfolios of the daily payload.

Checked on 29 Nov 2026 with the real feed (6,878 businesses, picked up yesterday 259,852): each of the 48 AMs' "picked up yesterday" equals the warehouse total of the businesses that AM owns today (`tests/live_owner.mjs` with `LIVE_FILE`). Before this change, Mayar Adel was 194 short (a merchant with its first pickup on 28 Nov) and the Growth Fashion head view missed the 853 parcels of the merchants Rodina Salem owns herself.

## Rules in the SQL
- Rows counted, for every number of the Live section (all views, today, yesterday, baseline, the clock): (since 8 Dec 2026)
  - `is_deleted = false` (deleted parcels are left out);
  - `state_code <> 48` (Terminated parcels are left out);
  - the business is not excluded: `business_id not in (select distinct business_id from public.businesses where is_excluded is true)` (219 businesses on 8 Dec 2026).
  Both SQL files put these rows in one CTE, `lv`, and every count reads `lv`, not the table.
  Effect on 7 Dec 2026 (full day): created 181,141 -> 180,518 (35 Terminated, 594 from excluded businesses, 6 are both); picked up 179,009 -> 178,436 (1 Terminated, 573 excluded, 1 both).
- The business day starts at 04:00 Cairo time (checked in the data: `created_date` and `pickup_date` change at 04:00). "Today" is the newest `created_date`.
- Timestamps in the table are Cairo local time. The label "Live · Today 23:50" shows the newest row of the table, not the browser clock.
- A past day counts as a baseline day only when the table holds at least 10,000 parcels for it (`--min-day`). The table is young (full days start on 20 Nov 2026), so no baseline shows yet. It appears by itself once a same weekday of the last 4 weeks is complete. Created and picked up are checked separately.

## How the numbers reach the page
1. `jobs/refresh_live.py` runs `sql/live_meta.sql` and `sql/live_rows.sql` (one row per business: 13 columns plus the owner's name) and writes `live.json` v2 (about 0.4 MB): `cols` ends with `o`, the index of the row's owner in the `owners` list (-1 = no owner), so each name is stored once.
2. The page reads `/live.json` when it opens and every 60 seconds, and when the refresh button is pressed.
3. If the feed cannot be read, the page keeps the last numbers and says how old they are. If the data is older than 15 minutes, the green dot turns grey.

Run the job every minute next to the app:
```
REDSHIFT_HOST=... REDSHIFT_DB=... REDSHIFT_USER=... REDSHIFT_PASSWORD=... python jobs/refresh_live.py --out /usr/share/nginx/html/live.json --every 60
```
With S3, add `S3_BUCKET=... S3_LIVE_KEY=live.json` and serve the bucket at `/live.json`. `nginx.conf` already sends `Cache-Control: no-store` for it.

Settings in the page (`window.PORTAL_CONFIG`): `liveUrl` (default `/live.json`), `live` (a snapshot inside the page: used by the offline file and as the fallback).

## Check
`npm test` covers the SQL columns against the file columns, the file shape, the sums per view, the Yesterday button, the merchant lists, the baseline line and the three states (fresh feed, snapshot, nothing). `tests/live_owner.mjs` checks every team leader, every AM of a team leader and every head against its owner-based total, worked out from the file, plus four cases: a merchant moved between AMs, a merchant in no portfolio, a merchant owned by a head and one owned by a team leader. `LIVE_FILE=<live.json> node tests/live_owner.mjs` runs it on a real feed and prints each view's picked up yesterday.
`live.json` holds business IDs with counts: treat it as private, like `payload.json`.

## Not verified here
`jobs/refresh_live.py` was tested with a fake database connection, not against Redshift (the sandbox has no direct connection). The two SQL files were run through Metabase on 21 Nov 2026 and returned 6,055 businesses; `sql/live_rows.sql` with the owner column was run on 29 Nov 2026 (6,878 businesses, 54 owners, about 2 seconds).
