"""Parse the monthly targets workbook into the org tree (heads, team leaders, AMs, sales) with targets and weights.

Input : data/October_Targets_2026.xlsx  (sheets: Managers, Team Leaders, AMs, Sales)
Output: data/org_base.json  (when run directly)
Decisions baked in (see docs/METRICS.md): Hajar Bahaa Eldin sits under Mohamed Samir; sales "Churn%" for Growth/Key is read as
retention (max churn = 1 - value); the Startups sales unlabelled column (0.25) is the churn target.
"""
import openpyxl, json, collections, pathlib
ROOT = pathlib.Path(__file__).resolve().parents[1]
DATA = pathlib.Path(__import__('os').environ['TT_DATA_DIR']) if __import__('os').environ.get('TT_DATA_DIR') else ROOT / 'data'   # TT_DATA_DIR: another data folder (past months: data/history/<YYYY-MM>)
num = lambda v: v if isinstance(v, (int, float)) else None
_WB = DATA / 'October_Targets_2026.xlsx'
_SEED = DATA / 'org_seed.json'   # local fallback only: an org file of an earlier build (heads, tls, ams, sales) when the workbook is not unpacked

def _parse_workbook():
    wb = openpyxl.load_workbook(DATA / 'October_Targets_2026.xlsx', data_only=True)
    WS = {s.title.strip(): s for s in wb.worksheets}

    heads = []
    W_HEAD = {'default': (0.5, 0.25, 0.25), 'Startups': (0.65, 0.15, 0.2)}
    for r in WS['Managers'].iter_rows(min_row=3, values_only=True):
        team, hr, name, email, pk, asp, fresh = r[:7]
        if team and name and isinstance(pk, (int, float)):
            heads.append(dict(id='h%d' % (len(heads) + 1), name=name.strip(), team=team.strip(), hr=hr, email=email, t=dict(pickups=pk, asp=asp, fresh=num(fresh)), w=W_HEAD.get(team.strip(), W_HEAD['default'])))
    HEAD_SHORT = {'khaled el menshawy': 'Khaled Mohamed El-Sadek Menshawy', 'kahled el menshawy': 'Khaled Mohamed El-Sadek Menshawy', 'rodina salem': 'Rodina Magdy Hassan Salem Badawy', 'mostafa sedeik': 'Mostafa Mohamed Aboelabass Sedek', 'abed ali': 'Abed Abdelrahim Abed Ali', 'soha shaaban': 'Soha Shabaan Zakarya'}
    head_by_name = {h['name']: h for h in heads}
    hid = lambda short: head_by_name[HEAD_SHORT[short.strip().lower()]]['id']

    tls = []
    rows = list(WS['Team Leaders'].iter_rows(values_only=True))
    spec = {3: ((0.5, .25, .25), 'fresh'), 4: ((0.5, .25, .25), 'fresh'), 5: ((0.5, .25, .25), 'fresh'), 6: ((0.5, .25, .25), 'fresh'), 7: ((0.5, .25, .25), 'fresh'),
            9: ((0.5, .25, .25), 'retention'), 12: ((0.7, .3, 0), None), 13: ((0.7, .3, 0), None), 15: ((0, .2, .8), 'fresh')}
    cur_team = None
    for i, r in enumerate(rows, 1):
        if i in spec:
            team, mgr, hr, name, email, pk, asp, third = r[:8]
            if team: cur_team = team
            w, tt = spec[i]
            tls.append(dict(id='t%d' % (len(tls) + 1), name=name.strip(), team=cur_team, headId=head_by_name[mgr.strip()]['id'], hr=hr, email=email, t=dict(pickups=num(pk), asp=num(asp), **({tt: num(third)} if tt else {})), w=w))
    TL_SHORT = {'ahmed abdelrahman': 'Ahmed Abdelrahman', 'mona mohsen': 'Mona Mohsen Abdel wahed Kassem', 'ahmed hamdy': 'Ahmed Hamdi Abdulla Abdulaal Ahmed', 'moataz elshazly': 'Moataz Mohi El-Din Ahmed Mahmoud', 'ahmed saleh': 'Ahmed Saleh Mohamed Mohamed', 'mostafa elsaeied': 'Mostafa Elsaeied El sayed Mohamed', 'moataz mohamed': 'Moataz Muhammed Muhammed Zenhom Eid', 'mohamed samir': 'Mohamed Samir Mohamed Ahmed Hussien', 'dina khaled': 'Dina Khaled Sayed Hussien'}
    tl_by_name = {t['name']: t for t in tls}
    tlid = lambda short: tl_by_name[TL_SHORT[short.strip().lower()]]['id'] if short and short.strip() else None

    ams = []; teamname = None
    for i, r in enumerate(WS['AMs'].iter_rows(values_only=True), 1):
        if i < 3: continue
        t_, name, email, pk, asp, ret, tl, hd = r[:8]
        if t_ and t_ not in ('-', 'Team'): teamname = t_
        if name and isinstance(pk, (int, float)) and tl:
            st = teamname == 'Startups'
            if name.strip() == 'Hajar Bahaa Eldin': tl = 'Mohamed Samir'   # moved by the user: the TL targets only add up this way
            ams.append(dict(name=name.strip(), email=email, team=teamname, tlId=tlid(tl), headId=hid(hd), t=dict(pickups=pk, asp=asp, retention=None if st else num(ret)), w=(0.7, 0.3, 0) if st else (0.6, 0.2, 0.2)))

    sales = []
    for i, r in enumerate(WS['Sales'].iter_rows(values_only=True), 1):
        if i in (1, 2, 21, 22): continue
        hr, name, email, npk, asp, third, tl, hd = r[:8]
        if name and isinstance(npk, (int, float)):
            st = i >= 23
            h = hid(hd)
            sales.append(dict(id='s%d' % (len(sales) + 1), name=name.strip(), hr=hr, email=email, tlId=tlid(tl), headId=h, team=[x for x in heads if x['id'] == h][0]['team'], t=dict(newPickups=npk, asp=asp, churn=(num(third) if st else (round(1 - num(third), 4) if num(third) is not None else None)), churnSheet=num(third)), w=(0.8, 0.2, 0) if st else (0.6, 0.2, 0.2)))
    return heads, tls, ams, sales

