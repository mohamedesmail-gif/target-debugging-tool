// Same KPI, same number in every section (2026-12-30, KPI fix section 7): renders the page on dist/payload.json and checks, for every team leader,
// AM and sales rep, that "Where we stand" and the Reports total show the same pickups (and, for sales reps, the same ASP), and that the VP team
// table adds up to the VP total. Run after the build: npm run assemble && npm run bundle:test && node tests/consistency.mjs
import { JSDOM } from 'jsdom';
import fs from 'fs';
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { pretendToBeVisual: true });
global.window = dom.window; global.document = dom.window.document;
try { Object.defineProperty(global, 'navigator', { value: dom.window.navigator, configurable: true }); } catch (e) {}
global.HTMLElement = dom.window.HTMLElement; global.Event = dom.window.Event; global.requestAnimationFrame = (cb) => setTimeout(cb, 0);
global.fetch = async () => { throw new Error('no fetch in tests'); };
window.PORTAL_CONFIG = { live: fs.existsSync(new URL('../data/live.json', import.meta.url)) ? JSON.parse(fs.readFileSync(new URL('../data/live.json', import.meta.url), 'utf8')) : null };
const React = (await import('react')).default; const { createRoot } = await import('react-dom/client');
const TT = (await import('../dist/bundle.mjs')).default;
const PAYLOAD = JSON.parse(fs.readFileSync(new URL('../dist/payload.json', import.meta.url), 'utf8'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const click = (el) => el && el.dispatchEvent(new window.Event('click', { bubbles: true }));
const btn = (t) => Array.from(document.querySelectorAll('button')).find((b) => b.textContent.trim() === t);
const entSel = () => Array.from(document.querySelectorAll('select')).find((x) => x.getAttribute('aria-label') !== 'Top and bottom list' && x.getAttribute('aria-label') !== 'Month');
const setSel = (el, v) => { Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new window.Event('change', { bubbles: true })); };
const tid = (t) => ((document.querySelector('[data-testid="' + t + '"]') || {}).textContent || '');
const waitFor = async (f, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (f()) return true; await sleep(50); } return false; };
// the first number of a card or tile after its label and status chip ("PickupsBehind1,710,908of ..." -> 1710908)
const num = (s, dec) => { const m = String(s).replace(/^[^\d−-]*/, '').match(dec ? /^[\d,]+(\.\d+)?/ : /^[\d,]+/); return m ? Number(m[0].replace(/,/g, '')) : null; };
let fails = 0, passes = 0; const out = [];
const check = (name, ok, got) => { if (ok) passes++; else { fails++; out.push('FAIL ' + name + '  -> ' + got); } };
createRoot(document.getElementById('root')).render(React.createElement(TT, { payload: PAYLOAD })); await sleep(300);

// VP: the team table adds up to the VP total (teams + groups, each merchant once)
const rowsVp = Array.from(document.querySelectorAll('[data-testid="vp-team-targets"] tbody tr')).map((r) => [r.querySelector('th').textContent.trim(), num(r.querySelector('td').textContent)]);
const vpAll = (rowsVp.find((r) => r[0] === 'All teams') || [])[1], parts = rowsVp.filter((r) => r[0] !== 'All teams').reduce((x, r) => x + (r[1] || 0), 0);
check('VP team table: teams + groups = All teams', vpAll != null && parts === vpAll, parts + ' vs ' + vpAll);
console.log('VP: All teams ' + vpAll + ' = rows ' + rowsVp.filter((r) => r[0] !== 'All teams').map((r) => r[0] + ' ' + r[1]).join(' + '));

// team leaders: Where we stand pickups = Reports total (the whole team)
click(btn('Team leaders')); await sleep(200);
for (const t of PAYLOAD.org.tls) {
  setSel(entSel(), t.id); await sleep(150);
  await waitFor(() => !!document.querySelector('[data-testid="team-reports"] [data-testid="ph-tile-pk"]'));
  const a = num(tid('vp-pickups').replace(/^New pickups|^Pickups/, '').replace(/^(Achieved|On track|At risk|Behind)/, '')), b = num(document.querySelector('[data-testid="team-reports"] [data-testid="ph-tile-pk"]').textContent.replace(/^Pickups/, ''));
  check('team leader ' + t.name + ': Where we stand pickups = Reports total', a != null && a === b, a + ' vs ' + b);
  out.push('TL ' + t.name.padEnd(18) + ' pickups ' + a + ' | Reports ' + b);
}
// AMs and sales reps: Where we stand = Reports total (and ASP for sales reps)
for (const [level, list, key] of [['AMs', PAYLOAD.org.ams, (x) => x.name], ['Sales', PAYLOAD.org.sales, (x) => x.id]]) {
  click(btn(level)); await sleep(200);
  for (const e of list) {
    setSel(entSel(), key(e)); await sleep(120);
    if (!(await waitFor(() => !!document.querySelector('[data-testid="ph-tile-pk"]')))) { check(level + ' ' + e.name + ': Reports loaded', false, 'no Reports tile'); continue; }
    const a = num(tid('ph-pickups').replace(/^New pickups|^Pickups/, '').replace(/^(Achieved|On track|At risk|Behind)/, '')), b = num(tid('ph-tile-pk').replace(/^Pickups/, ''));
    check(level + ' ' + e.name + ': Where we stand pickups = Reports total', a != null && a === b, a + ' vs ' + b);
    if (level === 'Sales') {
      const ax = tid('ph-asp').replace(/^ASP \(fresh sales\)/, '').replace(/^(Above|Below) target/, ''), ay = tid('ph-tile-asp').replace(/^ASP/, '');
      const x = ax.startsWith('—') ? null : num(ax, true), y = ay.startsWith('—') ? null : num(ay, true);   // "—": nothing delivered yet
      check('sales ' + e.name + ': Where we stand ASP = Reports ASP (within 0.1)', x == null && y == null || (x != null && y != null && Math.abs(x - y) <= 0.1), x + ' vs ' + y);
      out.push('Sales ' + e.name.padEnd(24) + ' new pickups ' + a + ' | Reports ' + b + ' | ASP ' + x + ' | Reports ASP ' + y);
    }
  }
}
out.forEach((l) => console.log(l));
console.log(fails ? fails + ' FAILED, ' + passes + ' passed' : 'consistency: all ' + passes + ' checks passed');
process.exit(fails ? 1 : 0);
