// Pricing simulator: role rules. Run after `npm run bundle:test` (npm test does it).
import { JSDOM } from 'jsdom';
import fs from 'fs';
import zlib from 'zlib';
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { pretendToBeVisual: true, url: 'https://portal.test/' });   // a real origin, so localStorage works
global.window = dom.window; global.document = dom.window.document;
try { Object.defineProperty(global, 'navigator', { value: dom.window.navigator, configurable: true }); } catch (e) {}
global.HTMLElement = dom.window.HTMLElement; global.Event = dom.window.Event; global.requestAnimationFrame = (cb) => setTimeout(cb, 0);
global.fetch = async () => { throw new Error('fetch must not be used'); };
const D = (f) => new URL('../data/' + f, import.meta.url);
const fullFile = fs.existsSync(D('pricing_store_full.b64')) ? 'pricing_store_full.b64' : 'pricing_store_FULL_private.b64';
const FULL = fs.readFileSync(D(fullFile), 'utf8').trim(), STD = fs.readFileSync(D('pricing_store.b64'), 'utf8').trim();
window.PORTAL_CONFIG = { pricingB64: STD, pricingFullB64: FULL };
const React = (await import('react')).default; const { createRoot } = await import('react-dom/client');
const TT = (await import('../dist/bundle.mjs')).default;
const PAYLOAD = JSON.parse(fs.readFileSync(new URL('../dist/payload.json', import.meta.url), 'utf8'));
const store = JSON.parse(zlib.gunzipSync(Buffer.from(FULL, 'base64')).toString());
const ENG_ = new Function(fs.readFileSync(new URL('../src/pricing_engine.js', import.meta.url), 'utf8') + '; return PRC_ENG;')();
const root = createRoot(document.getElementById('root'));
const errors = [];
window.addEventListener('error', (e) => errors.push(e.error ? e.error.stack : e.message));
const ce = console.error; console.error = (...a) => { const s = a.join(' '); if (!/act\(|Warning: /.test(s)) errors.push('console.error: ' + s.slice(0, 300)); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const click = (el) => el.dispatchEvent(new window.Event('click', { bubbles: true }));
const btn = (t) => Array.from(document.querySelectorAll('button')).find((b) => b.textContent.trim() === t);
const byTid = (t) => document.querySelector('[data-testid="' + t + '"]');
const txt = () => document.body.textContent;
// 2026-12-13: the open tab only (every tab stays mounted, the others are hidden)
const visTxt = () => { const c = document.body.cloneNode(true); c.querySelectorAll('[hidden]').forEach((e) => e.remove()); return c.textContent; };
const visTid = (t) => Array.from(document.querySelectorAll('[data-testid="' + t + '"]')).find((e) => !e.closest('[hidden]'));
const setSelect = (el, v) => { Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new window.Event('change', { bubbles: true })); };
// 2026-12-19: only plans ending in Dynamic or V2 can be simulated; the plan fields are select lists
const SIMPLANS = () => Object.keys(store.pricing.plans).filter((p) => /(dynamic|v2)\s*$/i.test(p)).sort();
const setInput = (el, v) => { Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new window.Event('input', { bubbles: true })); };
async function waitFor(fn, ms = 20000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (fn()) return true; await sleep(100); } return false; }
let pass = 0, fail = 0;
const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  -> ' + x : '')); };

// who owns what
const own = {};
PAYLOAD.org.ams.forEach((a) => (PAYLOAD.data.ams[a.name].merchants || []).forEach((m) => { own[m.id] = { head: a.headId, tl: a.tlId }; }));
PAYLOAD.org.sales.forEach((s) => (s.newList || []).concat(s.cohortList || []).forEach((r) => { if (!own[r[0]]) own[r[0]] = { head: s.headId, tl: s.tlId }; }));
const inPack = Object.keys(store.m).filter((id) => store.name[id]);
const owned = (pred) => inPack.find((id) => own[id] && pred(own[id]));
const unassigned = inPack.find((id) => !own[id]);
const HEAD = PAYLOAD.org.heads[0], OTHER_HEAD = PAYLOAD.org.heads[1];
const mine = owned((o) => o.head === HEAD.id), theirs = owned((o) => o.head === OTHER_HEAD.id);
const TL = PAYLOAD.org.tls.find((t) => owned((o) => o.tl === t.id));
const tlMine = owned((o) => o.tl === TL.id), tlOther = owned((o) => o.tl !== TL.id);
console.log('sample', { mine, theirs, unassigned, tlMine, tlOther, head: HEAD.id, tl: TL.id });

