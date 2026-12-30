"""Build the pricing store (data/pricing_store.b64) used by the Pricing calculator and the Pricing tab.

Input  : the Merchant Pricing Simulator export (one JSON with a "files" map: data/index.json, data/pricing.json,
         data/legs_net.json, data/peers.json, data/industry.json, data/s0..s47.json).
Output : data/pricing_store.b64 = base64(gzip(JSON)) with
           asof, months, fields        -- record layout, "a" follows "fields"
           idx   {ato_charge_rate, pack_rev_per_order, comp_per_order, cost_defaults, mains}
           cost  {id: [fm_per_order, lm_fixed_per_order, materials_per_order]}   from the profitability file
           plan  {id: current plan code}
           main  {id: main account id}
           net   {mm, pick, drop}      middle-mile legs and cost per governorate
           pricing {plans, card}       the rate card, ~295 plans
           m     {id: {month: record}} merchant-month records (a, g, L, P, Y, D, T, Z, X)
           seg   {id: segment}
           ind   {tags, combos, acc: {id: combo index}}   industries (New merchant tab, merchant data)
           peers {months, bands, fields, data: {band: {industry combo: {mains, O, plans: {plan: [13 values]}}}}}
                 main accounts grouped by monthly orders, last 3 months (New merchant: peer reference). The no-cost pack
                 zeroes the cost values (file_cost, mm_cost, comp), so peers' GM2 cannot be computed from it.

Usage:
    python scripts/build_pricing.py --export <simulator_export.json> [--ids data/roster_ids.json] [--months 2026-10]

--ids   keep only these merchants (a JSON list of business ids, or the roster file). Without it every merchant is kept
        and the store is far larger than the app needs.
--months keep only these months. The calculator needs one month; the Pricing tab compares three.
Rate card: always from the table mart.v_pricing_rate_card (plus dim.pricing_transit_costs), never from the export (the export's
         rate card is a copy of the old pricing Google Sheet). Give either --rate-db (needs the REDSHIFT_* variables) or
         --rate-file + --transit-file + --asof (saved results of sql/pull_pricing_rate_card_packed.sql and sql/pull_pricing_transit_packed.sql).
         The rate card is built by scripts/refresh_pricing.py.

Added on 2026-12-06 (see docs/DATA_SOURCES.md, "Simulator fixes of 2026-12-06"):
--fees FILE [FILE ...]  saved results of sql/pull_pricing_fee_counts.sql (one per month). Adds the fields ato_att, zone_n, cod_n to every
         merchant-month record and an "XC" key (extra COD fee per parameter set). A record of a month that has no fee file keeps the old fee
         calculation; a merchant missing from a fee file gets 0 counts for that month.
--plan-fees FILE  saved result of sql/pull_pricing_plan_fees.sql: MAX() per plan of the zone fee, extra COD fee, COD fee and allow to open
         parameters. They replace the values the rate card took from the plan's first row.
--month-cost FILE --month-cost-from YYYY-MM  saved result of sql/pull_pricing_month_cost.sql: per-account first mile, last mile fixed and
         packaging materials per order, and the month's network rates, for every month from --month-cost-from on (store.month_cost).

STATUS: the export is produced outside this repo. docs/DATA_SOURCES.md records which of its inputs have no mart
source; jobs/refresh_payload.py should replace this script once those sources are agreed.
"""
import argparse, base64, gzip, json, pathlib, sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
DATA = ROOT / 'data'

# keys of a merchant-month record that the engine reads (see src/m11_pricing.jsx, PRC_ENG.combine)
REC_KEYS = ('a', 'g', 'L', 'P', 'Y', 'D', 'T', 'Z', 'X')


def load_export(path):
    d = json.load(open(path, encoding='utf-8'))
    f = d.get('files') or {}
    if 'data/index.json' not in f:
        sys.exit('not a simulator export: no files["data/index.json"] in ' + str(path))
    return d, f


def merge_shards(files):
    """s0..sN -> one {id: {month: record}} map."""
    out = {}
    for name, blob in files.items():
        if not name.startswith('data/s') or not name.endswith('.json'):
            continue
        for mid, months in blob.items():
            out.setdefault(mid, {}).update(months)
    return out


