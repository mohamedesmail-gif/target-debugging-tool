"""Add the 2026-12-06 simulator inputs to an existing pricing pack, without rebuilding it from the export.

Adds (the same functions build_pricing.py uses for a full build):
  --plan-fees  fee parameters per plan, MAX() over the plan's rate card rows (sql/pull_pricing_plan_fees.sql)
  --fees       order-level fee counts per merchant and month from public.deliveries (sql/pull_pricing_fee_counts.sql)
  --month-cost the month's cost from data_dev.gm_merchant_monthly for months from --month-cost-from on (sql/pull_pricing_month_cost.sql).
               Never kept in a pack without cost (store.margin == False): that pack must not carry cost data.
  --mm         middle-mile cost per leg per governorate and month, {"YYYY-MM": {governorate: rate}} (sql/pull_pricing_mm_governorate.sql),
               kept as month_cost[YYYY-MM].mm (2026-12-19). Same rule: never in a pack without cost.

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
    a = ap.parse_args()
    st = load(a.pack)
    if a.plan_fees:
        print('plan fees: %d plans' % B.add_plan_fees(st, a.plan_fees))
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
    n = save(st, a.out or a.pack)
    print('%s · %s · raw %.1f MB' % (a.out or a.pack, 'with cost' if st.get('margin') is not False else 'no cost', n / 1e6))
