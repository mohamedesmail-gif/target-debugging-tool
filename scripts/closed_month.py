"""Closed-month figures (2026-12-30, KPI fix issues 9 and 17).

One set of numbers per closed month, built once from that month's own data and people (data/history/<YYYY-MM>/: the AM portfolios
and the targets-table people of that month). Every view that shows "Closed <month>" reads these numbers, so a closed month shows the
same number in the month's own view and as "last month" in the next month's views.

The sums are the ones the page makes (src/m7_org.jsx orgAgg / orgScore, src/m8_lead.jsx leadScopeRows):
  ASP        = sum of revenue / sum of delivered parcels (delivery_revenue_total / parcels_delivered) over the AM portfolios of the scope;
               a team of sales reps only: their new merchants' revenue / delivered. aspAll (VP only) = every merchant.
  retention  = merchants active last month that picked up this month / merchants active last month, over the AM portfolios of the scope.
  pickups    = parcels_picked of the scope's merchants for the whole month:
               VP   = every merchant (company total);
               head = its AMs' portfolios + its sales reps' merchants that are in no AM portfolio (each merchant counted once in the VP);
               team leader = its AMs' portfolios + every merchant of its sales reps (new, last month's new, reactivated);
               AM   = its portfolio.
  active     = merchants of the scope with at least one pickup in the month.

Usage: closed_figures(folder) -> dict; python scripts/closed_month.py data/history/2026-11  (prints the figures)
"""
import json, pathlib, sys


def _ratio(n, d):
    return n / d if d else None


def closed_figures(folder):
    folder = pathlib.Path(folder)
    O = json.load(open(folder / 'org_final.json', encoding='utf-8'))
    D = json.load(open(folder / 'new_data_oct.json', encoding='utf-8'))
    asp = json.load(open(folder / 'merchant_asp.json'))                  # per merchant: [revenue, vas, delivered, prev revenue, prev vas, prev delivered]
    rows = {}                                                            # every merchant of the month: id -> mtd (whole month: the month is closed)
    am_rows = {}
    for name, a in D['ams'].items():
        am_rows[name] = [m['id'] for m in a['merchants']]
        for m in a['merchants']: rows[m['id']] = m.get('mtd') or 0
    in_portfolio = set(rows)
    for g in (D.get('vpExtra') or {}).values():
        for m in g['merchants']: rows.setdefault(m['id'], m.get('mtd') or 0)
    for m in (D.get('salesExtra') or {}).get('merchants', []): rows.setdefault(m['id'], m.get('mtd') or 0)
    sales_ids = lambda s: [x[0] for x in (s.get('newList') or []) + (s.get('cohortList') or []) + (s.get('reactList') or [])]

    def am_sums(ams):
        z = dict(aspNum=0, aspDen=0, retKept=0, retBase=0)
        for a in ams:
            for k in z: z[k] += (a.get('a') or {}).get(k) or 0
        return z

    def fig(ams, sales, ids):
        z = am_sums(ams)
        sales_only = not ams and bool(sales)
        if sales_only:
            nr = sum((s.get('a') or {}).get('newRevenue') or 0 for s in sales); nd = sum((s.get('a') or {}).get('newDelivered') or 0 for s in sales)
            a_ = _ratio(nr, nd)
        else:
            a_ = _ratio(z['aspNum'], z['aspDen'])
        ids = list(dict.fromkeys(ids))
        return dict(pickups=sum(rows.get(i, 0) for i in ids), active=sum(1 for i in ids if rows.get(i, 0) > 0), merchants=len(ids),
                    asp=a_, retention=None if sales_only else _ratio(z['retKept'], z['retBase']))

    ams, sales = O['ams'], O['sales']
    out = dict(key=folder.name, asOf=O.get('asOf'), ams={}, tls={}, teams={}, vp=None)
    for a in ams:
        out['ams'][a['name']] = fig([a], [], am_rows.get(a['name'], []))
    for t in O['tls']:
        a_ = [a for a in ams if a.get('tlId') == t['id']]; s_ = [s for s in sales if s.get('tlId') == t['id']]
        ids = [i for a in a_ for i in am_rows.get(a['name'], [])] + [i for s in s_ for i in sales_ids(s)]
        out['tls'][t['name']] = fig(a_, s_, ids)
    for h in O['heads']:
        a_ = [a for a in ams if a.get('headId') == h['id']]; s_ = [s for s in sales if s.get('headId') == h['id']]
        ids = [i for a in a_ for i in am_rows.get(a['name'], [])] + [i for s in s_ for i in sales_ids(s) if i not in in_portfolio]
        out['teams'][h['team']] = fig(a_, s_, ids)
    v = fig(ams, sales, list(rows))
    rev = sum(x[0] for x in asp.values()); dlv = sum(x[2] for x in asp.values())
    v['aspAll'] = _ratio(rev, dlv)
    out['vp'] = v
    return out


if __name__ == '__main__':
    print(json.dumps(closed_figures(sys.argv[1]), indent=1)[:4000])
