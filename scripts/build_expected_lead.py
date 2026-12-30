"""Independent expectations for the leadership views (tests/smoke.mjs), computed from the raw data files with their own code path.

Scopes: VP (all), teams Key / Startups / Growth - Fashion, team leader t4 (Ahmed Saleh), AM Ali Aboudy.
Per scope: where it stands (pickups vs Target, estimate at the current daily average), base (portfolio, active, retention), activity, rankings.
Tie-break everywhere: value, then Business ID ascending.   Output: data/expected_lead.json
"""
import json, pathlib
DATA = pathlib.Path(__file__).resolve().parents[1] / 'data'
D = json.load(open(DATA / 'new_data_oct.json')); O = json.load(open(DATA / 'org_final.json', encoding='utf-8'))
A = json.load(open(DATA / 'merchant_asp.json')); DSR = json.load(open(DATA / 'merchant_dsr.json'))
PTD = json.load(open(DATA / 'ptd_sep1_4.json')); TD = json.load(open(DATA / 'td_oct1_4.json'))
import datetime
FULL, ELAPSED, FACTOR = D['wdFull'], D['wdElapsed'], 1.0      # achievement is measured against the monthly target of the sheet
_p0 = (datetime.date.fromisoformat(D['asOf']).replace(day=1) - datetime.timedelta(days=1)).replace(day=1)
WDPTD = sum(1 for i in range(D['ptdDays']) if (_p0 + datetime.timedelta(days=i)).weekday() != 4)   # working days (no Fridays) of the same days last month
PREVK = D['monthKeys'][-1]
heads = {h['id']: h for h in O['heads']}; tls = {t['id']: t for t in O['tls']}
# 2026-12-30: the calendar views use this calendar month's own sales month (data/history/<YYYY-MM>-sales/, the page's ORG_CAL_SALES): its actuals,
# targets and merchant lists replace the current sales month's, matched by sales rep name
_cal = DATA / 'history' / (D['asOf'][:7] + '-sales') / 'org_final.json'
if _cal.exists():
    _cs = {x['name']: x for x in json.load(open(_cal, encoding='utf-8'))['sales']}
    for x in O['sales']:
        c = _cs.get(x['name'])
        x.update(a=c['a'], t=c.get('t') or x['t'], newList=c.get('newList') or [], reactList=c.get('reactList') or [], cohortList=c.get('cohortList') or []) if c else x.update(newList=[], reactList=[], cohortList=[], a={k: 0 for k in x['a']})

rows = {}                               # business id -> row, plus the AM it belongs to (VP-only merchants: am '__vp__', in the VP scope only)
_groups = [(a, D['ams'][a['name']]['merchants']) for a in O['ams']] + [(dict(name='__vp__', team=None, tlId=None, headId=None), g['merchants']) for g in (D.get('vpExtra') or {}).values()]
_groups += [(dict(name='__sales__', team=None, tlId=None, headId=None), (D.get('salesExtra') or {}).get('merchants', []))]   # sales reps' merchants in no AM portfolio
for a, _ms in _groups:
    for m in _ms:
        mon = m['monthly']; mavg = m['mtdAvgDaily']
        if m['newThisMonth']: cat = 'New'
        elif m.get('reactivated'): cat = 'Reactivation'     # pickups since the 25th by definition, so never churned
        elif not m.get('jd') and not m.get('lastActivity') and not m['mtd'] and not any(v > 0 for v in mon.values()): cat = 'Not activated yet'   # never picked up (rule of 6 Dec 2026)
        elif mavg <= 0: cat = 'Churned'
        else: cat = 'Existing'
        has = cat not in ('New', 'Churned', 'Not activated yet'); tgt = mon[PREVK] * 1.6 / FULL if has else None
        rev, vas, dl = A[m['id']][0], A[m['id']][1], A[m['id']][2]
        rows[m['id']] = dict(id=m['id'], name=m['name'], am=a['name'], team=a['team'], tl=a['tlId'], head=a['headId'], mtd=m['mtd'], avg=mavg, cat=cat, has=has, tgt=tgt,
                             dev=(mavg - tgt) if has else None, missed=(mavg < tgt) if has else False, ach=(mavg / tgt) if has and tgt else None,
                             dl=dl, rev=rev, vas=vas, asp=rev / dl if dl > 0 else None, vasasp=vas / dl if dl > 0 else None, gain=TD[m['id']] - PTD[m['id']], td=TD[m['id']], ptd=PTD[m['id']],
                             dsr=DSR[m['id']][0], sep=DSR[m['id']][1], pavg=PTD[m['id']] / WDPTD, new=bool(m['newThisMonth']),
                             pasp=(A[m['id']][3] / A[m['id']][5]) if A[m['id']][5] > 0 else None)

def top(lst, key, desc=True, n=10):
    return sorted(lst, key=lambda r: ((-key(r)) if desc else key(r), r['id']))[:n]
