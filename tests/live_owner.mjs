// Live section with the owner column (live.json v2): every AM, team leader and head view adds up the businesses owned TODAY by its people
// (the AM; a team leader: its AMs + itself; a head: its AMs + its team leaders + itself) plus the merchants of its sales reps.
// The expected numbers are worked out here from the file itself, independently of the app.
// File: LIVE_FILE=<v2 live.json> (for example a real one built by jobs/refresh_live.py), else a v2 file made from the test snapshot
// data/live.json with owners from the payload's portfolios and four test cases (see "cases" below).
// Needs: dist/payload.json, dist/bundle.mjs. Run: node tests/live_owner.mjs   or   LIVE_FILE=/path/live.json node tests/live_owner.mjs
import { JSDOM } from 'jsdom';
import fs from 'fs';
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { pretendToBeVisual: true });
global.window = dom.window; global.document = dom.window.document;
try { Object.defineProperty(global, 'navigator', { value: dom.window.navigator, configurable: true }); } catch (e) {}
global.HTMLElement = dom.window.HTMLElement; global.Event = dom.window.Event; global.requestAnimationFrame = (cb) => setTimeout(cb, 0);
const PAYLOAD = JSON.parse(fs.readFileSync(new URL('../dist/payload.json', import.meta.url), 'utf8'));
const O = PAYLOAD.org;
let LIVE, cases = null;
if (process.env.LIVE_FILE) LIVE = JSON.parse(fs.readFileSync(process.env.LIVE_FILE, 'utf8'));
else {   // a v2 file from the test snapshot: owner = the portfolio AM of the payload, then four changes the old logic could not see
  const SNAP = JSON.parse(fs.readFileSync(new URL('../data/live.json', import.meta.url), 'utf8'));
  const am = new Map(); Object.entries(PAYLOAD.data.ams).forEach(([n, g]) => g.merchants.forEach((m) => am.set(m.id, n)));
  const owners = [...new Set([...am.values()])], oi = (n) => { if (!owners.includes(n)) owners.push(n); return owners.indexOf(n); };
  const rows = SNAP.rows.map((r) => r.concat(am.has(r[0]) ? owners.indexOf(am.get(r[0])) : -1));
  const ams = O.ams.map((a) => a.name), A = ams[0], B = ams[1];
  const moved = rows.find((r) => r[13] === owners.indexOf(A) && r[1] > 0);                    // 1) reassigned today from AM A to AM B
  moved[13] = oi(B);
  rows.push(['NEW_TEST_BIZ_1', 7, 0, 0, 5, 0, 0, 3, 0, 0, 0, 0, 0, oi('  ' + B.toUpperCase() + ' ')]);   // 2) a merchant not in any portfolio, owner B (other case and spaces)
  const head = O.heads[0], tl = O.tls.find((t) => t.name && t.name !== '-' && t.headId === head.id);
  rows.push(['NEW_TEST_BIZ_2', 11, 0, 0, 9, 0, 0, 4, 0, 0, 0, 0, 0, oi(head.name)]);           // 3) owned by a head directly
  if (tl) rows.push(['NEW_TEST_BIZ_3', 13, 0, 0, 6, 0, 0, 2, 0, 0, 0, 0, 0, oi(tl.name)]);    // 4) owned by a team leader directly
  LIVE = { ...SNAP, v: 2, cols: SNAP.cols.concat('o'), owners, rows };
  cases = { A, B, moved: moved[0], head, tl };
}
window.PORTAL_CONFIG = { live: LIVE };
global.fetch = async () => { throw new Error('no feed in the test'); };
const errors = [];
console.error = (...a) => { const s = a.join(' '); if (!/act\(|Warning: /.test(s)) errors.push(s.slice(0, 300)); };
const React = (await import('react')).default; const { createRoot } = await import('react-dom/client');
const TT = (await import('../dist/bundle.mjs')).default;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const click = (el) => el.dispatchEvent(new window.Event('click', { bubbles: true }));
const btn = (t) => Array.from(document.querySelectorAll('button')).find((b) => b.textContent.trim() === t);
const setSel = (el, v) => { Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new window.Event('change', { bubbles: true })); };
const entSel = () => Array.from(document.querySelectorAll('select')).find((x) => x.getAttribute('aria-label') !== 'Top and bottom list' && x.getAttribute('aria-label') !== 'Month');
const box = () => { const a = document.querySelectorAll('[data-testid="live-section"]'); return a.length ? a[a.length - 1].textContent : ''; };   // the innermost view (a team member's panel sits below its team leader's)
const n0 = (v) => Math.round(v).toLocaleString('en-US');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; if (!ok || process.env.VERBOSE) console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  -> ' + x : '')); };

