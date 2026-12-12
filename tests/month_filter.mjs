// Month filter of the home views: the current month and the 3 months before (scripts/build_history.py builds the past months).
// Checks: the right months at each level, the closed-month banner, numbers from the past month's payload, the person stays on the same
// screen when the month changes, current-month-only screens say so, and no runtime errors at any level in any month.
// Needs: dist/payload.json (with "history"), dist/payload-<key>.json, dist/bundle.mjs (npm run bundle:test). Run: node tests/month_filter.mjs
import { JSDOM } from 'jsdom';
import fs from 'fs';
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { pretendToBeVisual: true });
global.window = dom.window; global.document = dom.window.document;
try { Object.defineProperty(global, 'navigator', { value: dom.window.navigator, configurable: true }); } catch (e) {}
global.HTMLElement = dom.window.HTMLElement; global.Event = dom.window.Event; global.requestAnimationFrame = (cb) => setTimeout(cb, 0);
const PAYLOAD = JSON.parse(fs.readFileSync(new URL('../dist/payload.json', import.meta.url), 'utf8'));
if (!(PAYLOAD.history || []).slice(1).every((e) => fs.existsSync(new URL('../dist/payload-' + e.key + '.json', import.meta.url))) || !(PAYLOAD.history || []).length) { console.log('month filter: no past-month payloads (run scripts/build_history.py), skipped'); process.exit(0); }
const fetched = [];
global.fetch = async (u) => {   // only past months are fetched (payload-<key>.json next to payload.json)
  if (/live\.json/.test(String(u))) return { ok: true, status: 200, json: async () => window.PORTAL_CONFIG.live };   // the Live feed: the test snapshot
  const m = /payload-([\w-]+)\.json$/.exec(String(u)); fetched.push(String(u));
  if (!m) throw new Error('unexpected fetch ' + u);
  const body = JSON.parse(fs.readFileSync(new URL('../dist/payload-' + m[1] + '.json', import.meta.url), 'utf8'));
  return { ok: true, status: 200, json: async () => body };
};
window.PORTAL_CONFIG = { live: JSON.parse(fs.readFileSync(new URL('../data/live.json', import.meta.url), 'utf8')) };
const errors = [];
window.addEventListener('error', (e) => errors.push(e.error ? e.error.stack : e.message));
console.error = (...a) => { const s = a.join(' '); if (!/act\(|Warning: /.test(s)) errors.push('console.error: ' + s.slice(0, 300)); };
const React = (await import('react')).default; const { createRoot } = await import('react-dom/client');
const TT = (await import('../dist/bundle.mjs')).default;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const click = (el) => el.dispatchEvent(new window.Event('click', { bubbles: true }));
const btn = (t) => Array.from(document.querySelectorAll('button')).find((b) => b.textContent.trim() === t);
const txt = () => document.body.textContent;
const setSel = (el, v) => { Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new window.Event('change', { bubbles: true })); };
const monthSel = () => document.querySelector('[data-testid="month-select"]');
const entSel = () => Array.from(document.querySelectorAll('select')).find((x) => x.getAttribute('aria-label') !== 'Top and bottom list' && x.getAttribute('aria-label') !== 'Month');
const opts = () => Array.from(monthSel().options).map((o) => [o.value, o.textContent]);
const banner = () => document.querySelector('[data-testid="history-banner"]');
async function waitFor(fn, ms = 15000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (fn()) return true; await sleep(60); } return false; }
let pass = 0, fail = 0;
const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  -> ' + x : '')); };
const H = PAYLOAD.history || [];
const AM_KEYS = H.filter((e) => e.am).map((e) => e.key), SALES_KEYS = H.filter((e) => e.sales).map((e) => e.key);
const pick = async (k) => { setSel(monthSel(), k); await waitFor(() => (k === 'cur' ? !banner() : !!banner()) && !!monthSel() && monthSel().value === k); await sleep(120); };
const level = async (l) => { click(btn(l)); await sleep(200); };