DISPLAY_NAMES = {'Abed Abdelrahim Abed Ali': 'Abed Ali', 'Rodina Magdy Hassan Salem Badawy': 'Rodina Salem', 'Mostafa Mohamed Aboelabass Sedek': 'Mostafa Sedek',
                 'Khaled Mohamed El-Sadek Menshawy': 'Khaled Menshawy', 'Soha Shabaan Zakarya': 'Soha Shabaan', 'Mona Mohsen Abdel wahed Kassem': 'Mona Mohsen',
                 'Moataz Mohi El-Din Ahmed Mahmoud': 'Moataz Elshazly', 'Ahmed Saleh Mohamed Mohamed': 'Ahmed Saleh', 'Mostafa Elsaeied El sayed Mohamed': 'Mostafa Elsaeied',
                 'Ahmed Hamdi Abdulla Abdulaal Ahmed': 'Ahmed Hamdi', 'Moataz Muhammed Muhammed Zenhom Eid': 'Moataz Muhammed', 'Mohamed Samir Mohamed Ahmed Hussien': 'Mohamed Samir',
                 'Dina Khaled Sayed Hussien': 'Dina Khaled'}
def _org_from_table():
    """The org of the month from public.commercial_monthly_targets (role, employee_name, manager_name, team), written by
    jobs/refresh_payload.py as data/commercial_monthly_targets_hierarchy_YYYY-MM.json. Used when there is no workbook and no seed.
    Heads and team leaders get ids in name order; AMs and sales reps are placed by the hierarchy block below. Weights follow the team."""
    rows = json.load(open(_HF, encoding='utf-8'))
    team = lambda t: TEAM_OF.get((t or '').strip(), (t or '').strip())
    hs = sorted({(n.strip(), team(t)) for r_, n, m_, t in rows if r_ == 'Head'})
    heads = [dict(id='h%d' % (i + 1), name=n, team=t, hr=None, email=None, t=dict(pickups=None, asp=None, fresh=None), w=(0.65, 0.15, 0.2) if t == 'Startups' else (0.5, 0.25, 0.25)) for i, (n, t) in enumerate(hs)]
    hid_ = {h['name']: h['id'] for h in heads}
    has_am = {(m_ or '').strip() for r_, n, m_, t in rows if r_ == 'Account Manager'}
    tl_rows = sorted({(n.strip(), (m_ or '').strip(), team(t)) for r_, n, m_, t in rows if r_ == 'Team Leader'})
    tls = []
    for n, m_, t in tl_rows:
        if m_ not in hid_: raise SystemExit('targets table: team leader %r reports to %r, who is not a head of the month' % (n, m_))
        w = (0.7, 0.3, 0) if t == 'Startups' else (0.5, 0.25, 0.25) if n in has_am else (0, 0.2, 0.8)
        tls.append(dict(id='t%d' % (len(tls) + 1), name=n, team=t, headId=hid_[m_], hr=None, email=None, t=dict(pickups=None, asp=None), w=w))
    # AMs and sales reps: one placeholder each so the hierarchy block below can copy team weights; it replaces both lists
    ams = [dict(name=n.strip(), email=None, team=team(t), tlId=None, headId=None, t=dict(pickups=None, asp=None, retention=None), w=(0.7, 0.3, 0) if team(t) == 'Startups' else (0.6, 0.2, 0.2)) for r_, n, m_, t in rows if r_ == 'Account Manager']
    sales = [dict(id='s%d' % (i + 1), name=n.strip(), hr=None, email=None, team=team(t), tlId=None, headId=None, t=dict(newPickups=None, asp=None, churn=None), w=(0.8, 0.2, 0) if team(t) == 'Startups' else (0.6, 0.2, 0.2)) for i, (r_, n, m_, t) in enumerate([x for x in rows if x[0] == 'Sales Manager'])]
    return heads, tls, ams, sales