let key = 0;
async function as(viewerKey) { root.render(React.createElement(TT, { key: ++key, payload: PAYLOAD, session: { viewerKey, name: 'Test', email: 't@bosta.co' } })); await sleep(300); }
async function openSim() { await waitFor(() => byTid("sim-btn"), 8000); if (!byTid("sim-btn")) { console.log("NO BUTTON", errors.slice(0,3), txt().slice(0,300)); process.exit(2); } click(byTid('sim-btn')); await waitFor(() => txt().includes('Existing merchants simulation')); await waitFor(() => byTid('sim-search'), 60000); }
async function search(q) { const el = byTid('sim-search'); el.dispatchEvent(new window.Event('focusin', { bubbles: true })); setInput(el, q); await sleep(250); }
async function pickFirst() { const b = Array.from(document.querySelectorAll('button')).find((x) => /Not assigned|\(AM\)|\(sales\)/.test(x.textContent) && x.textContent.length < 160); if (b) click(b); await sleep(200); }
async function pickPlan() { const p = SIMPLANS()[3]; setSelect(byTid('sim-plan'), p); await sleep(400); }

// ===== engine: middle mile from data_dev.gm_MM_GOVERNORATE_MONTHLY of the selected month (2026-12-19)
{ const Ce = ENG_.costSettings(store, 'month', '2026-10'), C9 = ENG_.costSettings(store, 'month', '2026-09');
  if (store.month_cost && store.month_cost['2026-10'] && store.month_cost['2026-10'].mm) check('middle mile per leg follows the selected month: Cairo ' + Ce.mm.Cairo.toFixed(4) + ' (Oct) / ' + C9.mm.Cairo.toFixed(4) + ' (Sep)', Math.abs(Ce.mm.Cairo - 0.5422) < 1e-3 && Math.abs(C9.mm.Cairo - 0.4641) < 1e-3 && Ce.mmMonth === '2026-10'); }
// ===== VP
await as('vp'); await openSim();
check('VP: simulator opens with all four tabs', ['Existing merchants simulation', 'New merchant', 'Cost assumptions', "How it's calculated"].every((t) => !!btn(t)));
check('VP: Export PDF button', !!byTid('sim-export'));
{ let printed = 0; window.print = () => { printed++; }; click(byTid('sim-export')); check('VP: Export PDF opens the print dialog (Save as PDF)', printed === 1); }
check('VP: Simulation type, Calculate on toggle and Month are there', !!byTid('sim-types') && !!btn('Main + sub accounts') && !!btn('This account only'));
check('VP: Settings section with the two keep switches and Compensation per order', /\bSettings\b/.test(txt()) && !!byTid('sim-keep-rto') && !!byTid('sim-keep-promo') && byTid('sim-keep-rto').checked && txt().includes('Compensation per order'));
const subAcc = Object.keys(store.main).find((x) => store.main[x] && store.main[x] !== x && store.name[x]);
await search(store.main[subAcc]); check('VP: a main account ID finds its accounts', txt().includes(store.name[subAcc]) && txt().includes('main account'));
await search(store.name[subAcc]); await pickFirst(); await sleep(300);
await search(theirs); await pickFirst();
await waitFor(() => txt().includes('Merchant data'), 8000); await pickPlan();
await waitFor(() => !!byTid('gm2-verdict'), 8000);
// 2026-12-13: nobody sees P&L, cost or GM2 lines; the VP and heads get the verdict of GM2 after compensation against the GM2 range
check('VP: summary has revenue and ASP, the revenue breakdown, ASP bridge, EGP per order, price plan, customer colour', ['Total revenue (EGP per month)', 'Total ASP (EGP per order)', 'Revenue breakdown', 'ASP bridge', 'EGP per order', 'Price plan', 'Customer colour', 'New price plan', 'Merchant data'].every((t) => txt().includes(t)), 'text has ' + txt().length);
check('VP: no P&L, no cost line and no GM2 number', !visTxt().includes('Profit and loss') && !visTxt().includes('Total cost') && !visTxt().includes('Cost before compensation') && !/GM2[^.)]{0,30}\d+\.\d%/.test(visTxt()) && !visTxt().includes('GM2 %') && !visTxt().includes('GM2 per order'), ['Profit and loss', 'Total cost', 'Cost before compensation', 'GM2 %', 'GM2 per order'].filter((t) => visTxt().includes(t)).join(' | '));
{ const v = byTid('gm2-verdict'), t = v.textContent.trim(), tol = v.getAttribute('data-tol');   // 2026-12-19: the box only says whether approval is needed
  check('VP: the GM2 check says only whether the change needs management approval (green: no; yellow or red: yes)', (tol === 'g' ? t === "Change doesn't need management approval" : t === 'Change needs management approval') && !/\d/.test(t), tol + ' | ' + t); }