def strip_cost(store):
    """Remove everything GM2 can be computed from, for an account-manager / sales deployment.

    Hiding cost in the UI is not a control: the pack is downloaded into the browser. This produces a
    second pack that physically cannot produce a cost or a GM2 figure, so the API can serve it to AM
    and sales sessions and the full pack to the VP, heads and team leaders.

    Revenue and ASP still work: they need the rate card and the order mix, not the cost rates.
    """
    store['cost'] = {}                       # per-merchant first mile / last mile fixed / materials
    store.pop('month_cost', None)            # 2026-12-06: the month's cost from data_dev.gm_merchant_monthly
    store.pop('month_cost_from', None)
    store['cost_overrides'] = {}             # the owner's saved cost edits
    store['idx']['cost_defaults'] = {}       # network cost rates
    store['idx']['comp_per_order'] = None    # compensation per order
    store['net'] = {'mm': {}}                # middle-mile cost per governorate (legs are cost data too)
    i_comp, i_comp3 = store['fields'].index('comp'), store['fields'].index('comp_3m')
    for by_month in store['m'].values():
        for rec in by_month.values():
            rec['a'] = list(rec['a'])
            rec['a'][i_comp] = 0
            rec['a'][i_comp3] = 0
            rec.pop('L', None)               # middle-mile legs
    if store.get('peers'):                    # peers: file cost, middle-mile cost and compensation per plan are cost data
        pf = store['peers']['fields']
        zero = [pf.index(k) for k in ('file_cost', 'mm_cost', 'comp') if k in pf]
        for by_ind in store['peers']['data'].values():
            for g in by_ind.values():
                g.pop('mm', None)
                for v in g['plans'].values():
                    for i in zero:
                        v[i] = 0
    store['margin'] = False
    return store


def read_lines(path):
    """A saved packed result: a JSON list of lines, a redshift tool result ({"rows": [{bucket, n, packed}]}) or a Metabase result
    ({"data": {"rows": [[src, bucket, n, packed]]}}). Returns the '~' lines, in bucket order, after checking each bucket's count."""
    d = json.load(open(path, encoding='utf-8'))
    if isinstance(d, list) and (not d or isinstance(d[0], str)):
        return d
    rows = d['rows'] if 'rows' in d else d['data']['rows']
    rows = [(int(x['bucket']), int(x['n']), x['packed']) if isinstance(x, dict) else (int(x[1]), int(x[2]), x[3]) for x in rows]
    out = []
    for b, n, packed in sorted(rows):
        part = packed.split('^') if packed else []
        assert len(part) == n, 'bucket %d of %s: %d lines, expected %d' % (b, path, len(part), n)
        out += part
    return out


def add_fees(store, files):
    """2026-12-06: order-level fee counts from public.deliveries (sql/pull_pricing_fee_counts.sql)."""
    by = {}
    for f in files:
        for ln in read_lines(f):
            a = ln.split('~')
            assert len(a) == 6, ln[:80]
            by.setdefault(a[1], {})[a[0]] = (int(a[2]), int(a[3]), int(a[4]), a[5])
    for k in ('ato_att', 'zone_n', 'cod_n'):
        if k not in store['fields']:
            store['fields'].append(k)
    n_f = len(store['fields'])
    for mid, by_month in store['m'].items():
        for mo, rec in by_month.items():
            if mo not in by:
                continue                      # no fee file for this month: the old calculation stays
            ato, zone, cod, xc = by[mo].get(mid, (0, 0, 0, ''))
            a = list(rec['a'])[:n_f - 3]
            rec['a'] = a + [ato, zone, cod]
            rec['XC'] = xc
    old = (store.get('fees') or {}).get('months') or []
    store['fees'] = {'source': 'public.deliveries (sql/pull_pricing_fee_counts.sql)', 'months': sorted(set(old) | set(by))}
    return sorted(by)


def add_plan_fees(store, path):
    """2026-12-06: plan fee parameters, MAX() per plan (sql/pull_pricing_plan_fees.sql). Same code as scripts/refresh_pricing.py."""
    import refresh_pricing as RP
    n = RP.apply_plan_fees(store['pricing']['card'], RP.plan_fee_rows(path))
    store['plan_fees_source'] = 'mart.v_pricing_rate_card, MAX() per plan (sql/pull_pricing_plan_fees.sql)'
    return n