import os
TARGETS_MONTH = os.environ.get('TARGETS_MONTH', '2026-10')
TEAM_OF = {'Growth Cosmetics': 'Growth - Cosmatics', 'Growth Fashion': 'Growth - Fashion', 'Growth General Trade': 'Growth - General Trade', 'Key Accounts': 'Key', 'Startups': 'Startups'}
_HF = DATA / ('commercial_monthly_targets_hierarchy_%s.json' % TARGETS_MONTH)
ORG_SOURCE = 'workbook'
if _WB.exists():
    heads, tls, ams, sales = _parse_workbook()
elif not _SEED.exists() and _HF.exists():
    heads, tls, ams, sales = _org_from_table(); ORG_SOURCE = 'targets table'
elif not _SEED.exists():
    heads, tls, ams, sales = _parse_workbook()      # fails with a clear "file not found": no workbook, no seed, no hierarchy file
else:
    ORG_SOURCE = 'seed'
    _o = json.load(open(_SEED, encoding='utf-8'))
    heads, tls, ams, sales = _o['heads'], _o['tls'], _o['ams'], _o['sales']
    for _p in ams + sales: _p.pop('a', None); [_p.pop(k, None) for k in ('newList', 'reactList', 'cohortList')]
    _rev = {v: k for k, v in DISPLAY_NAMES.items()}
    for _p in heads + tls: _p['name'] = _rev.get(_p['name'], _p['name'])   # back to the full names the targets table uses (shortened again below)
    print('build_org: workbook not found, org read from', _SEED.name)
# ---- targets from the warehouse table public.commercial_monthly_targets (target_month, employee_name, role, target_type, target_value).
# The sheet is only used for the hierarchy (who reports to whom), teams, weights and emails: the table has none of those. Set TARGETS_SOURCE=sheet to use the sheet's numbers.
import os
# ---- targets check (2026-12-30, KPI fix issue 8): a value outside its range is logged, reported in the app (org_final.json targetIssues)
# and left out of every calculation (as if the row were missing). The data itself is never changed: the targets owner corrects the row.
TARGET_RULES = {'retention': (lambda v: 0 < v <= 1, 'above 0 and at most 1 (0.955 = 95.5%)'), 'churn': (lambda v: 0 <= v <= 1, 'from 0 to 1'),
                'ASP': (lambda v: 0 < v < 1000, 'above 0 and below 1,000 EGP'), 'pickups': (lambda v: v >= 0, '0 or more'), 'fresh pickups': (lambda v: v >= 0, '0 or more')}
