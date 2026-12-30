"""Build the past-month payloads of the month filter (home views: the current month and the 3 months before).

Each past month is built like the current month, in its own data folder (data/history/<key>/, TT_DATA_DIR), with:
  - the roster of that month: AM portfolios from public.businesses_monthly_snapshot (owner at the end of that month), sql/pull_roster_history.sql
  - the sales cohorts of that month (sql/pull_sales_cohorts.sql with that month's dates and --owner-snapshot), plus the packs of the sales
    merchants that are in no AM portfolio (sql/pull_roster_by_ids.sql)
  - merchants active in the part of the previous 25th-to-25th window before the daily packs (sql/pull_prev_window_active.sql)
  - the targets of that month from public.commercial_monthly_targets ([] when the table has none: the views say "no target")
  - today's team structure (the current org file, data/org_final.json, used as data/history/<key>/org_seed.json)
Keys: "YYYY-MM" = calendar month M for the AM views and the sales month M (25th of M-1 to 24th of M) for the sales views, as of the last
day of M. "YYYY-MM-sales" = only the sales month M, as of its 24th: added when the current sales month is already the next month
(from the 25th on), so the sales views can still go back 3 sales months.

Usage: python scripts/build_history.py --manifest <file.json>
Manifest: {"cur": {"am": label, "sales": label}, "months": [{"key", "am", "sales", "asOf", "salesAsOf", "targetsMonth",
           "sources": [{"file", "daily0", "months", "onlySales"}], "salesRows": file, "pwa": file, "targets": file or null}]}
  sources: Metabase result files of roster rows (columns of sql/pull_roster_history.sql); daily0 = first day of the file's daily pack,
           months = months in its monthly pack (January = 1). onlySales: keep only merchants of that month's sales rows not already read.
Outputs: dist/payload-<key>.json ({key, data, org}) and data/history/index.json ([{key, am, sales}], "cur" first), read by scripts/assemble.py.
"""
import argparse, calendar, datetime, json, os, pathlib, shutil, subprocess, sys
ROOT = pathlib.Path(__file__).resolve().parents[1]
S = ROOT / 'scripts'
sys.path.insert(0, str(S))
from store_tools import save_store
from periods import working_days   # scripts/periods.py

D = datetime.date.fromisoformat

def rows_of(path):
    d = json.load(open(path, encoding='utf-8'))
    obj = json.loads(d[0]['text']) if isinstance(d, list) else d
    return obj['data']['rows']

def cut(row, src_d0, src_months, d0, d1, n_months):
    """The row with its packs cut to the month's window: monthly January .. month n_months, daily d0 .. d1 (both included)."""
    mp = row[6].split(';'); dp = row[7].split(';')
    assert len(mp) >= n_months, (row[0], len(mp), n_months)
    i0, i1 = (d0 - src_d0).days, (d1 - src_d0).days + 1
    assert i0 >= 0 and i1 <= len(dp), (row[0], 'daily pack', src_d0, len(dp), d0, d1)
    return [row[0], row[1], row[2], row[3], row[4], row[5], ';'.join(mp[:n_months]), ';'.join(dp[i0:i1])] + list(row[8:])

