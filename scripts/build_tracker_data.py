"""Build data/new_data_oct.json (the tracker data: AMs, targets, merchants with monthly volumes and month-to-date) from the roster rows.
The file name is historical: it holds the month given by --as-of (any month).

Inputs : data/roster_rows.json  rows [business_id, name, account_manager, segment, joining_date, last_activity, monthly_pack, daily_pack]
         data/October_Targets_2026.xlsx (through build_org: AM pickups targets and teams)
Usage  : python scripts/build_tracker_data.py --as-of 2026-10-15 --elapsed 13 --full 26 [--month "October 2026"]
Fields per merchant: monthly{jan..last month} = ecomm + fulfillment pickups, mtd = parcels picked this month, mtdAvgDaily = mtd / working days elapsed,
prevFull = previous month ecomm + fulfillment, prevPicked / prev2Picked = parcels picked last month / the month before,
reactivated (calendar months, from 2026-12-19) = not new, no pickup last month, pickups this month, and active before that
(first pickup before last month, or pickups in an earlier month). Before 2026-12-19 these views used 25th-to-25th months; that rule
is now for the sales views only (their own pulls). scope 'sales' rows (sales reps' merchants in no AM portfolio) go to salesExtra,
an empty segment takes the AM's team segment, newThisMonth / newPrevMonth from the joining date (= first pickup date), daysSinceJoin at the as-of date.
A NEW merchant = first pickup this calendar month. Every merchant is measured from the 1st: mtd = pickups this month so far,
mtdAvgDaily = mtd / working days elapsed (2026-12-19).
VP-only merchants (roster scope 'vp': Box, no segment, other segments, active this month) go to vpExtra {group: merchants}, not to an AM.
"""
import argparse, datetime, json, os, pathlib, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from build_org import ams as ORG_AMS, sales as ORG_SALES, SALES_TARGETS_MONTH
DATA = pathlib.Path(__import__('os').environ['TT_DATA_DIR']) if __import__('os').environ.get('TT_DATA_DIR') else pathlib.Path(__file__).resolve().parents[1] / 'data'   # TT_DATA_DIR: another data folder (past months: data/history/<YYYY-MM>)
SEG_OF_TEAM = {'Growth - General Trade': 'Growth-General-Trade', 'Startups': 'Startups', 'Growth - Cosmatics': 'Growth-Cosmetics', 'Growth - Fashion': 'Growth-Fashion', 'Key': 'Key-Account'}
def new_window(asof_d):
    """New-merchant window of the reporting month M: from the 25th of M-1 up to (not including) the 25th of M.
    Example: November -> 25 Oct to 24 Nov. Returns (previous window start, this window start, this window end)."""
    def d25(y, m):
        while m < 1: y, m = y - 1, m + 12
        return datetime.date(y, m, 25)
    y, m = asof_d.year, asof_d.month
    return d25(y, m - 2), d25(y, m - 1), d25(y, m)

def sales_window(asof_d):
    """Sales month M (sales views, rule from 1 Dec 2026). A merchant belongs to M when its first pickup (new) or its return (reactivation)
    falls from the 25th of M-1 up to (not including) the 25th of M; its numbers count from the 25th of M-1 to the LAST DAY of M
    (sales_month_end). The CURRENT sales month is the one whose 25th-to-24th window holds the as-of day, so from the 25th on it is the next
    calendar month (30 Nov -> December: new from 25 Nov to 24 Dec, counted 25 Nov to 31 Dec). The month before (November: new 25 Oct - 24 Nov,
    counted to 30 Nov) is then shown as a past sales month. Returns (previous cohort start, this cohort start, this cohort end exclusive)."""
    nxt = asof_d.replace(day=28) + datetime.timedelta(days=4)      # a day in the next calendar month
    return new_window(nxt.replace(day=1)) if asof_d.day >= 25 else new_window(asof_d)

def sales_month_end(cohort_end):
    """Last day a sales month counts pickups: the last day of the calendar month its cohort ends in (cohort_end = the 25th, exclusive)."""
    d = cohort_end - datetime.timedelta(days=1)
    return (d.replace(day=28) + datetime.timedelta(days=4)).replace(day=1) - datetime.timedelta(days=1)

def working_days(d0, d1):
    """Working days from d0 to d1, both included (Fridays excluded)."""
    return sum(1 for i in range((d1 - d0).days + 1) if (d0 + datetime.timedelta(days=i)).weekday() != 4)