def add_month_cost(store, path, start):
    """Cost per month from data_dev.gm_merchant_monthly (sql/pull_pricing_month_cost.sql), for months from `start` on.
    2026-12-06: first mile, last mile fixed and packaging materials per account; network rates for the other lines.
    2026-12-13: every cost line per account, so an existing merchant's cost is its own row of the table (cost_per_merchant):
    store.month_cost[month].cost[id] = per order [fm, lm fixed, materials (fixed + sold), mm, lm variable, hub, communication,
    reverse, cash collection, compensation]. The month's network rates (defaults) stay for accounts without a row and new merchants."""
    keep = set(store['name']) | set(store['main'].values())
    acc = {}
    for ln in read_lines(path):
        a = ln.split('~')
        assert len(a) in (14, 17), ln[:80]
        mid, mo = a[0], a[1]
        if mo < start:
            continue
        v = [float(x or 0) for x in a[2:]] + [0.0] * (17 - len(a))
        m = acc.setdefault(mo, {'cost': {}, 'S': [0.0] * 15})
        m['S'] = [x + y for x, y in zip(m['S'], v)]
        o = v[0]
        if o > 0 and mid in keep:
            fm, lmf, matf, lmv, hub, comm, rev, codc, mm, mats, comp = v[4], v[5], v[6], v[7], v[8], v[9], v[10], v[11], v[12], v[13], v[14]
            m['cost'][mid] = [round(x / o, 6) for x in (fm, lmf, matf + mats, mm, lmv, hub, comm, rev, codc, comp)]
    out = {}
    for mo, m in acc.items():
        o, succ, ret, cod_amt, fm, lmf, mat, lmv, hub, comm, rev, codc, mm, mats, comp = m['S']
        out[mo] = {'source': 'data_dev.gm_merchant_monthly, period ' + mo + '-01',
                   'defaults': {'lm_var_per_success': lmv / succ if succ else None, 'hub': hub / o if o else None, 'comm': comm / o if o else None,
                                'reverse_per_rto': rev / ret if ret else None, 'cod_pct': codc / cod_amt if cod_amt else None,
                                'fm_per_order_default': fm / o if o else None, 'lm_fixed': lmf / o if o else None,
                                'mat_per_order_default': (mat + mats) / o if o else None,
                                'mm_per_order': mm / o if o else None, 'comp_per_order': comp / o if o else None},
                   'totals': {'orders': o, 'cost': round(fm + lmf + mat + lmv + hub + comm + rev + codc + mm + mats + comp, 2), 'compensation': round(comp, 2)},
                   'cost': m['cost'], 'accounts': len(m['cost'])}
    store['month_cost'] = out
    store['month_cost_from'] = start
    return out


def _num(v, digits=2):
    """A value as the simulator stores it: an integer when whole, else rounded to `digits` decimals."""
    x = round(float(v or 0), digits)
    return int(x) if x.is_integer() else x


def _fmt(v, digits=2):
    """A number as text without trailing zeros (the simulator's "S:1309229|R:279801.5" strings)."""
    return ('%.*f' % (digits, round(float(v), digits))).rstrip('0').rstrip('.')


_TOKEN = __import__('re').compile(r'^[SFRECKGPO][0-7][0-7][NLXWBH][01][RYGN-][0-9]+$')   # an order mix token, e.g. S11N0-36


