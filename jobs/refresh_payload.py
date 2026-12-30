"""Refresh job: reads the warehouse and writes dist/payload.json (the only file the app needs besides its code).

Run it on a schedule (EventBridge + ECS task / Lambda container / cron) after the mart tables load:
    pip install redshift_connector openpyxl boto3
    REDSHIFT_HOST=... REDSHIFT_DB=... REDSHIFT_USER=... REDSHIFT_PASSWORD=... [S3_BUCKET=... S3_KEY=payload.json] python jobs/refresh_payload.py --month 2026-10-01
Every query is in sql/ (mart tables, except where docs/DATA_SOURCES.md says otherwise). The pages / ingest / build steps are the same scripts that were
validated against the previous data, so this job only replaces "a person pastes SQL into Metabase" with a database connection.
STATUS: the SQL was run through Metabase; this connection code has NOT been run against the warehouse (no direct connection from the build sandbox).
"""
import argparse, calendar, datetime, json, os, pathlib, subprocess, sys
ROOT = pathlib.Path(__file__).resolve().parents[1]; DATA = ROOT / 'data'; SQL = ROOT / 'sql'; S = ROOT / 'scripts'
sys.path.insert(0, str(S))

def connect():
    import redshift_connector
    return redshift_connector.connect(host=os.environ['REDSHIFT_HOST'], database=os.environ['REDSHIFT_DB'], user=os.environ['REDSHIFT_USER'], password=os.environ['REDSHIFT_PASSWORD'], port=int(os.environ.get('REDSHIFT_PORT', 5439)))

def run(conn, sql):
    cur = conn.cursor(); cur.execute(sql); rows = [[(str(v) if isinstance(v, (datetime.date, datetime.datetime)) else v) for v in r] for r in cur.fetchall()]; cur.close(); return rows

def save(rows, path): json.dump({'data': {'rows': rows}}, open(path, 'w', encoding='utf-8'), ensure_ascii=False)

def render(template, **kw):
    cmd = [sys.executable, str(S / 'render_sql.py'), str(SQL / template)] + [x for k, v in kw.items() for x in ('--' + k.replace('_', '-'), *(v if isinstance(v, (list, tuple)) else [str(v)]))]
    return subprocess.run(cmd, check=True, capture_output=True, text=True).stdout

def sh(*a): subprocess.run([sys.executable, *map(str, a)], check=True, cwd=ROOT)

def hierarchy(conn, month):
    """Who reports to whom in the month: [role, name, manager, team] from public.commercial_monthly_targets (manager_name, team), for
    scripts/build_org.py (data/commercial_monthly_targets_hierarchy_YYYY-MM.json). A past month keeps its own people, including people who
    left since (KPI fix issue 10). Returns the file."""
    rows = run(conn, "SELECT DISTINCT role, TRIM(employee_name), TRIM(manager_name), TRIM(team) FROM public.commercial_monthly_targets WHERE target_month = DATE '%s-01' AND role IS NOT NULL ORDER BY 1, 2" % month)
    f = DATA / ('commercial_monthly_targets_hierarchy_%s.json' % month); json.dump(rows, open(f, 'w', encoding='utf-8'), ensure_ascii=False)
    return f