// the revenue breakdown: every revenue line, and the lines add up (read from the page, per column)
{ const pnl = () => byTid('sim-pnl') && byTid('sim-pnl').closest('div').parentElement;
  const showAll = Array.from(pnl().querySelectorAll('button')).find((b) => b.textContent === 'Show every line'); click(showAll); await sleep(150);
  const rowsOf = () => { const o = {}; Array.from(pnl().querySelectorAll('tr[data-pl-row]')).forEach((tr) => { let k = tr.getAttribute('data-pl-row'), g = tr.getAttribute('data-pl-grp'); if (g === 'ship' && k !== 'Drop-off zone fees') k = g + ':' + k; o[k] = Array.from(tr.querySelectorAll('td')).slice(1).map((td) => td.textContent.trim()); }); return o; };
  const R = rowsOf(), n = (t) => (t === '—' ? null : Number(t.replace(/[−]/g, '-').replace(/[^0-9.-]/g, '')));
  const need = ['Orders', 'Delivered orders', 'Returned orders (RTO)', 'Delivery rate (delivered ÷ orders)', 'Total revenue', 'Shipping fee, before discounts', 'Drop-off zone fees', 'Bundles & discounts', 'Bundle sales', 'Bundle discount', 'RTO discount', 'Promo discount',
    'Return discount by customer colour', 'Promo engine discount', 'Zero cash on delivery discount', 'VAS', 'Allow to open', 'Flexship', 'Next day COD', 'Extra COD', 'Insurance', 'COD fee', 'Packaging materials', 'Packaging delivery', 'Pickup fees'];
  check('VP: the revenue breakdown shows every line (volume, revenue by type, bundles and each discount, each VAS line) and no cost or GM2 line', need.every((k) => R[k]) && !Object.keys(R).some((k) => /GM2|cost|Compensation/i.test(k)), need.filter((k) => !R[k]).join(', '));
  const ncol = R['Orders'].length - (txt().includes('Change vs current') && R['Orders'].length >= 4 ? 1 : 0);
  let okSum = true, why = '';
  for (let c = 0; c < ncol; c++) {
    const v = (k) => n(R[k][c]) || 0;
    const types = Object.keys(R).filter((k) => k.startsWith('ship:'));
    const ship = types.reduce((t, k) => t + v(k), 0) + v('Drop-off zone fees');
    const disc = v('Bundle sales') + v('Bundle discount') + v('RTO discount') + v('Promo discount') + v('Return discount by customer colour') + v('Promo engine discount') + v('Zero cash on delivery discount');
    const vas = ['Allow to open', 'Flexship', 'Next day COD', 'Extra COD', 'Insurance', 'COD fee', 'Packaging materials', 'Packaging delivery', 'Pickup fees'].reduce((t, k) => t + v(k), 0);
    const chk = [['delivered + RTO = orders', v('Delivered orders') + v('Returned orders (RTO)'), v('Orders')], ['shipping lines', ship, v('Shipping fee, before discounts')], ['bundles & discounts lines', disc, v('Bundles & discounts')],
      ['VAS lines', vas, v('VAS')], ['revenue = shipping + bundles & discounts + VAS', v('Shipping fee, before discounts') + v('Bundles & discounts') + v('VAS'), v('Total revenue')]];
    chk.forEach(([l, a, b]) => { if (Math.abs(a - b) > 3 + Math.abs(b) * 1e-6) { okSum = false; why += ' col ' + c + ' ' + l + ': ' + a + ' vs ' + b; } });
  }
  check('VP: revenue breakdown lines add up in every column (orders, shipping by type, discounts, VAS, revenue), to within rounding', okSum, why);
  const mOrders = n(R['Orders'][0]), mRev = n(R['Total revenue'][0]);
  click(Array.from(pnl().querySelectorAll('button')).find((b) => b.textContent === 'Per order')); await sleep(150);
  const R2 = rowsOf();
  check('VP: per order view = monthly total ÷ orders (total revenue ' + (mRev / mOrders).toFixed(2) + ')', Math.abs(n(R2['Total revenue'][0]) - mRev / mOrders) < 0.02 && R2['Orders'][0] === R['Orders'][0], R2['Total revenue'][0]);
  click(Array.from(pnl().querySelectorAll('button')).find((b) => b.textContent === 'Monthly total')); await sleep(100);
  check('VP: customer colour table shows the delivered share per colour', /Customer colour[\s\S]*Delivered/.test(txt())); }
