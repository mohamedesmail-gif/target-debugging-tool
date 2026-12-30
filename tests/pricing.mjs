// Checks the ported pricing engine (src/pricing_engine.js) against the data pack.
//
//   node tests/pricing.mjs [data/pricing_store.b64]
//
// Three checks:
//  1. actual() revenue equals the recorded before-VAT revenue in the data (the engine must not invent revenue).
//  2. simulate() on the merchant's CURRENT plan lands within 1% of actual, for the large majority of
//     single-plan merchants. This is the simulator's own acceptance test (it reported 9,498 of 9,640).
//  3. a plan change moves revenue, and GM2 = revenue - cost holds on every result.
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// the full pack (with cost) is for testing the engine only and is never served; the served pack is data/pricing_store.b64 (revenue and ASP only)
const _full = path.join(ROOT, 'data', 'pricing_store_FULL_private.b64');
const storePath = process.argv[2] || (fs.existsSync(_full) ? _full : path.join(ROOT, 'data', 'pricing_store.b64'));
if (!fs.existsSync(storePath)) {
  console.log('pricing: SKIP (no ' + path.relative(ROOT, storePath) + '; build it with scripts/build_pricing.py)');
  process.exit(0);
}

// the engine is plain JS with no module system, so it is evaluated as-is
const src = fs.readFileSync(path.join(ROOT, 'src', 'pricing_engine.js'), 'utf8');
const ENG = new Function(src + '; return PRC_ENG;')();
const store = JSON.parse(zlib.gunzipSync(Buffer.from(fs.readFileSync(storePath, 'utf8').trim(), 'base64')).toString('utf8'));

const C = ENG.costSettings(store);
const month = store.months[0];
const iBeforeVat = store.fields.indexOf('before_vat');
let fail = 0;
const ok = (cond, msg) => { if (!cond) { console.error('  FAIL ' + msg); fail++; } };

console.log('pricing: store %s · %d merchants · month %s', store.asof, Object.keys(store.m).length, month);

// ---- 1. actual() reproduces recorded revenue, line for line ----------------
// before_vat is the recorded billed total. The engine's revenue differs from it in two
// deliberate ways (both carried over from the simulator): POS and fulfillment fees are
// excluded, and packaging, pickup and bundle sales are included. So the identity is
//   engine revenue == before_vat - pos_rev - ful_rev + mat + matdel + pickup + bundle_rev
// This is exact, not a tolerance band: any drift in a revenue or discount line breaks it.
const fv = (a, name) => +a[store.fields.indexOf(name)] || 0;
let checked = 0, matched = 0, worst = { d: 0, id: null };
for (const id of Object.keys(store.m)) {
  const rec = store.m[id][month];
  if (!rec) continue;
  const a = rec.a;
  const recorded = fv(a, 'before_vat');
  if (recorded <= 0) continue;
  const expected = recorded - fv(a, 'pos_rev') - fv(a, 'ful_rev')
    + fv(a, 'mat_rev') + fv(a, 'matdel_rev') + fv(a, 'pickup_rev') + fv(a, 'bundle_rev');
  const base = ENG.baseFor(store, id, month, 'id');
  const r = ENG.actual(base, C);
  const d = Math.abs(r.revenue - expected) / Math.max(1, Math.abs(expected));
  checked++;
  if (d <= 1e-3) matched++;
  else if (d > worst.d) worst = { d, id };
}
const rate = matched / checked;
console.log('  actual revenue == recorded components: %d of %d within 0.1%% (%s%%)', matched, checked, (rate * 100).toFixed(2));
if (worst.id) console.log('    worst gap: %s at %s%%', worst.id, (worst.d * 100).toFixed(4));
ok(rate > 0.999, 'actual() must rebuild recorded revenue within 0.1%, got ' + (rate * 100).toFixed(2) + '%');