def sales_month_info(asof_d, sales_asof=None):
    """Dates and working days of the sales month that holds the as-of day (used by every sales view).
    sales_asof: a past sales month (SALES_ASOF): the last day with its numbers; the sales month is the calendar month of that day (its last
    day when complete, or the as-of day when the month is still counting, e.g. November seen on 27 Nov).
    start .. end = the days the numbers count (25th of M-1 to the last day of M); newFrom .. newTo = the days a first pickup or a return must
    fall in (25th of M-1 to the 24th of M); prevStart .. prevEnd = last sales month's new-merchant days (the churn base, the reactivation gap)."""
    spw0, sw0, sw1 = new_window(sales_asof) if sales_asof else sales_window(asof_d)
    end = sales_month_end(sw1)
    if sales_asof: asof_d = min(sales_asof, end)
    day = datetime.timedelta(days=1)
    return dict(label=end.strftime('%B %Y'), start=str(sw0), end=str(end), newFrom=str(sw0), newTo=str(sw1 - day),
                prevStart=str(spw0), prevEnd=str(sw0 - day), prevLabel=(sw0 - day).strftime('%B %Y'),
                wdElapsed=working_days(sw0, asof_d), wdFull=working_days(sw0, end))

_pwa = DATA / 'prev_window_active.json'                              # sql/pull_prev_window_active.sql
PREV_WIN_ACTIVE = set(json.load(open(_pwa))) if _pwa.exists() else set()
_srf = DATA / 'sales_rows_fp.json'                                   # owner of each sales merchant (new, last month's new, reactivation)
SALES_OF = {r[2]: r[1] for r in json.load(open(_srf))} if _srf.exists() else {}
SALES_TEAM = {x['name']: x['team'] for x in ORG_SALES}
MONTH_KEYS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
FIVE_SEGS = ('Key-Account', 'Growth-Fashion', 'Growth-Cosmetics', 'Growth-General-Trade', 'Startups')
# VP-only groups: Box, no segment, the five segments with no AM of the targets table ("No AM"), any other segment
VP_GROUP = lambda seg: 'Box' if seg == 'Box' else 'No segment' if seg in (None, '', 'Non') else 'No AM' if seg in FIVE_SEGS else 'Other segments'

