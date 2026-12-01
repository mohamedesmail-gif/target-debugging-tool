"""Build dist/biz_lookup.json: the business lookup behind the search box of the sales view.

Input : one or more result files of sql/pull_business_lookup.sql, each {"data": {"rows": [[src_name, bucket, n, packed], ...]}}
        (packed = lines "id~name~website~last_pickup~assigned" joined by '^'; see the SQL file for each field).
Output: dist/biz_lookup.json = {"asOf": "<last day with data>", "n": <businesses>, "nAssigned": <assigned>,
        "cols": ["id", "name", "website", "lastPickup", "assigned"], "rows": "<line>\\n<line>..."} (rows kept as one string: small and fast to parse)
Checks: every bucket is present once, each packed row holds n lines, each line has 5 fields, assigned is 0 or 1,
        and an assigned business never carries a last pickup date (the search only says "Assigned" for it).
Run   : python3 scripts/build_biz_lookup.py --as-of 2026-11-30 page1.json [page2.json ...]
"""
import argparse, json, pathlib

ROOT = pathlib.Path(__file__).resolve().parents[1]

def build(files, as_of):
    rows = []
    for f in files: rows += json.load(open(f, encoding='utf-8'))['data']['rows']
    rows.sort(key=lambda r: int(r[1]))
    buckets = [int(r[1]) for r in rows]
    assert buckets == list(range(len(rows))), 'missing or repeated buckets'
    lines = []
    for r in rows:
        part = r[3].split('^'); assert len(part) == int(r[2]), ('bucket', r[1], len(part), r[2]); lines += part
    for ln in lines:
        f = ln.split('~'); assert len(f) == 5 and f[4] in ('0', '1'), ln[:80]
        assert not (f[4] == '1' and f[3]), 'an assigned business carries a last pickup date: ' + f[0]
    n_assigned = sum(1 for ln in lines if ln.endswith('~1'))
    return {'asOf': as_of, 'n': len(lines), 'nAssigned': n_assigned, 'cols': ['id', 'name', 'website', 'lastPickup', 'assigned'], 'rows': '\n'.join(lines)}

if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('--as-of', required=True); ap.add_argument('--out', default=str(ROOT / 'dist' / 'biz_lookup.json')); ap.add_argument('files', nargs='+')
    a = ap.parse_args()
    out = build(a.files, a.as_of)
    json.dump(out, open(a.out, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(a.out, out['n'], 'businesses,', out['nAssigned'], 'assigned,', round(pathlib.Path(a.out).stat().st_size / 1e6, 1), 'MB')
