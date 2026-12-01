// Sales view: "Check a business" search box (public.businesses by business ID, name or website).
// Checks, against an independent read of dist/biz_lookup.json:
//   - the box is in the sales view only; the list is fetched once (biz_lookup.json next to payload.json), on the first search
//   - an unassigned business shows its ID, name and last pickup day ("No pickup yet" when it never picked up)
//   - an assigned business (AM or sales rep set) shows only "Assigned": no ID, no name, no date
//   - a search by website and by part of a name finds the business; fewer than 3 characters asks for more; no match says so
//   - the offline file path (payload.bizLookupB64, gzip + base64) gives the same result without any fetch
// Needs: dist/payload.json, dist/biz_lookup.json (scripts/build_biz_lookup.py), dist/bundle.mjs. Run: node tests/biz_search.mjs
import { JSDOM } from 'jsdom';
import fs from 'fs';
import zlib from 'zlib';
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { pretendToBeVisual: true });
global.window = dom.window; global.document = dom.window.document;
try { Object.defineProperty(global, 'navigator', { value: dom.window.navigator, configurable: true }); } catch (e) {}
global.HTMLElement = dom.window.HTMLElement; global.Event = dom.window.Event; global.requestAnimationFrame = (cb) => setTimeout(cb, 0);
if (!globalThis.DecompressionStream) { console.log('biz search: this Node has no DecompressionStream; skipped'); process.exit(0); }
const PAYLOAD = JSON.parse(fs.readFileSync(new URL('../dist/payload.json', import.meta.url), 'utf8'));
const LOOK_RAW = fs.readFileSync(new URL('../dist/biz_lookup.json', import.meta.url), 'utf8'), LOOK = JSON.parse(LOOK_RAW);
const fetched = [];
global.fetch = async (u) => {
  if (/live\.json/.test(String(u))) return { ok: true, status: 200, json: async () => window.PORTAL_CONFIG.live };
  if (/biz_lookup\.json$/.test(String(u))) { fetched.push(String(u)); return { ok: true, status: 200, json: async () => JSON.parse(LOOK_RAW) }; }
  throw new Error('unexpected fetch ' + u);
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
const box = () => document.querySelector('[data-testid="biz-search"]');
const input = () => box() && box().querySelector('input');
const setInput = (el, v) => { Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new window.Event('input', { bubbles: true })); };
const rows = () => Array.from(document.querySelectorAll('[data-testid="biz-results"] tbody tr')).map((r) => Array.from(r.querySelectorAll('td')).map((c) => c.textContent.trim()));
async function waitFor(fn, ms = 20000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (fn()) return true; await sleep(60); } return false; }
let pass = 0, fail = 0;
const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  -> ' + x : '')); };

// independent read of the lookup file
const L = LOOK.rows.split('\n').map((l) => { const f = l.split('~'); return { id: f[0], name: f[1], web: f[2], lp: f[3], a: f[4] === '1' }; });
check('lookup file: ' + L.length + ' businesses, ' + LOOK.nAssigned + ' assigned, and no assigned business carries a last pickup day', L.length === LOOK.n && L.filter((x) => x.a).length === LOOK.nAssigned && L.every((x) => !x.a || !x.lp));
const unique = (pred) => L.find((x) => pred(x) && L.filter((y) => y.id.toLowerCase().includes(x.id.toLowerCase()) || y.name.toLowerCase().includes(x.id.toLowerCase()) || y.web.includes(x.id.toLowerCase())).length === 1);
const freePicked = unique((x) => !x.a && x.lp && x.name.length > 3), freeNever = unique((x) => !x.a && !x.lp && x.name.length > 3), taken = unique((x) => x.a);
const webOne = L.find((x) => !x.a && x.lp && x.web.length > 8 && !/facebook|instagram|tiktok|linktr/.test(x.web) && L.filter((y) => y.web.includes(x.web) || y.name.toLowerCase().includes(x.web) || y.id.toLowerCase().includes(x.web)).length === 1);

async function search(q) { setInput(input(), q); await waitFor(() => /Loading the business list/.test(box().textContent) === false); await sleep(40); return box().textContent; }

async function run(tag) {
  const salesBtn = btn('Sales'); if (salesBtn) { click(salesBtn); await sleep(250); }
  check(tag + ': the sales view has the "Check a business" box', !!box() && !!input() && input().placeholder === 'Business ID, name or website');
  let t = await search(freePicked.id);
  check(tag + ': unassigned business with pickups (' + freePicked.id + ') -> its ID, name and last pickup ' + freePicked.lp, rows().length >= 1 && rows()[0].join('|') === [freePicked.id, freePicked.name || '—', freePicked.lp].join('|'), JSON.stringify(rows()[0]));
  t = await search(freeNever.id);
  check(tag + ': unassigned business that never picked up (' + freeNever.id + ') -> "No pickup yet"', rows()[0] && rows()[0][0] === freeNever.id && rows()[0][2] === 'No pickup yet', JSON.stringify(rows()[0]));
  t = await search(taken.id);
  check(tag + ': assigned business (' + taken.id + ') -> only "Assigned" (no ID, name or date)', rows().length === 1 && rows()[0].join('|') === 'Assigned' && !t.includes(taken.id) && !(taken.name && taken.name.length > 4 && t.includes(taken.name)), JSON.stringify(rows()));
  if (webOne) { t = await search('https://www.' + webOne.web + '/');
    check(tag + ': search by website (https://www.' + webOne.web + '/) finds ' + webOne.id, rows().length === 1 && rows()[0][0] === webOne.id, JSON.stringify(rows())); }
  const part = freePicked.name.toLowerCase().slice(0, 6).trim(), nPart = L.filter((x) => (x.id + '\u0001' + x.name + '\u0001' + x.web).toLowerCase().includes(part)).length;
  if (part.length >= 3) { t = await search(part.toUpperCase());
    check(tag + ': search by part of a name, any case ("' + part.toUpperCase() + '": ' + nPart + ' matches, at most 20 rows)', rows().length === Math.min(20, nPart) && (nPart <= 20 || t.includes(nPart.toLocaleString('en-US') + ' matches')), rows().length + ' rows'); }
  t = await search('ab');
  check(tag + ': fewer than 3 characters asks for more', t.includes('Type at least 3 characters') && rows().length === 0);
  t = await search('zzqqxxnomatch');
  check(tag + ': no match says so', t.includes('No business matches'));
}

const root = createRoot(document.getElementById('root'));
root.render(React.createElement(TT, { payload: PAYLOAD })); await sleep(400);
await run('web');
check('web: the business list was fetched once, next to payload.json', fetched.length === 1 && /\/?biz_lookup\.json$/.test(fetched[0]), fetched.join());
check('web: the box is not on the VP view', (() => { click(btn('VP')); return true; })() && (await sleep(200), !box()));
root.unmount(); document.getElementById('root').innerHTML = '';

// offline file: the list is inside the payload (gzip + base64), nothing is fetched
fetched.length = 0;
const P2 = { ...PAYLOAD, bizLookupB64: zlib.gzipSync(Buffer.from(LOOK_RAW, 'utf8')).toString('base64') };
const root2 = createRoot(document.getElementById('root'));
root2.render(React.createElement(TT, { payload: P2 })); await sleep(400);
await run('offline');
check('offline: nothing fetched', fetched.length === 0, fetched.join());
check('no runtime errors', errors.length === 0, errors.slice(0, 2).join(' | '));
console.log('biz search: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