def add_month_records(store, rec_files, mix_files, month):
    """2026-12-30: one month of merchant-month records from the warehouse, the same fields as the Merchant Pricing Simulator data.
    rec_files: saved results of sql/pull_pricing_month_records.sql (all parts), mix_files: of sql/pull_pricing_order_mix.sql.
    Each account gets store.m[id][month] = {a: the 47 fields, g: order mix, L: legs, P: plans, Y: shipping by type, D: RTO discount groups,
    Z: drop-off zone fees, X: cash on delivery above each extra COD limit}, and its name, main account, segment and current plan are
    refreshed (accounts new in that month are added). The month goes to the front of store.months.
    Checks (stop the build when they fail): every account has both parts; the four customer colours add up to the orders and the
    returns; the order mix adds up to the orders; the shipping by type adds up to ship_rev."""
    n47 = 47
    F = store['fields']
    assert F[:n47][0] == 'orders' and F[:n47][n47 - 1] == 'rm_flex_parcels', 'unexpected field list in the pack'
    ix = {f: i for i, f in enumerate(F[:n47])}
    recs, mix = {}, {}
    for f in rec_files:
        for ln in read_lines(f):
            a = ln.split('~')
            assert len(a) == 2 + n47 + 8, ('month records line has %d fields' % len(a), ln[:60])
            assert a[1] == month, ('month records of %s in a %s build' % (a[1], month))
            recs[a[0]] = a
    for f in mix_files:
        for ln in read_lines(f):
            a = ln.split('~')
            assert len(a) == 6, ('order mix line has %d fields' % len(a), ln[:60])
            assert a[1] == month, ('order mix of %s in a %s build' % (a[1], month))
            mix[a[0]] = a
    only_r, only_m = set(recs) - set(mix), set(mix) - set(recs)
    assert not only_r and not only_m, 'accounts in one part only: %d records, %d order mix' % (len(only_r), len(only_m))
    new = 0
    tot = {'accounts': 0, 'orders': 0, 'ship_rev': 0.0, 'before_vat': 0.0}
    for sid, a in recs.items():
        vals = [_num(x) for x in a[2:2 + n47]]
        plans, legs, xc, name, plan, main, main_name, seg = a[2 + n47:]
        _, _, g, y, d, z = mix[sid]
        o = vals[ix['orders']]
        assert sum(vals[ix[k]] for k in ('o_r', 'o_y', 'o_g', 'o_n')) == o, ('colours do not add up to the orders', sid)
        assert sum(vals[ix[k]] for k in ('r_r', 'r_y', 'r_g', 'r_n')) == vals[ix['rto_orders']], ('colours do not add up to the returns', sid)
        toks = [t for t in g.split(' ') if t]
        bad = [t for t in toks if not _TOKEN.match(t)]
        assert not bad, ('order mix token not in the form type, pickup zone, drop-off zone, size, bundle, colour, orders', sid, bad[:3])
        assert sum(int(t[6:]) for t in toks) == o, ('order mix does not add up to the orders', sid)
        yv = {}
        for kv in (y or '').split('|'):
            if kv:
                k, v = kv.split(':', 1)
                yv[k] = float(v)
        assert abs(sum(yv.values()) - vals[ix['ship_rev']]) < 0.05 + 1e-7 * abs(vals[ix['ship_rev']]), ('shipping by type does not add up', sid)
        dd = []
        for grp in (d or '').split('|'):
            if grp:
                k, n, rq, rd = grp.split(':')
                dd.append(':'.join([k, n, _fmt(rq, 6), _fmt(rd, 6)]))
        zv = []
        for kv in (z or '').split('|'):
            if kv:
                k, v = kv.split(':', 1)
                zv.append(k + ':' + _fmt(v))
        rec = {'a': vals, 'g': g, 'L': legs, 'P': plans, 'Y': '|'.join(k + ':' + _fmt(v) for k, v in sorted(yv.items())),
               'D': '|'.join(dd), 'Z': '|'.join(sorted(zv))}
        if xc:
            rec['X'] = xc
        if sid not in store['m']:
            new += 1
        store['m'].setdefault(sid, {})[month] = rec
        if name.strip():
            store['name'][sid] = name.strip()
        else:
            store['name'].setdefault(sid, sid)
        store['main'][sid] = main or sid
        if plan.strip():
            store['plan'][sid] = plan.strip()
        if seg.strip():
            store['seg'][sid] = seg.strip()
        if main_name.strip():
            store['idx'].setdefault('mains', {})[main or sid] = main_name.strip()
        tot['accounts'] += 1
        tot['orders'] += o
        tot['ship_rev'] += vals[ix['ship_rev']]
        tot['before_vat'] += vals[ix['before_vat']]
    store['months'] = sorted(set(store['months']) | {month}, reverse=True)
    store.setdefault('records', {})[month] = {'source': 'public.deliveries and others (sql/pull_pricing_month_records.sql, sql/pull_pricing_order_mix.sql)',
                                              'accounts': tot['accounts'], 'orders': tot['orders']}
    tot['new_accounts'] = new
    return tot


