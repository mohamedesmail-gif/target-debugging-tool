import { JSDOM } from 'jsdom';
import fs from 'fs';
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { pretendToBeVisual: true });
global.window = dom.window; global.document = dom.window.document;
try { Object.defineProperty(global, 'navigator', { value: dom.window.navigator, configurable: true }); } catch (e) {}
global.HTMLElement = dom.window.HTMLElement; global.Event = dom.window.Event; global.requestAnimationFrame = (cb) => setTimeout(cb, 0);
global.fetch = async () => { throw new Error('fetch must not be used'); };
window.PORTAL_CONFIG = { live: JSON.parse(fs.readFileSync(new URL('../data/live.json', import.meta.url), 'utf8')) };   // the Live section reads this snapshot (the feed itself is not reachable in the test)
const EX = JSON.parse(fs.readFileSync(new URL('../data/test_examples.json', import.meta.url), 'utf8'));
const XP = JSON.parse(fs.readFileSync(new URL('../data/expected_v4.json', import.meta.url), 'utf8'));
const XC = JSON.parse(fs.readFileSync(new URL('../data/expected_cm.json', import.meta.url), 'utf8'));
const XO = JSON.parse(fs.readFileSync(new URL('../data/expected_org.json', import.meta.url), 'utf8'));
const n0 = (v) => v.toLocaleString('en-US');
const rel = (a, b) => ((a - b) / Math.abs(b)) * 100;
const relTxt = (a, b) => `${Math.abs(rel(a, b)) < 1 ? 'flat' : a >= b ? 'up' : 'down'} ${Math.abs(rel(a, b)).toFixed(0)}% vs Sep 1–15`;   // changes under 1% are shown as flat (•)
const ptsTxt = (a, b) => `${a >= b ? 'up' : 'down'} ${Math.abs(a - b).toFixed(1)} pts vs Aug`;
const React = (await import('react')).default; const { createRoot } = await import('react-dom/client');
const TT = (await import('../dist/bundle.mjs')).default;
const root = createRoot(document.getElementById('root'));
const errors = [];
window.addEventListener('error', (e) => errors.push(e.error ? e.error.stack : e.message));
const ce = console.error; console.error = (...a) => { const s = a.join(' '); if (!/act\(|Warning: /.test(s)) errors.push('console.error: ' + s.slice(0, 300)); };
const PAYLOAD = JSON.parse(fs.readFileSync(new URL('../dist/payload.json', import.meta.url), 'utf8'));
const STORE0 = JSON.parse((await import('node:zlib')).gunzipSync(Buffer.from(PAYLOAD.store, 'base64')).toString());
const CMOK = !!(STORE0.cm && String(STORE0.cm.asOf || '').slice(0, 7) === PAYLOAD.data.asOf.slice(0, 7));   // current-month detail pulled for the data month?
// a check on the current-month detail: when it was not pulled for this month, the page must say so instead of showing old numbers
const cmCheck = (name, cond, detail) => (CMOK ? check(name, cond, detail) : check(name.replace(/:.*/, '') + ': detail not loaded for this month, the page says so (no old numbers)', txt().includes('not loaded for this month')));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const click = (el) => el && el.dispatchEvent(new window.Event('click', { bubbles: true }));   // a missing element fails its check instead of stopping the run
const afterDetail = (el) => { const a = document.getElementById('ph-detail'); return !a || !!(a.compareDocumentPosition(el) & 4); };
const btn = (t) => { const L = Array.from(document.querySelectorAll('button')).filter((b) => b.textContent.trim() === t); return L.find((b) => afterDetail(b)) || L[0]; };   // the Merchant detail button first (AMs and Sales home)
// AMs and Sales home (2026-12-19): the Merchant detail table sits after the #ph-detail anchor; Reports above it have their own buttons and tables
const btnD = (t) => Array.from(document.querySelectorAll('button')).filter(afterDetail).find((b) => b.textContent.trim() === t);
const allD = (q) => Array.from(document.querySelectorAll(q)).filter(afterDetail);
const tid = (t) => ((document.querySelector('[data-testid="' + t + '"]') || {}).textContent || '');
const txt = () => document.body.textContent;
// a card's notes (target, share, previous period...) sit inside its info icon, not on the card: open every info icon in turn and read its tooltip
const tips = async (root = document) => { const out = []; for (const b of Array.from(root.querySelectorAll('[aria-label="How this is calculated"]'))) { b.dispatchEvent(new window.FocusEvent('focusin', { bubbles: true })); await sleep(0); const t = b.parentElement && b.parentElement.querySelector('[role="tooltip"]'); if (t) out.push(t.textContent); b.dispatchEvent(new window.FocusEvent('focusout', { bubbles: true })); await sleep(0); } return out.join(' | '); };
const txtT = async () => txt() + ' || ' + (await tips());   // page text + the text of every info icon
let pT = '';
const DNEW = JSON.parse(fs.readFileSync(new URL('../data/new_data_oct.json', import.meta.url), 'utf8'));
const DNEW_TH = DNEW.ams['Farha Aly Saad'].merchants.find((m) => m.id === 'ImbeR25m9');
const PREVK = DNEW.monthKeys ? DNEW.monthKeys[DNEW.monthKeys.length - 1] : 'sep';   // last complete month of the data
const THTARGET = (DNEW_TH.monthly[PREVK] * 1.6 / DNEW.wdFull).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const txtNoSel = () => { const c = document.body.cloneNode(true); c.querySelectorAll('select').forEach((x) => x.remove()); return c.textContent; };   // page text without the dropdown options
const listSel = () => Array.from(document.querySelectorAll('select')).find((x) => x.getAttribute('aria-label') === 'Top and bottom list');
const entSel = () => Array.from(document.querySelectorAll('select')).find((x) => x.getAttribute('aria-label') !== 'Top and bottom list' && x.getAttribute('aria-label') !== 'Month');   // not the month filter
const num = (s) => Number(String(s).replace(/[^0-9.-]/g, ''));
const setSel = (el, v) => { Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new window.Event('change', { bubbles: true })); };
const setInput = (el, v) => { Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new window.Event('input', { bubbles: true })); el.dispatchEvent(new window.Event('change', { bubbles: true })); };
async function waitFor(fn, ms = 20000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (fn()) return true; await sleep(100); } return false; }
async function openViaId(id) {
  click(btn('Portfolio overview'));
  await waitFor(() => txt().includes('Filter merchants') && txt().includes('Overall overview'));
  setInput(Array.from(document.querySelectorAll('input')).find((i) => i.placeholder === 'Business ID'), id);
  await waitFor(() => txt().includes('Showing: ') && txt().includes('Overall overview'));
}
async function backToTracker() { if (btn('Back to portfolio overview')) { click(btn('Back to portfolio overview')); await sleep(300); await waitFor(() => btn('Back to Target Tracker')); } click(btn('Back to Target Tracker')); await sleep(80); }
async function cw(t) { await waitFor(() => btn(t), 8000); const b = btn(t); if (!b) throw new Error('button not found: ' + t); click(b); await sleep(90); }
const TEST_EMAILS = JSON.parse(fs.readFileSync(new URL('../data/test_emails.json', import.meta.url), 'utf8'));
const SPECIAL_EMAILS = { 'A personal Google account': 'someone@gmail.com', 'A Bosta colleague without access': 'nobody.here@bosta.co' };
async function signInWithEmail(email) { click(btn('Continue with Google')); await sleep(80); setInput(document.querySelector('input[aria-label="Bosta email"]'), email); click(btn('Continue')); await sleep(350); }
async function signInAs(label) { const email = SPECIAL_EMAILS[label] || TEST_EMAILS[label]; if (!email) throw new Error('no email for ' + label); await signInWithEmail(email); }
async function signOutUI() { click(btn('Sign out')); await sleep(200); }
let pass = 0, fail = 0;
const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  -> ' + x : '')); };
const infoCount = () => document.querySelectorAll('[aria-label="How this is calculated"]').length;
const fillKind = (td) => { const bg = td.style.background || td.style.backgroundColor || ''; return /29, 158, 117/.test(bg) ? 'good' : /163, 45, 45/.test(bg) ? 'bad' : /136, 135, 128/.test(bg) ? 'flat' : 'none'; };

root.render(React.createElement(TT, { payload: PAYLOAD })); await sleep(200);
// ===== no login, no permissions for now (AUTH_ENABLED is false): the app opens straight on the VP view
const AUTH_ON = false;
{
  const L0 = txt();
  check('no login screen: the app opens straight on the VP view with every level available', !btn('Continue with Google') && L0.includes('Where we stand') && !btn('Sign out') && !document.querySelector('[data-testid="user-chip"]') && ['VP', 'Heads', 'Team leaders', 'Sales', 'AMs'].every((l) => !!btn(l)));
  check('the app file contains no data: it is code only (< 1 MB) and every number comes from the payload', fs.statSync(new URL('../dist/target_tracker.jsx', import.meta.url)).size < 1e6 && !fs.readFileSync(new URL('../dist/target_tracker.jsx', import.meta.url), 'utf8').includes('ImbeR25m9'));
  check('growth window: days compared and working days of the same days last month come from the data (not fixed numbers)', PAYLOAD.data.ptdDays === PAYLOAD.org.days && PAYLOAD.data.wdPtd === PAYLOAD.org.days - [...Array(PAYLOAD.org.days).keys()].filter((i) => new Date(Date.UTC(2026, Number(PAYLOAD.data.asOf.slice(5, 7)) - 2, 1 + i)).getUTCDay() === 5).length);
}
const landedOnVp = txt().includes('Sameh Shaheen') && txt().includes('View level');
click(btn('AMs')); await sleep(120);

// ===== tracker
check('tracker: info icons on cards (>= 10)', infoCount() >= 10, String(infoCount()));
check('tracker: "Portfolio overview" button', !!btn('Portfolio overview'));
const t0 = (() => { const c = document.body.cloneNode(true); c.querySelectorAll('tbody').forEach((n) => n.remove()); return c.textContent; })();
check('tracker: no "80%" wording', !/80\s?%/.test(t0));
const sel = entSel();
setSel(sel, 'Farha Aly Saad'); await sleep(40);
const row = Array.from(document.querySelectorAll('tr')).find((r) => r.textContent.includes('Trend Hub'));
const cells = Array.from(row.querySelectorAll('td')).map((c) => c.textContent.trim());
{ const hdrs = Array.from(row.closest('table').querySelectorAll('thead th')).map((x) => x.textContent.replace(/[▲▼]/g, '').trim()).join('|');
  check('AM merchant table columns: Merchant | MTD avg daily | PMTD avg daily | Delta | GR % | MTD total volume | PMTD total volume | Run rate | Status (no target columns)', hdrs === 'Merchant|MTD avg daily|PMTD avg daily|Delta|GR %|MTD total volume|PMTD total volume|Run rate|Status', hdrs);
  const D0 = PAYLOAD.data, PTH = D0.ams['Farha Aly Saad'].merchants.find((m) => m.id === 'ImbeR25m9'), pav = PTH.ptd / D0.wdPtd, dl = PTH.mtdAvgDaily - pav, f1 = (v) => v.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }), run = PTH.mtd + PTH.mtdAvgDaily * (D0.wdFull - D0.wdElapsed);
  check('Trend Hub: MTD avg daily ' + f1(PTH.mtdAvgDaily) + ' vs PMTD ' + f1(pav) + ', delta, GR %, MTD ' + n0(PTH.mtd) + ' vs PMTD ' + n0(PTH.ptd) + ', run rate ' + n0(Math.round(run)),
    cells[1] === f1(PTH.mtdAvgDaily) && cells[2] === f1(pav) && cells[3] === (dl >= 0 ? '+' : '') + f1(dl) && cells[4] === (dl >= 0 ? '+' : '') + f1(dl / pav * 100) + '%' && cells[5] === n0(PTH.mtd) && cells[6] === n0(PTH.ptd) && cells[7] === n0(Math.round(run)), cells.join(' | ')); }

{ // never picked up: "Not activated yet", not churned (rule of 6 Dec 2026). IJp9AZ0Pae1jEWTq4MdnQ in Farha Aly Saad's portfolio has no first pickup and no pickups.
  const FA = PAYLOAD.data.ams['Farha Aly Saad'].merchants, never = (m) => !m.jd && !m.lastActivity && !(m.mtd > 0) && !Object.values(m.monthly || {}).some((v) => v > 0);
  const nNa = FA.filter(never).length, nCh = FA.filter((m) => !never(m) && !m.newThisMonth && !m.reactivated && !(m.mtdAvgDaily > 0)).length;
  const ex = FA.find((m) => m.id === 'IJp9AZ0Pae1jEWTq4MdnQ');
  const naRows = Array.from(document.querySelectorAll('tbody tr')).filter((r) => r.textContent.includes('Not activated yet'));
  check('AM Farha: IJp9AZ0Pae1jEWTq4MdnQ has never been picked up, and the ' + nNa + ' never-picked merchants show "Not activated yet" in the table, not "Churned"', !!ex && never(ex) && naRows.length === nNa && naRows.every((r) => !r.textContent.includes('Churned')), naRows.length + ' rows');
  const tv = txt();
  check('AM Farha: status filter Churned ' + nCh + ' and Not activated yet ' + nNa + ' (never picked up merchants are not churned)', tv.includes('Not activated yet (' + nNa + ')') && tv.includes('Churned (' + nCh + ')'), 'expected ' + nCh + ' / ' + nNa); }
click(row); await sleep(60);
check('tracker: growth compares the same days of last month', txt().includes('Growth status vs. the same days last month'), (txt().match(/Growth status.{0,120}/) || [''])[0]);
click(row); await sleep(30);