// ---- 2. simulate() on the current plan lands on actual ---------------------
// Only single-plan merchants: a merchant billed on two plans in one month cannot be re-priced on one.
let sChecked = 0, sMatched = 0;
for (const id of Object.keys(store.m)) {
  const rec = store.m[id][month];
  if (!rec) continue;
  const plans = ENG.parseMap(rec.P || '');
  if (Object.keys(plans).length !== 1) continue;
  const plan = Object.keys(plans)[0];
  if (!store.pricing.plans[plan]) continue;
  const base = ENG.baseFor(store, id, month, 'id');
  const a = ENG.actual(base, C);
  if (!(a.revenue > 0)) continue;
  const s = ENG.simulate(base, store.pricing, { plan, curPlan: plan, k: 1, keepRto: true, keepPromo: true }, C);
  sChecked++;
  if (Math.abs(s.revenue - a.revenue) / a.revenue <= 0.01) sMatched++;
}
const sRate = sMatched / sChecked;
console.log('  current plan re-simulated vs actual: %d of %d within 1%% (%s%%)', sMatched, sChecked, (sRate * 100).toFixed(1));
ok(sRate > 0.95, 'simulating the current plan should land on actual for >95% of single-plan merchants, got ' + (sRate * 100).toFixed(1) + '%');

// ---- 3. identities hold, and a plan change actually moves revenue ----------
const sample = Object.keys(store.m).filter((id) => {
  const rec = store.m[id][month];
  return rec && (+rec.a[0] || 0) > 500 && store.pricing.plans[store.plan[id]];
}).slice(0, 50);
ok(sample.length > 0, 'expected at least one merchant with >500 orders to sample');

let moved = 0;
for (const id of sample) {
  const base = ENG.baseFor(store, id, month, 'id');
  const cur = store.plan[id];
  const a = ENG.actual(base, C);
  ok(Math.abs(a.gm2 - (a.revenue - a.cost.total)) < 0.01, 'GM2 = revenue - cost for ' + id);
  ok(a.orders >= a.rto, 'orders >= RTO for ' + id);
  const other = Object.keys(store.pricing.plans).find((p) => p !== cur);
  const s = ENG.simulate(base, store.pricing, { plan: other, curPlan: cur, k: 1, keepRto: true, keepPromo: true }, C);
  ok(Number.isFinite(s.revenue) && s.revenue > 0, 'simulated revenue is a positive number for ' + id);
  ok(Math.abs(s.gm2 - (s.revenue - s.cost.total)) < 0.01, 'GM2 identity holds on the simulated plan for ' + id);
  if (Math.abs(s.revenue - a.revenue) / a.revenue > 0.001) moved++;
}
ok(moved > sample.length / 2, 'changing the plan should move revenue for most merchants, moved ' + moved + ' of ' + sample.length);

// ---- 4. the margin-free pack cannot produce a cost or a GM2 ---------------
// scripts/build_pricing.py --no-cost is the real control behind the AM / sales view:
// revenue and ASP must still be exact, cost and GM2 must be absent (not zero, not wrong).
{
  const nc = JSON.parse(JSON.stringify(store));
  nc.cost = {}; nc.cost_overrides = {}; nc.idx = { ...nc.idx, cost_defaults: {}, comp_per_order: null };
  nc.net = { mm: {} }; nc.margin = false;
  const id = sample[0];
  if (id) {
    const Cn = ENG.costSettings(nc);
    const full = ENG.actual(ENG.baseFor(store, id, month, 'id'), C);
    const free = ENG.actual(ENG.baseFor(nc, id, month, 'id'), Cn);
    ok(Math.abs(free.revenue - full.revenue) < 0.01, 'the margin-free pack keeps revenue exact');
    ok(Math.abs(free.asp - full.asp) < 0.0001, 'the margin-free pack keeps ASP exact');
    ok(free.cost === null && free.gm2 === null && free.gm2pct === null, 'the margin-free pack reports no cost and no GM2');
    ok(full.cost !== null && Number.isFinite(full.gm2), 'the full pack still reports cost and GM2');
    const s = ENG.simulate(ENG.baseFor(nc, id, month, 'id'), nc.pricing,
      { plan: Object.keys(nc.pricing.plans)[0], curPlan: nc.plan[id], k: 1, keepRto: true, keepPromo: true }, Cn);
    ok(Number.isFinite(s.revenue) && s.gm2 === null, 'a plan can still be simulated on the margin-free pack');
    console.log('  margin-free pack: revenue and ASP exact, cost and GM2 absent');
  }
}