TARGET_ISSUES, TARGET_CHECKS, TARGETS_LOADED_AT = [], [], None
def checked_rows(rows, month):
    """The target rows with bad values removed; each removed row goes to TARGET_ISSUES (printed by the job)."""
    global TARGETS_LOADED_AT
    out = []
    for r in rows:
        if len(r) > 5 and r[5] and (TARGETS_LOADED_AT is None or str(r[5]) > TARGETS_LOADED_AT): TARGETS_LOADED_AT = str(r[5])
        rule = TARGET_RULES.get(r[3])
        v = r[4]
        if v is not None and rule and not (isinstance(v, (int, float)) and rule[0](v)):
            TARGET_ISSUES.append(dict(month=month, role=r[2], name=r[1].strip(), type=r[3], value=v, rule=rule[1]))
            print('TARGET CHECK: %s %s %s %s = %r is not %s: left out (correct the row in public.commercial_monthly_targets)' % (month, r[2], r[1].strip(), r[3], v, rule[1]))
            continue
        out.append(r)
    return out
def apply_db_targets(rows):
    rows = checked_rows(rows, TARGETS_MONTH)
    db = {(r[2], r[1].strip(), r[3]): r[4] for r in rows}
    g = lambda role, name, typ: db.get((role, name, typ))
    for h in heads:
        h['t'] = dict(pickups=g('Head', h['name'], 'pickups'), asp=g('Head', h['name'], 'ASP'), fresh=g('Head', h['name'], 'fresh pickups'))
    for t in tls:
        t['t'] = {k: v for k, v in dict(pickups=g('Team Leader', t['name'], 'pickups'), asp=g('Team Leader', t['name'], 'ASP'), fresh=g('Team Leader', t['name'], 'fresh pickups'), retention=g('Team Leader', t['name'], 'retention')).items() if k in t['t'] or v is not None}
    for a in ams:
        a['t'] = dict(pickups=g('Account Manager', a['name'], 'pickups'), asp=g('Account Manager', a['name'], 'ASP'), retention=None if a['team'] == 'Startups' else g('Account Manager', a['name'], 'retention'))
    for s in sales:
        churn = g('Sales Manager', s['name'], 'churn')
        # Startups: the value is the churn target as it is. Growth / Key: the sheet column "Churn%" is read as retention (max churn = 1 - value), see docs/METRICS.md
        s['t'] = dict(newPickups=g('Sales Manager', s['name'], 'fresh pickups'), asp=g('Sales Manager', s['name'], 'ASP'), churn=churn if s['team'] == 'Startups' else (None if churn is None else round(1 - churn, 10)), churnSheet=churn)