// 2026-12-06: monthly order target and zone mix on the price plan change (the promo engine's inputs, reused), and the month's own cost
{ const tg = byTid('sim-target'), inc = byTid('sim-inc');
  check('VP: price plan change shows the monthly order target and the incremental orders zone mix', !!tg && !!inc && txt().includes('Monthly order target') && txt().includes('Incremental orders zone mix') && txt().includes('Same mix as today'));
  const sumRow = (label) => { const tr = Array.from(document.querySelectorAll('tr')).find((r) => r.firstChild && r.firstChild.textContent === label); return tr ? Array.from(tr.querySelectorAll('td')).slice(1).map((td) => Number(td.textContent.replace(/[^0-9.-]/g, ''))) : []; };
  const o0 = sumRow('Orders'), target = Math.round(o0[0] * 2);
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(tg, String(target)); tg.dispatchEvent(new window.Event('input', { bubbles: true })); await sleep(300);
  const o1 = sumRow('Orders');
  check('VP: a target of ' + target + ' orders puts the new plan at that volume and leaves actual and current plan as they are', o1[0] === o0[0] && o1[1] === o0[1] && Math.abs(o1[2] - target) <= 1 && txt().includes('incremental orders ' + (target - o0[0]).toLocaleString('en-US')), JSON.stringify([o0, o1]));
  Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set.call(inc, '1'); inc.dispatchEvent(new window.Event('change', { bubbles: true })); await sleep(300);
  const o2 = sumRow('Orders');
  check('VP: all extra orders to one zone keeps the target volume', Math.abs(o2[2] - target) <= 1 && errors.length === 0, JSON.stringify(o2));
  Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set.call(inc, 'mix'); inc.dispatchEvent(new window.Event('change', { bubbles: true }));
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(tg, '0'); tg.dispatchEvent(new window.Event('input', { bubbles: true })); await sleep(300);
  check('VP: target back to 0 restores the volume', sumRow('Orders')[2] === o0[2]);
  check('VP: the GM2 check is still there after the volume change', !!byTid('gm2-verdict')); }