def build(asof, elapsed, full, month, rows):
    asof_d = datetime.date.fromisoformat(asof); cur0 = asof_d.replace(day=1)
    pw0, nw0, nw1 = new_window(asof_d)       # a merchant is NEW when its first pickup is in [nw0, nw1); last month's new = [pw0, nw0)
    prev0 = (cur0 - datetime.timedelta(days=1)).replace(day=1)
    by_am, extra, sales_extra = {}, {}, []
    months = MONTH_KEYS[:cur0.month - 1]                                # complete months of the year: January .. last month (the pack's last row is this month)
    nwi, prev_len = (nw0 - prev0).days, (cur0 - prev0).days               # daily pack starts on the 1st of last month: index of the 25th, days of last month
    wd_pre = sum(1 for i in range(nwi, prev_len) if (prev0 + datetime.timedelta(days=i)).weekday() != 4)   # working days (no Fridays) from the 25th to the end of last month
    for r in rows:
        bid, name, am, seg, jd, la, mp, dp = r[:8]; scope = r[8] if len(r) > 8 else 'am'
        packs = [list(map(int, s.split(','))) for s in mp.split(';')]
        assert len(packs) == cur0.month, (bid, len(packs))             # one row per month, January .. this month
        monthly = {k: packs[i][0] + packs[i][1] for i, k in enumerate(months)}
        mtd = packs[-1][3]; jdd = datetime.date.fromisoformat(jd) if jd else None
        prevP = packs[-2][3] if len(packs) > 1 else 0; prev2P = packs[-3][3] if len(packs) > 2 else 0
        # 2026-12-19: the 25th-to-24th window is for the sales views only (their numbers come from the sales pulls, not from here).
        # AM, team leader, head and VP views count the calendar month: NEW = first pickup this month (1st to the as-of day),
        # REACTIVATION = no pickup last calendar month, pickups this month, active before. Their numbers count from the 1st.
        is_new = bool(jdd and cur0 <= jdd <= asof_d)
        # 25th-to-25th months: "this month" = the 25th of last month .. today, "last month" = the 25th of two months ago .. the 24th of last month
        dpk = [int(d.split(',')[3]) for d in dp.split(';')]               # daily pickups from the 1st of last month
        win_now = sum(dpk[nwi:])                                         # pickups since the 25th of last month
        prev_win_in_pack = sum(dpk[:nwi])                                # pickups from the 1st to the 24th of last month (rest of the previous window: prev_window_active.json)
        # REACTIVATION: not new, active before the previous window (first pickup before it, or pickups in January .. two months ago - the
        # previous-window days are excluded by the two checks below), no pickups in the previous window, pickups since the 25th of last month
        is_react = bool(not is_new and mtd > 0 and prevP == 0 and ((jdd and jdd < prev0) or any(p[3] > 0 for p in packs[:-2])))
        # a NEW or REACTIVATED merchant is measured from the start of its window (the 25th of last month), not from the 1st: add its pickups of the 25th .. end of last month
        pre, wd = 0, elapsed                                             # calendar month: no days of last month are added (2026-12-19)
        m = dict(id=bid, name=name, seg=seg, jd=jd, newThisMonth=is_new, newPrevMonth=bool(jdd and prev0 <= jdd < cur0),
                 daysSinceJoin=(asof_d - jdd).days if jdd else None, monthly=monthly, mtd=mtd + pre, mtdAvgDaily=round((mtd + pre) / wd, 1),
                 prevFull=monthly[months[-1]] if months else 0, prevPicked=prevP, prev2Picked=prev2P,
                 reactivated=is_react, lastActivity=la,
                 smPicked=win_now)   # pickups in this calendar month's sales month so far (the 25th of last month .. today): New base share (KPI fix issue 18)
        if mtd == 0 and prevP == 0:                                      # churned: pickups of the last month with any (parcels_picked, as every pickup KPI)
            lp = next((p[3] for p in reversed(packs[:-1]) if p[3] > 0), 0)
            if lp: m['lastPk'] = lp
        if is_new or is_react: m.update(mtdMonth=mtd, preNew=0, wdMeasured=wd)     # kept for the screens that show them: this month only, nothing before the 1st
        if scope == 'vp' and bid in SALES_OF: scope = 'sales'           # a sales rep's merchant outside the AM portfolios stays with its sales rep
        if scope == 'vp':
            m['seg'] = VP_GROUP(seg); m['am'] = am or ''
            extra.setdefault(m['seg'], []).append(m)
        elif scope == 'sales':                                           # a sales rep's merchant that is in no AM portfolio (team leader / head / VP views)
            sm = SALES_OF.get(bid); m['am'] = am or ''; m['salesRep'] = sm
            if not m['seg'] or m['seg'] == 'Non': m['seg'] = SEG_OF_TEAM.get(SALES_TEAM.get(sm), 'No segment')
            sales_extra.append(m)
        else:
            by_am.setdefault(am, []).append(m)
    n = min(asof_d.day, prev_len)                                      # days of the month so far = days compared in the previous month (at most all of last month)
    wd_ptd = n - sum(1 for i in range(n) if (prev0 + datetime.timedelta(days=i)).weekday() == 4)   # working days (no Fridays) of the same days last month
    ams = {}
    for a in ORG_AMS:
        ms = by_am.get(a['name'], [])
        for m in ms:
            if not m['seg']: m['seg'] = SEG_OF_TEAM[a['team']]      # the pull has no segment for a few merchants: use the segment of the AM's team
        ams[a['name']] = dict(target=a['t']['pickups'], team=a['team'], base=len(ms), merchants=ms)
    return dict(newFrom=str(cur0), newTo=str(asof_d),   # 2026-12-19: calendar month (the sales month has its own window in 'sales')
                 sales=dict(sales_month_info(asof_d, datetime.date.fromisoformat(os.environ['SALES_ASOF']) if os.environ.get('SALES_ASOF') else None), targetsMonth=SALES_TARGETS_MONTH if any((x['t'] or {}).get('newPickups') is not None for x in ORG_SALES) else None), month=month, monthKeys=months, wdFull=full, wdElapsed=elapsed, asOf=asof, ptdDays=n, wdPtd=wd_ptd, ams=ams,
                vpExtra={g: dict(merchants=ms) for g, ms in sorted(extra.items())}, salesExtra=dict(merchants=sales_extra))

if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--as-of', required=True); ap.add_argument('--elapsed', type=int, required=True); ap.add_argument('--full', type=int, required=True)
    ap.add_argument('--month', default=None); ap.add_argument('--out', default=str(DATA / 'new_data_oct.json'))
    a = ap.parse_args()
    rows = json.load(open(DATA / 'roster_rows.json'))
    d = build(a.as_of, a.elapsed, a.full, a.month or datetime.date.fromisoformat(a.as_of).strftime('%B %Y'), rows)
    json.dump(d, open(a.out, 'w', encoding='utf-8'), ensure_ascii=False)
    print('wrote', a.out, '| AMs', len(d['ams']), '| merchants', sum(x['base'] for x in d['ams'].values()), '| VP extra', {g: len(v['merchants']) for g, v in d['vpExtra'].items()})
