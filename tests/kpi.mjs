// Unit tests of the KPI formulas (src/kpi.js) on made-up data: no real merchant, no payload. Run: node tests/kpi.mjs
import fs from 'fs';
const src = fs.readFileSync(new URL('../src/kpi.js', import.meta.url), 'utf8');
const K = new Function(src + '\nreturn KPI;')();
let fails = 0; const check = (name, ok, got) => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '  -> ' + JSON.stringify(got))); if (!ok) fails++; };
const near = (a, b, e = 1e-9) => a != null && b != null && Math.abs(a - b) < e;

// working days: every day except Fridays (December 2026 has 4 Fridays: 4, 11, 18, 25)
check('working days, calendar month: 1-31 Dec 2026 = 27', K.kpiWorkingDays('2026-12-01', '2026-12-31') === 27, K.kpiWorkingDays('2026-12-01', '2026-12-31'));
check('working days, month to date: 1-29 Dec 2026 = 25', K.kpiWorkingDays('2026-12-01', '2026-12-29') === 25);
check('working days, sales month: 25 Nov - 31 Dec 2026 = 32', K.kpiWorkingDays('2026-11-25', '2026-12-31') === 32, K.kpiWorkingDays('2026-11-25', '2026-12-31'));
check('working days: a Friday alone = 0', K.kpiWorkingDays('2026-12-25', '2026-12-25') === 0);

// pickups, same days, last month: the same merchants on both sides
const rows = [
  { id: 'a', mtd: 100, ptd: 80, prevPicked: 120, prev2Picked: 90, rev: 1000, dl: 10, pRev: 700, pDlv: 10 },
  { id: 'b', mtd: 0, ptd: 30, prevPicked: 40, prev2Picked: 0, rev: 0, dl: 0, pRev: 0, pDlv: 0 },
  { id: 'c', mtd: 50, ptd: 0, prevPicked: 0, prev2Picked: 10, rev: 600, dl: 5, pRev: 0, pDlv: 0 },
  { id: 'r', mtd: 0, ptd: 0, prevPicked: 0, prev2Picked: 0, rev: 400, dl: 0, pRev: 0, pDlv: 0 },   // revenue but no parcels this month
];
check('pickups = sum of mtd', K.kpiPickups(rows) === 150);
check('same days = sum of ptd of the same merchants', K.kpiSameDays(rows) === 110);
check('last month full = sum of prevPicked', K.kpiPrevFull(rows) === 160);
check('active = at least one pickup (the merchant with revenue but no parcels is not active)', K.kpiActive(rows) === 2 && K.kpiActive(rows, 'prevPicked') === 2);
check('ASP = revenue / delivered of the same merchants; revenue with no parcels still counts in revenue', near(K.kpiAsp(rows), 2000 / 15), K.kpiAsp(rows));
check('ASP of the same days last month', near(K.kpiAsp(rows, 'pRev', 'pDlv'), 70));
check('ASP with nothing delivered = none', K.kpiAsp([{ rev: 5, dl: 0 }]) === null);
const ret = K.kpiRetention(rows);
check('retention = active last month that picked up this month / active last month', ret && ret.base === 2 && near(ret.actual, 0.5), ret);
const ret2 = K.kpiRetention(rows, 'prev2Picked', 'prevPicked');
check('last month\'s retention for the same merchants', ret2 && ret2.base === 2 && near(ret2.actual, 0.5), ret2);
check('retention with no base = none', K.kpiRetention([{ mtd: 5, prevPicked: 0 }]) === null);

// run rate: so far + average per working day x working days left
check('run rate = 250 + 250/25 x 2 = 270', near(K.kpiRunRate(250, 25, 27), 270));
check('run rate on day 0 = so far', K.kpiRunRate(5, 0, 27) === 5);
check('change in % (none without a base)', near(K.kpiChangePct(110, 100), 10) && K.kpiChangePct(5, 0) === null);

// merchant activity: one rule for every view (average per working day, 15% limit)
const act = (o) => K.kpiActivity(Object.assign({ cur: 0, prev: 0, wdCur: 10, wdPrev: 10, prevMonth: 0, before: false, lastActivity: '2026-12-29', stopFrom: '2026-12-27', day30: '2026-11-29', isNew: false }, o));
check('fresh churn: no pickup now, picked up last month', act({ prevMonth: 5 }) === 'fresh');
check('churned: no pickup now nor last month, picked up before', act({ before: true }) === 'churned');
check('never picked up: no group', act({}) === null);
check('new or back: picks up now, nothing in the days compared', act({ cur: 5 }) === 'newback' && act({ cur: 5, prev: 5, isNew: true }) === 'newback');
check('stopper: no pickup in the last 3 working days, one in the last 30', act({ cur: 50, prev: 50, lastActivity: '2026-12-20' }) === 'stopper');
check('grower: average per working day at least 15% above', act({ cur: 115, prev: 100 }) === 'grower' && act({ cur: 114, prev: 100 }) === 'stable');
check('dropper: at least 15% below', act({ cur: 85, prev: 100 }) === 'dropper' && act({ cur: 86, prev: 100 }) === 'stable');
check('per working day: 110 in 11 days vs 100 in 10 days is stable, not +10%', act({ cur: 110, wdCur: 11, prev: 100, wdPrev: 10 }) === 'stable');

// targets: a value outside its range counts as no target
check('retention target 95.5 is out of range, 0.955 is fine', !K.kpiTargetOk('retention', 95.5) && K.kpiTargetOk('retention', 0.955));
check('churn target must be 0..1, ASP above 0', !K.kpiTargetOk('churn', 1.2) && K.kpiTargetOk('churn', 0.25) && !K.kpiTargetOk('asp', 0) && !K.kpiTargetOk('pickups', -1));

console.log(fails ? fails + ' FAILED' : 'kpi: all checks passed');
process.exit(fails ? 1 : 0);