# each merchant once in the team totals (KPI fix issue 16, the page's LEAD_SALES_OWNER): a merchant of no AM portfolio belongs to the sales rep it came
# with (calendar sales month lists first, then the current ones, then the sales rep of a sales merchant outside the portfolios)
_roster = {x for x, r in rows.items() if r['am'] not in ('__vp__', '__sales__')}
OWNER = {}
for x in O['sales']:
    for l in x['newList'] + x['reactList'] + x['cohortList']:
        if l[0] not in _roster: OWNER.setdefault(l[0], x['id'])
_cur_sales = json.load(open(DATA / 'org_final.json', encoding='utf-8'))['sales']
for x in _cur_sales:
    for l in x.get('newList', []) + x.get('reactList', []) + x.get('cohortList', []):
        if l[0] not in _roster: OWNER.setdefault(l[0], x['id'])
_by_name = {x['name']: x['id'] for x in O['sales']}
for m in (D.get('salesExtra') or {}).get('merchants', []):
    if m.get('salesRep') in _by_name: OWNER.setdefault(m['id'], _by_name[m['salesRep']])
def agg(ams, sales, label, target_asp, target_pick, vp=False, kind='tl'):
    names = {a['name'] for a in ams}; rs = [r for r in rows.values() if r['am'] in names]
    goal = (target_pick or 0) * FACTOR
    seen = {r['id'] for r in rs}
    if kind == 'head':                                                  # head: its sales reps' merchants that are in no AM portfolio
        ids = {s_['id'] for s_ in sales}
        for x, sid in OWNER.items():
            if sid in ids and x in rows and x not in seen: rs.append(rows[x]); seen.add(x)
    else:                                                               # team leader: every merchant of its sales reps (new, last month's new, reactivations)
        for s_ in sales:
            for x in s_['newList'] + s_['cohortList'] + s_.get('reactList', []):
                if x[0] in rows and x[0] not in seen: rs.append(rows[x[0]]); seen.add(x[0])
    if vp: rs = rs + [r for r in rows.values() if r['am'] in ('__vp__', '__sales__') and r['id'] not in seen]  # the VP also holds the VP-only merchants and every sales merchant
    pick = sum(r['mtd'] for r in rs)   # against the target: every merchant of the scope (AM portfolios + the scope's sales merchants; the VP: every business), so 'Pickups so far' = 'Total pickups'
    avg = pick / ELAPSED; rem = FULL - ELAPSED; proj = pick + avg * rem
    status = 'Achieved' if pick >= goal else 'On track' if proj >= goal else 'At risk' if proj >= 0.9 * goal else 'Behind'
    rb = sum(a['a']['retBase'] for a in ams); rk = sum(a['a']['retKept'] for a in ams)
    num = sum(a['a']['aspNum'] for a in ams); den = sum(a['a']['aspDen'] for a in ams)
    fresh = sum(s['a']['newPicked'] for s in sales); roster = {x for x, r in rows.items() if r['am'] not in ('__vp__', '__sales__')}
    outside = sum(x[3] for s in sales for x in s['newList'] if x[0] not in roster)
    T = target_asp; elig = [r for r in rs if r['dl'] > 0]; DL = sum(r['dl'] for r in elig)
    for r in elig: r['share'] = r['dl'] / DL; r['gapc'] = r['share'] * (r['asp'] - T) if T is not None else None
    targeted = [r for r in rs if r['has']]; low = [r for r in rs if r['dsr'] is not None and r['dsr'] <= 65 and r['sep'] > 0]
    withd = [r for r in rs if r['dsr'] is not None and r['sep'] > 0]; minp = 30; big = [r for r in rs if r['dl'] >= minp]
    names_ = lambda l: [r['name'] for r in l]
    for r in rs: r['mdelta'] = r['avg'] - r['pavg']
    pk = [r for r in rs if r['avg'] > 0 or r['pavg'] > 0]
    ar = [r for r in big if r['pasp'] is not None and r['pasp'] > 0]
    for r in ar: r['adelta'] = r['asp'] - r['pasp']
    if ams and not sales:        # a single AM: new merchants of the portfolio
        nr = [r for r in rs if r['new']]; nm = len(nr); ndl = sum(r['dl'] for r in nr); nasp = (sum(r['rev'] for r in nr) / ndl) if ndl else None
    else:
        nm = sum(s['a']['newMerchants'] for s in sales); ndl = sum(s['a']['newDelivered'] for s in sales); nasp = (sum(s['a']['newRevenue'] for s in sales) / ndl) if ndl else None
    retained = [r for r in rs if r['sep'] > 0 and r['td'] > 0]; churnedm = [r for r in rs if r['sep'] > 0 and r['td'] == 0]
    coh = [dict(id=x[0], name=x[1], oct=x[3], sep=x[6]) for s in sales for x in s['cohortList']]
    frs = [dict(id=x[0], name=x[1], picked=x[3]) for s in sales for x in s['newList']]
    out = dict(label=label, target=target_pick, goal=goal, pickups=pick, avgDaily=avg, projected=proj, short=max(0, goal - pick), status=status, achv=pick / goal, projVsGoal=proj / goal, projPctMonthly=proj / target_pick,
               portfolio=len(rs), active=sum(1 for r in rs if r['mtd'] > 0), mtdAll=sum(r['mtd'] for r in rs), retBase=rb, retKept=rk, churned=rb - rk, retention=rk / rb, churnRate=(rb - rk) / rb,
               asp=num / den, aspTarget=T, fresh=fresh, freshOutside=outside, contribution=fresh / (pick + outside),
               nHit=sum(1 for r in targeted if not r['missed']), nMissed=sum(1 for r in targeted if r['missed']), nLowDsr=len(low), lowShare=sum(r['sep'] for r in low) / sum(r['sep'] for r in withd),
               topPick=names_(top(rs, lambda r: r['mtd'])), botPick=names_(top([r for r in rs if r['mtd'] > 0], lambda r: r['mtd'], False)),
               topAsp=names_(top(big, lambda r: r['asp'])), botAsp=names_(top(big, lambda r: r['asp'], False)),
               hit=names_(top([r for r in targeted if not r['missed']], lambda r: r['dev'])), missed=names_(top([r for r in targeted if r['missed']], lambda r: r['dev'], False)),
               lowDsr=names_(top(low, lambda r: r['sep'])), growers=names_(top([r for r in rs if r['gain'] > 0], lambda r: r['gain'])), droppers=names_(top([r for r in rs if r['gain'] < 0], lambda r: r['gain'], False)),
               gapNeg=names_(top([r for r in elig if r['gapc'] is not None and r['gapc'] < 0], lambda r: r['gapc'], False)), gapPos=names_(top([r for r in elig if r['gapc'] is not None and r['gapc'] > 0], lambda r: r['gapc'])),
               vasTop=names_(top([r for r in rs if r['vas'] > 0], lambda r: r['vas'])),
               vasBot=names_(sorted(big, key=lambda r: (r['vasasp'], -r['dl'], r['id']))[:10]),
               retTop=names_(top(retained, lambda r: r['td'])), retBot=names_(top(churnedm, lambda r: r['sep'])), nRet=len(retained), nChurnM=len(churnedm),
               cohRet=names_(top([c for c in coh if c['oct'] > 0], lambda c: c['oct'])), cohChurn=names_(top([c for c in coh if c['oct'] == 0], lambda c: c['sep'])),
               nCohRet=sum(1 for c in coh if c['oct'] > 0), nCohChurn=sum(1 for c in coh if c['oct'] == 0),
               freshTop=names_(top(frs, lambda r: r['picked'])), freshBot=names_(top(frs, lambda r: r['picked'], False)),
               pkUp=names_(top([r for r in pk if r['mdelta'] > 0], lambda r: r['mdelta'])), pkDown=names_(top([r for r in pk if r['mdelta'] < 0], lambda r: r['mdelta'], False)),
               nPkUp=sum(1 for r in pk if r['mdelta'] > 0), nPkDown=sum(1 for r in pk if r['mdelta'] < 0),
               aspUp=names_(top([r for r in ar if r['adelta'] > 0], lambda r: r['adelta'])), aspDown=names_(top([r for r in ar if r['adelta'] < 0], lambda r: r['adelta'], False)),
               nAspUp=sum(1 for r in ar if r['adelta'] > 0), nAspDown=sum(1 for r in ar if r['adelta'] < 0),
               newMerchants=nm, newBaseAsp=nasp, newDl=ndl,
               scopeAsp=sum(r['rev'] for r in elig) / DL)
    return out