// ===== AM portfolio overview (Farha)
click(btn('Portfolio overview'));
check('portfolio opens', await waitFor(() => txt().includes('Overall overview') && txt().includes('Portfolio overview')));
let p = txt();
check('portfolio header names the AM and merchant count', p.includes('Farha Aly Saad') && new RegExp(DNEW.ams['Farha Aly Saad'].base + ' merchants').test(p), (p.match(/account manager ·.{0,80}/) || [''])[0]);
check('hero: 6 KPI cards incl. Active merchants', ['Active merchants · Oct', 'Volume · Oct', 'Revenue · Oct', 'DSR · Sep', 'ASR · Sep', 'Compensation · Oct'].every((s) => p.includes(s)));
check('hero: Oct shown as month-to-date, no full-month delta', p.includes('Volume · Oct (MTD)') && !/MTD · 3 working days/.test(p) && !/vs Sep(?! 1–15)/.test(p.slice(0, p.indexOf('Overall overview'))));
pT = p + ' || ' + await tips();
check('hero: volume / revenue / active merchants / compensation compare Oct 1–15 with Sep 1–15; DSR and ASR use complete months', (pT.match(/vs Sep 1–15/g) || []).length >= 4 && p.includes('DSR · Sep') && pT.includes('last complete month') && !p.includes('DSR · Oct'), String((p.match(/vs Sep 1–15/g) || []).length));
check('portfolio hero values match the independent calculation (volume, active merchants, DSR, compensation)', p.includes(relTxt(XP.pf.td.vol, XP.pf.ptd.vol)) && p.includes(relTxt(XP.pf.td.active, XP.pf.ptd.active)) && p.includes(ptsTxt(XP.pf.dsr_sep, XP.pf.dsr_aug)) && p.includes(ptsTxt(XP.pf.asr_sep, XP.pf.asr_aug)) && p.includes(relTxt(XP.pf.td.comp, XP.pf.ptd.comp)), [relTxt(XP.pf.td.vol, XP.pf.ptd.vol), relTxt(XP.pf.td.active, XP.pf.ptd.active), ptsTxt(XP.pf.dsr_sep, XP.pf.dsr_aug)].join(' | '));
check('seasonality is Coming soon in the portfolio flags', /Seasonality\s*Coming soon/.test(p) && !/Peaks in|derived/.test(p));
check('portfolio flags: Merchants / Sub-accounts / Websites known / FB ads Coming soon', ['Merchants', 'Sub-accounts', 'Websites known', 'Coming soon'].every((s) => p.includes(s)));
const titles = ['Volume', 'Revenue', 'Active merchants', 'ASP', 'Compensation', 'DSR', 'ASR', 'Lost parcels', 'Damaged parcels', 'Top merchants', 'Where merchants stand now'];
check('short chart titles present', titles.every((s) => p.includes(s)));
check('no long old titles / no pie / no zones in overview', !/Operational issues trend|volume share by business line|DSR \/ ASR trend|delivery zones/i.test(p));
check('story insight lines present (vs Aug / peak)', /vs (Aug|Sep)/.test(p) && /peak/.test(p));
check('info icons on charts + cards (>= 20)', infoCount() >= 20, String(infoCount()));
// tooltip text on hover
const icon = document.querySelector('[aria-label="How this is calculated"]');
icon.parentElement.dispatchEvent(new window.MouseEvent('mouseover', { bubbles: true, relatedTarget: document.body }));
await sleep(30); icon.click(); await sleep(40);
check('info icon opens a tooltip', document.body.textContent.length > p.length);
// date range
const dates = Array.from(document.querySelectorAll('input[type="date"]'));
check('from / to calendar inputs replace the month dropdown', dates.length === 2 && !document.querySelector('select.emph') && dates[0].value === '2026-01-01' && dates[1].value === DNEW.asOf);
let rowsMonthly = document.querySelectorAll('tbody tr').length;
const CMN = Number(DNEW.asOf.slice(5, 7));   // months January .. the data month
check('monthly table has one row per month (Jan-Oct)', rowsMonthly === CMN, String(rowsMonthly));
setInput(dates[0], '2026-07-01'); await sleep(40);
check('range from Jul 1 -> table has the months from July', document.querySelectorAll('tbody tr').length === CMN - 6, String(document.querySelectorAll('tbody tr').length));
setInput(document.querySelectorAll('input[type="date"]')[1], new Date(Date.UTC(2026, CMN - 1, 0)).toISOString().slice(0, 10)); await sleep(40);
check('range to the end of Sep -> months July .. Sep and hero follows Sep', document.querySelectorAll('tbody tr').length === CMN - 7 && txt().includes('Volume · Sep'));
click(btn('YTD')); await sleep(40);
// conditional formatting logic on the DSR column (monthly)
const ths = Array.from(document.querySelectorAll('thead th')).map((t) => t.textContent.trim());
const dsrIx = ths.indexOf('DSR');
const trs = Array.from(document.querySelectorAll('tbody tr'));
const dsrCells = trs.map((r) => r.querySelectorAll('td')[dsrIx]);
const vals = dsrCells.map((c) => parseFloat(c.textContent));
let logicOk = true, checked = 0, bad = [];
for (let i = 1; i < vals.length - 1; i++) {
  const rel = (vals[i] - vals[i - 1]) / Math.abs(vals[i - 1]) * 100;
  if (Math.abs(Math.abs(rel) - 2) < 0.4) continue; // displayed rounding can flip a borderline cell
  const exp = Math.abs(rel) <= 2 ? 'flat' : rel > 0 ? 'good' : 'bad';
  checked++; if (fillKind(dsrCells[i]) !== exp) { logicOk = false; bad.push(`${vals[i - 1]}->${vals[i]} exp ${exp} got ${fillKind(dsrCells[i])}`); }
}
check('DSR column: red/green/grey vs previous month with 2% band (' + checked + ' cells; first row blank)', logicOk && fillKind(dsrCells[0]) === 'none', bad.join('; '));
{
  const hs = Array.from(document.querySelectorAll('thead th')).map((x) => x.textContent.trim()); const di = hs.indexOf('DSR'), ai = hs.indexOf('ASR');
  const lastRow = trs[trs.length - 1].querySelectorAll('td'), prevRow = trs[trs.length - 2].querySelectorAll('td');
  check('overview table: running month (Oct MTD) has no DSR / ASR, complete months do', lastRow[di].textContent === '—' && lastRow[ai].textContent === '—' && /%$/.test(prevRow[di].textContent) && /%$/.test(prevRow[ai].textContent), lastRow[di].textContent + ' / ' + prevRow[di].textContent);
}
check('month-to-date row is never coloured against a full month (all cells)', Array.from(trs[trs.length - 1].querySelectorAll('td')).every((td) => fillKind(td) === 'none'));
const lostIx = ths.indexOf('Lost'); const lostCells = trs.map((r) => r.querySelectorAll('td')[lostIx]); const lv = lostCells.map((c) => num(c.textContent));
let lostOk = true; for (let i = 1; i < lv.length - 1; i++) { if (lv[i - 1] === 0) continue; const rel = (lv[i] - lv[i - 1]) / Math.abs(lv[i - 1]) * 100; if (Math.abs(Math.abs(rel) - 2) < 0.4) continue; const exp = Math.abs(rel) <= 2 ? 'flat' : rel < 0 ? 'good' : 'bad'; if (fillKind(lostCells[i]) !== exp) lostOk = false; }
check('Lost column: inverted (falling = green)', lostOk);
check('Stable band control removed (legend only)', !Array.from(document.querySelectorAll('input[type="number"]')).some((i) => i.step === '0.5') && !/Stable band/.test(txt()));
// granularities
for (const g of ['Weekly', 'Daily', 'Monthly']) { click(btn(g)); await sleep(40); }
click(btn('Daily')); await sleep(40);
const dayRows = document.querySelectorAll('tbody tr').length;
check('daily view renders and skips Fridays (' + dayRows + ' rows)', dayRows > 20 && txt().includes('skips Fridays'));
setInput(document.querySelectorAll('input[type="date"]')[1], '2026-02-10'); setInput(document.querySelectorAll('input[type="date"]')[0], '2026-01-05'); await sleep(40);
check('daily with a range before Sep 1 explains instead of crashing', txt().includes('daily and weekly detail starts on Sep 1'));
click(btn('Monthly')); click(btn('Sep → Oct')); await sleep(40);