def build_month(m, org_seed):
    key = m['key']; asof = D(m['asOf']); cur0 = asof.replace(day=1); prev0 = (cur0 - datetime.timedelta(days=1)).replace(day=1)
    out = ROOT / 'data' / 'history' / key
    if out.exists(): shutil.rmtree(out)
    out.mkdir(parents=True)
    srows = [r[:9] for r in rows_of(m['salesRows'])]
    sales_ids = {r[2] for r in srows}
    rows, daily, seen = [], {}, set()
    for src in m['sources']:
        for r in rows_of(src['file']):
            bid = r[0]
            if bid in seen or (src.get('onlySales') and bid not in sales_ids): continue
            seen.add(bid)
            c = cut(r, D(src['daily0']), src['months'], prev0, asof, cur0.month)
            bid, name, am, seg, jd, la, mp, dp = c[:8]; rest = c[12:]
            scope = rest[0] if rest and rest[0] in ('am', 'vp', 'sales') else 'am'
            if src.get('onlySales'): scope = 'sales'
            rows.append([bid, name, am, seg, jd, la, mp, dp, scope]); daily[bid] = dp
    rows.sort(key=lambda r: r[0])
    json.dump(rows, open(out / 'roster_rows.json', 'w', encoding='utf-8'), ensure_ascii=False)
    json.dump(srows, open(out / 'sales_rows_fp.json', 'w'))
    json.dump([r[0] if isinstance(r, list) else r for r in json.load(open(m['pwa']))], open(out / 'prev_window_active.json', 'w'))
    # that month's people: the hierarchy from the targets table (KPI fix issue 10: people who left since keep their portfolio and targets);
    # without it the month falls back on today's org (org_seed.json)
    if m.get('hierarchy') and os.path.exists(m['hierarchy']): shutil.copy(m['hierarchy'], out / os.path.basename(m['hierarchy']))
    else: shutil.copy(org_seed, out / 'org_seed.json')
    tm = m['targetsMonth']
    trows = json.load(open(m['targets'], encoding='utf-8')) if m.get('targets') else []
    json.dump(trows, open(out / ('commercial_monthly_targets_db.json' if tm == '2026-10' else 'commercial_monthly_targets_db_%s.json' % tm), 'w'), ensure_ascii=False)
    # the past month's packs only (the profile screens stay on the current month): no metadata, portfolio packs or current-month detail
    save_store({'p': {r[0]: [r[6], r[7]] for r in rows}, 'x': {}, 'pf': {}, 'cm': None}, out / 'profile_store.b64')
    env = dict(os.environ, TT_DATA_DIR=str(out), TARGETS_MONTH=tm, SALES_TARGETS_MONTH=tm, SALES_ASOF=m['salesAsOf'])
    full_end = cur0.replace(day=calendar.monthrange(cur0.year, cur0.month)[1])
    run = lambda *a: subprocess.run([sys.executable, *map(str, a)], check=True, env=env, cwd=ROOT)
    run(S / 'build_tracker_data.py', '--as-of', asof, '--elapsed', working_days(cur0, asof), '--full', working_days(cur0, full_end), '--month', cur0.strftime('%B %Y'))
    run(S / 'build_derived_data.py')
    # same merge as scripts/assemble.py: per-merchant same-days pickups, ASP inputs and last month's DSR go into the data
    data = json.load(open(out / 'new_data_oct.json', encoding='utf-8'))
    ptd = json.load(open(out / 'ptd_sep1_4.json')); td = json.load(open(out / 'td_oct1_4.json')); asp = json.load(open(out / 'merchant_asp.json')); dsr = json.load(open(out / 'merchant_dsr.json'))
    for g in list(data['ams'].values()) + list((data.get('vpExtra') or {}).values()) + ([data['salesExtra']] if data.get('salesExtra') else []):
        for x in g['merchants']:
            x['ptd'] = ptd.get(x['id'], 0); x['td'] = td.get(x['id'], 0)
            x['dsrSep'], x['sepPicked'] = dsr.get(x['id'], [None, 0])
            x['aspRev'], x['aspVas'], x['aspDlv'], x['pRev'], x['pVas'], x['pDlv'] = asp.get(x['id'], [0, 0, 0, 0, 0, 0])
    org = json.load(open(out / 'org_final.json', encoding='utf-8'))
    p = ROOT / 'dist' / ('payload-%s.json' % key); p.parent.mkdir(parents=True, exist_ok=True)
    json.dump({'key': key, 'data': data, 'org': org}, open(p, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print('history', key, '| merchants', len(rows), '| sales rows', len(srows), '| targets rows', len(trows), '|', p.name, round(p.stat().st_size / 1e6, 1), 'MB')

if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('--manifest', required=True); ap.add_argument('--org-seed', default=str(ROOT / 'data' / 'org_final.json'))
    a = ap.parse_args()
    man = json.load(open(a.manifest))
    seed = ROOT / 'data' / 'history' / '_org_seed.json'; seed.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy(a.org_seed, seed)          # copied first: the builds below must not read an org file another build just wrote
    for m in man['months']: build_month(m, seed)
    # closed figures of the month before each past month (scripts/closed_month.py), stored in that month's payload: its "Closed <month>" line
    sys.path.insert(0, str(S)); from closed_month import closed_figures
    for m in man['months']:
        if m['key'].endswith('-sales'): continue
        y, mo = int(m['key'][:4]), int(m['key'][5:7]) - 1
        if mo == 0: y, mo = y - 1, 12
        prev = ROOT / 'data' / 'history' / ('%04d-%02d' % (y, mo)); f = ROOT / 'dist' / ('payload-%s.json' % m['key'])
        if not ((prev / 'org_final.json').exists() and f.exists()): continue
        P = json.load(open(f, encoding='utf-8')); P['data']['prevOrg'] = closed_figures(prev)
        json.dump(P, open(f, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
        print('history', m['key'], '| closed figures of', prev.name, 'added')
    idx = [dict(key='cur', am=man['cur']['am'], sales=man['cur']['sales'])] + [dict(key=m['key'], am=m.get('am'), sales=m.get('sales')) for m in man['months']]
    json.dump(idx, open(ROOT / 'data' / 'history' / 'index.json', 'w'), indent=1)
    print('index', [(e['key'], e['am'], e['sales']) for e in idx])