check('VP: merchant data shows segment, industry and the price plans used', txt().includes('Segment') && txt().includes('Industry') && txt().includes('Price plans used this month'));
{ const before = txt(); byTid('sim-keep-promo').click(); byTid('sim-keep-rto').click(); await sleep(300); check('VP: switching off the keep-discount settings recalculates without errors', !byTid('sim-keep-rto').checked && errors.length === 0, errors[0]); byTid('sim-keep-promo').click(); byTid('sim-keep-rto').click(); await sleep(200); }
{ const g0 = byTid('gm2-verdict').getAttribute('data-gap'); click(btn('3-month average')); await sleep(300); const g1 = byTid('gm2-verdict').getAttribute('data-gap');
  check('VP: compensation per order, 3-month average, recalculates the GM2 check without errors', errors.length === 0 && g0 !== g1, errors[0] || g0 + ' -> ' + g1); click(btn('Selected month')); await sleep(200); }
// 2026-12-13: the Cost assumptions tab follows the month picked on the Existing merchants tab
{ const msel = document.querySelector('select[aria-label="Month"]'), m1 = store.months[1];
  Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set.call(msel, m1); msel.dispatchEvent(new window.Event('change', { bubbles: true })); await sleep(300);
  click(btn('Cost assumptions')); await sleep(200);
  const cs = document.querySelector('select[aria-label="Cost month"]'), sel = byTid('sim-month-cost') && byTid('sim-month-cost').querySelector('tr[data-sel="1"]');
  check('VP: the Cost assumptions tab shows the month picked on the Existing merchants tab (' + m1 + ')', cs && cs.value === m1 && byTid('sim-cost-month').textContent.includes('gm_merchant_monthly, ' + m1) && !!sel && sel.textContent.startsWith(m1), cs && cs.value);
  const hub1 = +byTid('sim-cost-hub').value;
  Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set.call(cs, store.months[0]); cs.dispatchEvent(new window.Event('change', { bubbles: true })); await sleep(300);
  const hub0 = +byTid('sim-cost-hub').value;
  check('VP: changing the month there changes the rates and the Existing merchants month', hub0 !== hub1 && document.querySelector('select[aria-label="Month"]').value === store.months[0], hub1 + ' -> ' + hub0);
  click(btn('Existing merchants simulation')); await sleep(300); }
click(btn('Main + sub accounts')); await sleep(400);
check('VP: Main + sub accounts works without errors and shows the account table', txt().includes('Current price plan') && errors.length === 0, errors[0]);
click(btn('Cost assumptions')); await sleep(200);
{ const bands = document.querySelectorAll('[data-testid="sim-band"]');
  check('VP: Cost assumptions shows the 14 GM2 bands before and after compensation, none below 20%, without measured values or account counts', bands.length === 14 && Array.from(bands).every((tr) => tr.querySelectorAll('td').length === 3) && txt().includes('Expected GM2 after compensation %') && !txt().includes('measured 3.1%') && !Array.from(document.querySelectorAll('th')).some((th) => th.textContent === 'Accounts') && txt().includes('A range measured below 20% is set to 20%'));
  check('VP: Cost assumptions lists the months with their own cost', !store.month_cost || (!!byTid('sim-month-cost') && Object.keys(store.month_cost).every((m) => byTid('sim-month-cost').textContent.includes(m)))); }