// the independent calculation
const C = Object.fromEntries(LIVE.cols.map((c, i) => [c, i]));
const norm = (x) => String(x || '').trim().replace(/\s+/g, ' ').toLowerCase();
const salesIds = (reps) => reps.flatMap((s) => (s.newList || []).concat(s.reactList || [], s.cohortList || []).map((l) => l[0]));
const expectFor = (people, reps) => {
  const P = new Set(people.filter((x) => x && x !== '-').map(norm)); const ids = new Set();
  LIVE.rows.forEach((r) => { if (r[C.o] >= 0 && P.has(norm(LIVE.owners[r[C.o]]))) ids.add(r[0]); });
  salesIds(reps).forEach((id) => ids.add(id));
  const M = new Map(LIVE.rows.map((r) => [r[0], r])), sum = (k) => [...ids].reduce((a, id) => a + (M.has(id) ? M.get(id)[C[k]] : 0), 0);
  return { ids, c: sum('c_t'), p: sum('p_t'), cy: sum('c_y'), py: sum('p_y') };
};
const shows = (e) => { const t = box(); return t.includes('Created today' + n0(e.c)) && t.includes('Picked up today' + n0(e.p)); };

createRoot(document.getElementById('root')).render(React.createElement(TT, { payload: PAYLOAD }));
for (let i = 0; i < 100 && !document.body.textContent.includes('Activity analysis'); i++) await sleep(100);
await sleep(300);
const expAm = (a) => expectFor([a.name], []);
const expTl = (t) => expectFor(O.ams.filter((a) => a.tlId === t.id).map((a) => a.name).concat(t.name), O.sales.filter((s) => s.tlId === t.id));
const expHead = (h) => expectFor(O.ams.filter((a) => a.headId === h.id).map((a) => a.name).concat(h.name, O.tls.filter((t) => t.headId === h.id).map((t) => t.name)), O.sales.filter((s) => s.headId === h.id));
const got = {};
const memSel = () => document.querySelector('select[aria-label="Team member"]');
// team leaders, and each AM of a team leader (Team member drop-down: the AM's business level)
click(btn('Team leaders')); await sleep(250);
const amsSeen = new Set();
for (const t of O.tls) {
  if (!Array.from(entSel().options).some((o) => o.value === t.id)) { check('Team leaders · ' + t.name + ': listed in the picker', false); continue; }
  setSel(entSel(), t.id); await sleep(150);
  if (memSel() && memSel().value) { setSel(memSel(), ''); await sleep(100); }
  const e = expTl(t); got['Team leaders|' + t.name] = e;
  check('Team leaders · ' + t.name + ': Live = created today ' + n0(e.c) + ', picked up today ' + n0(e.p), shows(e), box().slice(0, 160));
  check('Team leaders · ' + t.name + ': the footer says the view counts by today\'s owner', /owner from public\.businesses/.test(box()), box().slice(-200));
  for (const a of O.ams.filter((x) => x.tlId === t.id)) {
    setSel(memSel(), 'a:' + a.name); await sleep(120);
    const ea = expAm(a); got['AMs|' + a.name] = ea; amsSeen.add(a.name);
    check('AM · ' + a.name + ': Live = created today ' + n0(ea.c) + ', picked up today ' + n0(ea.p), shows(ea), box().slice(0, 160));
  }
  setSel(memSel(), ''); await sleep(80);
}
O.ams.filter((a) => !amsSeen.has(a.name)).forEach((a) => { got['AMs|' + a.name] = expAm(a); console.log('  note: AM ' + a.name + ' has no team leader in the org, so it has no business-level view here; expected numbers only'); });
// heads: each team tab opens on Totals = the head's view; every head must be matched once
click(btn('Heads')); await sleep(250);
const heads = new Map(O.heads.map((h) => [h.name, expHead(h)])); const matched = new Set();
const teamTabs = ['Key Accounts', 'Growth Fashion', 'Growth General Trade', 'Growth Cosmetics', 'Startups'].filter((x) => btn(x));
for (const tab of teamTabs) {
  click(btn(tab)); await sleep(200); if (btn('Totals')) { click(btn('Totals')); await sleep(150); }
  const hit = [...heads].find(([n, e]) => !matched.has(n) && shows(e));
  if (hit) { matched.add(hit[0]); got['Heads|' + hit[0]] = hit[1]; }
  check('Heads · ' + tab + ': Live equals one head\'s scope' + (hit ? ' (' + hit[0] + ': created today ' + n0(hit[1].c) + ', picked up today ' + n0(hit[1].p) + ')' : ''), !!hit, box().slice(0, 160));
}
check('every head view was checked', matched.size === O.heads.filter((h) => teamTabs.length).length || matched.size === teamTabs.length, [...matched].join(', '));
if (cases) {
  const r = LIVE.rows.find((x) => x[0] === cases.moved);
  check('reassigned merchant counts for its new AM, not the old one', got['AMs|' + cases.B].ids.has(cases.moved) && !got['AMs|' + cases.A].ids.has(cases.moved) && r[C.c_t] > 0);
  check('a merchant in no portfolio counts for its owner (name matched without case or extra spaces)', got['AMs|' + cases.B].ids.has('NEW_TEST_BIZ_1'));
  check('a merchant owned by a head counts in that head\'s view (checked on screen)', !!got['Heads|' + cases.head.name] && got['Heads|' + cases.head.name].ids.has('NEW_TEST_BIZ_2'));
  if (cases.tl) check('a merchant owned by a team leader counts in the team leader\'s and the head\'s views', got['Team leaders|' + cases.tl.name].ids.has('NEW_TEST_BIZ_3') && !!got['Heads|' + cases.head.name] && got['Heads|' + cases.head.name].ids.has('NEW_TEST_BIZ_3'));
  // the merchant list names the owner today (AM B's business level)
  const bt = O.ams.find((a) => a.name === cases.B).tlId;
  click(btn('Team leaders')); await sleep(200); setSel(entSel(), bt); await sleep(150); setSel(memSel(), 'a:' + cases.B); await sleep(150);
  { const bs = Array.from(document.querySelectorAll('button')).filter((b) => b.textContent.trim() === 'Created by merchant'); click(bs[bs.length - 1]); await sleep(150); }
  const lists = document.querySelectorAll('[data-testid="live-list"]'), list = lists[lists.length - 1]; const row = list && Array.from(list.querySelectorAll('tbody tr')).find((tr) => tr.textContent.includes('NEW_TEST_BIZ_1'));
  check('the merchant list shows the new merchant with its owner today', !!row && row.textContent.toLowerCase().includes(cases.B.toLowerCase()), row && row.textContent);
}
// the VP still counts every business of the file
click(btn('VP')); await sleep(250);
{ const e = { c: LIVE.rows.reduce((a, r) => a + r[C.c_t], 0), p: LIVE.rows.reduce((a, r) => a + r[C.p_t], 0) };
  check('VP: every business of the file, created today ' + n0(e.c) + ', picked up today ' + n0(e.p), shows(e), box().slice(0, 160)); }
if (process.env.LIVE_FILE) {   // real file: print each view's "picked up yesterday" for a check against the warehouse
  Object.entries(got).forEach(([k, e]) => console.log('  ' + k + ' | picked up yesterday ' + e.py));
}
check('no runtime errors', errors.length === 0, errors.slice(0, 2).join(' | '));
console.log(`live owner: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