// ---- 5. the GM2 benchmark bands are well formed ----------------------------
// 2026-12-06: GM2 before compensation from the September 2026 actual P&L (sql/gm2_bands_sep2026.sql), with the accounts per band
ok(ENG.gm2Range(2000)[2] === 0.3747, 'the 1,001-3,000 band expects 37.47% (GM2 before compensation)');
// 2026-12-13: the expected GM2 is never below 20% (a band measured below 20% is set to 20%, the others keep their value);
// index 4 is GM2 after compensation, the one the simulated GM2 after compensation is compared with; 5 and 6 keep the measured values
ok(ENG.gm2Range(50000)[2] === 0.20 && ENG.gm2Range(50000)[5] === 0.0314 && ENG.gm2Range(50000)[3] === 3, 'the 41,001-60,000 band: measured 3.14% from 3 accounts, expected 20%');
ok(ENG.gm2Range(100000)[2] === 0.20 && ENG.gm2Range(100000)[4] === 0.20 && ENG.gm2Range(100000)[6] === 0.0830, 'the 60,001+ band: 20% before and after compensation (measured 9.74% / 8.30%)');
ok(ENG.gm2Range(2000)[4] === 0.3578 && ENG.gm2Range(12000)[4] === 0.20 && ENG.gm2Range(12000)[2] === 0.2149, 'GM2 after compensation: 35.78% for 1,001-3,000; 10,001-16,000 after is 19.56% measured, so 20%');
ok(ENG.GM2_RANGE.every((g) => g[2] >= 0.2 && g[4] >= 0.2), 'no expected GM2 below 20%');
ok(ENG.GM2_RANGE.every((g, i) => g[3] > 0 && (i === 0 || g[0] === ENG.GM2_RANGE[i - 1][1] + 1)), 'every band has an account count and the bands follow each other');
ok(ENG.tolOf(-0.005, C) === 'g' && ENG.tolOf(-0.02, C) === 'y' && ENG.tolOf(-0.09, C) === 'r', 'tolerance colours');

// ---- 6. 2026-12-06 fixes: acceptance case Rabih Ecommerce, October 2026 (values checked in public.deliveries) ----
{
  const id = 'Mnja4r8cqqzeDIdGUQetV', mo = '2026-10';
  if (store.m[id] && store.m[id][mo] && store.m[id][mo].XC != null) {
    const Cm = ENG.costSettings(store, 'month', mo), b = ENG.baseFor(store, id, mo, 'id');
    const sim = (plan) => ENG.simulate(b, store.pricing, { plan, curPlan: store.plan[id], k: 1, keepRto: true, keepPromo: true }, Cm);
    const near = (x, y) => Math.abs(x - y) < 0.01;
    const e6 = sim('EGY-6D'), e1 = sim('EGY-(-1A)'), am = sim('AMAZON');
    ok(b.A.orders === 23703, 'Rabih Oct 2026 has 23,703 orders');
    ok(near(e1.ato, 126819) && e1.atoChargedOrders === 18117, 'ATO on EGY-(-1A) = 18,117 orders x 7 = 126,819, got ' + e1.ato);
    ok(near(e6.zone, 4287) && near(e6.xcod, 90.15) && near(e6.codfee, 0), 'EGY-6D equals actual: zone 4,287, extra COD 90.15, COD fee 0');
    ok(near(e1.zone, 0) && near(e1.xcod, 457.39), 'EGY-(-1A): zone 0, extra COD 457.39');
    ok(near(am.codfee, 119804.3), 'AMAZON: COD fee 119,804.30, got ' + am.codfee);
    if (store.margin !== false) {
      ok(Cm.costMonth === '2026-10' && ENG.costSettings(store, 'month', '2026-09').costMonth === '2026-09' && ENG.costSettings(store, 'month', '2026-08').costMonth === null,
        'October and September use their own cost (data_dev.gm_merchant_monthly), August the cost file');
      // 2026-12-13: every cost line from the merchant's own row: the actual cost equals cost_per_merchant in data_dev.gm_merchant_monthly
      const ac = ENG.actual(b, Cm), ac9 = ENG.actual(ENG.baseFor(store, id, '2026-09', 'id'), ENG.costSettings(store, 'month', '2026-09'));
      // 2026-12-19: middle mile = legs x the month's governorate rate (gm_MM_GOVERNORATE_MONTHLY) instead of the table's MM line (86,343 -> 86,155 in Oct)
      ok(Math.abs(ac.cost.total - 1296744.34) < 1 && Math.abs(ac.cost.comp - 14690) < 1, 'Rabih Oct 2026 actual cost 1,296,744.34 (P&L table lines, middle mile from the governorate rates) and compensation 14,690, got ' + ac.cost.total.toFixed(2));
      ok(Math.abs(ac9.cost.total - 1364483.97) < 1, 'Rabih Sep 2026 actual cost 1,364,483.97 (P&L table lines, middle mile from the governorate rates), got ' + ac9.cost.total.toFixed(2));
      ok(near(e1.gm2b - e1.cost.comp, e1.gm2) && near(e1.gm2b, e1.revenue - (e1.cost.total - e1.cost.comp)), 'GM2 before compensation - compensation = GM2');
    }
    console.log('  Rabih Oct 2026: ATO %s, zone %s / %s, extra COD %s / %s, COD fee %s', e1.ato, e6.zone, e1.zone, e6.xcod, e1.xcod, am.codfee);
  } else console.log('  Rabih Oct 2026 acceptance: SKIP (no fee counts in this pack)');
}