check('VP: Cost assumptions tab shows', txt().includes('Middle mile cost per leg') && txt().includes('GM2 range'));
click(btn('New merchant')); await sleep(200);
setSelect(byTid('sim-new-plan'), SIMPLANS()[3]); await sleep(300);
check('VP: New merchant shows revenue and ASP and the GM2 check, no GM2 number and no P&L', visTxt().includes('Total revenue (EGP per month)') && !!visTid('gm2-verdict') && !visTxt().includes('GM2 %') && !visTxt().includes('Profit and loss'), ['GM2 %', 'Profit and loss'].filter((t) => visTxt().includes(t)).join(' | ') || 'no verdict');
check('VP: New merchant shows the peer reference without GM2 columns', visTxt().includes('Peer reference (merchants with similar volume)') && !visTxt().includes("Peers' GM2 %"));
check('VP: New merchant shows Selected peer KPIs and the size mix', txt().includes('Selected peer KPIs') && txt().includes('Variance vs peers') && txt().includes('Size mix (%)'));
{ const opts = Array.from(byTid('sim-new-plan').options).map((o) => o.value).filter(Boolean), allP = Object.keys(store.pricing.plans);
  check('VP: the plan list holds only plans ending in Dynamic or V2 (' + opts.length + ' of ' + allP.length + ' plans)', opts.length > 0 && opts.every((p) => /(dynamic|v2)\s*$/i.test(p)) && opts.length === SIMPLANS().length, opts.slice(0, 4).join(', '));
  const link = byTid('sim-peer-plan'); if (link) { const pl = link.textContent; click(link); await sleep(300); check('VP: clicking a plan in the peer reference uses it', byTid('sim-new-plan').value === pl, pl); }
  else check('VP: peer plans that cannot be simulated are not clickable', Array.from(document.querySelectorAll('[data-testid="sim-peer-plan"]')).every((b) => /(dynamic|v2)\s*$/i.test(b.textContent))); }
{ const sel = byTid('sim-new-ind'); const tag = store.ind.tags[0]; Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set.call(sel, tag); sel.dispatchEvent(new window.Event('change', { bubbles: true })); await sleep(300);
  check('VP: picking the merchant\'s industry filters the Selected peer KPIs', byTid('sim-peer-ind').textContent.includes(tag) && txt().includes('Industry ' + tag), tag); }
{ const gmTxt = () => visTid('gm2-verdict') && visTid('gm2-verdict').getAttribute('data-gap'); const g0 = gmTxt();   // 2026-12-13: the gap behind the verdict (not shown)
  click(btn('Cost assumptions')); await sleep(200); const inp = byTid('sim-cost-lmVar'); const v0 = +inp.value;
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(inp, String(v0 + 5)); inp.dispatchEvent(new window.FocusEvent('focusout', { bubbles: true })); inp.dispatchEvent(new window.Event('blur')); await sleep(300);
  check('VP: a cost change is kept in this browser and marked', !!window.localStorage.getItem('tt_pricing_cost_overrides_v1') && txt().includes('changed in this browser') && !!byTid('sim-cost-reset'));
  click(btn('New merchant')); await sleep(300); const g1 = gmTxt(); check('VP: the cost change moves the New merchant GM2 check', g0 && g1 && g0 !== g1, g0 + ' -> ' + g1);
  click(btn('Cost assumptions')); await sleep(200); click(byTid('sim-cost-reset')); await sleep(300); check('VP: Reset to defaults clears the browser\'s changes', !window.localStorage.getItem('tt_pricing_cost_overrides_v1') && txt().includes('All values are the defaults'));
  click(btn('New merchant')); await sleep(300); check('VP: after the reset the GM2 check is back', gmTxt() === g0, gmTxt()); }
click(btn("How it's calculated")); await sleep(200); check('VP: How it\'s calculated shows data, repricing, peers and profit rules', ['How the numbers are calculated', 'Repricing', 'Promo engine', 'peer reference', 'GM2 = total revenue'].every((t) => txt().includes(t)));