E = {}
allams, allsales = O['ams'], O['sales']
E['all'] = agg(allams, allsales, 'All', sum(a['t']['asp'] * a['t']['pickups'] for a in allams) / sum(a['t']['pickups'] for a in allams), sum(a['t']['pickups'] for a in allams), vp=True)
for team in ('Key', 'Startups', 'Growth - Fashion'):
    h = [x for x in O['heads'] if x['team'] == team][0]
    E[team] = agg([a for a in allams if a['headId'] == h['id']], [s for s in allsales if s['headId'] == h['id']], team, h['t']['asp'], h['t']['pickups'], kind='head')
t4 = tls['t4']; E['t4'] = agg([a for a in allams if a['tlId'] == 't4'], [s for s in allsales if s['tlId'] == 't4'], t4['name'], t4['t']['asp'], t4['t']['pickups'])
al = [a for a in allams if a['name'] == 'Ali Aboudy']; E['Ali Aboudy'] = agg(al, [], 'Ali Aboudy', al[0]['t']['asp'], al[0]['t']['pickups'])
E['elapsed'] = ELAPSED
json.dump(E, open(DATA / 'expected_lead.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
for k, e in [(k, e) for k, e in E.items() if k != 'elapsed']: print('%-17s target %9d pickups %8d (%.1f%% of Target) est %9.0f (%.0f%%) %-9s | portfolio %4d active %4d retention %.1f%% | fresh %4d ASP %.2f' % (k, e['target'], e['pickups'], 100 * e['achv'], e['projected'], 100 * e['projVsGoal'], e['status'], e['portfolio'], e['active'], 100 * e['retention'], e['fresh'], e['asp']))