# ---- who reports to whom in the month: data/commercial_monthly_targets_hierarchy_YYYY-MM.json ([role, name, manager, team]) when it exists.
# It replaces the sheet's AM / sales lists and their team leader / head; people missing from the sheet are added (no email, team weights);
# people not in the month's list are dropped. Heads and team leaders keep the sheet's ids.
_H = _HF
if _H.exists():
    _h = json.load(open(_H, encoding='utf-8'))
    _tl_id = {t['name']: t['id'] for t in tls}; _tl_head = {t['name']: t['headId'] for t in tls}; _head_id = {x['name']: x['id'] for x in heads}
    for role, name, mgr, team in _h:
        if role == 'Team Leader' and name in _tl_id and mgr in _head_id:
            t = [x for x in tls if x['name'] == name][0]; t['headId'] = _head_id[mgr]; _tl_head[name] = _head_id[mgr]
    def _place(mgr):   # (team leader id, head id) of a manager name: a team leader, or a head directly
        if mgr in _tl_id: return _tl_id[mgr], _tl_head[mgr]
        if mgr in _head_id: return None, _head_id[mgr]
        raise SystemExit('hierarchy: unknown manager ' + repr(mgr))
    _old_am = {a['name']: a for a in ams}; _new_am = []
    for role, name, mgr, team in _h:
        if role != 'Account Manager': continue
        tl_, hd_ = _place(mgr); tm = TEAM_OF[team]; st = tm == 'Startups'
        a = dict(_old_am.get(name) or dict(name=name, email=None, t=dict(pickups=None, asp=None, retention=None), w=(0.7, 0.3, 0) if st else (0.6, 0.2, 0.2)))
        a.update(team=tm, tlId=tl_, headId=hd_); _new_am.append(a)
    _old_s = {x['name']: x for x in sales}; _new_s = []
    for role, name, mgr, team in _h:
        if role != 'Sales Manager': continue
        tl_, hd_ = _place(mgr); tm = TEAM_OF[team]
        x = dict(_old_s.get(name) or dict(name=name, hr=None, email=None, t=dict(newPickups=None, asp=None, churn=None), w=list(([x2 for x2 in sales if x2['team'] == tm] or sales)[0]['w'])))
        x.update(team=tm, tlId=tl_, headId=hd_); _new_s.append(x)
    for i, x in enumerate(_new_s): x['id'] = 's%d' % (i + 1)
    ams[:] = _new_am; sales[:] = _new_s
    HIERARCHY_FROM = str(_H.name)   # which month of public.commercial_monthly_targets to use (YYYY-MM); the file is written by jobs/refresh_payload.py --month
_DB_T = DATA / ('commercial_monthly_targets_db.json' if TARGETS_MONTH == '2026-10' else 'commercial_monthly_targets_db_%s.json' % TARGETS_MONTH)
if _DB_T.exists() and os.environ.get('TARGETS_SOURCE', 'db') == 'db':
    _sheet_t = {id(p): dict(p['t']) for p in heads + tls + ams + sales}
    _before = {(k, p.get('id') or p['name']): dict(p['t']) for k, L in (('h', heads), ('t', tls), ('a', ams), ('s', sales)) for p in L}
    apply_db_targets(json.load(open(_DB_T, encoding='utf-8')))
    _after = {(k, p.get('id') or p['name']): dict(p['t']) for k, L in (('h', heads), ('t', tls), ('a', ams), ('s', sales)) for p in L}
    TARGETS_FROM_DB_DIFF = [k for k in _before if any(abs((_before[k].get(f) or 0) - (_after[k].get(f) or 0)) > 1e-9 for f in set(_before[k]) | set(_after[k]))]

# ---- sales targets: the sales month (25th to 24th) can be one calendar month ahead of the AM month (28 Nov is December for sales).
# SALES_TARGETS_MONTH (YYYY-MM, set by jobs/refresh_payload.py) picks that month's sales targets when the table has them; otherwise the
# sales keep the targets of TARGETS_MONTH and SALES_TARGETS_MONTH says which month was used (shown in the sales views).
SALES_TARGETS_MONTH = TARGETS_MONTH
_SM = os.environ.get('SALES_TARGETS_MONTH', TARGETS_MONTH)
_DB_S = DATA / ('commercial_monthly_targets_db_%s.json' % _SM)
if _SM != TARGETS_MONTH and _DB_S.exists():
    _rows = checked_rows(json.load(open(_DB_S, encoding='utf-8')), _SM)
    if any(r[2] == 'Sales Manager' for r in _rows):
        _db = {(r[2], r[1].strip(), r[3]): r[4] for r in _rows}
        for x in sales:
            churn = _db.get(('Sales Manager', x['name'], 'churn'))
            x['t'] = dict(x['t'], newPickups=_db.get(('Sales Manager', x['name'], 'fresh pickups')), asp=_db.get(('Sales Manager', x['name'], 'ASP')),
                          churn=churn if x['team'] == 'Startups' else (None if churn is None else round(1 - churn, 10)), churnSheet=churn)
        for h in heads: h['t'] = dict(h['t'], fresh=_db.get(('Head', h.get('fullName', h['name']), 'fresh pickups')))
        for t in tls:
            f = _db.get(('Team Leader', t.get('fullName', t['name']), 'fresh pickups'))
            if f is not None or 'fresh' in t['t']: t['t'] = dict(t['t'], fresh=f)
        SALES_TARGETS_MONTH = _SM