def add_industries(store, upload_file, list_file, read):
    """2026-12-30: industries from the "Merchant Mapping - System Upload" sheet (commercial team): tab "System upload"
    (Business ID, Business Name, Industry, Sub-industry) and tab "Industries and subs" (the list, in its order).
    store.ind = {tags: industries, combos: one per industry, subs: sub-industries, acc: {id: industry index}, sub: {id: sub-industry index}}.
    An account not in the sheet takes its main account's industry; accounts with neither are not set.
    Returns (accounts set, accounts in the sheet that are in the pack)."""
    rows = json.load(open(upload_file, encoding='utf-8'))
    rows = rows['values'] if isinstance(rows, dict) else rows
    lst = json.load(open(list_file, encoding='utf-8'))
    lst = lst['values'] if isinstance(lst, dict) else lst
    tags, subs, sub_of, cur = [], [], {}, None
    assert [c.strip() for c in lst[0][:2]] == ['Industry', 'Sub-industry'], 'unexpected industries list header'
    for r in lst[1:]:
        r = list(r) + ['', '']
        if r[0].strip():
            cur = r[0].strip()
            tags.append(cur)
        if r[1].strip():
            subs.append(r[1].strip())
            sub_of[r[1].strip()] = cur
    head = [c.strip() for c in rows[0][:4]]
    assert head == ['Business ID', 'Business Name', 'Industry', 'Sub-industry'], 'unexpected System upload header: %r' % head
    own, own_sub = {}, {}
    for r in rows[1:]:
        r = list(r) + [''] * 4
        bid, ind, sub = r[0].strip(), r[2].strip(), r[3].strip()
        if not bid:
            continue
        assert ind in tags, 'industry %r of %s is not in the list' % (ind, bid)
        assert sub in sub_of and sub_of[sub] == ind, 'sub-industry %r of %s is not under %r' % (sub, bid, ind)
        own[bid], own_sub[bid] = tags.index(ind), subs.index(sub)
    acc, sub = {}, {}
    for sid in set(store['m']) | set(store['main'].values()):
        src = sid if sid in own else (store['main'].get(sid) or sid)
        if src in own:
            acc[sid], sub[sid] = own[src], own_sub[src]
    store['ind'] = {'asof': read, 'source': 'Merchant Mapping - System Upload (tabs "System upload" and "Industries and subs"), read ' + read,
                    'tags': tags, 'combos': [[i] for i in range(len(tags))], 'subs': subs, 'acc': acc, 'sub': sub}
    return len(acc), len(set(own) & set(store['m']))


PEER_FIELDS = ['orders', 'rto_orders', 'revenue', 'file_cost', 'mm_cost', 'cod_amt', 'comp', 'ato_flagged', 'flexship_paid', 'insurance',
               'next_day', 'ato_charged', 'main_accounts']


