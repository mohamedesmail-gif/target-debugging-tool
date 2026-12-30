"""Add the 2026-12-06 simulator inputs to an existing pricing pack, without rebuilding it from the export.

Adds (the same functions build_pricing.py uses for a full build):
  --plan-fees  fee parameters per plan, MAX() over the plan's rate card rows (sql/pull_pricing_plan_fees.sql)
  --fees       order-level fee counts per merchant and month from public.deliveries (sql/pull_pricing_fee_counts.sql)
  --month-cost the month's cost from data_dev.gm_merchant_monthly for months from --month-cost-from on (sql/pull_pricing_month_cost.sql).
               Never kept in a pack without cost (store.margin == False): that pack must not carry cost data.
  --mm         middle-mile cost per leg per governorate and month, {"YYYY-MM": {governorate: rate}} (sql/pull_pricing_mm_governorate.sql),
               kept as month_cost[YYYY-MM].mm (2026-12-19). Same rule: never in a pack without cost.
  --bands      the 2027 price plan bands (scripts/build_plan_bands.py), kept as store.bands (2026-12-30). No cost in it: both packs.
  --records / --mix / --month  one month of merchant-month records (sql/pull_pricing_month_records.sql and sql/pull_pricing_order_mix.sql,
               every part of each) added to store.m; the month goes to the front of store.months (2026-12-30, November 2026).
  --industries / --industries-list / --industries-read  the "System upload" and "Industries and subs" tabs of the Merchant Mapping - System
               Upload sheet, as saved Sheets API values, and the date they were read: replaces store.ind (2026-12-30).
  --peers-months N  rebuilds the peer groups (Selected peer KPIs) from the latest N months of records (default 3) with the pack's
               industries; done whenever --records or --industries is given.
  --no-cost-out FILE  also writes the pack without cost (scripts/build_pricing.py strip_cost) to FILE: build the full pack, then derive
               the standard pack from it, so both always hold the same months and merchants.
Order of the steps: plan fees, records, fees, month cost, middle mile, industries, peers, bands.

Usage:
  python3 scripts/patch_pricing_pack.py --pack data/pricing_store_full.b64 --plan-fees data/pricing_source/plan_fees.json \
      --fees fees_2026-08.json fees_2026-09.json fees_2026-10.json --month-cost month_cost.json [--out same file]
Check after: node tests/pricing.mjs (current plan re-simulated vs actual) and node tests/simulator.mjs.
"""
import argparse, base64, gzip, json, pathlib, sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import build_pricing as B


def load(path):
    return json.loads(gzip.decompress(base64.b64decode(pathlib.Path(path).read_text().strip())))


def save(store, path):
    raw = json.dumps(store, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
    pathlib.Path(path).write_text(base64.b64encode(gzip.compress(raw, 9)).decode('ascii'), encoding='utf-8')
    return len(raw)


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--pack', required=True)
    ap.add_argument('--out')
    ap.add_argument('--plan-fees')
    ap.add_argument('--fees', nargs='*')
    ap.add_argument('--month-cost')
    ap.add_argument('--month-cost-from', default='2026-09')
    ap.add_argument('--mm')
    ap.add_argument('--bands', help='2027 price plan bands from scripts/build_plan_bands.py (2026-12-30)')
    ap.add_argument('--records', nargs='*', help='saved results of sql/pull_pricing_month_records.sql, every part (2026-12-30)')
    ap.add_argument('--mix', nargs='*', help='saved results of sql/pull_pricing_order_mix.sql, every part (2026-12-30)')
    ap.add_argument('--month', help='with --records: the month, YYYY-MM')
    ap.add_argument('--industries', help='"System upload" tab of the Merchant Mapping - System Upload sheet (Sheets API values JSON)')
    ap.add_argument('--industries-list', help='"Industries and subs" tab of the same sheet (Sheets API values JSON)')
    ap.add_argument('--industries-read', help='date the sheet was read, YYYY-MM-DD')
    ap.add_argument('--peers-months', type=int, default=3)
    ap.add_argument('--no-cost-out', help='also write the pack without cost to this file')
    a = ap.parse_args()
    st = load(a.pack)
    if a.plan_fees:
        print('plan fees: %d plans' % B.add_plan_fees(st, a.plan_fees))
    if a.records:
        assert a.mix and a.month, '--records needs --mix and --month'
        t = B.add_month_records(st, a.records, a.mix, a.month)
        print('records %s: %d accounts (%d new), %s orders, shipping fee %s, before VAT %s; months now %s' % (
            a.month, t['accounts'], t['new_accounts'], format(int(t['orders']), ','), format(round(t['ship_rev']), ','),
            format(round(t['before_vat']), ','), ', '.join(st['months'])))
    if a.fees:
        print('fee counts: months %s' % ', '.join(B.add_fees(st, a.fees)))
    if a.month_cost:
        if st.get('margin') is False:
            print('month cost: skipped (pack without cost)')
        else:
            mc = B.add_month_cost(st, a.month_cost, a.month_cost_from)
            print('month cost: %s' % ', '.join('%s (%d accounts)' % (k, v['accounts']) for k, v in sorted(mc.items())))
    if a.mm:
        if st.get('margin') is False:
            print('mm rates: skipped (pack without cost)')
        else:
            mm = json.load(open(a.mm))
            for k, rates in sorted(mm.items()):
                if k in st.get('month_cost', {}):
                    st['month_cost'][k]['mm'] = {g: round(float(v), 6) for g, v in rates.items()}
                    print('mm rates: %s (%d governorates)' % (k, len(rates)))
    if a.industries:
        assert a.industries_list and a.industries_read, '--industries needs --industries-list and --industries-read'
        n_set, n_sheet = B.add_industries(st, a.industries, a.industries_list, a.industries_read)
        print('industries: %d industries, %d sub-industries; %d accounts set (%d of them in the sheet)' % (
            len(st['ind']['tags']), len(st['ind']['subs']), n_set, n_sheet))
    if a.records or a.industries:
        months = sorted(st['months'], reverse=True)[:a.peers_months]
        print('peers: %d groups over %s' % (B.build_peers(st, sorted(months)), ', '.join(sorted(months))))
    if a.bands:
        bd = json.load(open(a.bands, encoding='utf-8'))
        missing = [x['sim'] for x in bd['plans'] if x['sim'] not in st['pricing']['plans']]
        st['bands'] = bd
        print('bands: %d plans in %d bands, read %s%s' % (len(bd['plans']), len(bd['bands']), bd.get('read'), (' (not in the rate card: ' + ', '.join(missing) + ')') if missing else ''))
    n = save(st, a.out or a.pack)
    print('%s · %s · raw %.1f MB' % (a.out or a.pack, 'with cost' if st.get('margin') is not False else 'no cost', n / 1e6))
    if a.no_cost_out:
        assert st.get('margin') is not False, '--no-cost-out needs the full pack'
        n2 = save(B.strip_cost(st), a.no_cost_out)
        print('%s · no cost · raw %.1f MB' % (a.no_cost_out, n2 / 1e6))
