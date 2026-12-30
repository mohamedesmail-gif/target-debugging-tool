"""Checks after every build, before anything is published (2026-12-30, KPI fix section 7).

jobs/refresh_payload.py runs this after scripts/assemble.py and before the upload. If a check fails, the script prints why and exits with
code 1, so the job stops before the upload and the last good page stays live. Target warnings are printed but never block.

Checks:
  1. VP numbers = the warehouse (data/check_totals.json, read by the job from mart.v_merchant_daily_wide): pickups, active merchants,
     delivered parcels and revenue this month so far; pickups of the same days of last month; pickups and active merchants of last month.
     Revenue may differ by 0.01% (each merchant-day is rounded to whole pounds in the packs).
  2. The team totals add up: the five teams + the VP groups (Box, No segment, No AM, Other segments) = the VP total, each merchant once.
  3. Last month in this month's view = last month's closed figures (pickups and active merchants of the company).
  4. Each past month's VP pickups = the warehouse for that month.
Usage: python scripts/check_payload.py   (reads dist/payload.json, dist/payload-<key>.json, data/check_totals.json)
"""
import json, pathlib, sys
ROOT = pathlib.Path(__file__).resolve().parents[1]
DATA, DIST = ROOT / 'data', ROOT / 'dist'
problems, notes = [], []


def rows_of(D):
    out = [m for a in D['ams'].values() for m in a['merchants']]
    for g in (D.get('vpExtra') or {}).values(): out += g['merchants']
    return out + (D.get('salesExtra') or {}).get('merchants', [])


def same(name, got, want, tol=0):
    ok = want is not None and abs(got - want) <= tol
    (notes if ok else problems).append('%s %s: page %s, warehouse %s' % ('OK  ' if ok else 'FAIL', name, format(round(got), ','), format(round(want), ',') if want is not None else 'missing'))


def main():
    P = json.load(open(DIST / 'payload.json', encoding='utf-8')); D, O = P['data'], P['org']
    W = json.load(open(DATA / 'check_totals.json')) if (DATA / 'check_totals.json').exists() else {}
    R = rows_of(D); s = lambda k: sum(m.get(k) or 0 for m in R)
    # 1. VP = warehouse
    if 'cur' in W:
        same('VP pickups this month', s('mtd'), W['cur'][0]); same('VP active merchants this month', sum(1 for m in R if (m.get('mtd') or 0) > 0), W['cur'][1])
        same('VP delivered this month', s('aspDlv'), W['cur'][2]); same('VP revenue this month', s('aspRev'), W['cur'][3], tol=abs(W['cur'][3]) * 1e-4)
    if 'same' in W: same('VP pickups, same days of last month', s('ptd'), W['same'][0])
    if 'prev' in W:
        same('VP pickups, last month', s('prevPicked'), W['prev'][0]); same('VP active merchants, last month', sum(1 for m in R if (m.get('prevPicked') or 0) > 0), W['prev'][1])
    if not W: problems.append('FAIL data/check_totals.json is missing: the warehouse totals were not read')
    # 2. each merchant once, and teams + groups = VP (the page's rule, src/m8_lead.jsx)
    ids = [m['id'] for m in R]
    (notes if len(ids) == len(set(ids)) else problems).append('%s each merchant once: %s rows, %s merchants' % ('OK  ' if len(ids) == len(set(ids)) else 'FAIL', format(len(ids), ','), format(len(set(ids)), ',')))
    roster = {m['id']: name for name, a in D['ams'].items() for m in a['merchants']}
    team_of_am = {a['name']: a['headId'] for a in O['ams']}
    cal = (D.get('calSales') or {}).get('sales') or {}
    cal_sales = [dict(x, **{k: cal[x['name']].get(k) for k in ('newList', 'reactList', 'cohortList')}) if x['name'] in cal else x for x in O['sales']]
    owner = {}
    for lst in (cal_sales, O['sales']):
        for x in lst:
            for l in (x.get('newList') or []) + (x.get('reactList') or []) + (x.get('cohortList') or []):
                if l[0] not in roster: owner.setdefault(l[0], x['headId'])
    head_of_rep = {x['name']: x['headId'] for x in O['sales']}
    for m in (D.get('salesExtra') or {}).get('merchants', []):
        if m.get('salesRep') in head_of_rep: owner.setdefault(m['id'], head_of_rep[m['salesRep']])
    teams = {h['id']: 0 for h in O['heads']}; groups, other = 0, 0
    for m in R:
        if m['id'] in roster: teams[team_of_am.get(roster[m['id']])] = teams.get(team_of_am.get(roster[m['id']]), 0) + (m.get('mtd') or 0)
        elif m['id'] in owner: teams[owner[m['id']]] = teams.get(owner[m['id']], 0) + (m.get('mtd') or 0)
        elif m.get('salesRep'): other += m.get('mtd') or 0
        else: groups += m.get('mtd') or 0
    parts = sum(teams.values()) + groups + other
    (notes if parts == s('mtd') else problems).append('%s teams + groups = VP: %s + %s + %s = %s, VP %s' % ('OK  ' if parts == s('mtd') else 'FAIL', format(sum(teams.values()), ','), format(groups, ','), format(other, ','), format(parts, ','), format(s('mtd'), ',')))
    # 3. last month here = last month's closed figures
    C = (D.get('prevOrg') or {}).get('vp')
    if C:
        same('last month pickups = closed ' + D['prevOrg']['key'], s('prevPicked'), C['pickups'])
        same('last month active merchants = closed ' + D['prevOrg']['key'], sum(1 for m in R if (m.get('prevPicked') or 0) > 0), C['active'])
    else: notes.append('NOTE no closed figures of last month in the data (no history month built)')
    # 4. past months = warehouse
    for f in sorted(DIST.glob('payload-*.json')):
        key = f.stem.replace('payload-', '')
        if key.endswith('-sales') or key not in W: continue
        H = json.load(open(f, encoding='utf-8'))['data']; HR = rows_of(H)
        same('VP pickups, ' + key, sum(m.get('mtd') or 0 for m in HR), W[key][0]); same('VP active merchants, ' + key, sum(1 for m in HR if (m.get('mtd') or 0) > 0), W[key][1])
    # target warnings: printed, never blocking
    for x in O.get('targetIssues') or []: notes.append('WARN target left out: %(month)s %(role)s %(name)s %(type)s = %(value)s (must be %(rule)s)' % x)
    for c in O.get('targetChecks') or []: notes.append('WARN target totals: %(kind)s %(who)s target %(target)s vs sum %(sum)s' % c)
    for n in notes + problems: print(n)
    if problems:
        print('check_payload: %d check(s) failed: the payload is not published' % len(problems)); sys.exit(1)
    print('check_payload: all checks passed')


if __name__ == '__main__':
    main()