def build_peers(store, months):
    """2026-12-30: peer groups for the New merchant tab (Selected peer KPIs), rebuilt from the pack's merchant-month records.
    Main accounts (all their accounts added up) are grouped by their orders that month, over `months`, and by the main account's industry
    (store.ind; "x" = no industry). Same rules as the Merchant Pricing Simulator's peers: rebuilding its own peers this way gave the same
    orders, returns, ATO, flexship, insurance, next day and main-account counts in every group (checked 2026-12-30).
    The order totals sit under one entry "*" (the per-plan split was only used by the old peer reference box)."""
    bands = (store.get('peers') or {}).get('bands')
    assert bands, 'the pack has no peer volume groups (store.peers.bands)'
    F = {f: i for i, f in enumerate(store['fields'])}
    acc = (store.get('ind') or {}).get('acc', {})
    def band_of(o):
        b = None
        for i, (lo, hi) in enumerate(bands):
            if lo <= o <= hi:
                b = i
        return b
    data, mains = {}, {}
    for mo in months:
        by_main = {}
        for sid, recs in store['m'].items():
            r = recs.get(mo)
            if not r:
                continue
            a = r['a']
            t = by_main.setdefault(store['main'].get(sid) or sid, [0.0] * 9)
            for i, k in enumerate(('orders', 'rto_orders', 'before_vat', 'cod_amt', 'ato_flag', 'flex_coll', 'ins_n', 'exp_n', 'ato_chg')):
                t[i] += float(a[F[k]] or 0)
        for m, t in by_main.items():
            o = t[0]
            b = band_of(o) if o > 0 else None
            if b is None:
                continue
            c = acc.get(m)
            key = (str(b), 'x' if c is None else str(c))
            g = data.setdefault(key, [0.0] * 13)
            g[0] += o; g[1] += t[1]; g[2] += t[2]; g[5] += t[3]; g[7] += t[4]; g[8] += t[5]; g[9] += t[6]; g[10] += t[7]; g[11] += t[8]; g[12] += 1
            mains.setdefault(key, set()).add(m)
    out = {}
    for (b, c), g in data.items():
        out.setdefault(b, {})[c] = {'mains': len(mains[(b, c)]), 'O': int(g[0]), 'plans': {'*': [round(x, 2) for x in g]}}
    store['peers'] = {'asof': store.get('asof'), 'months': list(months), 'bands': bands, 'fields': PEER_FIELDS, 'data': out}
    return sum(len(v) for v in out.values())