if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('--month', required=True, help='first day of the month, e.g. 2026-10-01'); ap.add_argument('--as-of', help='last day with data (default: yesterday)')
    a = ap.parse_args(); m0 = datetime.date.fromisoformat(a.month); asof = datetime.date.fromisoformat(a.as_of) if a.as_of else datetime.date.today() - datetime.timedelta(days=1)
    prev0 = (m0 - datetime.timedelta(days=1)).replace(day=1)
    os.environ['TARGETS_MONTH'] = a.month[:7]                       # scripts/build_org.py: targets and hierarchy of this month
    from periods import new_window, sales_window; pw0, nw0, nw1 = new_window(m0)   # scripts/periods.py (importing build_tracker_data would build the org before its inputs exist)   # AM views: new / reactivated merchants of the calendar month (25th of last month to the 25th)
    spw0, sw0, sw1 = sales_window(asof)        # sales views: the sales month whose 25th-to-24th window holds the as-of day (from the 25th on: next month), counted to its month end
    os.environ['SALES_TARGETS_MONTH'] = (sw1 - datetime.timedelta(days=1)).strftime('%Y-%m')   # scripts/build_org.py: sales targets of the sales month when loaded
    conn = connect(); T = DATA / 'tmp_pages'; T.mkdir(exist_ok=True)
    # 1) targets: public.commercial_monthly_targets (the hierarchy / teams / weights still come from the targets workbook: no table has them)
    save(run(conn, "SELECT target_month::varchar, employee_name, role, target_type, target_value, loaded_at::varchar FROM public.commercial_monthly_targets WHERE target_month = DATE '%s'" % a.month), T / 't.json')
    _tf = DATA / ('commercial_monthly_targets_db.json' if a.month[:7] == '2026-10' else 'commercial_monthly_targets_db_%s.json' % a.month[:7]); json.dump(json.load(open(T / 't.json'))['data']['rows'], open(_tf, 'w'), ensure_ascii=False)
    hierarchy(conn, a.month[:7])
    _sm = os.environ['SALES_TARGETS_MONTH']
    if _sm != a.month[:7]:                     # the sales month's targets, when the table already has them (else build_org keeps this month's)
        json.dump(run(conn, "SELECT target_month::varchar, employee_name, role, target_type, target_value, loaded_at::varchar FROM public.commercial_monthly_targets WHERE target_month = DATE '%s-01'" % _sm), open(DATA / ('commercial_monthly_targets_db_%s.json' % _sm), 'w'), ensure_ascii=False)
    # 2) working days from the calendar (Fridays excluded)
    wd = lambda d0, d1: run(conn, "SELECT COUNT(*) FROM mart.v_bosta_calendar WHERE date BETWEEN DATE '%s' AND DATE '%s' AND EXTRACT(dow FROM date) <> 5" % (d0, d1))[0][0]
    elapsed, full = wd(m0, asof), wd(m0, m0.replace(day=calendar.monthrange(m0.year, m0.month)[1]))
    # 3) roster + monthly / daily packs + metadata. Portfolio = public.businesses.account_manager_name (today's owner) for the AMs of the targets table;
    #    VP-only rows (scope 'vp'): Box / no segment / other segments, active this month. Packs: mart.v_merchant_monthly_wide, v_merchant_daily_wide (see docs/DATA_SOURCES.md)
    ams = sorted({r[1] for r in json.load(open(_tf)) if r[2] == 'Account Manager'}); aml = ', '.join("'" + x.replace("'", "''") + "'" for x in ams)
    pages, off = [], 0
    while True:
        rows = run(conn, render('pull_roster_packs.sql', **{'from': str(prev0), 'to': str(asof), 'new_from': str(nw0), 'prev_from': str(pw0), 'limit': 1700, 'offset': off}).replace('__AM_LIST__', aml)); save(rows, T / ('p%d.json' % len(pages))); pages.append(str(T / ('p%d.json' % len(pages))))
        if len(rows) < 1700: break
        off += 1700
    # 3b) sales cohorts (public.businesses / businesses_monthly_snapshot: see docs/DATA_SOURCES.md): new merchants (N), last month's new (C), reactivations (R)
    #     on the sales month: N = first pickup in [sw0, sw1), C = last sales month's new [spw0, sw0) (owner: snapshot of the month the cohort ended in, else live),
    #     R = back in [sw0, sw1) after no pickup in [spw0, sw0); every number counts from sw0 to the as-of day (at most the month end)
    _smf = DATA / ('commercial_monthly_targets_db_%s.json' % _sm)
    _pm = _sm if _smf.exists() and any(r[2] == 'Sales Manager' for r in json.load(open(_smf, encoding='utf-8'))) else a.month[:7]
    save(run(conn, render('pull_sales_cohorts.sql', **{'from': str(sw0), 'to': str(asof + datetime.timedelta(days=1)), 'new_from': str(sw0), 'new_to': str(sw1), 'prev_from': str(spw0), 'prev_to': str(sw0), 'snapshot': str((sw0 - datetime.timedelta(days=1)).replace(day=1)), 'people_month': _pm})), T / 'sales.json')
    json.dump([r[:9] for r in json.load(open(T / 'sales.json'))['data']['rows']], open(DATA / 'sales_rows_fp.json', 'w'))
    #     the sales merchants in no AM portfolio and not VP-only join the roster as scope 'sales' (team leader / head / VP views)
    have = {r[0] for f in pages for r in json.load(open(f))['data']['rows']}
    miss = sorted({r[2] for r in json.load(open(DATA / 'sales_rows_fp.json'))} - have)
    for i in range(0, len(miss), 400):
        rows = run(conn, render('pull_roster_by_ids.sql', **{'from': str(prev0), 'to': str(asof), 'limit': 1000, 'offset': 0, 'ids': miss[i:i + 400]})); save(rows, T / ('s%d.json' % i)); pages.append(str(T / ('s%d.json' % i)))
    #     merchants active in the part of the previous 25th-to-25th month before the daily packs: not reactivations (scripts/build_tracker_data.py)
    json.dump([r[0] for r in run(conn, render('pull_prev_window_active.sql', **{'prev_from': str(pw0), 'from': str(prev0), 'new_from': str(nw0), 'to': str(asof)}))], open(DATA / 'prev_window_active.json', 'w'))
    cd = run(conn, render('pull_company_daily.sql', **{'from': str(prev0), 'to': str(asof)}))   # all pickups of the company per day, for the VP's Daily analysis
    json.dump({'start': cd[0][0], 'cols': ['picked', 'ecomm', 'fulfillment', 'box', 'active'], 'rows': [[int(v or 0) for v in r[1:]] for r in cd]}, open(DATA / 'company_daily.json', 'w'))
    # consignee score of every parcel per merchant and month (Customers tab), same window as the packs: first day of last month to the as-of day
    save(run(conn, render('pull_portfolio_monthly.sql', **{'from': str(prev0), 'to': str(asof), 'new_from': str(nw0), 'prev_from': str(pw0)}).replace('__AM_LIST__', aml)), T / 'pf.json')
    sh(S / 'ingest_roster.py', '--pages', *pages, '--portfolio', T / 'pf.json')
    # consignee score of every parcel per merchant and month (Customers tab), same window as the packs, kept for the roster merchants only
    roster = {r[0] for r in json.load(open(DATA / 'roster_rows.json'))}
    cs = run(conn, render('pull_consignee_scores.sql', **{'from': str(prev0), 'to': str(asof)}))
    bands = ['High', 'Medium', 'Bad', 'No data']; months = sorted({r[1] for r in cs}); csp = {}
    for bid, mo, band, n_p, n_d, n_c in cs:   # n_c = distinct consignee phones (AMs and Sales reports, from 2026-12-19)
        if bid in roster: csp.setdefault(bid, []).append([months.index(mo), bands.index(band), int(n_p or 0), int(n_d or 0), int(n_c or 0)])
    json.dump({'months': months, 'bands': bands, 'p': csp, 'cols': ['monthIdx', 'bandIdx', 'parcels', 'delivered', 'consignees']}, open(DATA / 'consignee_scores.json', 'w'), separators=(',', ':'))
    # business lookup for the 'Check a business' search box of the sales view: every business of public.businesses (id, name, website,
    # last pickup day, assigned or not) -> dist/biz_lookup.json, fetched by the app on the first search (uploaded next to payload.json below)
    bq = (SQL / 'pull_business_lookup.sql').read_text(encoding='utf-8').replace('__PER__', '900').replace('__B0__', '0').replace('__B1__', '1000000')
    save(run(conn, bq), T / 'biz.json'); sh(S / 'build_biz_lookup.py', '--as-of', asof, T / 'biz.json')
    # 4) creation source / pickup locations from mart.v_parcel_lifecycle
    xr = run(conn, render('pull_merchant_profile_mart.sql', **{'from': str(asof - datetime.timedelta(days=90)), 'people_month': str(asof)[:7]}).replace('__AM_LIST__', aml))
    json.dump({r[0]: [r[1], r[2], r[3]] for r in xr}, open(DATA / 'profile_x_mart.json', 'w'))
    sh(S / 'build_store.py', '--prev', DATA / 'profile_store.b64')
    # 5) current-month detail (mart.v_parcel_lifecycle: issues; public.freshdesk_tickets_enriched / public.deliveries_attempts: tickets and failed attempts, no mart source)
    ex = ['--from', str(m0), '--to', str(asof + datetime.timedelta(days=1)), '--rn', '0', '1000000']
    files = {}
    for k, t in (('issues', 'pull_issue_rows_current_month.sql'), ('tickets', 'pull_tickets_current_month.sql'), ('attempts', 'pull_failed_attempts_current_month.sql')):
        txt = render(t, **{'from': str(m0), 'to': str(asof + datetime.timedelta(days=1)), 'rn': ['0', '1000000']}).replace('__AM_LIST__', aml)
        stmts = [s for s in txt.split(';') if s.strip() and not s.strip().startswith('--')]
        rows = run(conn, stmts[-1]); save(rows, T / (k + '.json')); files[k] = str(T / (k + '.json'))
        if k == 'attempts': json.dump([r[1] for r in run(conn, stmts[0])], open(DATA / 'cm_reasons.json', 'w'), ensure_ascii=False)
    sh(S / 'ingest_cm.py', '--issues', files['issues'], '--tickets', files['tickets'], '--attempts', files['attempts'], '--days', asof.day, '--as-of', asof, '--stamp', 'pulled ' + str(datetime.date.today()))
    # 7) build the data, the org and the payload
    sh(S / 'build_tracker_data.py', '--as-of', asof, '--elapsed', elapsed, '--full', full, '--month', m0.strftime('%B %Y'))
    sh(S / 'build_derived_data.py'); sh(S / 'build_expected.py'); sh(S / 'build_expected_lead.py')
    # 8) month filter: the 3 months before (scripts/build_history.py). Month M = AM month M (1st to last day) + sales month M (new / back from the
    #    25th of M-1 to the 24th of M, counted to the last day of M), both as of the last day of M; owners from public.businesses_monthly_snapshot of M.
    #    From the 25th on the current sales month is the next month, so the AM month itself is added as a sales-only month ("YYYY-MM-sales",
    #    counted to the as-of day) and the sales views still go back 3 sales months.
    if os.environ.get('HISTORY', '1') == '1':
        H = T / 'history'; H.mkdir(exist_ok=True); man = {'cur': {'am': m0.strftime('%B %Y'), 'sales': (sw1 - datetime.timedelta(days=1)).strftime('%B %Y')}, 'months': []}
        back = lambda d: (d - datetime.timedelta(days=1)).replace(day=1)
        def tg(month):   # that month's targets ([] when the table has none: "no target"), its people for scripts/render_sql.py and its hierarchy
            rows = run(conn, "SELECT target_month::varchar, employee_name, role, target_type, target_value, loaded_at::varchar FROM public.commercial_monthly_targets WHERE target_month = DATE '%s-01'" % month)
            f = H / ('t_%s.json' % month); json.dump(rows, open(f, 'w'), ensure_ascii=False)
            if rows and month != a.month[:7]: json.dump(rows, open(DATA / ('commercial_monthly_targets_db_%s.json' % month), 'w'), ensure_ascii=False)   # AM / sales lists of that month (KPI fix issue 10)
            if rows: hierarchy(conn, month)
            return str(f)
        hier = lambda month: str(DATA / ('commercial_monthly_targets_hierarchy_%s.json' % month)) if (DATA / ('commercial_monthly_targets_hierarchy_%s.json' % month)).exists() else None
        def sales_part(tag, s_asof, pages, d0, d1, n_months):   # sales cohorts of the sales month that ends on s_asof (its last day), + packs of the sales merchants in no AM portfolio
            qp, q0, qn = new_window(s_asof); q1 = s_asof + datetime.timedelta(days=1)   # the sales month of s_asof's calendar month
            f = H / ('sales_%s.json' % tag); save(run(conn, render('pull_sales_cohorts.sql', **{'from': str(q0), 'to': str(q1), 'new_from': str(q0), 'new_to': str(qn), 'prev_from': str(qp), 'prev_to': str(q0), 'snapshot': str(back(q0)), 'owner_snapshot': str(s_asof.replace(day=1)), 'people_month': s_asof.strftime('%Y-%m')})), f)
            have = {r[0] for x in pages for r in json.load(open(x))['data']['rows']}; miss = sorted({r[2] for r in json.load(open(f))['data']['rows']} - have); extra = []
            for i in range(0, len(miss), 400):
                e = H / ('s_%s_%d.json' % (tag, i)); save(run(conn, render('pull_roster_by_ids.sql', **{'from': str(d0), 'to': str(d1), 'limit': 1000, 'offset': 0, 'ids': miss[i:i + 400]})), e)
                extra.append(dict(file=str(e), daily0=str(d0), months=n_months, onlySales=True))
            return str(f), extra
        def pwa(tag, h_asof):   # merchants active in the part of the previous 25th-to-25th window before the daily packs
            hw0, hn0, _ = new_window(h_asof); hp0 = back(h_asof.replace(day=1)); f = H / ('pwa_%s.json' % tag)
            json.dump([r[0] for r in run(conn, render('pull_prev_window_active.sql', **{'prev_from': str(hw0), 'from': str(hp0), 'new_from': str(hn0), 'to': str(h_asof)}))], open(f, 'w')); return str(f)
        if sw0 > m0:                                                    # sales month = next month: the AM month m0 as a sales month (new 25th-24th, counted to the as-of day, at most its last day)
            s_asof = asof; fs, extra = sales_part('cur', s_asof, pages, prev0, asof, m0.month)
            man['months'].append(dict(key=m0.strftime('%Y-%m') + '-sales', am=None, sales=m0.strftime('%B %Y'), asOf=str(s_asof), salesAsOf=str(s_asof), targetsMonth=m0.strftime('%Y-%m'), hierarchy=hier(m0.strftime('%Y-%m')),
                                      sources=[dict(file=x, daily0=str(prev0), months=m0.month) for x in pages] + extra, salesRows=fs, pwa=pwa('cur', s_asof), targets=tg(m0.strftime('%Y-%m'))))
        hm = m0
        for k in range(int(os.environ.get('HISTORY_MONTHS', '3'))):        # HISTORY_MONTHS: fewer past months for a quick test build (default 3)
            hm = back(hm); h_end = hm.replace(day=calendar.monthrange(hm.year, hm.month)[1]); h_prev0 = back(hm); tag = hm.strftime('%Y-%m'); hp, off = [], 0
            t_file = tg(tag)                                           # first: that month's people decide its AM portfolios
            while True:                                                # AM portfolios at the end of that month (public.businesses_monthly_snapshot)
                rows = run(conn, render('pull_roster_history.sql', **{'owner_month': str(hm), 'from': str(h_prev0), 'to': str(h_end), 'limit': 1700, 'offset': off}).replace('__AM_LIST__', aml))
                f = H / ('r_%s_%d.json' % (tag, len(hp))); save(rows, f); hp.append(str(f))
                if len(rows) < 1700: break
                off += 1700
            fs, extra = sales_part(tag, h_end, hp, h_prev0, h_end, hm.month)   # sales month = the same calendar month, complete on its last day
            show_sales = k < (2 if sw0 > m0 else 3)                    # the sales views list 3 past sales months in all
            man['months'].append(dict(key=tag, am=hm.strftime('%B %Y'), sales=hm.strftime('%B %Y') if show_sales else None, asOf=str(h_end), salesAsOf=str(h_end), targetsMonth=tag,
                                      sources=[dict(file=x, daily0=str(h_prev0), months=hm.month) for x in hp] + extra, salesRows=fs, pwa=pwa(tag, h_end), targets=t_file, hierarchy=hier(tag)))
        json.dump(man, open(H / 'manifest.json', 'w'), indent=1)
        sh(S / 'build_history.py', '--manifest', H / 'manifest.json')
    # 8b) warehouse totals for the checks before publishing (scripts/check_payload.py): this month so far, the same days of last month,
    #     last month, and each past month of the month filter (KPI fix section 7)
    from periods import same_days
    per = [('cur', m0, asof), ('same', prev0, same_days(asof)[1]), ('prev', prev0, m0 - datetime.timedelta(days=1))]
    for e in (json.load(open(DATA / 'history' / 'index.json')) if (DATA / 'history' / 'index.json').exists() else []):
        k = e.get('key', '')
        if len(k) == 7 and k != m0.strftime('%Y-%m'):
            k0 = datetime.date.fromisoformat(k + '-01'); per.append((k, k0, k0.replace(day=calendar.monthrange(k0.year, k0.month)[1])))
    q = ' UNION ALL '.join("SELECT '%s' AS k, SUM(NVL(parcels_picked,0)), COUNT(DISTINCT CASE WHEN NVL(parcels_picked,0) > 0 THEN business_id END), SUM(NVL(parcels_delivered,0)), SUM(NVL(delivery_revenue_total,0)) FROM mart.v_merchant_daily_wide WHERE date BETWEEN DATE '%s' AND DATE '%s'" % (k, d0, d1) for k, d0, d1 in per)
    json.dump({r[0]: [float(v or 0) for v in r[1:]] for r in run(conn, q)}, open(DATA / 'check_totals.json', 'w'))
    sh(S / 'assemble.py')
    sh(S / 'check_payload.py')     # stops the job before the upload when a number does not match: the last good page stays live
    # 9) pricing simulator: the rate card of the pricing packs comes from the table mart.v_pricing_rate_card (+ dim.pricing_transit_costs),
    #    not from the old pricing Google Sheet. Rewrites pricing / card / pricing_asof in data/pricing_store.b64 and data/pricing_store_full.b64
    #    (skipped when there is no pack in data/, or with PRICING=0). PRICING_UPLOAD=1 also uploads both packs next to payload.json.
    packs = [DATA / f for f in ('pricing_store.b64', 'pricing_store_full.b64') if (DATA / f).exists()]
    if packs and os.environ.get('PRICING', '1') != '0':
        sh(S / 'refresh_pricing.py')
    out = ROOT / 'dist' / 'payload.json'; print('payload', out, round(out.stat().st_size / 1e6, 1), 'MB')
    if os.environ.get('S3_BUCKET'):
        import boto3; boto3.client('s3').upload_file(str(out), os.environ['S3_BUCKET'], os.environ.get('S3_KEY', 'payload.json'), ExtraArgs={'ContentType': 'application/json', 'CacheControl': 'max-age=300'}); print('uploaded to s3://%s/%s' % (os.environ['S3_BUCKET'], os.environ.get('S3_KEY', 'payload.json')))
        for e in json.load(open(DATA / 'history' / 'index.json')) if (DATA / 'history' / 'index.json').exists() else []:   # past months, next to payload.json (the app fetches payload-<key>.json)
            if e['key'] == 'cur': continue
            k = os.path.join(os.path.dirname(os.environ.get('S3_KEY', 'payload.json')), 'payload-%s.json' % e['key'])
            boto3.client('s3').upload_file(str(ROOT / 'dist' / ('payload-%s.json' % e['key'])), os.environ['S3_BUCKET'], k, ExtraArgs={'ContentType': 'application/json', 'CacheControl': 'max-age=3600'}); print('uploaded', k)
        bl = ROOT / 'dist' / 'biz_lookup.json'
        if bl.exists():   # sent gzip-compressed (about 8 MB instead of 15 MB); the browser unpacks it by itself (Content-Encoding: gzip)
            import gzip; k = os.path.join(os.path.dirname(os.environ.get('S3_KEY', 'payload.json')), 'biz_lookup.json')
            boto3.client('s3').put_object(Bucket=os.environ['S3_BUCKET'], Key=k, Body=gzip.compress(bl.read_bytes()), ContentType='application/json', ContentEncoding='gzip', CacheControl='max-age=3600'); print('uploaded', k)
        if packs and os.environ.get('PRICING_UPLOAD') == '1':   # the full pack holds cost: upload it only where access is restricted (docs/DATA_SOURCES.md)
            for f in packs:
                k = os.path.join(os.path.dirname(os.environ.get('S3_KEY', 'payload.json')), f.name)
                boto3.client('s3').upload_file(str(f), os.environ['S3_BUCKET'], k, ExtraArgs={'ContentType': 'text/plain', 'CacheControl': 'max-age=3600'}); print('uploaded', k)
