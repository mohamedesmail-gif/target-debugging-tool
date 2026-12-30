"""Build the 2027 price plan bands for the pricing simulator (New merchant tab, "Price plans for this volume").

Source : the "Price Plans Bands" tab of the Price Increase Tracker Google Sheet
         (https://docs.google.com/spreadsheets/d/1seJTpIpFWqoYjK2BjgxBgH1Rp7k1XQNpYSe-G1M40Nw, tab gid 714977453).
Input  : the tab saved as CSV (File > Download > CSV, with the tab open) or as the Sheets API values JSON ({"values": [[...]]}).
         The table starts at the header row "Band | Parcels a month, from | Parcels a month, to | Plan on the card | Price plan |
         Step in the band | Cairo delivery, new (EGP) | ..."; rows end at the first empty Band cell.
Output : JSON {source, tab, read, bands: [{band, from, to}], plans: [{band, from, to, exception, card, plan, sim, step, cairo, approval}]}
         from / to: parcels a month (to = null: no top). exception = true: "With exception only" (no range, shown with the Red band).
         sim: the plan's name in the rate card (mart.v_pricing_rate_card), which holds the 2027 prices:
              "EGY-5A Dynamic" -> "EGY-5A-Dynamic", any other plan "EGY-3A" -> "EGY-3A-V2".
         approval = true when the step says "needs approval".
Checks : with --pack, every sim plan must be in the pack's rate card, and the sheet's Cairo delivery price must equal the rate card's
         Cairo to Cairo send price (normal size) of the sim plan. Differences are printed; they do not stop the build.
Usage  : python3 scripts/build_plan_bands.py data/pricing_source/plan_bands_sheet.json --read 2026-12-30 \
             --out data/pricing_source/plan_bands_2027.json [--pack data/pricing_store.b64]
Then   : python3 scripts/patch_pricing_pack.py --pack data/pricing_store.b64 --bands data/pricing_source/plan_bands_2027.json
         (and the same for data/pricing_store_full.b64).
"""
import argparse, base64, csv, gzip, json, pathlib, re, sys

SOURCE = 'Price Increase Tracker, tab "Price Plans Bands"'
SHEET = 'https://docs.google.com/spreadsheets/d/1seJTpIpFWqoYjK2BjgxBgH1Rp7k1XQNpYSe-G1M40Nw/edit?gid=714977453'
BANDS = ('Self-Serve', 'Bronze', 'Silver', 'Gold', 'Red')
HEAD = ['Band', 'Parcels a month, from', 'Parcels a month, to', 'Plan on the card', 'Price plan', 'Step in the band', 'Cairo delivery, new (EGP)']


def read_rows(path):
    p = pathlib.Path(path)
    if p.suffix.lower() == '.csv':
        return [r for r in csv.reader(open(p, encoding='utf-8-sig'))]
    d = json.load(open(p, encoding='utf-8'))
    if isinstance(d, list) and d and isinstance(d[0], dict) and 'text' in d[0]:
        d = json.loads(d[0]['text'])
    return d['values']


def num(v):
    v = str(v or '').strip().replace(',', '')
    return int(float(v)) if re.fullmatch(r'-?\d+(\.\d+)?', v) else None


def sim_name(plan):
    plan = plan.strip()
    m = re.fullmatch(r'(.+?)\s+Dynamic', plan, flags=re.I)
    return m.group(1) + '-Dynamic' if m else plan + '-V2'


def parse(rows):
    start = next((i for i, r in enumerate(rows) if [c.strip() for c in r[:len(HEAD)]] == HEAD), None)
    if start is None:
        sys.exit('header row not found: ' + ' | '.join(HEAD))
    plans = []
    for r in rows[start + 1:]:
        r = list(r) + [''] * (len(HEAD) - len(r))
        band = r[0].strip()
        if not band:
            break
        if band not in BANDS:
            sys.exit('unknown band %r in row %r' % (band, r[:7]))
        exception = 'exception' in r[1].lower()
        lo, hi = num(r[1]), num(r[2])
        if not exception and lo is None:
            sys.exit('no "from" volume in row %r' % (r[:7],))
        if not exception and hi is None and r[2].strip().lower() != 'no top':
            sys.exit('"to" volume is neither a number nor "No top" in row %r' % (r[:7],))
        plan = r[4].strip()
        plans.append({'band': band, 'from': None if exception else lo, 'to': None if exception else hi, 'exception': exception,
                      'card': r[3].strip(), 'plan': plan, 'sim': sim_name(plan), 'step': r[5].strip(), 'cairo': num(r[6]),
                      'approval': 'needs approval' in r[5].lower()})
    bands = []
    for b in BANDS:
        rs = [p for p in plans if p['band'] == b and not p['exception']]
        if rs:
            bands.append({'band': b, 'from': min(p['from'] for p in rs), 'to': None if any(p['to'] is None for p in rs) else max(p['to'] for p in rs)})
    return bands, plans


def check(plans, pack):
    st = json.loads(gzip.decompress(base64.b64decode(pathlib.Path(pack).read_text().strip())))
    bad = 0
    for p in plans:
        if p['sim'] not in st['pricing']['plans']:
            print('  CHECK  %-16s -> %-18s not in the rate card of %s' % (p['plan'], p['sim'], pack)); bad += 1
            continue
        pr = price_of(st['pricing'], p['sim'])
        if pr is not None and p['cairo'] is not None and abs(pr - p['cairo']) > 0.005:
            print('  CHECK  %-16s -> %-18s Cairo price %s in the sheet, %s in the rate card' % (p['plan'], p['sim'], p['cairo'], pr)); bad += 1
    print('check against %s: %s' % (pack, 'all %d plans match the rate card' % len(plans) if not bad else '%d difference(s)' % bad))


def price_of(pricing, plan):
    """Cairo (zone 1) to Cairo (zone 1) send price, normal size: element 0 of the plan's price array
    (PRC_ENG.priceIdx in src/pricing_engine.js: type S, pickup zone 1, drop-off zone 1, size N)."""
    arr = pricing['plans'].get(plan)
    return arr[0] if arr else None


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('src', help='the tab as CSV or Sheets API values JSON')
    ap.add_argument('--read', required=True, help='date the tab was read, YYYY-MM-DD')
    ap.add_argument('--out', required=True)
    ap.add_argument('--pack', help='a pricing pack to check the plans and Cairo prices against')
    a = ap.parse_args()
    bands, plans = parse(read_rows(a.src))
    out = {'source': SOURCE, 'sheet': SHEET, 'read': a.read, 'bands': bands, 'plans': plans}
    pathlib.Path(a.out).write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding='utf-8')
    print('%d plans in %d bands -> %s' % (len(plans), len(bands), a.out))
    for b in bands:
        print('  %-10s %s-%s: %s' % (b['band'], format(b['from'], ','), 'no top' if b['to'] is None else format(b['to'], ','),
                                     ', '.join(p['plan'] for p in plans if p['band'] == b['band'] and not p['exception'])))
    ex = [p['plan'] for p in plans if p['exception']]
    if ex:
        print('  exception only: ' + ', '.join(ex))
    if a.pack:
        check(plans, a.pack)