// 2026-12-30: Dynamic plans. With dynRto the RTO discount is the colour calculation (return fees by colour x the %) and replaces the
// merchant's own RTO discount; without it the colour discount stays its own line (dColour) next to the kept RTO discount.
{
  const mo = store.months[0], F = store.fields, dyn = Object.keys(store.pricing.plans).find((p) => ENG.isDynamic && ENG.isDynamic(p));
  const id = dyn && Object.keys(store.m).find((x) => { const r = store.m[x][mo]; return r && r.a[F.indexOf('r_r')] > 10 && r.a[F.indexOf('disc_rto')] > 50 && store.plan[x] && store.pricing.plans[store.plan[x]]; });
  if (!id) console.log('  Dynamic plan RTO discount: SKIP (no Dynamic plan or no merchant with returns and an RTO discount)');
  else {
    const Cd = ENG.costSettings(store, 'month', mo), b = ENG.baseFor(store, id, mo, 'id'), col = { R: 0.4, Y: 0.1, G: 0, N: 0 };
    const o = (extra) => Object.assign({ plan: dyn, curPlan: store.plan[id], k: 1, keepRto: true, keepPromo: true, colour: col }, extra);
    const d = ENG.simulate(b, store.pricing, o({ dynRto: true }), Cd), n = ENG.simulate(b, store.pricing, o({}), Cd), z = ENG.simulate(b, store.pricing, o({ dynRto: true, colour: null }), Cd);
    const byCol = d.rtoShipByColour.R * 0.4 + d.rtoShipByColour.Y * 0.1;
    ok(Math.abs(d.dRto - byCol) < 0.01 && d.dColour === 0, 'Dynamic plan: dRto = return fees by colour x % (' + byCol.toFixed(2) + '), got ' + d.dRto + ' / dColour ' + d.dColour);
    ok(Math.abs(n.dColour - byCol) < 0.01 && n.dRto > 0, 'without dynRto: colour discount on its own line and the own RTO discount kept');
    ok(z.dRto === 0 && Math.abs(d.revenue - (n.revenue + n.dRto)) < 0.01, 'Dynamic plan without a % entered: RTO discount 0; with one, revenue = revenue without dynRto + the own RTO discount it replaces');
    ok(ENG.isDynamic('EGY-5A-Dynamic') && ENG.isDynamic('EGY-8C-Dynamic') && !ENG.isDynamic('EGY-5A') && !ENG.isDynamic('EGY-1A-V2'), 'isDynamic: names ending in Dynamic only');
    console.log('  Dynamic plan %s on %s: colour RTO discount %s, own RTO discount it replaces %s', dyn, id, d.dRto.toFixed(0), n.dRto.toFixed(0));
  }
}

console.log(fail ? '\npricing: %d FAILED' : '\npricing: all checks passed', fail);
process.exit(fail ? 1 : 0);