check('payload lists the months: current + 3 for the AM views and + 3 for the sales views', H[0] && H[0].key === 'cur' && AM_KEYS.length === 4 && SALES_KEYS.length === 4, JSON.stringify(H));
createRoot(document.getElementById('root')).render(React.createElement(TT, { payload: PAYLOAD })); await sleep(300);
check('VP view: a Month filter with the calendar months (the current one first)', !!monthSel() && opts().map((o) => o[0]).join() === AM_KEYS.join() && opts()[0][1].includes('(current)'), JSON.stringify(opts()));
check('VP view: each option is the month name only (no "· sales ..." part)', opts().every((o, i) => o[1].replace(' (current)', '') === H.filter((e) => e.am)[i].am), JSON.stringify(opts()));
check('a past month key has the same name for its AM month and its sales month (sales month M = new from the 25th of M-1 to the 24th, counted to the end of M)', H.slice(1).every((e) => !e.am || !e.sales || e.am === e.sales), JSON.stringify(H));
const vpText0 = document.querySelector('.tt-wrap') ? document.querySelector('.tt-wrap').textContent : txt();
const k1 = AM_KEYS[1], e1 = H.find((e) => e.key === k1), P1 = JSON.parse(fs.readFileSync(new URL('../dist/payload-' + k1 + '.json', import.meta.url), 'utf8'));
await pick(k1);
check('choosing ' + e1.am + ': the past month is fetched once and a closed-month banner shows', fetched.length === 1 && !!banner() && banner().textContent.includes('Closed month ' + e1.am), fetched.join());
check('past month: Daily analysis is hidden (current month only)', !btn('Daily analysis'));
check('past month: the VP numbers change (the page is built from that month)', txt() !== vpText0 && txt().includes('Data as of ' + P1.org.asOf), P1.org.asOf);
check('past month: no runtime errors on the VP view', errors.length === 0, errors.slice(0, 2).join(' | '));

// every level in every past month
for (const k of H.slice(1).map((e) => e.key)) {
  const e = H.find((x) => x.key === k);
  for (const l of ['VP', 'Heads', 'Team leaders', 'Sales', 'AMs']) {
    if (!btn(l)) continue;
    await level(l);
    const offered = Array.from(monthSel().options).some((o) => o.value === k);
    if (!offered) continue;
    await pick(k);
    const ok = !!banner() && errors.length === 0 && txt().length > 500;
    check(e.key + ' · ' + l + ': renders with the banner, no errors', ok, errors.slice(0, 2).join(' | '));
    if (!ok) errors.length = 0;
  }
}
await level('VP'); await pick('cur');
check('back to the current month: no banner, the VP home is back', !banner() && !!document.querySelector('[data-testid="vp-home"]'));
await level('Heads');
check('back to the current month: Daily analysis is back (Heads; the VP home has none since 2026-12-13)', !!btn('Daily analysis'));
await level('VP');

// the Sales level lists sales months; a sales-only month is dropped when the level has no such month
await level('Sales');
check('Sales level: the Month filter lists the sales months, month name only', opts().map((o) => o[0]).join() === SALES_KEYS.join() && opts().every((o, i) => o[1].replace(' (current)', '') === H.filter((e) => e.sales)[i].sales), JSON.stringify(opts()));
const salesOnly = SALES_KEYS.find((k) => !AM_KEYS.includes(k));
if (salesOnly) {
  await pick(salesOnly);
  check('Sales level: ' + salesOnly + ' shows the closed sales month ' + H.find((x) => x.key === salesOnly).sales, !!banner() && banner().textContent.includes('Closed sales month'));
  await level('AMs'); await waitFor(() => !banner()); await sleep(150);
  check('AM level has no such month: the filter goes back to the current month', !banner() && monthSel().value === 'cur', monthSel() && monthSel().value);
}

// the person stays where they were: same team leader after the month changes
await level('Team leaders');
const tlSel = entSel(); const tlOpts = Array.from(tlSel.options).map((o) => o.value); const tl2 = tlOpts[Math.min(2, tlOpts.length - 1)];
setSel(tlSel, tl2); await sleep(150);
await pick(k1);
check('changing the month keeps the screen and the chosen team leader', entSel() && entSel().value === tl2 && !!banner(), entSel() && entSel().value);
await pick('cur');
check('... and back to the current month too', entSel() && entSel().value === tl2 && !banner());

// screens with no past data say so
await level('AMs'); await pick(k1);
if (btn('Portfolio overview')) {
  click(btn('Portfolio overview')); await sleep(200);
  check('past month: the portfolio overview says it is current month only', !!document.querySelector('[data-testid="history-only"]'));
  click(btn('Back to the current month')); await waitFor(() => !document.querySelector('[data-testid="history-only"]')); await sleep(300);
  check('"Back to the current month" opens the current month', !banner() && !!monthSel() && monthSel().value === 'cur');
}
// no target in a month without targets in the table
const noT = H.slice(1).map((e) => e.key).find((k) => { const p = JSON.parse(fs.readFileSync(new URL('../dist/payload-' + k + '.json', import.meta.url), 'utf8')); return p.org.ams.every((a) => !a.t || a.t.pickups == null); });
if (noT) {
  await level('AMs'); await pick(noT);
  check(noT + ' (no targets in the table): the AM view renders and says no target', errors.length === 0 && /no target/i.test(txt()), errors.slice(0, 2).join(' | '));
  await pick('cur');
}
check('TOTAL runtime errors = 0', errors.length === 0, errors.slice(0, 3).join(' | '));
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