// VP browsing the AM and sales levels must not see the simulator button
for (const lvl of ['AMs', 'Sales']) { if (byTid('sim-back')) click(byTid('sim-back')); await sleep(300); click(btn(lvl)); await sleep(500); check('VP looking at the ' + lvl + ' view: no pricing simulator button', !byTid('sim-btn') && (lvl === 'Sales' || !!btn('Daily analysis'))); }   // the Sales view has no Daily analysis (sales month rules)
// VP opening the simulator from the team leaders view gets the team leader rules (no margin, no cost tab)
if (byTid('sim-back')) click(byTid('sim-back')); await sleep(300); await as('vp'); await sleep(300); click(btn('Team leaders')); await sleep(600);
click(byTid('sim-btn')); await waitFor(() => byTid('sim-search'), 60000);
check('VP via team leaders view: no Cost assumptions tab', !btn('Cost assumptions'));
await search(tlMine); await pickFirst(); await waitFor(() => txt().includes('Merchant data'), 8000); await pickPlan(); await waitFor(() => txt().includes('ASP (EGP per order)'), 8000);
check('VP via team leaders view: no GM2, no Direct cost, no Profit and loss', !txt().includes('GM2') && !txt().includes('Direct cost') && !txt().includes('Profit and loss') && !txt().includes('Total direct cost'));
click(btn('New merchant')); await sleep(200); setSelect(byTid('sim-new-plan'), SIMPLANS()[3]); await sleep(300);
check('VP via team leaders view: New merchant has no margin either', !txt().includes('GM2') && !txt().includes('Profit and loss'));
// ===== Head
await as('h:' + HEAD.id); await openSim();
check('Head: no Cost assumptions tab', !btn('Cost assumptions') && !!btn('New merchant'));
await search(theirs);
check("Head: cannot find a merchant owned by another head's team", txt().includes('No merchant found'));
await search(mine); check('Head: finds a merchant of his own team', !!Array.from(document.querySelectorAll('button')).find((x) => x.textContent.includes('(AM)') || x.textContent.includes('(sales)')));
await search(unassigned); check('Head: finds a merchant nobody owns', !!Array.from(document.querySelectorAll('button')).find((x) => x.textContent.includes('Not assigned')));
await pickFirst(); await waitFor(() => txt().includes('Merchant data'), 8000); await pickPlan(); await waitFor(() => txt().includes('GM2'), 8000);
check('Head: sees the GM2 check, no GM2 number, no cost and no P&L', !!visTid('gm2-verdict') && !visTxt().includes('GM2 %') && !visTxt().includes('Profit and loss') && !visTxt().includes('Total cost'));
click(btn('New merchant')); await sleep(200); setSelect(byTid('sim-new-plan'), SIMPLANS()[3]); await sleep(300);
check('Head: New merchant shows the GM2 check and no P&L', !!visTid('gm2-verdict') && !visTxt().includes('Profit and loss'));

// ===== Team leader
await as('t:' + TL.id); await openSim();
check('TL: no Cost assumptions tab', !btn('Cost assumptions'));
await search(tlOther); check("TL: cannot find a merchant outside his team", txt().includes('No merchant found'));
await search(unassigned); check('TL: cannot find an unassigned merchant', txt().includes('No merchant found'));
await search(tlMine); await pickFirst(); await waitFor(() => txt().includes('Merchant data'), 8000); await pickPlan(); await waitFor(() => txt().includes('ASP (EGP per order)'), 8000);
check('TL: sees revenue and ASP and the revenue breakdown, no GM2, no cost, no P&L', txt().includes('Total revenue (EGP per month)') && txt().includes('ASP bridge') && txt().includes('Revenue breakdown') && !txt().includes('GM2') && !txt().includes('Profit and loss') && !txt().includes('Total cost') && !txt().includes('First mile'));
click(btn('New merchant')); await sleep(200); setSelect(byTid('sim-new-plan'), SIMPLANS()[3]); await sleep(300);
check('TL: New merchant has no margin or P&L', txt().includes('Total revenue (EGP per month)') && !txt().includes('GM2') && !txt().includes('Profit and loss') && !txt().includes('Total cost') && !txt().includes('Cost before compensation'));
check('TL: peer reference and peer KPIs without GM2 columns or recommendations', txt().includes('Peer reference (merchants with similar volume)') && txt().includes('Selected peer KPIs') && !txt().includes("Peers' GM2") && !txt().includes('Recommended plan'));
check('TL: no compensation setting (cost only)', (click(btn('Existing merchants simulation')), true) && !txt().includes('Compensation per order'));
click(btn("How it's calculated")); await sleep(200); check('TL: How it\'s calculated has no cost or GM2 rules', txt().includes('How the numbers are calculated') && !txt().includes('GM2'));

// ===== AM and sales
const AM = PAYLOAD.org.ams[0].name;
await as('a:' + AM);
check('AM: no pricing simulator button', !byTid('sim-btn'));
await as('s:' + PAYLOAD.org.sales[0].id);
check('Sales: no pricing simulator button', !byTid('sim-btn'));

check('no runtime errors', errors.length === 0, errors.slice(0, 2).join(' | '));
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
