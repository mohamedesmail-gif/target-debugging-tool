"""Unit tests on made-up data (no real merchant): the period rules (scripts/periods.py) and the closed-month figures (scripts/closed_month.py).
Run: python3 tests/test_periods_closed.py"""
import datetime, json, pathlib, sys, tempfile
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / 'scripts'))
from periods import new_window, sales_window, sales_month_end, working_days, same_days
from closed_month import closed_figures
D = datetime.date.fromisoformat; fails = 0
def check(name, ok, got=None):
    global fails
    print(('PASS ' if ok else 'FAIL ') + name + ('' if ok else '  -> %r' % (got,))); fails += 0 if ok else 1

# calendar month and working days (Fridays excluded)
check('calendar month: December 2026 has 27 working days', working_days(D('2026-12-01'), D('2026-12-31')) == 27)
# sales month: new / back 25th of last month to the 24th, counted to the month end; from the 25th the current sales month is the next one
check('sales month of December: new from 25 Nov to 24 Dec', new_window(D('2026-12-01')) == (D('2026-10-25'), D('2026-11-25'), D('2026-12-25')))
check('on 24 Dec the sales month is December', sales_window(D('2026-12-24'))[1] == D('2026-11-25'))
check('on 25 Dec the sales month is January', sales_window(D('2026-12-25'))[1] == D('2026-12-25'))
check('December sales month counts to 31 Dec', sales_month_end(D('2026-12-25')) == D('2026-12-31'))
# same days with a shorter last month
check('same days of 29 Dec: 1-29 Nov', same_days(D('2026-12-29')) == (D('2026-11-01'), D('2026-11-29')))
check('same days of 31 Dec: all of November (30 days)', same_days(D('2026-12-31')) == (D('2026-11-01'), D('2026-11-30')))
check('same days of 31 Mar: all of February (28 days)', same_days(D('2027-03-31')) == (D('2027-02-01'), D('2027-02-28')))

# closed figures: a merchant that moved owner counts with the owner of that month; a merchant with revenue but no parcels counts in revenue only
with tempfile.TemporaryDirectory() as t:
    f = pathlib.Path(t) / '2026-11'; f.mkdir()
    org = dict(asOf='2026-11-30', heads=[dict(id='h1', name='Head 1', team='Key')], tls=[dict(id='t1', name='TL 1', headId='h1')],
               ams=[dict(name='AM 1', tlId='t1', headId='h1', a=dict(aspNum=900, aspDen=10, retKept=1, retBase=2)),
                    dict(name='AM 2', tlId='t1', headId='h1', a=dict(aspNum=0, aspDen=0, retKept=0, retBase=0))],
               sales=[dict(id='s1', name='Rep 1', tlId='t1', headId='h1', a=dict(newRevenue=0, newDelivered=0), newList=[['n1', 'New 1']], reactList=[], cohortList=[])])
    data = dict(ams={'AM 1': dict(merchants=[dict(id='x1', mtd=70), dict(id='x2', mtd=0)]), 'AM 2': dict(merchants=[])},
                vpExtra={'No segment': dict(merchants=[dict(id='v1', mtd=5), dict(id='rv', mtd=0)])}, salesExtra=dict(merchants=[dict(id='n1', mtd=20)]))
    asp = {'x1': [900, 0, 10, 0, 0, 0], 'x2': [0, 0, 0, 0, 0, 0], 'v1': [50, 0, 1, 0, 0, 0], 'rv': [100, 0, 0, 0, 0, 0], 'n1': [200, 0, 2, 0, 0, 0]}
    json.dump(org, open(f / 'org_final.json', 'w')); json.dump(data, open(f / 'new_data_oct.json', 'w')); json.dump(asp, open(f / 'merchant_asp.json', 'w'))
    C = closed_figures(f)
    check('moved owner: x1 counts with AM 1, its owner in November (AM 2 had none then)', C['ams']['AM 1']['pickups'] == 70 and C['ams']['AM 2']['pickups'] == 0, C['ams'])
    check('team leader: AM portfolios + every merchant of its sales reps', C['tls']['TL 1']['pickups'] == 90, C['tls'])
    check('head: AM portfolios + its sales reps\' merchants in no portfolio', C['teams']['Key']['pickups'] == 90, C['teams'])
    check('VP: every merchant (company total), active = at least one pickup', C['vp']['pickups'] == 95 and C['vp']['active'] == 3, C['vp'])
    check('VP ASP all merchants: revenue with no parcels counts in revenue (1,250 / 13)', abs(C['vp']['aspAll'] - 1250 / 13) < 1e-9, C['vp']['aspAll'])
    check('ASP and retention of the AM portfolios: 90.0 and 50%', abs(C['vp']['asp'] - 90) < 1e-9 and abs(C['vp']['retention'] - 0.5) < 1e-9, C['vp'])
print('periods / closed month: all checks passed' if not fails else '%d FAILED' % fails)
sys.exit(1 if fails else 0)