def build(export_path, keep_ids=None, keep_months=None):
    d, f = load_export(export_path)
    idx = f['data/index.json']
    pricing = f['data/pricing.json']
    net = f['data/legs_net.json']
    recs = merge_shards(f)

    months = [m for m in idx['months'] if not keep_months or m in keep_months]
    if not months:
        sys.exit('no months left after --months filter; export has ' + ', '.join(idx['months']))

    # index.merchants rows: [id, name, main, segment, plan, ?, [fm, lmf, mat], flags, orders_total, [per-month orders]]
    cost, plan, main, name, seg = {}, {}, {}, {}, {}
    for row in idx['merchants']:
        mid = row[0]
        if keep_ids is not None and mid not in keep_ids:
            continue
        name[mid] = row[1]
        main[mid] = row[2]
        plan[mid] = row[4]
        seg[mid] = row[3]
        if isinstance(row[6], list) and len(row[6]) >= 3:
            cost[mid] = [round(float(x), 6) for x in row[6][:3]]

    keep = set(name)
    m = {}
    for mid, by_month in recs.items():
        if mid not in keep:
            continue
        kept = {}
        for mo in months:
            r = by_month.get(mo)
            if r:
                kept[mo] = {k: r[k] for k in REC_KEYS if k in r}
        if kept:
            m[mid] = kept

    store = {
        'asof': idx.get('asof'),
        'pricing_asof': pricing.get('asof'),
        'months': months,
        'fields': idx['fields'],
        'idx': {
            'ato_charge_rate': idx['ato_charge_rate'],
            'pack_rev_per_order': idx['pack_rev_per_order'],
            'comp_per_order': idx['comp_per_order'],
            'cost_defaults': idx['cost_defaults'],
            'mains': {k: v for k, v in idx.get('mains', {}).items() if k in keep or k in set(main.values())},
        },
        'cost': cost,
        'plan': plan,
        'main': main,
        'name': name,
        'net': net,
        'm': m,
        'seg': seg,
        'pricing': {'plans': pricing['plans'], 'card': pricing['card']},
        # cost overrides the simulator's owner saved outside the rate card (see docs/DATA_SOURCES.md)
        'cost_overrides': (d.get('owner_cost_changes') or {}).get('settings/costs') or {},
        'margin': True,
    }
    ind = f.get('data/industry.json')
    if ind:                                   # industries of the kept accounts and their main accounts
        wanted = keep | set(main.values())
        store['ind'] = {'asof': ind.get('asof'), 'tags': ind['tags'], 'combos': ind['combos'],
                        'acc': {k: v for k, v in ind['acc'].items() if k in wanted}}
    peers = f.get('data/peers.json')
    if peers:                                 # aggregates over every main account (no merchant detail), kept whole
        store['peers'] = {k: peers[k] for k in ('asof', 'months', 'bands', 'fields', 'data') if k in peers}
    return store, len(m)


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--export', required=True, help='Merchant Pricing Simulator export JSON')
    ap.add_argument('--ids', help='JSON list of business ids to keep (default: all)')
    ap.add_argument('--months', nargs='*', help='months to keep, e.g. 2026-10 (default: all in the export)')
    ap.add_argument('--out', default=str(DATA / 'pricing_store.b64'))
    ap.add_argument('--with-cost', action='store_true',
                    help='keep cost and GM2 in the pack. DEFAULT is revenue and ASP only: AMs and sales must not see cost or GM2, '
                         'and a pack that contains cost can be read by anyone who opens the portal')
    ap.add_argument('--no-cost', action='store_true', help='kept for compatibility: this is now the default')
    ap.add_argument('--rate-db', action='store_true', help='read the rate card from Redshift (mart.v_pricing_rate_card)')
    ap.add_argument('--rate-file', help='saved result of sql/pull_pricing_rate_card_packed.sql')
    ap.add_argument('--transit-file', help='saved result of sql/pull_pricing_transit_packed.sql')
    ap.add_argument('--asof', help='with --rate-file: max(loaded_at) of mart.v_pricing_rate_card, YYYY-MM-DD')
    ap.add_argument('--fees', nargs='*', help='saved results of sql/pull_pricing_fee_counts.sql (2026-12-06)')
    ap.add_argument('--plan-fees', help='saved result of sql/pull_pricing_plan_fees.sql (2026-12-06)')
    ap.add_argument('--month-cost', help='saved result of sql/pull_pricing_month_cost.sql (2026-12-06)')
    ap.add_argument('--month-cost-from', default='2026-10', help='first month that uses --month-cost (default 2026-10)')
    a = ap.parse_args()
    if not (a.rate_db or (a.rate_file and a.asof)):
        sys.exit('the rate card must come from mart.v_pricing_rate_card: pass --rate-db, or --rate-file, --transit-file and --asof')
    sys.path.insert(0, str(ROOT / 'scripts'))
    import refresh_pricing as RP

    ids = None
    if a.ids:
        raw = json.load(open(a.ids, encoding='utf-8'))
        ids = set(raw if isinstance(raw, list) else raw.keys())

    store, n = build(a.export, ids, set(a.months) if a.months else None)
    # replace the export's rate card (a copy of the old Google Sheet) with the table's
    rate, transit = RP.fetch() if a.rate_db else RP.from_files(a.rate_file, a.transit_file, a.asof)
    card, skipped = RP.build(rate, transit, store['pricing'].get('card'))
    store['pricing'] = {'plans': card['plans'], 'card': card['card']}
    store['pricing_asof'] = card['asof']
    store['pricing_source'] = 'mart.v_pricing_rate_card'
    print('rate card: %d plans from mart.v_pricing_rate_card, loaded %s%s'
          % (len(card['plans']), card['asof'], ' · origin dependent prices with no transit cost: %d' % len(skipped) if skipped else ''))
    if a.plan_fees:
        print('plan fees: %d plans (MAX per plan)' % add_plan_fees(store, a.plan_fees))
    if a.fees:
        print('fee counts: months %s' % ', '.join(add_fees(store, a.fees)))
    if a.month_cost:
        mc = add_month_cost(store, a.month_cost, a.month_cost_from)
        print('month cost: %s' % ', '.join('%s (%d accounts)' % (k, v['accounts']) for k, v in sorted(mc.items())))
    a.no_cost = not a.with_cost
    if a.no_cost:
        store = strip_cost(store)
    raw = json.dumps(store, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
    packed = base64.b64encode(gzip.compress(raw, 9)).decode('ascii')
    pathlib.Path(a.out).write_text(packed, encoding='utf-8')
    print('merchants %d · months %s · %s · raw %.1f MB · gzip+b64 %.1f MB · %s'
          % (n, ','.join(store['months']), 'NO COST (revenue and ASP only)' if a.no_cost else 'with cost and GM2',
             len(raw) / 1e6, len(packed) / 1e6, a.out))