def _totals_check():
    """Target totals that do not add up, per team (report only, KPI fix issue 21): head vs its AMs, team leader vs its AMs, head fresh vs its sales reps."""
    out = []
    s_ = lambda L, k: sum((x['t'] or {}).get(k) or 0 for x in L)
    for h in heads:
        a_ = [a for a in ams if a['headId'] == h['id']]; sr = [x for x in sales if x['headId'] == h['id']]
        if (h['t'] or {}).get('pickups') is not None and abs(s_(a_, 'pickups') - h['t']['pickups']) > 1:
            out.append(dict(kind='head-ams', who=h['name'], team=h['team'], target=h['t']['pickups'], sum=s_(a_, 'pickups')))
        if (h['t'] or {}).get('fresh') is not None and abs(s_(sr, 'newPickups') - h['t']['fresh']) > 1:
            out.append(dict(kind='head-sales', who=h['name'], team=h['team'], target=h['t']['fresh'], sum=s_(sr, 'newPickups')))
    for t in tls:
        a_ = [a for a in ams if a.get('tlId') == t['id']]
        if a_ and (t['t'] or {}).get('pickups') is not None and abs(s_(a_, 'pickups') - t['t']['pickups']) > 1:
            out.append(dict(kind='tl-ams', who=t['name'], team=t['team'], target=t['t']['pickups'], sum=s_(a_, 'pickups')))
    return out
TARGET_CHECKS = _totals_check()
for _c in TARGET_CHECKS: print('TARGET TOTALS: %(kind)s %(who)s target %(target)s vs sum %(sum)s' % _c)

for _p in heads + tls:                                   # parsing is finished (the lookups above use the full names); from here on the app name is the short one
    _p['fullName'] = _p['name']; _p['name'] = DISPLAY_NAMES.get(_p['name'], _p['name'])

if __name__ == '__main__':
    print('heads', len(heads), 'tls', len(tls), 'ams', len(ams), 'sales', len(sales))
    D = json.load(open(DATA / 'new_data_oct.json'))
    print('AM names missing in tracker data:', [a['name'] for a in ams if a['name'] not in D['ams']])
    print('AM pickup targets equal tracker targets:', all(D['ams'][a['name']]['target'] == a['t']['pickups'] for a in ams))
    for t in tls:
        s = sum(a['t']['pickups'] for a in ams if a['tlId'] == t['id'])
        if t['t']['pickups'] is not None and abs(s - t['t']['pickups']) > 5: print('  TL pickups mismatch', t['name'], t['t']['pickups'], 'vs sum of AMs', s)
    for h in heads:
        s = sum(a['t']['pickups'] for a in ams if a['headId'] == h['id']); fs = sum(x['t']['newPickups'] for x in sales if x['headId'] == h['id'])
        print('  head', h['name'][:24].ljust(24), 'pickups', h['t']['pickups'], '| sum AMs', s, '| fresh', h['t']['fresh'], '| sum sales', fs, '<-- MISMATCH' if h['t']['fresh'] != fs else '')
    for t in tls:
        fs = sum(x['t']['newPickups'] for x in sales if x['tlId'] == t['id'])
        if t['t'].get('fresh') is not None and t['t']['fresh'] != fs: print('  TL fresh mismatch', t['name'], t['t']['fresh'], fs)
    print('TLs:', [(t['id'], t['name'][:18], t['team']) for t in tls])
    print('sales per (tl, head):', dict(collections.Counter((x['tlId'], x['headId']) for x in sales)))
    json.dump(dict(heads=heads, tls=tls, ams=ams, sales=sales), open(DATA / 'org_base.json', 'w'), indent=1, default=str)