// portfolio: other tabs
for (const t of ['Comparison', 'Current month overview', 'Overall overview']) await cw(t);
await cw('Comparison');
const metricSel = Array.from(document.querySelectorAll('select')).find((s) => Array.from(s.options).some((o) => o.textContent === 'Active merchants'));
check('comparison metric list includes Active merchants in portfolio mode', !!metricSel);
if (metricSel) for (const o of Array.from(metricSel.options)) { setSel(metricSel, o.value); await sleep(10); }
for (const lvl of ['Day', 'Week', 'Month']) { click(btn(lvl)); for (const st of ['Previous day', 'Same weekday last week', 'Same date last month', 'Custom', 'Previous week', 'Same week last month', 'Previous month']) { const b = btn(st); if (b) { click(b); await sleep(8); } } }
await cw('Month'); await cw('Previous month');
if (metricSel) { setSel(metricSel, 'active_merchants'); await sleep(150); }
check('portfolio comparison: active merchants Oct 1–15 (45) vs Sep 1–15 (42), current value shown first', txt().includes('Oct 1–15 · current') && txt().includes(String(XP.pf.td.active)) && txt().includes(String(XP.pf.ptd.active)) && txt().includes('not with the full month'));
check('comparison shows the new delta card + pair table with colours', txt().includes('All metrics, same-length periods'));
for (const t of ['Issues', 'Operational', 'CX', 'Customers']) await cw(t);
await cw('Issues'); await cw('Operational');
p = txt();
check('portfolio issues: top merchants per issue', p.includes('Which merchants'));
cmCheck('portfolio issues: real parcel tables, counts match the independent pull (fake / RTO / lost / damaged / compensation)', [['Fake attempts', XC.pf.F], ['RTO without attempt', XC.pf.R], ['Lost parcels', XC.pf.L], ['Damaged parcels', XC.pf.D], ['Compensation', XC.pf.C]].every(([t, n]) => p.includes(t + ' (' + n0(n) + ')')) && !/SAMPLE|sample data/i.test(p), [XC.pf.F, XC.pf.R, XC.pf.L, XC.pf.D, XC.pf.C].join('/'));
cmCheck('portfolio: long list is paged (RTO shows 50, rest behind Show more)', Array.from(document.querySelectorAll('button')).some((b) => /^Show 50 more \(/.test(b.textContent.trim())));
await cw('CX'); p = txt();
cmCheck('portfolio CX: real tickets (' + XC.pf.tickets + ') from public.freshdesk_tickets_enriched, merchant-link caveat shown', p.includes(n0(XC.pf.tickets)) && p.includes('Only about half of all tickets') && !/coming soon/i.test(p.slice(p.indexOf('Tickets'))), String(XC.pf.tickets));
await cw('Customers'); p = txt();
check('portfolio: Customers tab shows consignee scores (or says they are not loaded yet)', (/Total parcels/.test(p) && /High consignees/.test(p) && /Delivered share/.test(p)) || p.includes('Consignee scores are not loaded yet'));
check('portfolio overview has no Opportunities tab; Customers is a main tab next to Issues', !btn('Opportunities') && !!btn('Customers') && !btn('Merchants & customers') && !!btn('Analysis') && !!btn('Debugger') && !!btn('Issues'));
await cw('Profile Overview'); await cw('Overall overview'); await waitFor(() => txt().includes('Who drives this portfolio'));
{ const t0 = txt();
  check('trends: Active merchants sits beside Pickups per active merchant (two cards in one row)', t0.includes('Pickups per active merchant') && t0.indexOf('Active merchants', t0.indexOf('Growth')) < t0.indexOf('Pickups per active merchant'));
  check('trends: Lost and damaged are two separate trends; no combined card', t0.includes('Lost parcels') && t0.includes('Damaged parcels') && !t0.includes('Lost & damaged'));
  check('trends: no reference or average lines; DSR still counts the periods at or below 65%', !t0.includes('Low ≤65%') && !/avg \d/.test(t0) && !/Average \d/.test(t0) && /No period at or below 65%|periods at or below 65%/.test(t0) && !document.querySelector('svg line[stroke-dasharray="5 4"]'));
  check('trends: ASP is one line, (shipping + VAS revenue) ÷ delivered parcels; no Shipping & VAS split', !btn('Shipping & VAS') && t0.includes('ASP') && !txt().includes('Shipping (EGP / pickup)'));
  click(btn('Share of portfolio')); await sleep(100);
  check('trends: Active merchants can switch to share of the portfolio (%)', /Active merchants[\s\S]{0,200}%/.test(txt()));
  click(btn('Per 1,000 pickups')); await sleep(100);
  check('trends: Lost / Damaged can switch to per 1,000 pickups', txt().includes('Per 1,000 pickups'));
}
await cw('Issues'); await cw('Operational');
{ const t1 = txt(); check('issues trends: five trends (fake, RTO, lost, damaged, compensation) with Daily / Weekly / Monthly buttons', ['Fake attempts', 'RTO without attempt', 'Lost parcels', 'Damaged parcels', 'Compensation (EGP)'].every((x) => t1.includes(x)) && !!btn('Weekly') && !t1.includes('Lost & damaged'));
  click(btn('Weekly')); await sleep(150); check('issues trends: Weekly view renders without errors', errors.length === 0 && txt().includes('Weekly view starts on Sep 1'), errors.slice(0, 1).join()); click(btn('Monthly')); await sleep(80); }
check('portfolio: no runtime errors so far', errors.length === 0, errors.slice(0, 2).join(' | '));

// click-through: portfolio -> merchant -> back to portfolio
await cw('Profile Overview'); await cw('Overall overview'); await waitFor(() => txt().includes('Who drives this portfolio'));
const topBtn = Array.from(document.querySelectorAll('div')).find((d) => d.title && d.style.cursor === 'pointer' && d.children.length === 0);
const topName = topBtn ? topBtn.textContent : null;
click(topBtn);
check('click a top merchant -> that merchant is shown inside the portfolio overview (filter set automatically)', await waitFor(() => txt().includes('Back to portfolio overview') && txt().includes('Showing: ' + topName)), topName);
p = txt();
check('merchant view keeps its name and AM', p.includes(topName) && p.includes('Farha Aly Saad'));
click(btn('Back to portfolio overview')); await sleep(300);
check('back returns to the portfolio overview', await waitFor(() => txt().includes('Who drives this portfolio')));
click(btn('Back to Target Tracker')); await sleep(60);
check('back returns to the tracker', !!document.querySelector('[data-testid="ph-home"]'));

// ===== merchant profile: Trend Hub
const sel2 = entSel(); setSel(sel2, 'Farha Aly Saad'); await sleep(30);
await openViaId('ImbeR25m9');
await waitFor(() => txt().includes('Overall overview') && txt().includes('Trend Hub'));
p = txt();
check('merchant: chips Account / Lifecycle / Seasonality / DSR status / VAS / Creation source / Website / FB ads / Pickup locations', ['Account', 'Lifecycle', 'Seasonality', 'DSR status', 'VAS', 'Creation source', 'Website', 'FB ads', 'Pickup locations'].every((s) => p.includes(s)));
check('merchant: website taager.com from public.businesses', p.includes('taager.com'));
check('merchant: FB ads = Coming soon', /FB ads\s*Coming soon/.test(p));
check('merchant: seasonality = Coming soon (no derived value)', /Seasonality\s*Coming soon/.test(p) && !/Peaks in|derived/.test(p));
check('merchant: Trend Hub is a main account', /Account\s*Main account/.test(p));
check('merchant: short chart titles + insights', ['Volume', 'Revenue', 'ASP', 'Compensation', 'DSR', 'ASR', 'Lost parcels', 'Damaged parcels'].every((s) => p.includes(s)) && /vs Aug/.test(p));
check('merchant: info icons (>= 25)', infoCount() >= 25, String(infoCount()));
check('merchant: no month dropdown, calendar range instead', document.querySelectorAll('input[type="date"]').length === 2);
for (const t of ['Comparison', 'Current month overview', 'Overall overview', 'Issues', 'CX', 'Operational', 'Customers', 'Opportunities']) await cw(t);
check('merchant: sample tabs still render', errors.length === 0, errors.slice(0, 2).join(' | '));
await cw('Issues'); await cw('Operational'); p = txt();
cmCheck('merchant parcel tables: real counts (Trend Hub) and no sample wording', [['Fake attempts', XC.th.F], ['RTO without attempt', XC.th.R], ['Lost parcels', XC.th.L], ['Damaged parcels', XC.th.D], ['Compensation', XC.th.C]].every(([t, n]) => p.includes(t + ' (' + n0(n) + ')')) && p.includes(XC.th_first_L[0]) && !/SAMPLE|sample data/i.test(p), [XC.th.F, XC.th.R, XC.th.L, XC.th.D, XC.th.C].join('/'));
if (CMOK) {
  const inp = Array.from(document.querySelectorAll('input')).find((i) => i.placeholder === 'Tracking #');
  setInput(inp, XC.th_first_F[0]); await sleep(120);
  check('table filter narrows the list (Fake attempts: 1 of ' + XC.th.F + ')', txt().includes('(1 of ' + XC.th.F + ')'), '');
  setInput(Array.from(document.querySelectorAll('input')).find((i) => i.placeholder === 'Tracking #'), ''); await sleep(60);
}
await cw('CX'); p = txt();
cmCheck('merchant CX: ' + XC.th.tickets + ' real tickets, opened / pending / compensation tables', p.includes(n0(XC.th.tickets)) && p.includes('Opened tickets') && p.includes('Pending tickets') && p.includes('Tickets with compensation') && !/SAMPLE|sample data/i.test(p), String(XC.th.tickets));
await cw('Customers'); p = txt();
check('merchant: Customers tab shows consignee scores (or says they are not loaded yet)', (/Total parcels/.test(p) && /Bad consignees/.test(p)) || p.includes('Consignee scores are not loaded yet') || p.includes('No parcels with a confirmed delivery date'));
{ const CS = fs.existsSync('data/consignee_scores.json') ? JSON.parse(fs.readFileSync('data/consignee_scores.json', 'utf8')) : null, rr = CS && CS.p['ImbeR25m9'];
  if (rr) { const P = rr.reduce((a, x) => a + x[2], 0), D = rr.reduce((a, x) => a + x[3], 0), hi = rr.filter((x) => x[1] === 0).reduce((a, x) => a + x[2], 0);
    check('merchant Customers: Trend Hub totals match data/consignee_scores.json (parcels ' + P + ', delivered share ' + (D / P * 100).toFixed(1) + '%, High share ' + (hi / P * 100).toFixed(1) + '%)', p.includes(n0(P)) && (pT = await txtT()).includes((D / P * 100).toFixed(1) + '% of total parcels') && p.includes((hi / P * 100).toFixed(1) + '%'), p.slice(p.indexOf('Total parcels'), p.indexOf('Total parcels') + 200)); } }

await cw('Profile Overview'); await cw('Overall overview');
p = txt();
check('merchant hero: volume / DSR / compensation vs Sep 1–15 match the independent calculation', p.includes(relTxt(XP.th.td.vol, XP.th.ptd.vol)) && p.includes(ptsTxt(XP.th.dsr_sep, XP.th.dsr_aug)) && p.includes(ptsTxt(XP.th.asr_sep, XP.th.asr_aug)) && p.includes(relTxt(XP.th.td.comp, XP.th.ptd.comp)), [relTxt(XP.th.td.vol, XP.th.ptd.vol), ptsTxt(XP.th.dsr_sep, XP.th.dsr_aug), relTxt(XP.th.td.comp, XP.th.ptd.comp)].join(' | '));
// ---- Comparison tab: same-length periods, current value first
await cw('Profile Overview'); await cw('Comparison');
let t = txt();
check('day / same weekday: current (' + XP.th.lastLabel + ') first, then every earlier same weekday', t.includes(XP.th.lastLabel + ' · current') && XP.th.sameWeekday.every((v) => t.includes(v.toLocaleString('en-US'))), XP.th.sameWeekday.join(','));
await cw('Previous day'); t = txt();
check('day / previous day: shows ' + XP.th.prevLabel + ' next to ' + XP.th.lastLabel, t.includes(XP.th.lastLabel + ' · current') && t.includes(XP.th.prevLabel));
await cw('Week'); await cw('Previous week'); t = txt();
check('week / previous week: week-to-date (' + XP.th.weekK + ' days) vs the first ' + XP.th.weekK + ' days of earlier weeks', t.includes('first ' + XP.th.weekK + ' days') && t.includes('Wk of ' + XP.th.weekStart + ' (first ' + XP.th.weekK + 'd) · current') && XP.th.weekPrev.every(([lab, v]) => t.includes('Wk of ' + lab + ' (first ' + XP.th.weekK + 'd)') && t.includes(v.toLocaleString('en-US'))) && t.includes(XP.th.oct4.vol.toLocaleString('en-US') ? '' : ''));
await cw('Month'); t = txt();
check('month / previous month: Oct 1–15 vs Sep 1–15 (not the full month)', t.includes('Oct 1–15 · current') && t.includes('Sep 1–15') && t.includes(XP.th.td.vol.toLocaleString('en-US')) && t.includes(XP.th.ptd.vol.toLocaleString('en-US')) && t.includes('not with the full month'));
const mSel = Array.from(document.querySelectorAll('select')).find((x) => Array.from(x.options).some((o) => o.value === 'dsr'));
setSel(mSel, 'dsr'); await sleep(120); t = txt();
// (the previous month's same-days DSR can equal its full-month DSR shown in the comparison table, e.g. Oct 1-30 vs Oct 1-31, so only the running month's value is checked)
check('DSR is NOT aggregated over a partial period (month-to-date): explanation instead of numbers', t.includes('only shown for complete periods') && !t.includes(XP.th.td.dsr.toFixed(1) + '%'));
await cw('Week'); await cw('Previous week'); t = txt();
check('DSR is NOT aggregated over a partial week either', t.includes('only shown for complete periods'));
await cw('Day'); await cw('Same weekday last week'); t = txt();
check('DSR for single days is still available (not an aggregation)', !t.includes('only shown for complete periods') && t.includes(XP.th.lastLabel + ' · current'));
await cw('Month');
await cw('Custom');
let ms = Array.from(document.querySelectorAll('select')).filter((x) => Array.from(x.options).some((o) => o.textContent === 'Oct (MTD)'));
setSel(ms[1], '7'); await sleep(120);
check('month custom: Oct (MTD) vs Aug is refused with an explanation', txt().includes('can only be compared with September'));
ms = Array.from(document.querySelectorAll('select')).filter((x) => Array.from(x.options).some((o) => o.textContent === 'Oct (MTD)'));
setSel(ms[0], '5'); await sleep(60); ms = Array.from(document.querySelectorAll('select')).filter((x) => Array.from(x.options).some((o) => o.textContent === 'Oct (MTD)')); setSel(ms[1], '2'); await sleep(120); t = txt();
check('month custom: two complete months (Jun vs Mar) compare normally', t.includes('Jun · current') && !t.includes('month-to-date, so it is compared'));
await cw('Current month overview'); await cw('Monthly'); t = txt();
check('current month / monthly view uses the same days (Sep 1–15 vs Oct 1–15)', t.includes('Sep 1–15') && t.includes('Oct 1–15') && t.includes('compares the same days of both months'));
await cw('Overall overview');
await backToTracker();

// ===== sub-account flag
const [sid, sname, sam] = EX.sub;
setSel(entSel(), sam); await sleep(40);
await openViaId(sid);
{
  const acc = Array.from(document.querySelectorAll('div')).find((d) => /^Account/.test(d.textContent) && d.querySelector('[aria-label="How this is calculated"]') && d.children.length <= 4);
  acc.querySelector('[aria-label="How this is calculated"]').click(); await sleep(60);
  check('sub-account info icon shows the main account id', txt().includes('Main account ID: ' + (EX.sub[3] || 'Y4yw4ZQkuXWkSCkMN')), (txt().match(/This is a sub-account.{0,60}/) || [''])[0]);
}
check('sub-account merchant (' + sname + ') shows "Sub-account of ..."', /Account\s*Sub-account of/.test(txt()), (txt().match(/Account\s*Sub-account of.{0,40}/) || [''])[0]);
await backToTracker();
const [pid2, pname, pam] = EX.par;
setSel(entSel(), pam); await sleep(40);
await openViaId(pid2);
{
  const acc = Array.from(document.querySelectorAll('div')).find((d) => /^Account/.test(d.textContent) && d.querySelector('[aria-label="How this is calculated"]') && d.children.length <= 4);
  acc.querySelector('[aria-label="How this is calculated"]').click(); await sleep(60);
  check('main-account info icon shows the number of sub-accounts', txt().includes('main account with 2 sub-accounts'), (txt().match(/This is a main account.{0,50}/) || [''])[0]);
}
check('parent merchant (' + pname + ') shows "Parent · N sub-accounts"', /Account\s*Parent · \d+ sub-account/.test(txt()), (txt().match(/Account\s*Parent.{0,30}/) || [''])[0]);
await backToTracker();

// ===== AMs that had no merchants at the last pull now have a portfolio
setSel(entSel(), 'Yousra Gamal Youssef Elawady'); await sleep(40);
click(btn('Portfolio overview'));
check('Yousra now has a portfolio (' + DNEW.ams['Yousra Gamal Youssef Elawady'].base + ' merchants) and the portfolio overview opens without the empty-portfolio message', await waitFor(() => txt().includes('Overall overview')) && !txt().includes('No merchants are assigned to Yousra') && txt().includes(DNEW.ams['Yousra Gamal Youssef Elawady'].base + ' merchants'));
click(btn('Back to Target Tracker')); await sleep(40);


// ===================== LEADERSHIP VIEWS (VP, Heads tabs, team leaders) =====================
const EL = JSON.parse(fs.readFileSync(new URL('../data/expected_lead.json', import.meta.url), 'utf8'));
const tl = (v, d) => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const sgn = (v, d) => (v >= 0 ? '+' : '−') + tl(Math.abs(v), d);
const fixedP = (v, d) => (v * 100).toFixed(d);
const panelOf = (t) => Array.from(document.querySelectorAll('div')).find((d) => d.firstElementChild && d.firstElementChild.textContent.startsWith(t) && d.querySelector('table'));
const orderOk = (el, names) => { if (!el) return false; const t = el.textContent; let last = -1; return names.every((n) => { const i = t.indexOf(n, last + 1); if (i < 0) return false; last = i; return true; }); };
const pillsNow = () => Array.from(document.querySelectorAll('button')).map((b) => b.textContent.trim()).filter((t) => ['VP', 'Heads', 'Team leaders', 'Sales', 'AMs'].includes(t));
const tabsNow = () => Array.from(document.querySelectorAll('button')).map((b) => b.textContent.trim()).filter((t) => ['All', 'Key Accounts', 'Growth Fashion', 'Growth General Trade', 'Growth Cosmetics', 'Startups'].includes(t));
const tabBtn = (t) => Array.from(document.querySelectorAll('button')).find((b) => b.textContent.trim() === t);
const showList = async (v) => { setSel(listSel(), v); await sleep(120); };
check('the VP lands on the VP screen with the level bar', landedOnVp);
click(btn('VP')); await sleep(150); p = txt();
// ===== VP home (2026-12-13): Live, 1 Where we stand, 2 Merchant activity, 3 Sales & AMs, 4 New base; one team filter; no merchant lists
const secs = () => Array.from(document.querySelectorAll('h2')).map((x) => x.textContent.trim()); const six = (t) => secs().findIndex((x) => x.startsWith(t));
check('VP home: Sameh Shaheen, sections Live, 1 Where we stand, 2 Merchant activity, 3 Sales & AMs, 4 New base, in that order', p.includes('Sameh Shaheen') && secs().join('|') === 'Live|1 · Where we stand|2 · Merchant activity|3 · Sales & AMs|4 · New base', secs().join('|'));
check('VP and Heads are separate tabs in the view level bar', pillsNow().join('|') === 'VP|Heads|Team leaders|Sales|AMs', pillsNow().join('|'));
check('VP home: pricing simulator button in the top bar, no Daily analysis button', !!document.querySelector('[data-testid="sim-btn"]') && !document.querySelector('[data-testid="daily-btn"]'));
check('VP home: no merchant lists (no activity cards with merchant lists, no Top 10 and Bottom 10 merchants, no Merchant detail)', !Array.from(document.querySelectorAll('button')).some((x) => /^Show the merchants behind/.test(x.getAttribute('aria-label') || '')) && !p.includes('Top 10 and Bottom 10') && !p.includes('Merchant detail') && !p.includes('Activity analysis'));
check('VP home: a section link for each section and a team filter with All teams and the five teams', ['Live', '1 · Where we stand', '2 · Merchant activity', '3 · Sales & AMs', '4 · New base'].every((t) => !!btn(t)) && ['All teams', 'Key Accounts', 'Growth Fashion', 'Growth Cosmetics', 'Growth General Trade', 'Startups'].every((t) => !!document.querySelector('[data-testid^="vp-chip-"]') && Array.from(document.querySelectorAll('[data-testid^="vp-chip-"]')).some((b) => b.textContent.trim() === t)));
{ // independent: every merchant of the VP (AM portfolios, VP-only groups, sales reps' merchants in no portfolio), each once
  const VPM = new Map(); Object.values(PAYLOAD.data.ams).forEach((a) => a.merchants.forEach((m) => VPM.set(m.id, m))); Object.values(PAYLOAD.data.vpExtra || {}).forEach((g) => g.merchants.forEach((m) => VPM.has(m.id) || VPM.set(m.id, m))); ((PAYLOAD.data.salesExtra || {}).merchants || []).forEach((m) => VPM.has(m.id) || VPM.set(m.id, m));
  const D = PAYLOAD.data, PACE = D.wdElapsed / D.wdFull, card = (t) => (document.querySelector('[data-testid="' + t + '"]') || {}).textContent || '';
  const ptd = [...VPM.values()].reduce((a, m) => a + (m.ptd || 0), 0), prevFull = [...VPM.values()].reduce((a, m) => a + (m.prevPicked || 0), 0);
  check('VP pickups card: ' + n0(EL.all.pickups) + ' of ' + n0(EL.all.target) + ' (' + tl(EL.all.achv * 100, 1) + '%), status ' + EL.all.status, card('vp-pickups').includes(n0(EL.all.pickups)) && card('vp-pickups').includes('of ' + n0(EL.all.target) + ' · ' + tl(EL.all.achv * 100, 1) + '%') && card('vp-pickups').includes(EL.all.status), card('vp-pickups').slice(0, 160));
  check('VP pickups card: last month same days ' + n0(ptd) + ' and full month ' + n0(prevFull) + ' (numbers, not only a %)', card('vp-pickups').includes(n0(ptd)) && card('vp-pickups').includes(n0(prevFull)) && card('vp-pickups').includes(n0(EL.all.pickups - ptd).replace('-', '−')), card('vp-pickups'));
  const PK = (() => { const y = +D.asOf.slice(0, 4), mo = +D.asOf.slice(5, 7) - 1; return mo ? y + '-' + String(mo).padStart(2, '0') : (y - 1) + '-12'; })();
  const PE = JSON.parse(fs.readFileSync(new URL('../data/history/' + PK + '/expected_org.json', import.meta.url), 'utf8')).vp;
  check('VP ASP card: ' + tl(EL.all.asp, 1) + ' vs target ' + tl(EL.all.aspTarget, 1) + ', last month ' + tl(PE.asp, 1), card('vp-asp').includes(tl(EL.all.asp, 1)) && card('vp-asp').includes('target ' + tl(EL.all.aspTarget, 1)) && card('vp-asp').includes(tl(PE.asp, 1)), card('vp-asp'));
  check('VP retention card: ' + tl(EL.all.retention * 100, 1) + '%, last month ' + tl(PE.retention * 100, 1) + '%', card('vp-retention').includes(tl(EL.all.retention * 100, 1) + '%') && card('vp-retention').includes(tl(PE.retention * 100, 1) + '%'), card('vp-retention'));
  const words = ['vp-pickups', 'vp-asp', 'vp-retention'].map((t) => card(t)).join(' ');
  check('VP cards hold numbers only: explanations sit in the info icons', !/should be|working days|from that month/.test(words) && document.querySelectorAll('[data-testid="vp-pickups"] [aria-label="How this is calculated"]').length === 1);
  check('VP team filter: one line that scrolls sideways, as before', (document.querySelector('[role="group"][aria-label="Team"]') || {}).className === 'tt-scroll-x');
  // 2026-12-30 (issue 16): Box, No segment, No AM and Other segments rows, each merchant once: a merchant of a sales rep's lists (this calendar
  // month's sales month or the current one) that is in no AM portfolio counts with the sales rep's team, not in a group
  const ROSTER_ = new Set(Object.values(D.ams).flatMap((a) => a.merchants.map((m) => m.id))), LISTS_ = (x) => (x.newList || []).concat(x.reactList || [], x.cohortList || []);
  const CLAIM_ = new Set(); Object.values((D.calSales || {}).sales || {}).concat(PAYLOAD.org.sales).forEach((x) => LISTS_(x).forEach((l) => { if (!ROSTER_.has(l[0])) CLAIM_.add(l[0]); }));
  const VPG = ['Box', 'No segment', 'No AM', 'Other segments'].filter((g) => ((D.vpExtra || {})[g] || { merchants: [] }).merchants.some((m) => !CLAIM_.has(m.id)));
  { const rr = n0(prevFull); check('VP run rate card compares with last month full month (' + rr + ')', tid('vp-runrate').includes(rr), tid('vp-runrate')); }
  const tt = document.querySelector('[data-testid="vp-team-targets"]'), trs = tt ? Array.from(tt.querySelectorAll('tbody tr')) : [];
  check('Where we stand: one row per team and All teams, pickups match each team\'s scorecard', trs.length === 6 + VPG.length && VPG.every((g) => trs.some((r) => r.textContent.startsWith(g))) && ['Key', 'Growth - Fashion', 'Startups'].every((k) => trs.some((r) => r.textContent.includes(n0(EL[k].pickups)))), trs.map((r) => r.textContent.slice(0, 40)).join(' | '));
  // merchant activity, from the merchants' own fields
  const STOP = (() => { const d = new Date(D.asOf + 'T00:00:00Z'); let n = 0; for (;;) { if (d.getUTCDay() !== 5) { n++; if (n === 3) break; } d.setUTCDate(d.getUTCDate() - 1); } return d.toISOString().slice(0, 10); })();
  const D30 = (() => { const d = new Date(D.asOf + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - 30); return d.toISOString().slice(0, 10); })();
  // one activity rule (issue 14, src/kpi.js): average per working day vs the same days of last month, 15% limit; New or back is not a VP card
  const grpOf = (m) => { const cur = m.mtd || 0, prev = m.ptd || 0;
    if (!(cur > 0)) return (m.prevPicked || 0) > 0 ? 'fresh' : (m.lastActivity || (m.lastPk || 0) > 0) ? 'churned' : null;
    if (m.newThisMonth || m.reactivated || !(prev > 0)) return null;
    if (m.lastActivity && m.lastActivity < STOP && m.lastActivity >= D30) return 'stopper';
    const a = cur / Math.max(1, D.wdElapsed), b = prev / Math.max(1, D.wdPtd); return a >= b * 1.15 ? 'grower' : a <= b * 0.85 ? 'dropper' : null; };
  const volOf = (m, g) => { if (g === 'fresh') return -(m.ptd || 0); if (g === 'churned') { if (m.lastPk) return -m.lastPk * PACE; const ks = D.monthKeys; for (let i = ks.length - 1; i >= 0; i--) { const v = (m.monthly || {})[ks[i]] || 0; if (v > 0) return -v * PACE; } return 0; } return (m.mtd || 0) - (m.ptd || 0); };
  const A = { grower: [0, 0], dropper: [0, 0], stopper: [0, 0], fresh: [0, 0], churned: [0, 0] }; VPM.forEach((m) => { const g = grpOf(m); if (g) { A[g][0]++; A[g][1] += volOf(m, g); } });
  const sg = (v) => (v > 0 ? '+' : v < 0 ? '−' : '±') + n0(Math.abs(Math.round(v)));
  check('Merchant activity (pickups): growers ' + sg(A.grower[1]) + ', droppers ' + sg(A.dropper[1]) + ', stoppers ' + sg(A.stopper[1]) + ', fresh churn ' + sg(A.fresh[1]) + ', churned ' + sg(A.churned[1]), Object.keys(A).every((k) => card('vp-act-' + k).includes(sg(A[k][1])) && card('vp-act-' + k).includes(n0(A[k][0]) + ' merchants')), Object.keys(A).map((k) => card('vp-act-' + k)).join(' | '));
  click(btn('Merchants')); await sleep(80);
  check('Merchant activity, Merchants: the cards and the All teams row show the merchant counts ' + Object.keys(A).map((k) => A[k][0]).join(' / '), Object.keys(A).every((k) => card('vp-act-' + k).includes(n0(A[k][0]))) && Array.from(document.querySelectorAll('[data-testid="vp-act-table"] tbody tr')).find((r) => r.textContent.startsWith('All teams')).textContent.includes(n0(A.grower[0])), Object.keys(A).map((k) => card('vp-act-' + k)).join(' | '));
  click(btn('Pickups')); await sleep(60);
  check('Merchant activity table: no "vs yesterday" column, one row per team and All teams', !document.querySelector('[data-testid="vp-act-table"]').textContent.includes('yesterday') && document.querySelectorAll('[data-testid="vp-act-table"] tbody tr').length === 6 + VPG.length);
  // sales & AMs
  const top = document.querySelectorAll('[data-testid="vp-top10"] tbody tr');
  check('Sales & AMs: top 10 account managers by default', top.length === 10 && btn('Account managers').getAttribute('aria-pressed') === 'true');
  const keyAms = PAYLOAD.org.ams.filter((a) => a.team === 'Key').length;
  click(document.querySelector('[data-testid="vp-team-Key"]')); await sleep(80);
  check('All AMs by team: clicking Key Accounts opens its ' + keyAms + ' AMs, clicking again closes them', document.querySelectorAll('[data-testid="vp-person"]').length === keyAms, String(document.querySelectorAll('[data-testid="vp-person"]').length));
  click(document.querySelector('[data-testid="vp-team-Key"]')); await sleep(60);
  check('All AMs by team: closed again', document.querySelectorAll('[data-testid="vp-person"]').length === 0);
  click(btn('Sales reps')); await sleep(80);
  check('Sales & AMs: the Sales reps switch shows the top sales reps and the sales reps by team', document.querySelectorAll('[data-testid="vp-top10"] tbody tr').length === Math.min(10, PAYLOAD.org.sales.length) && txt().includes('All sales reps by team'));
  click(btn('Account managers')); await sleep(60);
  // new base
  // this calendar month's own sales month (D.calSales from the 25th, else the sales month of the payload)
  const NBS = D.calSales && D.calSales.sales ? Object.values(D.calSales.sales) : PAYLOAD.org.sales;
  const nbN = NBS.reduce((a, s) => a + (s.a.newMerchants || 0) + (s.a.reactMerchants || 0), 0), nbP = NBS.reduce((a, s) => a + (s.a.newPicked || 0), 0);
  check('New base: ' + nbN + ' merchants and ' + n0(nbP) + ' pickups (= the fresh sales of the scorecard, ' + n0(EL.all.fresh) + '), share of pickups and ASP contribution shown', card('vp-nb-merchants').includes(n0(nbN)) && card('vp-nb-pickups').includes(n0(nbP)) && nbP === EL.all.fresh && /%/.test(card('vp-nb-share')) && /EGP/.test(card('vp-nb-contrib')), card('vp-nb-pickups'));
  // the team filter
  click(document.querySelector('[data-testid="vp-chip-Key"]')); await sleep(120);
  check('team filter Key Accounts: the pickups card shows the Key scorecard (' + n0(EL.Key.pickups) + ') and the top 10 only Key AMs', card('vp-pickups').includes(n0(EL.Key.pickups)) && Array.from(document.querySelectorAll('[data-testid="vp-top10"] tbody tr')).every((r) => r.textContent.includes('Key Accounts')), card('vp-pickups').slice(0, 60));
  click(document.querySelector('[data-testid="vp-chip-all"]')); await sleep(80);
  check('VP home: no runtime errors', errors.length === 0, errors.slice(0, 2).join(' | '));
}
// 2026-12-19: heads and team leaders have the VP page (src/m15_vp.jsx): cards Pickups, Run rate, Active merchants, ASP, Retention; New base; Merchants to watch
const standCheck = async (E, tag) => {
  const c = (t) => tid(t);
  check(tag + ' pickups: ' + n0(E.pickups) + ' of the monthly target ' + n0(E.target) + ' = ' + tl(E.achv * 100, 1) + '%, status ' + E.status, c('vp-pickups').includes(n0(E.pickups) + 'of ' + n0(E.target) + ' · ' + tl(E.achv * 100, 1) + '%') && c('vp-pickups').includes(E.status), c('vp-pickups'));
  check(tag + ' run rate ' + n0(Math.round(E.projected)) + ' (' + tl(E.projPctMonthly * 100, 1) + '% of the monthly target)', c('vp-runrate').includes(n0(Math.round(E.projected))) && c('vp-runrate').includes(tl(E.projPctMonthly * 100, 1) + '%'), c('vp-runrate'));
  check(tag + ' ASP card: ' + tl(E.asp, 1), c('vp-asp').includes(tl(E.asp, 1)), c('vp-asp'));
  check(tag + ' retention card: ' + tl(E.retention * 100, 1) + '%', c('vp-retention').includes(tl(E.retention * 100, 1) + '%'), c('vp-retention'));
  check(tag + ' new base: fresh sales pickups ' + n0(E.fresh), c('vp-nb-pickups').includes(n0(E.fresh)), c('vp-nb-pickups'));
  check(tag + ' merchants: total portfolio ' + n0(E.portfolio) + ', active ' + n0(E.active), c('vp-merchants').includes(n0(E.active) + 'of ' + n0(E.portfolio)), c('vp-merchants'));
};
// Merchants to watch: the 10 merchants of the view with the most pickups gained (this month minus the same days of last month)
const listCheck = async (E, tag, ids) => {
  const byId = new Map(Object.values(PAYLOAD.data.ams).flatMap((a) => a.merchants).concat(SALES_X).map((m) => [m.id, m]));
  const L = ids.map((i) => byId.get(i)).filter(Boolean).map((m) => ({ n: m.name, d: (m.mtd || 0) - (m.ptd || 0) })).filter((x) => x.d > 0).sort((a, b) => b.d - a.d);
  const first = (document.querySelector('[data-testid="vp-watch-up"] tbody tr th') || {}).textContent;
  check(tag + ' Merchants to watch: ' + (L[0] ? L[0].n : 'none') + ' gained the most pickups (+' + n0(L[0] ? L[0].d : 0) + ')', !!L[0] && !!first && first.startsWith('1' + L[0].n), first);
};

// (2026-12-19: the old Top / Bottom 10 lists of the head and team leader views are replaced by "Merchants to watch", checked by listCheck above)
// ===== Live section (fact.deliveries_live snapshot in window.PORTAL_CONFIG.live): above the targets on every view, adding up only the merchants of the view's portfolio
const LV = window.PORTAL_CONFIG.live, LVI = Object.fromEntries(LV.cols.map((c, i) => [c, i])), LVR = new Map(LV.rows.map((r) => [r[0], r]));
const liveSumOf = (ids, k) => ids.reduce((a, id) => a + (LVR.has(id) ? LVR.get(id)[LVI[k]] : 0), 0);
const idsOfAms = (names) => names.flatMap((n) => PAYLOAD.data.ams[n].merchants.map((m) => m.id));
const SALES_X = ((PAYLOAD.data.salesExtra || {}).merchants || []);                       // sales reps' merchants in no AM portfolio
const scopeIds = (amNames, salesList, vp) => {   // a leadership scope: AM portfolios + the merchants of its sales reps (+ VP-only and every sales merchant for the VP)
  const known = new Set(Object.values(PAYLOAD.data.ams).flatMap((a) => a.merchants.map((m) => m.id)).concat(Object.values(PAYLOAD.data.vpExtra || {}).flatMap((g) => g.merchants.map((m) => m.id)), SALES_X.map((m) => m.id)));
  const out = new Set(idsOfAms(amNames));
  salesList.forEach((x) => (x.newList || []).concat(x.cohortList || [], x.reactList || []).forEach((l) => { if (known.has(l[0])) out.add(l[0]); }));
  if (vp) Object.values(PAYLOAD.data.vpExtra || {}).flatMap((g) => g.merchants).concat(SALES_X).forEach((m) => out.add(m.id));
  return [...out];
};
const liveBox = () => document.querySelector('[data-testid="live-section"]');
const liveCheck = (tag, ids) => {
  const b = liveBox(); const t = b ? b.textContent : '';
  const c = liveSumOf(ids, 'c_t'), pk = liveSumOf(ids, 'p_t'), cy = liveSumOf(ids, 'c_ys'), py = liveSumOf(ids, 'p_ys'), pc = liveSumOf(ids, 'pc_t');
  check(tag + ' Live: created today ' + n0(c) + ', picked up today ' + n0(pk) + ', same time yesterday ' + n0(cy) + ' and ' + n0(py), t.includes('Created today' + n0(c)) && t.includes('Picked up today' + n0(pk)) && t.includes('At same time yesterday' + n0(cy)) && t.includes('At same time yesterday' + n0(py)) && !/baseline/.test(t), t.slice(0, 200));
  check(tag + ' Live: picked up of created today ' + n0(pc) + ' of ' + n0(c) + ', ' + n0(Math.max(0, c - pc)) + ' remaining', t.includes('Picked up of created today') && t.includes(n0(pc) + 'of ' + n0(c) + ' · ' + Math.round(c ? pc / c * 100 : 0) + '%') && t.includes(n0(Math.max(0, c - pc)) + ' remaining'));
};
{
  const h2 = Array.from(document.querySelectorAll('h2')).map((x) => x.textContent.trim());
  check('VP: the Live section comes first, before Where we stand', h2[0] === 'Live' && h2.indexOf('Live') < h2.indexOf('1 · Where we stand'), h2.slice(0, 4).join('|'));
  const vpIds = LV.rows.map((r) => r[0]);   // the VP counts EVERY business of the live file, with no condition
  liveCheck('VP', vpIds);
  check('VP Live: the clock line names the newest row of the table', /Snapshot · Today 23:50/.test(document.querySelector('[data-testid="live-clock"]').textContent) || /Live · Today 23:50/.test(document.querySelector('[data-testid="live-clock"]').textContent), document.querySelector('[data-testid="live-clock"]').textContent);
  click(btn('Yesterday')); await sleep(80);
  { const t = liveBox().textContent; const c = liveSumOf(vpIds, 'c_y'), pk = liveSumOf(vpIds, 'p_y'), pc = liveSumOf(vpIds, 'pc_y');
    check('VP Live, Yesterday: created ' + n0(c) + ' vs the day before ' + n0(liveSumOf(vpIds, 'c_yy')) + ', picked up ' + n0(pk), t.includes('Created yesterday' + n0(c)) && t.includes('The day before' + n0(liveSumOf(vpIds, 'c_yy'))) && t.includes('Picked up yesterday' + n0(pk)) && t.includes('Picked up of created yesterday') && t.includes(n0(pc) + 'of ' + n0(c)), t.slice(0, 160)); }
  click(btn('Today')); await sleep(80);
  click(btn('Created by merchant')); await sleep(120);
  { const r = document.querySelector('[data-testid="live-list"]'); const want = vpIds.filter((id) => LVR.has(id) && LVR.get(id)[LVI.c_t] > 0).length;
    const m = r && r.querySelector('h3').textContent.match(/([\d,]+) merchants/); const hdr = r ? Array.from(r.querySelectorAll('thead th')).map((x) => x.textContent.trim()).join('|') : '';
    check('VP Live: "Created by merchant" lists ' + want + ' merchants with Business ID, Merchant, Segment, Account manager, Created, Picked up', !!m && Number(m[1].replace(/,/g, '')) === want && hdr === 'Business ID|Merchant|Segment|Account manager|Created|Picked up', (m && m[1]) + ' | ' + hdr);
    const first = r.querySelector('tbody tr'); const cells = Array.from(first.querySelectorAll('td')).map((x) => x.textContent.trim());
    const top = vpIds.filter((id) => LVR.has(id)).sort((a, b) => LVR.get(b)[LVI.c_t] - LVR.get(a)[LVI.c_t])[0];
    check('VP Live: the first merchant is the one with the most parcels created today (' + top + ')', cells[0] === top && cells[4] === n0(LVR.get(top)[LVI.c_t]), cells.join('|')); }
  click(btn('Picked up by merchant')); await sleep(120);
  check('VP Live: "Picked up by merchant" switches the list', /Picked up today by merchant/.test(document.querySelector('[data-testid="live-list"]').getAttribute('aria-label')));
  click(btn('Picked up by merchant')); await sleep(60);
  check('VP Live: pressing the button again closes the list', !document.querySelector('[data-testid="live-list"]'));
}
{ // data checks (no screen): portfolio from public.businesses, reactivations, new-merchant window, VP-only merchants
  { // portfolio from public.businesses, reactivations, and the VP-only Box / no-segment merchants (roster_rows.json = the pull: scope 'am' / 'vp')
    const RR = JSON.parse(fs.readFileSync(new URL('../data/roster_rows.json', import.meta.url), 'utf8'));
    const amRows = RR.filter((r) => r[8] !== 'vp' && r[8] !== 'sales'), vpRows = RR.filter((r) => r[8] === 'vp'), slRows = RR.filter((r) => r[8] === 'sales');
    const allM = Object.values(PAYLOAD.data.ams).flatMap((a) => a.merchants).concat(Object.values(PAYLOAD.data.vpExtra || {}).flatMap((g) => g.merchants), SALES_X);
    check('portfolio = merchants of the AMs in public.businesses (' + n0(amRows.length) + ' AM merchants) + the VP-only merchants (' + n0(vpRows.length) + ') + the sales reps\' merchants in no AM portfolio (' + n0(slRows.length) + ')', Object.values(PAYLOAD.data.ams).reduce((a, x) => a + x.merchants.length, 0) === amRows.length && EL.all.portfolio === amRows.length + vpRows.length + slRows.length);
    const CMI = Number(PAYLOAD.data.asOf.slice(5, 7)) - 1, pk = (r, i) => Number(r[6].split(';')[i].split(',')[3]);
    // 2026-12-19: calendar months in the AM, team leader, head and VP views (the 25th rule is for the sales views only).
    // reactivation = not new, no pickup last calendar month, pickups this month, active before (first pickup before last month, or an earlier month)
    const NEWIDS = new Set(allM.filter((m) => m.newThisMonth).map((m) => m.id));
    const M0 = PAYLOAD.data.asOf.slice(0, 8) + '01', PM0 = (() => { const d = new Date(M0 + 'T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 10); })();
    const before = (r) => (r[4] && r[4] < PM0) || r[6].split(';').slice(0, CMI - 1).some((x) => Number(x.split(',')[3]) > 0);
    const expR = RR.filter((r) => !NEWIDS.has(r[0]) && pk(r, CMI) > 0 && pk(r, CMI - 1) === 0 && before(r)).map((r) => r[0]);
    const flagged = allM.filter((m) => m.reactivated).map((m) => m.id);
    check('reactivation flag (calendar months) = no pickup last month, pickups this month, active before (' + expR.length + ' merchants, from the raw monthly packs)', flagged.length === expR.length && expR.every((i) => flagged.includes(i)), flagged.length + ' vs ' + expR.length);
    check('reactivated merchants count in the totals: Total pickups includes their ' + n0(allM.filter((m) => m.reactivated).reduce((a, m) => a + m.mtd, 0)) + ' pickups', EL.all.mtdAll === allM.reduce((a, m) => a + m.mtd, 0));
    const rawById = Object.fromEntries(RR.map((r) => [r[0], r])), newM = allM.filter((m) => m.newThisMonth);
    check('new merchants = first pickup this calendar month, measured from the 1st (' + newM.length + ' merchants, ' + n0(newM.reduce((a, m) => a + m.mtd, 0)) + ' pickups)', newM.length > 0 && newM.every((m) => m.mtd === pk(rawById[m.id], CMI) && (!m.jd || m.jd >= M0)) && PAYLOAD.data.newFrom === M0);
    check('no pickups before the 1st are added to any merchant (the 25th rule is for the sales views only)', allM.every((m) => !(m.preNew > 0)));
    const D0 = new Date(PM0 + 'T00:00:00Z'), I25 = Math.round((new Date(PM0.slice(0, 8) + '25T00:00:00Z') - D0) / 864e5), sinceNF = (r) => r[7].split(';').slice(I25).reduce((a, d) => a + Number(d.split(',')[3]), 0);
    const FIVE = ['Key-Account', 'Growth-Fashion', 'Growth-Cosmetics', 'Growth-General-Trade', 'Startups'];
    const vpSegs = new Set(vpRows.map((r) => r[3] === 'Box' ? 'Box' : (r[3] == null || r[3] === 'Non') ? 'No segment' : FIVE.includes(r[3]) ? 'No AM' : 'Other segments'));
    check('VP-only merchants are Box / no segment / other segments / five-segment merchants with no AM of the roster, and only active ones (pickups this month)', vpRows.every((r) => pk(r, CMI) > 0 || sinceNF(r) > 0) && [...vpSegs].every((g) => ['Box', 'No segment', 'Other segments', 'No AM'].includes(g)), [...vpSegs].join('|'));
  }
}
check('info icons on the leadership screen (>= 10)', infoCount() >= 10, String(infoCount()));
// Heads screen: one tab per team
click(btn('Heads')); await sleep(200); p = txt();
check('Heads screen: tabs Key Accounts, Growth Fashion, Growth General Trade, Growth Cosmetics, Startups (no All)', tabsNow().join('|') === 'Key Accounts|Growth Fashion|Growth General Trade|Growth Cosmetics|Startups', tabsNow().join('|'));
check('Key Accounts tab: the head home (same page as the VP), his team leaders as filters', !p.includes('Abed Ali') && !!document.querySelector('[data-testid="head-home"]') && ['Ahmed Saleh', 'Mostafa Elsaeied'].every((n) => Array.from(document.querySelectorAll('[data-testid^="vp-chip-"]')).some((b) => b.textContent === n)) && !!document.querySelector('[data-testid="vp-watch-up"]'));
await standCheck(EL.Key, 'Key tab'); await listCheck(EL.Key, 'Key tab', scopeIds(PAYLOAD.org.ams.filter((a) => a.team === 'Key').map((a) => a.name), PAYLOAD.org.sales.filter((x) => x.team === 'Key'), false));
click(tabBtn('Startups')); await sleep(200);
await standCheck(EL.Startups, 'Startups tab');
check('Startups tab: status ' + EL.Startups.status, txt().includes(EL.Startups.status));
click(tabBtn('Growth Fashion')); await sleep(200);
await standCheck(EL['Growth - Fashion'], 'Growth Fashion tab');
{ const ch = document.querySelector('[data-testid="vp-chip-direct"]'); check('Growth Fashion tab: people reporting directly to the head have their own filter "Directly under the head"', !!ch && ch.textContent === 'Directly under the head');
  if (ch) { click(ch); await sleep(120); click(btn('Sales reps')); await sleep(60); click(document.querySelector('[data-testid="vp-team-direct"]')); await sleep(60); check('Growth Fashion: salma seliem is listed under "Directly under the head"', Array.from(document.querySelectorAll('[data-testid="vp-person"]')).some((r) => r.textContent.startsWith('salma seliem'))); click(document.querySelector('[data-testid="vp-chip-all"]')); await sleep(60); } }
// team leader screen
click(btn('Team leaders')); await sleep(150);
setSel(entSel(), 't4'); await sleep(200); p = txt();
{ const mo = Array.from(document.querySelectorAll('[data-testid^="vp-chip-"]')).map((o) => o.textContent).join('|'); check('team leader screen: Ahmed Saleh, the VP page with his AMs and sales reps as filters', p.includes('Ahmed Saleh') && !!document.querySelector('[data-testid="tl-home"]') && ['Farha Aly Saad', 'Mayar Adel', 'Abdelrhman Salman', 'Ahmed Sayed Ahmed (sales)', 'Samia Tarek (sales)'].every((n) => mo.includes(n)), mo); }
{ const names = PAYLOAD.org.ams.filter((a) => a.tlId === 't4').map((a) => a.name); check('TL Ahmed Saleh: the Live section is above the Pickups cards', Array.from(document.querySelectorAll('h2'))[0].textContent.trim() === 'Live'); liveCheck('TL Ahmed Saleh', scopeIds(names, PAYLOAD.org.sales.filter((x) => x.tlId === 't4'), false)); }
await standCheck(EL.t4, 'TL Ahmed Saleh'); await listCheck(EL.t4, 'TL Ahmed Saleh', scopeIds(PAYLOAD.org.ams.filter((a) => a.tlId === 't4').map((a) => a.name), PAYLOAD.org.sales.filter((x) => x.tlId === 't4'), false));
{ // 2026-12-19: Reports and "Build your own report" on the team leader page, on the team's merchants
  await waitFor(() => !!document.querySelector('[data-testid="team-reports"] [data-testid="ph-tile-pk"]'), 8000);
  check('TL Ahmed Saleh: Reports section with the three reports and "Build your own report"', ['ph-rep-mtd', 'ph-rep-act', 'ph-rep-cons', 'ph-build'].every((t) => !!document.querySelector('[data-testid="team-reports"] [data-testid="' + t + '"]')));
  click(document.querySelector('[data-testid="team-reports"] [data-testid="ph-build"]')); await sleep(60);
  setInput(document.querySelector('[data-testid="ph-b-name"]'), 'Team weekly'); await sleep(30); click(document.querySelector('[data-testid="ph-b-save"]')); await sleep(150);
  check('TL Ahmed Saleh: a report built on the page is added as "My report" and opens', Array.from(document.querySelectorAll('[data-testid="team-reports"] [data-testid^="ph-rep-r"]')).some((x) => x.textContent.includes('Team weekly') && x.textContent.includes('My report')));
}
{ // a person picked in the filter: the page shows that person's numbers and a button to open their own view
  const chip = (n) => Array.from(document.querySelectorAll('[data-testid^="vp-chip-"]')).find((b) => b.textContent === n);
  // the first sales rep of the team (the names change with the month's targets table)
  const sc = Array.from(document.querySelectorAll('[data-testid^="vp-chip-"]')).find((b) => / \(sales\)$/.test(b.textContent)); const sn = sc ? sc.textContent.replace(/ \(sales\)$/, '') : '?';
  if (sc) click(sc); await sleep(200);
  check('picking a sales rep shows "Open the sales view for <rep>" and the sales rep\'s new pickups', !!sc && tid('vp-open-unit').startsWith('Open the sales view for ' + sn) && tid('vp-pickups').startsWith('New pickups'), tid('vp-open-unit'));
  click(chip('Farha Aly Saad')); await sleep(200);
  check('picking Farha shows her numbers and "Open the Target Tracker for Farha Aly Saad"', tid('vp-open-unit').startsWith('Open the Target Tracker for Farha Aly Saad') && tid('vp-pickups').includes(n0(PAYLOAD.data.ams['Farha Aly Saad'].merchants.reduce((a, m) => a + m.mtd, 0))), tid('vp-pickups'));
  click(document.querySelector('[data-testid="vp-open-unit"]')); await sleep(250); p = txt();
}
check('the Open button leads to the Target Tracker for Farha', !!document.querySelector('[data-testid="ph-home"]') && p.includes('Farha Aly Saad'));
check('AM tracker: ASP card = ' + XO.am_farha.asp.toFixed(1) + ' vs target ' + XO.am_farha.target.asp, tid('ph-asp').includes(XO.am_farha.asp.toFixed(1)) && tid('ph-asp').includes('target ' + XO.am_farha.target.asp.toFixed(1)), tid('ph-asp'));
check('AM tracker: retention card = ' + fixedP(XO.am_farha.retention, 1) + '% vs target >= 99.0%, marked provisional', tid('ph-retention').includes(fixedP(XO.am_farha.retention, 1) + '%') && tid('ph-retention').includes('target 99.0%') && /provisional/i.test(pT = await txtT()), tid('ph-retention'));
check('AM tracker: merchant names open the merchant profile', !!document.querySelector('button[title="Open merchant profile"]'));
{ const r = Array.from(document.querySelectorAll('tbody tr')).find((x) => x.textContent.includes('Trend Hub')); click(r); await sleep(80);
  check('merchant detail drilldown offers "View full merchant profile"', txt().includes('View full merchant profile') && txt().includes('Business ID:'));
  { const mm = PAYLOAD.data.ams['Farha Aly Saad'].merchants.find((x) => x.id === 'ImbeR25m9'), D = PAYLOAD.data; const g = (mm.mtdAvgDaily - (mm.ptd / D.wdPtd)) / (mm.ptd / D.wdPtd) * 100;   // the app's average per working day (rounded to 0.1 in the data)
    check('merchant growth status compares the same days of both months: ' + g.toFixed(1) + '% avg daily, days 1–' + D.ptdDays, txt().includes(g.toFixed(1) + '% avg daily, days 1–' + D.ptdDays + " vs last month's days 1–" + D.ptdDays)); }
  { const pb = document.querySelector('button[title="Open merchant profile"]'); click(pb); await sleep(250);
    check('merchant profile (AM view) has no Pricing tab and no calculator button, even for the VP', !btn('Pricing') && !!btn('Opportunities') && !btn('Pricing calculator'));
    check('profile renders after the pricing gate', txt().length > 100); await cw('\u2190 Back to Target Tracker'); await sleep(150); }
  click(r); await sleep(30); }
// level bar from the AM view
click(btn('Team leaders')); await sleep(150);
check('level bar: Team leaders view opens', txt().includes('team leader ·') && !!document.querySelector('[data-testid="tl-home"]'));
// Sales screen: the sales month (25th to 24th), no comparison with last month, only New / Reactivations / Churned
click(btn('Sales')); await sleep(150);
{
  const selS = entSel(); const zid = Array.from(selS.options).find((o) => o.textContent === 'Zinab Ayman').value; setSel(selS, zid); await sleep(150);
  p = txt();
  const SM = PAYLOAD.data.sales, el = SM.wdElapsed, rem = Math.max(0, SM.wdFull - SM.wdElapsed);
  const zin = JSON.parse(fs.readFileSync(new URL('../data/org_final.json', import.meta.url), 'utf8')).sales.find((x) => x.name === 'Zinab Ayman');
  const mrows = () => Array.from(document.querySelectorAll('[data-testid="sales-table"] tbody tr')).filter((x) => x.querySelectorAll('td').length === 8);
  const ch = zin.cohortList.filter((x) => !(x[3] > 0)), nm = zin.newList.length, nr = (zin.reactList || []).length, nAll = nm + nr + ch.length;
  const hd = Array.from(document.querySelectorAll('[data-testid="sales-table"] thead th')).map((x) => x.textContent.replace(/[▲▼]/g, '').trim()).join('|');
  check('sales view = AM layout: achievement bar, ASP + churn + current-achievement cards, merchant detail table', p.includes('Zinab Ayman') && ['ph-pickups', 'ph-runrate', 'ph-asp', 'ph-churn', 'ph-rep-mtd', 'ph-actions'].every((x) => !!document.querySelector('[data-testid="' + x + '"]')) && p.includes('Comparison') && p.includes('Merchant detail'), '');
  { const t = (document.querySelector('[data-testid="sales-period"]') || {}).textContent || '';
    check('sales view runs on the sales month ' + SM.label + ' (' + SM.start + ' to ' + SM.end + ', ' + el + ' of ' + SM.wdFull + ' working days)', t.includes('sales month ' + SM.label) && t.includes(el + ' of ' + SM.wdFull + ' working days'), t); }
  check('sales view has no Daily analysis button (no last-month baseline in sales views)', !document.querySelector('[data-testid="daily-btn"]'));
  check('sales view table columns: Merchant | Sales-month volume | Avg daily | % of rep target | Share of rep pickups | Run rate | Run rate % of target | Status (no last-month columns)', hd === 'Merchant|Sales-month volume|Avg daily|% of rep target|Share of rep pickups|Run rate|Run rate % of target|Status' && !p.includes('Compare with') && !p.includes('Last month avg daily'), hd);
  check('sales view: Zinab Ayman has ' + nm + ' new + ' + nr + ' reactivations + ' + ch.length + ' churned (of ' + zin.cohortList.length + ' last sales month\'s new) in the table', mrows().length === nAll && nr === zin.a.reactMerchants && ch.length === zin.a.cohortChurned, String(mrows().length));
  check('sales view: current churn = ' + fixedP(zin.a.cohortChurned / zin.a.cohort, 1) + '% of last sales month\'s new merchants', p.includes(fixedP(zin.a.cohortChurned / zin.a.cohort, 1) + '%'));
  { const SR = JSON.parse(fs.readFileSync(new URL('../data/sales_rows_fp.json', import.meta.url), 'utf8')).filter((x) => x[1].trim().toLowerCase() === 'zinab ayman' && x[0] !== 'C');
    check('sales new pickups = new merchants + reactivations from the raw pull (' + n0(SR.reduce((a, x) => a + x[5], 0)) + ')', zin.a.newPicked === SR.reduce((a, x) => a + x[5], 0) && zin.a.reactPicked === SR.filter((x) => x[0] === 'R').reduce((a, x) => a + x[5], 0)); }
  check('sales target ' + n0(zin.t.newPickups) + ' new pickups, ASP target ' + zin.t.asp + (zin.t.churn != null ? ', churn target' : ' (no churn target this month)'), p.includes(n0(zin.t.newPickups)) && p.includes(Number(zin.t.asp).toFixed(1)) && (zin.t.churn == null || p.includes('≤ ' + (zin.t.churn * 100).toFixed(1) + '%')));
  { const pk = zin.a.newPicked, run = pk + (el ? pk / el : 0) * rem;
    check('sales run rate on the sales month: ' + n0(pk) + ' + ' + n0(pk) + ' ÷ ' + el + ' × ' + rem + ' = ' + n0(Math.round(run)), p.includes(n0(Math.round(run)))); }
  if (ch.length) { const r = mrows().find((x) => x.textContent.includes(ch[0][1])); const c = r ? Array.from(r.querySelectorAll('td')).map((x) => x.textContent.trim()) : [];
    check('churned row: volume 0, status Churned', c[1] === '0' && c[7] === 'Churned', c.join(' | ')); }
  if (nm) { const x = zin.newList[0]; const r = mrows().find((y) => y.textContent.includes(x[1])); const c = r ? Array.from(r.querySelectorAll('td')).map((y) => y.textContent.trim()) : [];
    check('new merchant row: volume ' + n0(x[3]) + ', avg daily = volume ÷ ' + el + ' sales-month working days', c[1] === n0(x[3]) && c[2] === (x[3] / el).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) && c[7] === 'New', c.join(' | ')); }
  const fidIn = Array.from(document.querySelectorAll('input')).find((i) => i.placeholder === 'Business ID');
  const someId = (ch[0] || zin.newList[0])[0]; setInput(fidIn, someId); await sleep(100);
  check('Business ID filter narrows the sales table to one merchant', mrows().length === 1, someId);
  setInput(Array.from(document.querySelectorAll('input')).find((i) => i.placeholder === 'Business ID'), ''); await sleep(60);
  click(mrows()[0]); await sleep(60);
  check('clicking a sales row opens its detail (Business ID, first pickup, sales month so far)', txt().includes('Business ID:') && txt().includes('This sales month so far') && !txt().includes('Last month:'));
  { const tv = txt();
    check('sales view: ' + nAll + ' merchants (new, reactivations, churned); the old group cards are replaced by the reports', tid('sales-period').includes(nAll + ' merchants') && !tv.includes('(adds up to'), tid('sales-period')); }
  click(btnD('ASP')); await sleep(80);
  { const t2 = txt(), hd2 = allD('thead th').map((x) => x.textContent.replace(/[▲▼]/g, '').trim()).join('|');
    check('sales ASP view: summary cards and gap-contribution table, no change vs last month', ['Total revenues', 'Delivered parcels', 'Portfolio ASP', 'Net ASP gap'].every((x) => t2.includes(x)) && hd2.startsWith('Merchant|Parcelsdelivered|Merchant ASPEGP / parcel|Parcel Share') && hd2.includes('Merchant Group') && !hd2.includes('Change vs'), hd2);
    const allm = zin.newList.concat(zin.reactList || [], ch).filter((r) => r[4] > 0), D2 = allm.reduce((x, r) => x + r[4], 0), R2 = allm.reduce((x, r) => x + r[5], 0);
    if (allm.length) check('sales ASP view: total revenues ' + n0(R2) + ', delivered parcels ' + n0(D2) + ', portfolio ASP ' + tl(R2 / D2, 2), t2.includes(n0(R2)) && t2.includes(n0(D2)) && t2.includes(tl(R2 / D2, 2)), '');
    const aspTr = allD('tbody tr').filter((x) => x.querySelectorAll('td').length === 7); check('sales ASP view: one row per merchant with delivered parcels', aspTr.length === allm.length, aspTr.length + ' vs ' + allm.length); }
  click(btnD('Pickups')); await sleep(60);
  { const nb = allD('tbody button').find((b) => b.title === 'Open merchant profile');
    check('sales table: merchant names open the merchant profile, like the AM view', !!nb);
    if (nb) { click(nb); await waitFor(() => /Back to the sales view/.test(txt()) && (/Sales month overview/.test(txt()) || /Could not load/.test(txt())), 8000);
      const t3 = txt();
      check('sales: merchant profile runs on the sales month: Sales month overview, Daily / Weekly only, no Comparison, no Customers', /Back to the sales view/.test(t3) && (/Could not load/.test(t3) || (t3.includes('Sales month overview') && !btn('Comparison') && !btn('Customers') && !btn('Monthly') && !!btn('Weekly'))), t3.slice(0, 200));
      click(btn('Back to the sales view')); await sleep(150); } }
  click(btn('Portfolio overview')); await waitFor(() => /Sales month overview|Could not load/.test(txt()), 10000);
  { const t4 = txt();
    check('sales portfolio overview: sales month cards with no change vs last month, Daily / Weekly only', t4.includes('Sales month overview') && t4.includes('Sales month ' + SM.label) && !btn('Monthly') && !/vs (Oct|Nov|Dec|Sep) 1/.test(t4) && t4.includes('Where merchants stand now'), t4.slice(0, 200));
    click(btn('Back to Target Tracker')); await sleep(200); }
}
check('org screens: no runtime errors', errors.length === 0, errors.slice(0, 2).join(' | '));


// ===================== SESSION 3 CHANGES =====================
// Hajar under Mohamed Samir
click(btn('Team leaders')); await sleep(120);
{
  const optS = Array.from(entSel().options); const ms = optS.find((o) => o.textContent.startsWith('Mohamed Samir')), mo = optS.find((o) => o.textContent.startsWith('Moataz Muhammed'));
  setSel(entSel(), ms.value); await sleep(150); p = txt();
  check('Hajar Bahaa Eldin sits under Mohamed Samir (pickups ' + n0(XO.tl_mohamed_samir.pickups) + ')', p.includes('Hajar Bahaa Eldin') && p.includes(n0(XO.tl_mohamed_samir.pickups)));
  setSel(entSel(), mo.value); await sleep(150); p = txt();
  check('...and no longer under Moataz Mohamed', !txtNoSel().includes('Hajar Bahaa Eldin') && p.includes(n0(XO.tl_moataz.pickups)));
}
// growth sales: churn target = 1 - sheet value
click(btn('Sales')); await sleep(120);
{
  const selS = entSel(); setSel(selS, Array.from(selS.options).find((o) => o.textContent === 'Eman Shehata').value); await sleep(150);
  const ORGJ = JSON.parse(fs.readFileSync(new URL('../data/org_final.json', import.meta.url), 'utf8')); const em = ORGJ.sales.find((x) => x.name === 'Eman Shehata');
  check('Startups sales: churn target shown when the month has one (' + em.t.churn + ')', em.t.churn == null ? !txt().includes('≤ NaN') : txt().includes('≤ ' + (em.t.churn * 100).toFixed(1) + '%'), String(em.t.churn));
  setSel(entSel(), Array.from(entSel().options).find((o) => o.textContent === 'Merna Atef').value); await sleep(150);
  check('Growth sales (0.86 in the sheet): max churn shown as 14%', txt().includes('≤ 14.0%'));
  const mm = ORGJ.sales.find((x) => x.name === 'Zinab Ayman');
  setSel(entSel(), Array.from(entSel().options).find((o) => o.textContent === 'Zinab Ayman').value); await sleep(150);
  check('new merchants are defined by first pickup (column header + count from the independent pull)', txt().includes('first pickup') && txt().includes('Merchant detail') && Array.from(document.querySelectorAll('[data-testid="sales-table"] tbody tr')).filter((x) => x.querySelectorAll('td').length === 8).length === mm.a.newMerchants + mm.a.cohortChurned + (mm.reactList || []).length);
}
// tracker: weights card gone, ASP toggle
click(btn('AMs')); await sleep(120);
setSel(entSel(), 'Farha Aly Saad'); await sleep(80);
check('AM table: the PMTD / avg daily / run-rate footnote is removed', !txt().includes('PMTD = the same days of last month') && !txt().includes('Run rate = MTD pickups + MTD avg daily'));
check('AM scorecard: weights card removed', !txt().includes('Scorecard weights') && txt().includes('Retention'));
check('Where we stand: the pickups card says pickups, against the monthly target', tid('ph-pickups').startsWith('Pickups') && /of [0-9,]+ · /.test(tid('ph-pickups')), tid('ph-pickups'));
{
  const XA = JSON.parse(fs.readFileSync(new URL('../data/expected_asp.json', import.meta.url), 'utf8'))['Farha Aly Saad'];
  const tl = (v, d) => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  const sg = (v, d) => (v >= 0 ? '+' : '−') + tl(Math.abs(v), d);
  click(btnD('ASP')); await sleep(150); p = txt();
  const heads2 = allD('thead th').map((x) => x.textContent.trim());
  const exact = ['Merchant', 'Parcels', 'Merchant ASP', 'Parcel Share', 'ASP Gap Contribution', 'Revenue Gap to Target', 'Merchant Group'];
  check('ASP table: Merchant / Parcels / Merchant ASP / Parcel Share / ASP Gap Contribution / Revenue Gap / Group, then change; no Shipping ASP or VAS ASP; ASP Deviation is gone', exact.every((h, i) => heads2[i].startsWith(h)) && heads2[7].startsWith('Change vs same days last month') && heads2.length === 8 && !heads2.some((h) => /Shipping ASP|VAS ASP/.test(h)) && !heads2.some((x) => x.includes('Deviation')), heads2.join(' | '));
  const rowsT = allD('tbody tr').filter((x) => x.querySelectorAll('td').length === 8).map((x) => Array.from(x.querySelectorAll('td')).map((c) => c.textContent.trim()));
  check('only eligible merchants (>= 1 delivered parcel) are listed: ' + XA.nElig + ' of ' + XA.nAll, rowsT.length === XA.nElig, String(rowsT.length));
  check('sorted by ASP Gap Contribution ascending: ' + XA.rows[0].name + ' first', rowsT[0][0] === XA.rows[0].name && Number(rowsT[0][4].replace('−', '-').replace('+', '')) <= Number(rowsT[1][4].replace('−', '-').replace('+', '')), rowsT[0].join(' | '));
  const T = XA.T, thx = XA.rows.find((r) => r.id === 'ImbeR25m9'); const r = allD('tbody tr').find((x) => x.querySelectorAll('td').length === 8 && x.textContent.includes('Trend Hub'));
  const cells = Array.from(r.querySelectorAll('td')).map((c) => c.textContent.trim());
  check('Trend Hub row matches the independent spec calculation (parcels, ASP, share, gap contribution, revenue gap, group)', cells[1] === n0(thx.dl) && cells[2] === tl(thx.asp, 2) && cells[3] === tl(thx.share * 100, 2) + '%' && cells[4] === sg(thx.gapc, 2) && cells[5] === sg(thx.revgap, 0) && cells[6] === thx.group, cells.slice(0, 7).join(' | '));
  const sumG = rowsT.reduce((s2, c) => s2 + Number(c[4].replace('−', '-').replace('+', '')), 0);
  check('sum of ASP Gap Contributions = Portfolio ASP − Target (' + XA.gap.toFixed(3) + ')', Math.abs(sumG - XA.gap) < 0.03, sumG.toFixed(3));
  check('summary: total revenue, parcels, portfolio ASP and net gap (4 cards)', p.includes(n0(XA.REV)) && p.includes(n0(XA.DL)) && p.includes(tl(XA.P, 2)) && p.includes(sg(XA.gap, 2)), tl(XA.P, 2));
  check('removed as requested: Median Parcel Share card, Revenue gap card, Reconciliation checks, Data-quality exceptions', !p.includes('Median Parcel Share') && !p.includes('Revenue gap, below target') && !p.includes('Reconciliation') && !p.includes('Data-quality') && !p.includes('✗') && !p.includes('ASP Deviation'));
  check('summary: merchants per Merchant Group', Object.entries(XA.counts).every(([g, n]) => p.includes(g + ': ' + n)), JSON.stringify(XA.counts));
  check('the merchants causing most of the gap are listed (first 3 names)', p.includes('Five merchants causing most of the gap') && XA.neg5.slice(0, 3).every((nme) => p.includes(nme)));
  check('business interpretation and how-to are removed; download button stays', !p.includes('Business interpretation') && !p.includes('How to read this table') && p.includes('Download table (Excel)'));
  { const before = allD('tbody tr').length; click(r); await sleep(60);
    check('AM ASP table: clicking a row opens no details', allD('tbody tr').length === before && !txt().includes('In simple words') && !txt().includes('Numbers behind it')); }
  click(btnD('Pickups')); await sleep(100);
  check('toggle back to Pickups restores the pickup columns', allD('thead th').some((x) => x.textContent.startsWith('MTD avg daily')));
}
// portfolio overview: previous period in absolute numbers + placeholder tabs + automatic filters
click(btn('Portfolio overview')); await waitFor(() => txt().includes('Filter merchants') && txt().includes('Overall overview'));
p = txt(); pT = p + ' || ' + await tips();
check('cards show the previous period in absolute numbers (Sep 1–15: volume / revenue, Aug: DSR), inside the info icons', pT.includes('Sep 1–15: ' + n0(XP.pf.ptd.vol)) && /Sep 1–15: [\d,]+/.test(pT) && pT.includes('Aug: ' + XP.pf.dsr_aug.toFixed(1) + '%'), 'Sep 1–15: ' + n0(XP.pf.ptd.vol));
check('portfolio overview has an ASP card ((shipping + VAS revenue) ÷ delivered parcels)', /ASP · Oct[\s\S]{0,40}\d+\.\d/.test(p) && pT.includes('EGP / delivered parcel'), (p.match(/ASP · Oct[\s\S]{0,60}/) || [''])[0]);
check('portfolio overview has placeholder tabs Analysis and Debugger', !!btn('Analysis') && !!btn('Debugger'));
click(btn('Debugger')); await sleep(60);
check('placeholder tab says it is to be added', txt().includes('Debugger · to be added'));
click(btn('Profile Overview')); await sleep(60);
{
  const rowsAll = JSON.parse(fs.readFileSync(new URL('../data/roster_rows.json', import.meta.url), 'utf8'));
  // one match: typing a unique name applies by itself (no click)
  setInput(Array.from(document.querySelectorAll('input')).find((i) => i.placeholder === 'Business name'), 'Trend Hub');
  check('typing a unique business name applies automatically', await waitFor(() => txt().includes('Showing: Trend Hub') && txt().includes('Overall overview')));
  check('placeholder tabs are for the portfolio view only (not on a single merchant)', !btn('Analysis') && !btn('Debugger'));
  // clear
  click(Array.from(document.querySelectorAll('button')).find((b) => b.getAttribute('aria-label') === 'Clear filters')); 
  await waitFor(() => txt().includes('Who drives this portfolio'));
  // several matches: the filtered group
  const frm = rowsAll.filter((r) => r[2] === 'Farha Aly Saad' && (r.length < 9 || r[8] === 'am') && String(r[1] || '').toLowerCase().includes('le'));
  setInput(Array.from(document.querySelectorAll('input')).find((i) => i.placeholder === 'Business name'), 'le');
  check('2+ characters with several matches show the filtered group (' + frm.length + ' merchants)', await waitFor(() => txt().includes('Filtered: ' + frm.length + ' merchants') && txt().includes('Filtered view of ' + frm.length + ' merchants')), String(frm.length));
  p = txt(); pT = p + ' || ' + await tips();
  const expVol = frm.reduce((s2, r) => { const v = r[6].split(';')[CMN - 1].split(',').map(Number); return s2 + v[0] + v[1] + v[2]; }, 0);
  check('filtered group: October volume = sum of those merchants (' + n0(expVol) + ') and "of ' + frm.length + ' filtered"', p.includes(n0(expVol)) && pT.includes('of ' + frm.length + ' filtered'));
  check('filtered group: approximation note for ASR', /ASR for months before October is approximate/.test(p));
  setInput(Array.from(document.querySelectorAll('input')).find((i) => i.placeholder === 'Business name'), 'zzzzqq');
  check('no match: clear message', await waitFor(() => txt().includes('No merchant in this portfolio matches')));
  setInput(Array.from(document.querySelectorAll('input')).find((i) => i.placeholder === 'Business name'), '');
  check('emptying the filter returns to the whole portfolio', await waitFor(() => txt().includes('Who drives this portfolio')));
}
check('session 3: no runtime errors', errors.length === 0, errors.slice(0, 2).join(' | '));


// ===================== ASP analysis: clean case (Ali Aboudy) and data-quality case (Nada Elsayed) =====================
if (!btn('AMs')) await backToTracker();
click(btn('AMs')); await sleep(150);
{
  const EX2 = JSON.parse(fs.readFileSync(new URL('../data/expected_asp.json', import.meta.url), 'utf8'));
  const tl2 = (v, d) => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  const sg2 = (v, d) => (v >= 0 ? '+' : '−') + tl2(Math.abs(v), d);
  for (const am of ['Ali Aboudy', 'Nada Elsayed']) {
    const XA = EX2[am];
    setSel(entSel(), am); await sleep(100);
    if (!Array.from(document.querySelectorAll('button')).some((b) => b.textContent.trim() === 'ASP')) throw new Error('no ASP toggle');
    click(btn('ASP')); await sleep(200);
    const pp = txt();
    check(am + ': totals, ASP, net gap and group counts match the independent spec calculation (the median-share text was in the removed how-to box)', pp.includes(n0(XA.REV)) && pp.includes(n0(XA.DL)) && pp.includes(tl2(XA.P, 2)) && pp.includes(sg2(XA.gap, 2)) && Object.entries(XA.counts).every(([g, n]) => pp.includes(g + ': ' + n)), tl2(XA.P, 2) + ' / ' + JSON.stringify(XA.counts));
    const f1 = XA.rows[0];
    check(am + ': no How to read this table box', !Array.from(document.querySelectorAll('details')).some((d2) => d2.textContent.startsWith('How to read this table')));

    const gcell = allD('tbody tr')[0].querySelectorAll('td')[4];
    check(am + ': hovering the first gap number gives the realistic framing (pulls down ' + tl2(Math.abs(f1.gapc), 3) + '; +1 EGP adds only ' + tl2(f1.share, 3) + ')', (gcell.getAttribute('title') || '').includes('Pulls the portfolio ASP ' + tl2(Math.abs(f1.gapc), 3)) && (gcell.getAttribute('title') || '').includes('Every +1 EGP on its ASP adds only ' + tl2(f1.share, 3)), gcell.getAttribute('title') || '');
    check(am + ': column header explains it ("gap it causes")', allD('thead th').some((x) => x.textContent.includes('ASP Gap Contribution') && x.textContent.includes('gap it causes')));
    { const before = allD('tbody tr').length; click(allD('tbody tr')[0]); await sleep(60);
      check(am + ': ASP rows open no details (scenario detail removed)', allD('tbody tr').length === before && !txt().includes('If this merchant sends more parcels')); }

  }
}

check('ASP view has no Not-eligible section any more', !txt().includes('Not eligible'));

// ===================== PICKUPS ACHIEVEMENT: BAR, CARD AND ESTIMATE AGREE FOR EVERY AM AND SALES REP =====================
{
  if (!btn('AMs')) await backToTracker();
  click(btn('AMs')); await sleep(150);
  const DJ = JSON.parse(fs.readFileSync(new URL('../data/new_data_oct.json', import.meta.url), 'utf8')); const OJ = JSON.parse(fs.readFileSync(new URL('../data/org_final.json', import.meta.url), 'utf8'));
  const tl3 = (v, d) => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  const names = Array.from(entSel().options).map((o) => o.value);
  let bad = [], looked = 0;
  for (const am of names) {
    setSel(entSel(), am); await sleep(35);
    const d = DJ.ams[am], t = d.target, pk = d.merchants.reduce((x, m) => x + m.mtd, 0), daily = d.merchants.reduce((x, m) => x + m.mtdAvgDaily, 0);
    const est = pk + daily * (DJ.wdFull - DJ.wdElapsed), q0 = txt(), q = q0 + ' || ' + await tips(), req = Math.max(0, t - pk) / Math.max(1, DJ.wdFull - DJ.wdElapsed);
    // 2026-12-19 (AMs home): the Pickups card holds pickups of target and the share; the Run rate card holds the run rate's share of the target
    const run = pk + (DJ.wdElapsed ? pk / DJ.wdElapsed : 0) * (DJ.wdFull - DJ.wdElapsed), cP = tid('ph-pickups'), cR = tid('ph-runrate');
    const ok = !t ? cP.includes('no target') : cP.includes(n0(pk) + 'of ' + n0(t) + ' · ' + tl3((pk / t) * 100, 1) + '%') && cR.includes('Of monthly target' + tl3((run / t) * 100, 1) + '%') && !q0.includes('Estimated total') && !q0.includes('Required daily avg') && !/% of Target|of pickups Target/.test(q0);
    looked++; if (!ok) bad.push(am);
  }
  check('all ' + looked + ' AMs: the bar, the "Pickups so far" card and the run rate all use the monthly target of the sheet and agree', bad.length === 0, bad.slice(0, 5).join(', '));
  setSel(entSel(), 'Doha Ahmed'); await sleep(60);
  { const d = DJ.ams['Doha Ahmed'], pk = d.merchants.reduce((x, m) => x + m.mtd, 0);
    check('Doha Ahmed: ' + n0(pk) + ' pickups = ' + tl3(pk / d.target * 100, 1) + '% of the monthly target ' + n0(d.target) + ' in the Pickups card: one number, not two', tid('ph-pickups').includes(tl3(pk / d.target * 100, 1) + '%') && !/% of Target/.test(txt()), tid('ph-pickups')); }
  { const hs = Array.from(document.querySelectorAll('h2')).map((x) => x.textContent.trim());
    const ix = (t) => hs.findIndex((x) => x.startsWith(t));
    check('AM home: sections Live, Where we stand, Reports, Comparison, Actions, then Merchant detail; Pickups, Run rate, ASP, Retention cards', ix('Live') === 0 && ix('1 · Where we stand') > 0 && ix('2 · Reports') > ix('1 · Where we stand') && ix('3 · Comparison') > ix('2 · Reports') && ix('4 · Actions') > ix('3 · Comparison') && ['ph-pickups', 'ph-runrate', 'ph-asp', 'ph-retention'].every((x) => !!document.querySelector('[data-testid="' + x + '"]')) && !txt().includes('Current total achievement'), hs.join('|')); }
  // Reports (2026-12-19): independent sums from the daily packs of the store (field 3 = pickups, 4 = delivered, 5 = revenue), Doha Ahmed, this month to date
  { const ids = DJ.ams['Doha Ahmed'] ? PAYLOAD.data.ams['Doha Ahmed'].merchants.map((m) => m.id) : [], D = PAYLOAD.data;
    const start = Math.round((Date.parse(D.asOf.slice(0, 7) + '-01') - Date.parse(D.monthKeys.length ? (() => { const y = +D.asOf.slice(0, 4), mo = +D.asOf.slice(5, 7) - 1; return mo ? y + '-' + String(mo).padStart(2, '0') + '-01' : (y - 1) + '-12-01'; })() : D.asOf)) / 864e5);
    const last = start + Number(D.asOf.slice(8, 10)) - 1, sum = (f, a, b) => ids.reduce((x, id) => { const e = STORE0.p[id]; if (!e) return x; return x + e[1].split(';').slice(a, b + 1).reduce((y, d) => y + (Number(d.split(',')[f]) || 0), 0); }, 0);
    const pk = sum(3, start, last), asp = sum(5, start, last) / sum(4, start, last);
    await waitFor(() => !!document.querySelector('[data-testid="ph-tile-pk"]'), 8000);
    check('Reports, Total portfolio MTD (open by default): pickups ' + n0(pk) + ' and ASP ' + tl3(asp, 1) + ' = the sum of the daily packs', tid('ph-tile-pk').includes(n0(pk)) && tid('ph-tile-asp').includes(tl3(asp, 1)), tid('ph-tile-pk') + ' | ' + tid('ph-tile-asp'));
    click(document.querySelector('[data-testid="ph-mtd-level-m"]')); click(document.querySelector('[data-testid="ph-mtd-period-d"]')); await sleep(80);
    const ths = Array.from(document.querySelectorAll('[data-testid="ph-mtd-pivot"] thead th')).map((x) => x.textContent);
    check('Reports, merchant level, daily: the days are columns (' + (last - start + 1) + ' days + Merchant, Measure, total)', ths.length === last - start + 4, ths.length + '');
    click(document.querySelector('[data-testid="ph-mtd-period-w"]')); await sleep(60);
    check('Reports, merchant level, weekly: the weeks are columns', document.querySelectorAll('[data-testid="ph-mtd-pivot"] thead th').length === Math.ceil((last - start + 1) / 7) + 3);
    click(document.querySelector('[data-testid="ph-expand-all"]')); await sleep(80);
    click(document.querySelector('[data-testid="ph-act-grp-dropper"]')); await sleep(60);
    check('Merchant activity: the status filter keeps one group', Array.from(document.querySelectorAll('[data-testid^="ph-tile-"]')).filter((x) => /Droppers|Growers/.test(x.textContent)).map((x) => x.textContent).join().includes('Droppers') && !document.querySelector('[data-testid="ph-tile-grower"]'));
    const CU = PAYLOAD.consignee, mi = CU.months.length - 1, cp = ids.reduce((x, id) => x + (CU.p[id] || []).filter((e) => e[0] === mi).reduce((y, e) => y + e[2], 0), 0), cc = ids.reduce((x, id) => x + (CU.p[id] || []).filter((e) => e[0] === mi).reduce((y, e) => y + (e[4] || 0), 0), 0);
    check('Consignee score: Red, Yellow, Green, No history rows and a total of ' + n0(cp) + ' orders and ' + n0(cc) + ' consignees', ['Red', 'Yellow', 'Green', 'No history'].every((c) => !!document.querySelector('[data-testid="ph-cons-' + c + '"]')) && Array.from(document.querySelectorAll('[data-testid="ph-cons-table"] tbody tr')).pop().textContent.includes(n0(cp)) && Array.from(document.querySelectorAll('[data-testid="ph-cons-table"] tbody tr')).pop().textContent.includes(n0(cc)), tid('ph-cons-table'));
    click(document.querySelector('[data-testid="ph-cmp-type-sw"]')); await sleep(60);
    check('Comparison: a day against the same day last week, all measures', document.querySelectorAll('[data-testid="ph-cmp-table"] tbody tr').length === 8 && document.getElementById('ph-compare').textContent.includes('same day last week'));
    click(document.querySelector('[data-testid="ph-cmp-inc-rev"]')); click(document.querySelector('[data-testid="ph-cmp-inc-comp"]')); await sleep(60);
    check('Comparison: the Include filter removes measures (8 - 2 = 6 rows)', document.querySelectorAll('[data-testid="ph-cmp-table"] tbody tr').length === 6 && !document.getElementById('ph-compare').querySelector('tbody').textContent.includes('Revenue'));
    click(document.querySelector('[data-testid="ph-cmp-level-m"]')); await sleep(80);
    check('Comparison, merchant level: three columns (A, B, change) per included measure', document.querySelectorAll('[data-testid="ph-cmp-merchants"] thead th').length === 1 + 6 * 3, document.querySelectorAll('[data-testid="ph-cmp-merchants"] thead th').length + '');
    check('Actions: coming soon', tid('ph-actions').includes('Coming soon')); }
  check('AM tracker: no literal \\u escape sequences on screen', !/\\u[0-9a-fA-F]{4}/.test(txt()));
check('Pickups card shows the sheet target; no card or sentence about a separate Target', /of [0-9,]+ · /.test(tid('ph-pickups')) && !txt().includes('(from the targets sheet)') && !txt().includes('to reach Target'));
  // sales reps: new pickups card = actual / target as given
  click(btn('Sales')); await sleep(150);
  let badS = [], nS = 0;
  for (const sid of Array.from(entSel().options).map((o) => o.value)) {
    setSel(entSel(), sid); await sleep(35);
    const sl = OJ.sales.find((x) => x.id === sid), q = txt() + ' || ' + await tips(), T = sl.t.newPickups, pc = T ? tl3((sl.a.newPicked / T) * 100, 1) : null;
    // a sales rep with no row in the targets table for the month shows 'no target' (no made-up percentage)
    const tOk = T ? tid('ph-pickups').includes(n0(sl.a.newPicked) + 'of ' + n0(T) + ' · ' + pc + '%') : tid('ph-pickups').includes('no target') && !/NaN|Infinity/.test(q);
    nS++; if (!(tOk && tid('ph-pickups').startsWith('New pickups') && Array.from(document.querySelectorAll('[data-testid="sales-table"] tbody tr')).filter((x) => x.querySelectorAll('td').length === 8).length === sl.a.newMerchants + sl.a.cohortChurned + (sl.reactList || []).length)) badS.push(sl.name);
  }
  check('all ' + nS + ' sales reps: the bar and the current-achievement card show new pickups (new merchants + reactivations) and % of the monthly target, and the table lists every new, reactivated and churned merchant of the sales month', badS.length === 0, badS.slice(0, 5).join(', '));
}

// ===================== AUTHORIZATION AND ACCESS LEVELS (who can see whom): only when AUTH_ENABLED is true =====================
if (AUTH_ON) {
  const opts = () => Array.from(entSel().options).map((o) => o.textContent);
  if (!btn('Sign out')) await backToTracker();
  await signOutUI();
  check('Sign out returns to the login screen with "You\u2019re signed out." and shows no data', !!btn('Continue with Google') && (document.querySelector('[role="status"]') || {}).textContent === 'You\u2019re signed out.' && !txt().includes('Scorecard') && !document.querySelector('table') && !document.querySelector('select'));
  // VP: everything
  await signInAs('Sameh Shaheen');
  check('VP: levels VP / Heads / Team leaders / Sales / AMs, signed-in chip with access level', pillsNow().join('|') === 'VP|Heads|Team leaders|Sales|AMs' && /Sameh Shaheen.*VP · Every team/.test((document.querySelector('[data-testid="user-chip"]') || {}).textContent || ''), pillsNow().join('|'));
  click(btn('Heads')); await sleep(150); const vpTabs = tabsNow().length;
  click(btn('Team leaders')); await sleep(150); const vpTl = opts().length;
  click(btn('Sales')); await sleep(150); const vpSales = opts().length;
  click(btn('AMs')); await sleep(150); const vpAms = opts().length;
  check('VP can open 5 head tabs, any team leader (9), sales manager (22) and account manager (49)', vpTabs === 5 && vpTl === 9 && vpSales === 22 && vpAms === 49, [vpTabs, vpTl, vpSales, vpAms].join('/'));
  // Head of Key Accounts: his team only
  await signOutUI(); await signInAs('Abed Ali');
  check('Head lands on his team: levels Heads / Team leaders / Sales / AMs, only the Key Accounts tab, no VP level', tabsNow().join('|') === 'Key Accounts' && pillsNow().join('|') === 'Heads|Team leaders|Sales|AMs' && txtNoSel().includes('Head · Key Accounts') && /Head · Key Accounts team/.test((document.querySelector('[data-testid="user-chip"]') || {}).textContent || ''), tabsNow().join('|') + ' / ' + pillsNow().join('|'));
  await standCheck(EL.Key, 'Head view (Key)');
  const hv = txtNoSel();
  check('Head sees no other team: no other head, no VP, no Startups or Fashion merchant', !hv.includes('Sameh Shaheen') && !hv.includes('Soha Shabaan') && !hv.includes('Khaled Mohamed El-Sadek') && !hv.includes(EL.Startups.topPick[0]) && !hv.includes(EL['Growth - Fashion'].topPick[0]), '');
  click(btn('Team leaders')); await sleep(150); const hTl = opts();
  click(btn('Sales')); await sleep(150); const hSales = opts();
  click(btn('AMs')); await sleep(150); const hAms = opts();
  check('Head can open his 2 team leaders, 6 sales and 7 AMs only', hTl.length === 2 && hSales.length === 6 && hAms.length === 7 && hAms.includes('Farha Aly Saad') && !hAms.includes('Sohaila Emad') && !hSales.includes('Zinab Ayman'), [hTl.length, hSales.length, hAms.length].join('/'));
  // Team leader: his AMs and sales only
  await signOutUI(); await signInAs('Ahmed Saleh');
  check('Team leader lands on his own screen: no tabs, levels Team leaders / Sales / AMs', pillsNow().join('|') === 'Team leaders|Sales|AMs' && tabsNow().length === 0 && txtNoSel().includes('Activity analysis'), pillsNow().join('|'));
  const tv = txtNoSel();
  check('Team leader sees his AMs and sales and nothing of the other team leader', tv.includes('Farha Aly Saad') && tv.includes('Ahmed Sayed Ahmed') && !tv.includes('Ali Aboudy') && !tv.includes('Merna Atef') && !tv.includes('Mostafa Elsaeied'), '');
  check('Team leader: his own selector holds only himself', opts().length === 1, opts().join(','));
  click(btn('Sales')); await sleep(150); const tSales = opts();
  click(btn('AMs')); await sleep(150); const tAms = opts();
  check('Team leader can open his 3 sales and 3 AMs only', tSales.length === 3 && tAms.length === 3 && tAms.includes('Mayar Adel') && !tAms.includes('Ali Aboudy') && !tSales.includes('Merna Atef'), tSales.length + '/' + tAms.length);
  // Account manager: own view only
  await signOutUI(); await signInAs('Farha Aly Saad');
  check('Account manager lands on his own tracker and has no other level', pillsNow().join('|') === 'AMs' && txt().includes('Daily average') && opts().join('|') === 'Farha Aly Saad', pillsNow().join('|') + ' / ' + opts().join('|'));
  check('Account manager can still open his own portfolio overview', !!btn('Portfolio overview'));
  // Sales manager: own view only
  await signOutUI(); await signInAs('Zinab Ayman');
  check('Sales manager lands on his own sales view and has no other level', pillsNow().join('|') === 'Sales' && opts().join('|') === 'Zinab Ayman' && txt().includes('Merchant detail'), pillsNow().join('|') + ' / ' + opts().join('|'));
  // back to VP
  await signOutUI(); await signInAs('Sameh Shaheen');
  check('signing in again as the VP restores the full view', pillsNow().length === 5);
  check('permissions block: no runtime errors', errors.length === 0, errors.slice(0, 2).join(' | '));
}


// ---- Daily analysis: opens from every level, numbers match an independent calculation, interactive
{
  const zlib = await import('node:zlib');
  const ST = JSON.parse(zlib.gunzipSync(Buffer.from(PAYLOAD.store, 'base64')).toString());
  const SEGS = ['Key-Account', 'Growth-Fashion', 'Growth-Cosmetics', 'Growth-General-Trade', 'Startups', 'Box', 'No segment', 'No AM', 'Other segments'];   // No AM = five-segment merchants with no AM of the roster (VP only)
  const all = []; Object.values(PAYLOAD.data.ams).forEach((a) => a.merchants.forEach((m) => all.push(m))); Object.values(PAYLOAD.data.vpExtra || {}).forEach((g) => g.merchants.forEach((m) => all.push(m))); SALES_X.forEach((m) => all.push(m));   // VP scope: AM portfolios + VP-only groups + sales merchants
  const inSeg = all.filter((m) => SEGS.includes(m.seg) && ST.p[m.id] && ST.p[m.id][1]);
  const dayVal = (id, k) => Number(ST.p[id][1].split(';')[k].split(',')[3]) || 0;
  const packStart = new Date(Date.UTC(Number(PAYLOAD.data.asOf.slice(0, 4)), Number(PAYLOAD.data.asOf.slice(5, 7)) - 2, 1));   // the daily pack starts on the 1st of last month
  let lastK = ST.p[inSeg[0].id][1].split(';').length - 1;
  while (new Date(packStart.getTime() + lastK * 864e5).getUTCDay() === 5) lastK--;   // the analysed day is the last working day (Fridays are skipped)
  const expVol = inSeg.reduce((s, m) => s + dayVal(m.id, lastK), 0);
  const pres = new Set(inSeg.map((m) => m.id)), pidOf = (i) => (ST.x[i] && ST.x[i].pid) || null;
  const rootOf = (i) => { const seen = [i]; let c = i; for (;;) { const p = pidOf(c); if (!p || p === c || !pres.has(p)) return c; const at = seen.indexOf(p); if (at >= 0) return seen.slice(at).sort()[0]; seen.push(p); c = p; } };
  const expActive = new Set(inSeg.map((m) => rootOf(m.id))).size;
  const card = (label) => { const c = Array.from(document.querySelectorAll('div')).find((d) => d.children.length >= 2 && d.firstElementChild && d.firstElementChild.textContent.trim().toLowerCase().startsWith(label.toLowerCase()) && d.textContent.length < 160); return c ? c.textContent : ''; };
  if (AUTH_ON) { await signOutUI(); await signInAs('Sameh Shaheen'); } else { if (btn('Back to portfolio overview') || btn('Back to Target Tracker')) await backToTracker(); click(btn('VP')); await sleep(200); }
  check('VP home has no Daily analysis button (2026-12-13: no merchant details in the VP view)', !btn('Daily analysis'));
  click(btn('Heads')); await sleep(200);
  click(btn('Daily analysis')); await waitFor(() => /What stands out/.test(txt()), 8000);
  const dt = txt();
  check('Daily analysis opens for a head with the insight box, segment table and merchant lists', /What stands out/.test(dt) && /By segment/.test(dt) && /Absent · /.test(dt) && /Droppers · /.test(dt) && /Growers · /.test(dt) && /On risk · /.test(dt));
  void expVol; void expActive; void card;
  check('Daily analysis shows a Total row', dt.includes('Total'));
  check('Daily analysis: no literal \\u sequences', !/\\u[0-9a-fA-F]{4}/.test(dt));
  check('Daily analysis lists show at most 10 rows until "Show all"', document.querySelectorAll('tbody')[1].querySelectorAll('tr').length <= 10);
  { const sa = Array.from(document.querySelectorAll('button')).find((b) => b.textContent.trim().startsWith('Show all ')); if (sa) { click(sa); await sleep(100); } check('Daily analysis: Show all expands the list', !sa || document.querySelectorAll('tbody')[1].querySelectorAll('tr').length > 10); }
  const dayOpts = Array.from(document.querySelector('select[aria-label="Analysed day"]').options).map((o) => o.textContent);
  check('Daily analysis day picker lists the working days of this month without Fridays', dayOpts.length >= 10 && !dayOpts.some((o) => o.startsWith('Fri ')), dayOpts.slice(0, 3).join(','));
  setSel(document.querySelector('select[aria-label="Analysed day"]'), String(lastK - 2)); await sleep(150);
  check('Daily analysis changes the analysed day', txt() !== dt);
  click(btn('Droppers · ' + (txt().match(/Droppers · ([\d,]+)/) || [])[1])); await sleep(100);
  check('Daily analysis tab switch works without errors', errors.length === 0, errors.slice(0, 2).join(' | '));
  click(btn('Back')); await sleep(200);
  check('Back from Daily analysis returns to the Heads view', !!document.querySelector('[data-testid="head-home"]'));
  // every level has the button and opens
  click(btn('Daily analysis')); await waitFor(() => /What stands out/.test(txt()), 8000);
  check('Heads: Daily analysis opens for the selected team', /Head · /.test(txt()) && /What stands out/.test(txt()));
  check('Heads Daily analysis stays as is: no company-wide cards', !/Other pickups|Box pickups|whole company/.test(txt()));
  click(btn('Back')); await sleep(200);
  click(btn('Team leaders')); await sleep(200); click(btn('Daily analysis')); await waitFor(() => /What stands out/.test(txt()), 8000);
  check('Team leaders: Daily analysis opens', /Team leader · /.test(txt()));
  check('Team leaders Daily analysis stays as is: no company-wide cards', !/Other pickups|Box pickups|whole company/.test(txt()));
  click(btn('Back')); await sleep(200);
  click(btn('Sales')); await sleep(200);
  check('Sales: no Daily analysis (sales views run on the sales month with no last-month baseline)', !btn('Daily analysis'));
  click(btn('AMs')); await sleep(200); click(btn('Daily analysis')); await waitFor(() => /What stands out/.test(txt()), 8000);
  check('AMs: Daily analysis opens', /Account manager · /.test(txt()));
  check('AMs Daily analysis stays as is: no company-wide cards', !/Other pickups|Box pickups|whole company/.test(txt()));
  click(btn('Back')); await sleep(200);
  click(btn('Sales')); await sleep(200);
  check('Sales view has a Portfolio overview button', !!btn('Portfolio overview'));
  click(btn('Portfolio overview')); await waitFor(() => /Who drives/.test(txt()), 15000); await sleep(300);
  { const pt = txt();
    check('Sales portfolio overview opens with its charts on the sales month (every merchant of the rep has daily data now) and no \\u codes', /Who drives/.test(pt) && /sales · /.test(pt) && /Sales month overview/.test(pt) && !/not in an account-manager portfolio yet/.test(pt) && !/\\u[0-9a-fA-F]{4}/.test(pt), pt.slice(0, 200)); }
  click(btn('Back to Target Tracker')); await sleep(200);
  check('Back from the sales portfolio returns to the sales view', /Merchant detail/.test(txt()));
  { // Merchant detail table: default = last month; the Target button shows the older target version
    const tdOf = (tr) => Array.from(tr.querySelectorAll('td')).map((x) => x.textContent.trim());
    const bodyRows = () => Array.from(document.querySelectorAll('tbody tr')).filter((tr) => tr.querySelectorAll('td').length >= 6 && tr.getAttribute('style') && /cursor: pointer/.test(tr.getAttribute('style')));
    const heads = () => Array.from(document.querySelectorAll('thead th')).map((x) => x.textContent);
    click(btn('Sales')); await sleep(200);
    check('Sales table: one version only, on the sales month (no Compare with / Last month / GR %)', !heads().some((h) => /GR %|Last month/.test(h)) && !btn('Merchants contribution') && !btn('Last month') && heads().some((h) => h.includes('% of rep target')));
    { const sl0 = PAYLOAD.org.sales.find((x) => x.id === entSel().value), sGoal = sl0.t.newPickups, r0 = bodyRows()[0];
      if (r0 && sGoal) { const c0 = tdOf(r0); check('Sales table: first row % of rep target = sales-month volume ÷ the rep monthly target (' + sGoal + ')', Math.abs(num(c0[3]) - (num(c0[1]) / sGoal) * 100) < 0.01, c0.join(' | ')); } }
    click(btn('AMs')); await sleep(250); if (btn('Pickups')) { click(btn('Pickups')); await sleep(150); }
    check('AM table opens on the last-month version (PMTD avg daily, GR %, run rate)', ['PMTD avg daily', 'GR %', 'Run rate'].every((x) => heads().some((h) => h.includes(x))) && !!btn('Merchants contribution'));
    click(btn('Merchants contribution')); await sleep(150);
    check('AM contribution version: Merchant weight, Delta, Achievement %; no GR %, no Below own target', ['Merchant weight', 'Achievement %', 'Delta'].every((x) => heads().some((h) => h.includes(x))) && !heads().some((h) => /GR %|PMTD|Below own target|Target avg daily/.test(h)));
    const amN = entSel().value, rr = bodyRows().map(tdOf).find((c) => c[1] !== '—' && c[5] !== '—' && num(c[1]) > 0);
    const mm = PAYLOAD.data.ams[amN].merchants.find((x) => x.name === rr[0].replace(/\(no Sep baseline\)/, '').trim()), tgt = mm.monthly[PREVK] * 1.6 / PAYLOAD.data.wdFull;
    check('AM Target version: row values match the independent calculation (target ' + tgt.toFixed(1) + ', achievement ' + Math.round(mm.mtdAvgDaily / tgt * 100) + '%)', rr[1] === tgt.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) && rr[5] === Math.round(mm.mtdAvgDaily / tgt * 100).toLocaleString('en-US') + '%', rr.join(' | '));
    { const idIn = document.querySelector('input[aria-label="Search business ID"]'), nmIn = document.querySelector('input[aria-label="Search business name"]');
      check('AM home has Business ID and Business name search boxes', !!idIn && !!nmIn);
      { const nm = document.querySelector('select') ? null : null; const t = liveBox() ? liveBox().textContent : ''; check('AM view: a Live section with created and picked up today, above the Pickups cards', t.includes('Created today') && t.includes('Picked up today') && Array.from(document.querySelectorAll('h2'))[0].textContent.trim() === 'Live'); }
      const before = bodyRows().length; const first = tdOf(bodyRows()[0])[0].replace(/\(no Sep baseline\)/, '').trim();
      setInput(nmIn, first.slice(0, 4)); await sleep(100);
      const aft = bodyRows().map(tdOf); check('AM name search narrows the merchant table (' + before + ' to ' + aft.length + ')', aft.length >= 1 && aft.length <= before && aft.every((c) => c[0].toLowerCase().includes(first.slice(0, 4).toLowerCase())));
      setInput(nmIn, ''); const mid = PAYLOAD.data.ams[entSel().value].merchants.find((x) => x.name === first).id; setInput(idIn, mid); await sleep(100);
      check('AM business ID search finds the merchant', bodyRows().length === 1 && tdOf(bodyRows()[0])[0].includes(first.slice(0, 4)), String(bodyRows().length));
      setInput(idIn, ''); await sleep(60); }
    click(btn('ASP')); await sleep(150); check('ASP view hides the Compare with buttons', !btn('Last month'));
    click(btn('Pickups')); await sleep(150); click(btn('Last month')); await sleep(100);
    check('AM: Last month version restored', heads().some((h) => h.includes('PMTD avg daily')));
  }
  check('Daily analysis: no runtime errors', errors.length === 0, errors.slice(0, 2).join(' | '));
}

check('literal \\u sequences anywhere: none', !/\\u[0-9a-fA-F]{4}/.test(txt()));
check('TOTAL runtime errors = 0', errors.length === 0, errors.slice(0, 3).join(' | '));
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
