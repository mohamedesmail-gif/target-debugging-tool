// ============================================================================
// PRICING SIMULATOR (full screen)
// Existing merchants: plan change, RTO colour discount, promo engine, settings (keep the merchant's own discounts, compensation basis).
// New merchant: a price plan on an order and size mix, industry, the 2027 price plan bands for the volume, and selected peer KPIs.
// Also: How it's calculated, Export PDF (the browser's print to PDF), and Cost assumptions (VP; edits kept in that browser).
// Ported from the Merchant Pricing Simulator. The engine is src/pricing_engine.js (PRC_ENG).
//
// WHO SEES WHAT (decided from the signed-in viewer, see prcCanUse / prcCanSeeMargin / prcCanSeeCost / prcCanSeeCostTab in m11_pricing.jsx)
//   VP          every merchant; revenue and ASP, cost lines, the GM2 check (verdict only); the Cost assumptions tab.
//   Head        merchants of his own team (AMs and sales) and merchants nobody owns; revenue and ASP, cost lines, the GM2 check; no Cost assumptions tab.
//   Leadership  (InsightHub Access tab role, passed as the session role) as a head, on the merchants its viewer key opens.
//   Team leader merchants of his own team; revenue and ASP only (no cost lines, no cost data in the pack).
//   AM / sales  no access at all.
//   2026-12-13: no GM2 lines for anyone (verdict only). 2026-12-30: cost lines are back in the breakdown (per order and monthly total)
//   for the VP, heads and leadership, only when the session is real: with the assumed default session (sign-in off, no session
//   from InsightHub) they stay hidden.
// This is a UI gate. Real access control needs the packs served per role by the API (see docs/DATA_SOURCES.md).
// ============================================================================

// ---- who owns a merchant (from the AM roster and the sales lists) ----
let SIM_OWNER_MAP = null;
function simOwners() {
  if (SIM_OWNER_MAP) return SIM_OWNER_MAP;
  const o = {};
  ORG.sales.forEach((s) => (s.newList || []).concat(s.cohortList || [], s.reactList || []).forEach((r) => { o[String(r[0])] = { label: s.name + " (sales)", tlId: s.tlId, headId: s.headId }; }));
  LEAD_ROWS.forEach((r) => { o[String(r.id)] = { label: r.amName + " (AM)", tlId: r.tlId, headId: r.headId }; });
  SIM_OWNER_MAP = o;
  return o;
}
// Owner of an account: its own entry, else the one of its main account, else the one of another account under the same main.
let SIM_MAIN_OWNER = null, SIM_MAIN_STORE = null;
function simOwnerOf(store, id) {
  const o = simOwners();
  id = String(id);
  if (o[id]) return o[id];
  const main = store.main[id] || id;
  if (o[main]) return o[main];
  if (SIM_MAIN_STORE !== store) {
    SIM_MAIN_STORE = store; SIM_MAIN_OWNER = {};
    Object.keys(store.main).forEach((x) => { const mm = store.main[x] || x; if (o[x] && !SIM_MAIN_OWNER[mm]) SIM_MAIN_OWNER[mm] = o[x]; });
  }
  return SIM_MAIN_OWNER[main] || null;
}
// May this viewer open this merchant? VP: all. Head: his team and unassigned merchants. Team leader: his team.
function simAllowed(viewer, store, id) {
  if (viewer.kind === "vp") return true;
  const w = simOwnerOf(store, id);
  if (viewer.kind === "head") return !w || w.headId === viewer.id;
  if (viewer.kind === "tl") return !!w && w.tlId === viewer.id;
  return false;
}
function simOwnerLabel(store, id) { const w = simOwnerOf(store, id); return w ? w.label : "Not assigned"; }

// ---- calculation helpers (ported) ----
const SIM_COLOURS = [["R", "Red"], ["Y", "Yellow"], ["G", "Green"], ["N", "No history"]];
function simZoneOf(r) { return r.t === "C" || r.t === "K" ? r.p : r.s; }
function simZoneOrders(base, z) { return base.rows.reduce((t, r) => t + (simZoneOf(r) === z ? r.n : 0), 0); }

function simSum(list) {
  if (!list.length) return null;
  const out = JSON.parse(JSON.stringify(list[0]));
  const add = (a, b) => { for (const k in b) { if (typeof b[k] === "number") a[k] = (a[k] || 0) + b[k]; else if (b[k] && typeof b[k] === "object") { a[k] = a[k] || {}; add(a[k], b[k]); } } };
  for (let i = 1; i < list.length; i++) add(out, list[i]);
  simRefresh(out);
  return out;
}
// asp, gm2 and gm2pct from revenue and cost (cost is null for packs without cost data)
function simRefresh(r) {
  r.asp = r.orders > 0 ? r.revenue / r.orders : null;
  if (r.cost) { r.gm2 = r.revenue - r.cost.total; r.gm2pct = r.revenue ? r.gm2 / r.revenue : null; } else { r.gm2 = null; r.gm2pct = null; }
  PRC_ENG.gm2Before(r);   // 2026-12-06: GM2 before compensation
  return r;
}
function simMerge(store, parts) {
  const A = {}; store.fields.forEach((f) => { A[f] = 0; });
  let rows = [], legs = {}, plans = {};
  parts.forEach((p) => {
    for (const f in p.base.A) A[f] = (A[f] || 0) + p.base.A[f];
    rows = rows.concat(p.base.rows);
    for (const k in p.base.legs) legs[k] = (legs[k] || 0) + p.base.legs[k];
    for (const q in p.base.plans) plans[q] = (plans[q] || 0) + p.base.plans[q];
  });
  return { A, rows, legs, plans };
}
function simPlanOf(store, part) {
  const p = store.plan[part.id];
  if (p && store.pricing.plans[p]) return { plan: p, fallback: false };
  let best = null, n = -1;
  for (const k in part.base.plans) if (store.pricing.plans[k] && part.base.plans[k] > n) { best = k; n = part.base.plans[k]; }
  return { plan: best, fallback: true, wanted: p };
}
// extra orders up to a target, all dropped in one zone
function simAugment(store, base, extra, z) {
  const O = base.A.orders;
  if (!(extra > 0) || !O) return base;
  const g = extra / O, A = {}, zr = base.rows.filter((r) => simZoneOf(r) === z), zO = zr.reduce((t, r) => t + r.n, 0);
  const src = zO > 0 ? zr : base.rows.map((r) => { const c = { ...r }; if (r.t === "C" || r.t === "K") c.p = z; else c.s = z; return c; });
  const srcO = zO > 0 ? zO : O, srcR = src.reduce((t, r) => t + (r.t === "R" ? r.n : 0), 0);
  for (const f in base.A) A[f] = base.A[f] * (1 + g);
  A.orders = O + extra; A.rto_orders = base.A.rto_orders + extra * (srcO ? srcR / srcO : 0);
  const rows = base.rows.concat(src.map((r) => ({ ...r, n: r.n * extra / srcO })));
  const legs = {}; for (const k in base.legs) legs[k] = base.legs[k] + (k[0] === "P" ? base.legs[k] * g : 0);
  const dz = ((store.net || {}).drop || {})[String(z)] || {}; let dt = 0; for (const c in dz) dt += dz[c];
  for (const c in dz) legs["D" + c] = (legs["D" + c] || 0) + extra * dz[c] / (dt || 1);
  const plans = {}; for (const p in base.plans) plans[p] = base.plans[p] * (1 + g);
  const Zs = {}; for (const zt in (base.Z || {})) Zs[zt] = base.Z[zt] * (1 + g);
  return { A, rows, legs, plans, X: (base.X || []).map((v) => v * (1 + g)), Y: base.Y, Z: Zs,
    atoAtt: base.atoAtt == null ? null : base.atoAtt * (1 + g),
    D: base.D ? base.D.map((d) => ({ t: d.t, p: d.p, s: d.s, z: d.z, n: d.n * (1 + g), rq: d.rq * (1 + g), rd: d.rd * (1 + g) })) : null,
    fmT: base.fmT * (1 + g), lmfT: base.lmfT * (1 + g), matT: base.matT * (1 + g), missingCostOrders: (base.missingCostOrders || 0) * (1 + g) };
}
function simKeepVas(res, ref) {
  const f = res.orders / ref.orders;
  ["ato", "flex", "nd", "xcod", "ins", "ful", "codfee", "mat", "matdel", "pickup"].forEach((q) => { res[q] = (ref[q] || 0) * f; });
  res.otherVas = res.ins + res.codfee;
  const z = (ref.zone || 0) * f; res.ship += z - (res.zone || 0); res.zone = z;
  res.packPickup = res.mat + res.matdel + res.pickup;
  res.vas = res.ato + res.flex + res.nd + res.xcod + res.otherVas;
  res.revenue = res.ship + res.vas + res.packPickup + res.bundleRev - res.discounts;
  return simRefresh(res);
}
function simApplyTier(res, d) { res.dTier = d; res.discounts += d; res.revenue -= d; return simRefresh(res); }
const SIM_PROMO_SHIP = [["all", "All orders"], ["S", "Send"], ["R", "Return to origin (RTO)"], ["E", "Exchange"], ["C", "Customer return pickup"]];
const SIM_PROMO_VAS = [["xcod", "Extra COD fee"], ["nd", "Next day COD fee"], ["ato", "Allow to open fee"], ["flex", "Flexship fee"]];
function simPromoPool(store, parts, k, P, tier, planFor) {
  let elig = 0, rev = 0, zO = 0, totO = 0;
  parts.forEach((p) => {
    const plan = planFor(p); if (!plan) return;
    p.base.rows.forEach((r) => {
      totO += r.n; const inZ = !!P.zones[r.s]; if (inZ) zO += r.n;
      if (P.type === "ship" && inZ && !r.b && (P.sub === "all" || r.t === P.sub)) {
        const pr = PRC_ENG.price(store.pricing, plan, r.t, r.p, r.s, r.z);
        if (pr != null) { elig += r.n; rev += pr * r.n; }
      }
    });
  });
  if (P.type === "ship") return { orders: elig * k, rev: rev * k, zoneShare: totO ? zO / totO : 0 };
  const share = totO ? zO / totO : 0, A = simMerge(store, parts).A;
  const cnt = { xcod: A.xcod_n * k, nd: A.exp_n * k, ato: tier.atoChargedOrders || 0, flex: A.flex_coll * k }[P.sub] || 0;
  return { orders: cnt * share, rev: (tier[P.sub] || 0) * share, zoneShare: share };
}
function simPromoDiscount(pool, P) {
  const n = Math.min(P.max, pool.orders), per = pool.orders > 0 ? pool.rev / pool.orders : 0;
  const perDisc = P.dtype === "pct" ? per * Math.min(1, P.val / 100) : Math.min(P.val, per);
  return { n, per, perDisc, total: n * perDisc, capped: P.dtype === "egp" && P.val > per };
}

// All the scenarios for one merchant (or one main account with its sub accounts) in one month.
// o: {types:{plan,rto,promo}, newPlan, colour:{R,Y,G,N} in %, P: promo inputs}
function simExisting(store, ids, month, o, compMode) {
  const C = PRC_ENG.costSettings(store, compMode || "month", month);   // 2026-12-06: the selected month's cost
  const parts = [];
  ids.forEach((id) => { const base = PRC_ENG.baseFor(store, id, month, "id"); if (base) parts.push({ id, base }); });
  if (!parts.length) return null;
  const T = o.types, validNew = !!store.pricing.plans[o.newPlan];
  const doPlan = T.plan && validNew, doRto = T.rto, doPromo = T.promo, notes = [];
  const base = simMerge(store, parts);
  const colour = () => { const c = {}; SIM_COLOURS.forEach(([k]) => { c[k] = (+o.colour[k] || 0) / 100; }); return c; };
  const run = (plan, k, col, list) => simSum((list || parts).map((p) => {
    const po = simPlanOf(store, p), pl = plan || po.plan; if (!pl) return null;
    // 2026-12-30: on a Dynamic plan the RTO discount is the colour calculation (dynRto) when the colour discount is applied or the merchant
    // moves to that plan; a merchant already on the plan with no colour discount keeps its billed RTO discount.
    return PRC_ENG.simulate(p.base, store.pricing, { plan: pl, curPlan: po.plan, k, keepRto: o.keepRto !== false, keepPromo: o.keepPromo !== false, colour: col || null,
      dynRto: PRC_ENG.isDynamic(pl) && (!!col || pl !== po.plan) }, C);
  }).filter(Boolean));
  parts.forEach((p) => { const po = simPlanOf(store, p); if (po.fallback) notes.push((store.name[p.id] || p.id) + ": the current plan " + (po.wanted || "(none)") + " is not in the rate card, so the plan with most orders this month (" + (po.plan || "none") + ") is used."); });
  const act = simSum(parts.map((p) => PRC_ENG.actual(p.base, C)));
  const cur = run(null, 1, null);
  const planX = doPlan ? o.newPlan : null;
  const P = o.P;
  // Monthly order target and incremental orders zone mix: the promo engine's volume (same code). 2026-12-06: the price plan change
  // uses it too, so every new-plan column is at the target volume. Same mix: every order line x target / current orders.
  // One zone: the extra orders are added in that drop-off zone (simAugment), and the add-on services follow the order count (simKeepVas).
  const extra = (doPromo || doPlan) && P.target > base.A.orders ? P.target - base.A.orders : 0;
  let list = parts, k = 1;
  if (extra) {
    if (P.inc === "mix") k = P.target / base.A.orders;
    else {
      const zi = +P.inc, zAll = parts.reduce((t, p) => t + simZoneOrders(p.base, zi), 0);
      list = parts.map((p) => { const sh = zAll > 0 ? simZoneOrders(p.base, zi) / zAll : p.base.A.orders / base.A.orders; return { id: p.id, base: simAugment(store, p.base, extra * sh, zi) }; });
    }
  }
  const runV = (plan, col) => { const at = run(plan, k, col, list); if (P.inc !== "mix" && extra > 0 && at) { const ref = run(plan, 1, col); if (ref && ref.orders > 0) simKeepVas(at, ref); } return at; };
  const s1 = doPlan ? (extra ? runV(planX, null) : run(planX, 1, null)) : cur;
  const s2 = doRto ? (doPlan && extra ? runV(planX, colour()) : run(planX, 1, colour())) : s1;
  let s3 = s2, pool = null, pd = null;
  if (doPromo) {
    s3 = run(planX, k, doRto ? colour() : null, list);
    if (P.inc !== "mix" && extra > 0 && s3 && s2 && s2.orders > 0) simKeepVas(s3, doPlan ? (run(planX, 1, doRto ? colour() : null) || s2) : s2);
    if (P.max > 0 && s3) { pool = simPromoPool(store, list, k, P, s3, (p) => planX || simPlanOf(store, p).plan); pd = simPromoDiscount(pool, P); simApplyTier(s3, pd.total); }
  }
  const anyDisc = doRto || doPromo;
  if ((doPlan && PRC_ENG.isDynamic(planX)) || (doRto && parts.some((p) => PRC_ENG.isDynamic(planX || simPlanOf(store, p).plan))))
    notes.push("On a Dynamic plan the RTO discount is the customer colour % \u00d7 the return shipping fees of returns to that colour (0 until a % is entered). The merchant's own RTO discount does not carry over.");
  const cols = [{ name: "Actual", r: act }];
  if (cur) cols.push({ name: "Current plan (simulated)", r: cur });
  let finName = null;
  if (doPlan && anyDisc) { cols.push({ name: "New plan: " + o.newPlan + ", before discounts", r: s1 }); cols.push({ name: "New plan: " + o.newPlan + ", after discounts", r: s3 }); finName = "New plan after discounts"; }
  else if (doPlan) { cols.push({ name: "New plan: " + o.newPlan, r: s3 }); finName = "New plan"; }
  else if (anyDisc && cur) { cols.push({ name: "Current plan, after discounts", r: s3 }); finName = "Current plan after discounts"; }
  if (doPlan && s1 && s1.missingPriceOrders > 0) notes.push(fmt(s1.missingPriceOrders, 0) + " orders have an order type with no price in the rate card and are left out of shipping revenue.");
  // accounts with their own first mile, last mile fixed and packaging materials cost: the September 2026 cost file, or from October 2026
  // the month's data_dev.gm_merchant_monthly (2026-12-06); the others use the defaults
  const inFile = (p) => !!PRC_ENG.costOf(store, p.id, month);
  const nFile = parts.filter(inFile).length, fileShare = nFile === parts.length ? "all" : nFile ? "some" : "none";
  const missCost = parts.reduce((t, p) => t + (inFile(p) ? 0 : p.base.A.orders), 0);
  return { C, parts, base, act, cur, s1, s2, fin: s3, cols, finName, notes, pool, pd, validNew, doPlan, doRto, doPromo, fileShare, missCost, k, extra, costMonth: C.costMonth };
}

// ---- small UI pieces ----
const SIM_IN = { ...UI.input, fontSize: 13, width: "100%", boxSizing: "border-box" };
function SimCard({ title, note, children }) {
  return (
    <div style={{ ...UI.card, padding: "16px 18px" }}>
      {title && <h3 style={{ fontSize: 14, fontWeight: 600, color: COLORS.text, margin: `0 0 ${note ? 2 : 10}px` }}>{title}</h3>}
      {note && <div style={{ fontSize: 11.5, color: COLORS.textFaint, marginBottom: 8 }}>{note}</div>}
      {children}
    </div>
  );
}
function SimField({ label, children, hint }) {
  return (
    <label style={{ display: "block", marginBottom: 10 }}>
      <span style={{ ...UI.label, display: "block", marginBottom: 5 }}>{label}</span>
      {children}
      {hint && <span style={{ display: "block", fontSize: 11.5, color: COLORS.textFaint, marginTop: 3 }}>{hint}</span>}
    </label>
  );
}
function SimSeg({ value, options, onChange, label }) {
  return (
    <div role="group" aria-label={label} style={{ display: "inline-flex", flexWrap: "wrap", gap: 4, padding: 3, background: COLORS.control, border: `1px solid ${COLORS.panelBorder}`, borderRadius: THEME.radius.pill, maxWidth: "100%" }}>
      {options.map(([v, l]) => (
        <button key={v} onClick={() => onChange(v)} aria-pressed={value === v}
          style={{ ...UI.pill(value === v), border: "1px solid transparent", background: value === v ? COLORS.navy : "transparent", padding: "6px 14px" }}>{l}</button>
      ))}
    </div>
  );
}
const simSign = (d, digits) => (d >= 0 ? "+" : "−") + fmt(Math.abs(d), digits || 0);

// Summary table: one column per scenario. Margin rows only for viewers who may see margin.
function SimSummary({ cols, canMargin, bench }) {
  const th = { textAlign: "right", padding: "6px 12px", fontWeight: 600, fontSize: 11.5, color: COLORS.textMuted };
  const td = { padding: "8px 12px", textAlign: "right", fontSize: 13 };
  // [label, value, change between two scenarios]; change vs current = last column minus "Current plan (simulated)" (existing merchants)
  const sd = (d, dp, unit) => (d == null || Number.isNaN(d) ? "—" : (d > 0 ? "+" : d < 0 ? "−" : "") + fmt(Math.abs(d), dp) + (unit || ""));
  const rows = [["Orders", (r) => fmt(r.orders, 0), (a, b) => sd(b.orders - a.orders, 0)], ["Total revenue (EGP per month)", (r) => fmt(r.revenue, 0), (a, b) => sd(b.revenue - a.revenue, 0)],
    ["Total ASP (EGP per order)", (r) => (r.asp == null ? "—" : fmt(r.asp, 2)), (a, b) => (a.asp == null || b.asp == null ? "—" : sd(b.asp - a.asp, 2))]];
  if (canMargin && cols.every((c) => c.r.cost)) rows.push(["Total cost (EGP per month)", (r) => fmt(r.cost.total, 0), (a, b) => sd(b.cost.total - a.cost.total, 0)],
    ["GM2 before compensation (EGP per month)", (r) => fmt(r.gm2b, 0), (a, b) => sd(b.gm2b - a.gm2b, 0)],
    ["GM2 before compensation %", (r) => (r.gm2bpct == null ? "—" : pct(r.gm2bpct, 1)), (a, b) => (a.gm2bpct == null || b.gm2bpct == null ? "—" : sd((b.gm2bpct - a.gm2bpct) * 100, 1, " pts"))],
    ["Total GM2 (EGP per month)", (r) => fmt(r.gm2, 0), (a, b) => sd(b.gm2 - a.gm2, 0)],
    ["GM2 per order (EGP)", (r) => (r.orders ? fmt(r.gm2 / r.orders, 2) : "—"), (a, b) => (a.orders && b.orders ? sd(b.gm2 / b.orders - a.gm2 / a.orders, 2) : "—")],
    ["GM2 %", (r) => (r.gm2pct == null ? "—" : pct(r.gm2pct, 1)), (a, b) => (a.gm2pct == null || b.gm2pct == null ? "—" : sd((b.gm2pct - a.gm2pct) * 100, 1, " pts"))]);
  const ref = cols.findIndex((c) => c.name === "Current plan (simulated)"), showChg = ref >= 0 && cols.length > ref + 1;
  return (
    <SimCard title="Summary">
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead><tr><th style={{ ...th, textAlign: "left" }} />{cols.map((c) => <th key={c.name} style={th}>{c.name}</th>)}{showChg && <th style={th}>Change vs current</th>}</tr></thead>
          <tbody>
            {rows.map(([l, f, chg]) => (
              <tr key={l} style={{ borderTop: `1px solid ${COLORS.panelBorder}` }}>
                <td style={{ padding: "7px 12px", fontSize: 13 }}>{l}</td>
                {cols.map((c) => <td key={c.name} style={td}>{f(c.r)}</td>)}
                {showChg && <td style={{ ...td, color: COLORS.textMuted }}>{chg(cols[ref].r, cols[cols.length - 1].r)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {bench}
    </SimCard>
  );
}
// Headline and one line per step, revenue and ASP (and GM2 for margin viewers).
function SimSteps({ steps, canMargin, cur, fin }) {
  const line = (label, a, b) => {
    const dr = b.revenue - a.revenue, da = (b.asp || 0) - (a.asp || 0), dO = b.orders - a.orders;
    let t = label + ": orders " + simSign(dO) + (a.orders ? " (" + simSign(dO / a.orders * 100, 1) + "%)" : "") + ", revenue " + simSign(dr) + " EGP" + (a.revenue ? " (" + simSign(dr / Math.abs(a.revenue) * 100, 1) + "%)" : "") + ", ASP " + simSign(da, 2) + " EGP per order";
    if (canMargin && a.cost && b.cost) t += ", GM2 " + simSign(b.gm2 - a.gm2) + " EGP, GM2 % " + (a.gm2pct != null && b.gm2pct != null ? simSign((b.gm2pct - a.gm2pct) * 100, 1) + " pts" : "—");
    return t;
  };
  return (
    <SimCard title="What changes">
      <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 6 }}>{line("Overall", cur, fin)}</div>
      <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, lineHeight: 1.7, color: COLORS.textMuted }}>
        {steps.map(([l, a, b]) => <li key={l}>{line(l, a, b)}</li>)}
      </ul>
    </SimCard>
  );
}
// Rate card of one or more plans, from the main pickup zone, per drop-off sector.
function SimRateCard({ store, plans, pz }) {
  const th = { padding: "6px 8px", fontSize: 11, color: COLORS.textFaint, fontWeight: 600, textAlign: "right", whiteSpace: "nowrap" };
  const td = { padding: "6px 8px", textAlign: "right", fontFamily: MP_MONO, fontSize: 12.5, whiteSpace: "nowrap" };
  const P = store.pricing, f = (pl, t, z) => fmt(PRC_ENG.price(P, pl, t, pz, z, "N"), 0) + " / " + fmt(PRC_ENG.price(P, pl, t, pz, z, "B"), 0);
  const list = plans.filter((x) => x.plan && P.plans[x.plan]);
  const money = (v) => (v > 0 ? fmt(v * 100, 1).replace(/\.0$/, "") + "%" : "Not charged");
  return (
    <SimCard title="Price plan" note={"Before VAT, EGP, from " + PRC_ENG.ZONE_NAME[pz] + ". Normal / light bulky."}>
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead><tr><th style={{ ...th, textAlign: "left" }}>Plan</th><th style={{ ...th, textAlign: "left" }} />{[1, 2, 3, 4, 5, 6, 7].map((z) => <th key={z} style={th}>{PRC_ENG.ZONE_NAME[z]}</th>)}</tr></thead>
          <tbody>
            {list.map((x) => [["S", "Send"], ["R", "Return (RTO)"]].map(([t, tl], i) => (
              <tr key={x.plan + x.label + t} style={{ borderTop: i === 0 ? `2px solid ${COLORS.panelBorder2}` : `1px solid ${COLORS.panelBorder}` }}>
                <td style={{ padding: "6px 8px", fontSize: 12.5, fontWeight: 600 }}>{i === 0 ? <span>{x.label}<div style={{ color: COLORS.textMuted }}>{x.plan}</div></span> : ""}</td>
                <td style={{ padding: "6px 8px", fontSize: 12.5, color: COLORS.textMuted }}>{tl}</td>
                {[1, 2, 3, 4, 5, 6, 7].map((z) => <td key={z} style={td}>{f(x.plan, t, z)}</td>)}
              </tr>
            )))}
          </tbody>
        </table>
      </div>
      {list.map((x) => { const c = P.card[x.plan]; return c && (
        <div key={x.plan + "f"} style={{ fontSize: 12, color: COLORS.textMuted, marginTop: 6 }}>
          <b>{x.label}</b>: allow to open {c.ato_on ? fmt(c.ato, 0) : "not charged"} · flexship {fmt(c.flex, 0)} · next day COD {c.nd > 0 ? money(c.nd) : "not charged"} · extra COD {c.xcod_on && c.xcod > 0 ? money(c.xcod) + " above " + fmt(c.xcod_lim, 0) : "not charged"}
        </div>
      ); })}
    </SimCard>
  );
}
// Profit and loss, line by line (the same lines as the Merchant Pricing Simulator): Volume, Revenue (shipping by order type, drop-off zone
// fees, bundles and each discount, each VAS line), Cost (10 lines, each with its source) and Profit (GM2, GM2 %).
// kind: "plan" (existing merchants) or "new" (new merchant: no zone fees, bundles, discounts, extra COD, COD fee, packaging delivery or pickup fees).
// margin = false (team leaders): Volume and Revenue only, no cost or profit lines. View: per order or monthly total.
// profit = false (2026-12-30, the default in the simulator): the cost lines without the GM2 lines.
// Change vs current: last column minus "Current plan (simulated)", when there are 3 or more columns.
function simPnlRows(kind, margin, profit) {
  const R = [], T = PRC_ENG.TYPE_NAME;
  R.push({ sec: "Volume" });
  R.push({ l: "Orders", f: (r) => r.orders, cnt: true, toggle: "vol" });
  R.push({ l: "Delivered orders", f: (r) => r.orders - r.rto, cnt: true, grp: "vol" });
  R.push({ l: "Returned orders (RTO)", f: (r) => r.rto, cnt: true, grp: "vol" });
  R.push({ l: "Delivery rate (delivered ÷ orders)", f: (r) => (r.orders ? (r.orders - r.rto) / r.orders : null), isPct: true });
  R.push({ sec: "Revenue" });
  R.push({ l: "Total revenue", f: (r) => r.revenue, tot: true });
  R.push({ l: "Shipping fee, before discounts", f: (r) => r.ship, key: true, toggle: "ship" });
  "SRECKPGF".split("").forEach((t) => R.push({ l: T[t], f: (r) => (r.shipT && r.shipT[t]) || 0, grp: "ship", sub: true, hideZero: true }));
  if (kind !== "new") R.push({ l: "Drop-off zone fees", f: (r) => r.zone || 0, grp: "ship", sub: true, why: "zone-fee orders × plan fee" });
  if (kind !== "new") {
    R.push({ l: "Bundles & discounts", f: (r) => r.bundleRev - r.dBundle - r.dRto - r.dPromo - r.dColour - r.dTier - r.dZcod, key: true, toggle: "disc" });
    R.push({ l: "Bundle sales", f: (r) => r.bundleRev, grp: "disc", sub: true, why: "kept as actual" });
    R.push({ l: "Bundle discount", f: (r) => -r.dBundle, grp: "disc", sub: true });
    R.push({ l: "RTO discount", f: (r) => -r.dRto, grp: "disc", sub: true });
    R.push({ l: "Promo discount", f: (r) => -r.dPromo, grp: "disc", sub: true });
    R.push({ l: "Promo engine discount", f: (r) => -r.dTier, grp: "disc", sub: true });
    R.push({ l: "Zero cash on delivery discount", f: (r) => -r.dZcod, grp: "disc", sub: true, why: "kept as actual" });
  }
  const kept = kind === "new" ? "" : "kept as actual";
  R.push({ l: "VAS", f: (r) => (r.vas || 0) + (r.packPickup || 0), key: true, toggle: "vas" });
  R.push({ l: "Allow to open", f: (r) => r.ato || 0, grp: "vas", sub: true });
  R.push({ l: "Flexship", f: (r) => r.flex || 0, grp: "vas", sub: true });
  R.push({ l: "Next day COD", f: (r) => r.nd || 0, grp: "vas", sub: true });
  if (kind !== "new") R.push({ l: "Extra COD", f: (r) => r.xcod || 0, grp: "vas", sub: true });
  R.push({ l: "Insurance", f: (r) => r.ins || 0, grp: "vas", sub: true, why: kept });
  if (kind !== "new") R.push({ l: "COD fee", f: (r) => r.codfee || 0, grp: "vas", sub: true });
  R.push({ l: "Packaging materials", f: (r) => r.mat || 0, grp: "vas", sub: true, why: kept });
  if (kind !== "new") {
    R.push({ l: "Packaging delivery", f: (r) => r.matdel || 0, grp: "vas", sub: true, why: kept });
    R.push({ l: "Pickup fees", f: (r) => r.pickup || 0, grp: "vas", sub: true, why: kept });
  }
  if (!margin) return R;
  if (!profit) {
    // 2026-12-30: cost lines without the profit lines (GM2 stays a verdict). Total cost includes compensation.
    R.push({ sec: "Cost" });
    R.push({ l: "Total cost", f: (r) => r.cost.total, tot: true, toggle: "cost" });
    [["fm", "First mile"], ["mm", "Middle mile"], ["lmFixed", "Last mile, fixed"], ["lmVar", "Last mile, variable"], ["hub", "Hub"], ["comm", "Communication"],
      ["reverse", "Reverse (returns)"], ["cod", "Cash collection"], ["materials", "Packaging materials"], ["comp", "Compensation"]].forEach(([k, l]) => R.push({ l, f: (r) => r.cost[k], grp: "cost", src: k }));
    return R;
  }
  // 2026-12-06: GM2 before compensation sits above the compensation cost, so compensation is deducted after it
  R.push({ sec: "Cost" });
  R.push({ l: "Cost before compensation", f: (r) => r.cost.total - r.cost.comp, tot: true, toggle: "cost" });
  [["fm", "First mile"], ["mm", "Middle mile"], ["lmFixed", "Last mile, fixed"], ["lmVar", "Last mile, variable"], ["hub", "Hub"], ["comm", "Communication"],
    ["reverse", "Reverse (returns)"], ["cod", "Cash collection"], ["materials", "Packaging materials"]].forEach(([k, l]) => R.push({ l, f: (r) => r.cost[k], grp: "cost", src: k }));
  R.push({ sec: "Profit" });
  R.push({ l: "GM2 before compensation", f: (r) => r.gm2b, tot: true, sign: true });
  R.push({ l: "GM2 before compensation %", f: (r) => r.gm2bpct, isPct: true, sign: true });
  R.push({ l: "Compensation", f: (r) => -r.cost.comp, src: "comp", why: "deducted after GM2 before compensation" });
  R.push({ l: "GM2", f: (r) => r.gm2, tot: true, sign: true });
  R.push({ l: "GM2 %", f: (r) => r.gm2pct, isPct: true, sign: true, key: true });
  return R;
}
// Where a cost line comes from. fileShare: the share of the accounts that are in the September 2026 cost file ("all", "some", "none").
// costMonth (2026-12-06): the month whose data_dev.gm_merchant_monthly cost is used (from October 2026), else null.
function simCostSource(key, kind, fileShare, costMonth) {
  if (key === "comp") return kind === "new" ? "Cost assumptions" : "Metabase";
  if (costMonth && kind !== "new") return key === "mm" ? "Cost assumptions" : "P&L table " + costMonth;
  if (["fm", "lmFixed", "materials"].indexOf(key) < 0 || kind === "new" || fileShare === "none") return "Cost assumptions";
  return fileShare === "some" ? "File + Cost assumptions" : "File";
}
function SimPnl({ cols, kind = "plan", margin = true, profit = false, fileShare = "all", costMonth = null }) {
  const [view, setView] = useState("tot");
  const [open, setOpen] = useState({});
  const withCost = margin && cols.every((c) => c.r.cost);
  const specs = simPnlRows(kind, withCost, profit);
  const showDelta = kind === "plan" && cols.length >= 3;
  const groups = [...new Set(specs.filter((x) => x.toggle).map((x) => x.toggle))];
  const allOpen = groups.every((g) => open[g]);
  const th = { textAlign: "right", padding: "6px 12px", fontWeight: 600, fontSize: 11.5, color: COLORS.textMuted, whiteSpace: "nowrap" };
  const val = (x, r) => { let v = x.f(r); if (!x.cnt && !x.isPct && view === "po") v = r.orders ? v / r.orders : null; return v == null ? v : Math.abs(v) < 0.005 ? 0 : v; };   // no "-0" for a discount of zero
  const show = (x, v) => (v == null || Number.isNaN(v) ? "—" : x.isPct ? pct(v, 1) : x.cnt ? fmt(v, 0) : fmt(v, view === "po" ? 2 : 0));
  const showD = (x, d) => (d == null || Number.isNaN(d) ? "—" : (d > 0 ? "+" : d < 0 ? "−" : "") + (x.isPct ? fmt(Math.abs(d) * 100, 1) + " pts" : x.cnt ? fmt(Math.abs(d), 0) : fmt(Math.abs(d), view === "po" ? 2 : 0)));
  const body = [];
  specs.forEach((x, i) => {
    if (x.sec) { body.push(<tr key={"s" + i}><td colSpan={cols.length + 1 + (showDelta ? 1 : 0)} style={{ padding: "10px 12px 4px", fontSize: 11, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: COLORS.textFaint }}>{x.sec}</td></tr>); return; }
    if (x.grp && !open[x.grp]) return;
    if (x.hideZero && cols.every((c) => !(Math.abs(x.f(c.r)) > 0.004))) return;
    const vals = cols.map((c) => val(x, c.r));
    const bold = x.tot || x.key;
    const d = showDelta && vals[1] != null && vals[vals.length - 1] != null ? vals[vals.length - 1] - vals[1] : null;
    const tone = (v) => (x.sign && v != null ? (v < 0 ? COLORS.coral : COLORS.teal) : undefined);
    const lbl = (
      <span>
        {x.toggle && <span aria-hidden="true" style={{ display: "inline-block", width: 14 }}>{open[x.toggle] ? "▾" : "▸"}</span>}{x.l}
        {x.why && <span style={{ marginLeft: 6, fontSize: 11, color: COLORS.textFaint }}>{x.why}</span>}
        {x.src && <span style={{ marginLeft: 6, fontSize: 10.5, padding: "1px 6px", borderRadius: 999, background: COLORS.slateDim, color: COLORS.textMuted }}>{simCostSource(x.src, kind, fileShare, costMonth)}</span>}
      </span>);
    body.push(
      <tr key={x.l + i} data-pl-row={x.l} data-pl-grp={x.grp || ""} style={{ borderTop: x.tot ? `2px solid ${COLORS.panelBorder2}` : `1px solid ${COLORS.panelBorder}`, cursor: x.toggle ? "pointer" : "default" }}
        onClick={x.toggle ? () => setOpen((o) => ({ ...o, [x.toggle]: !o[x.toggle] })) : undefined} aria-expanded={x.toggle ? !!open[x.toggle] : undefined}>
        <td style={{ padding: "6px 12px", paddingLeft: x.sub ? 40 : x.grp ? 28 : 12, fontSize: 13, fontWeight: bold ? 700 : 400, color: x.sub ? COLORS.textMuted : COLORS.text }}>{lbl}</td>
        {vals.map((v, k) => <td key={k} style={{ padding: "6px 12px", textAlign: "right", fontFamily: MP_MONO, fontSize: 13, fontWeight: bold ? 700 : 400, color: tone(v), whiteSpace: "nowrap" }}>{show(x, v)}</td>)}
        {showDelta && <td style={{ padding: "6px 12px", textAlign: "right", fontFamily: MP_MONO, fontSize: 13, color: COLORS.textMuted, whiteSpace: "nowrap" }}>{showD(x, d)}</td>}
      </tr>);
  });
  return (
    <SimCard title={withCost ? (profit ? "Profit and loss" : "Revenue and cost") : "Revenue breakdown"} note={"EGP " + (view === "po" ? "per order" : "per month") + ", before VAT. Fulfillment is out of scope." + (kind === "plan" ? " Current plan (simulated) uses today's rates of the merchant's latest price plan, so it can differ from actual if several plans were used or rates changed in the month." : "")}>
      <div data-testid="sim-pnl" style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}>
        <SimSeg label="P&L view" value={view} onChange={setView} options={[["po", "Per order"], ["tot", "Monthly total"]]} />
        <button onClick={() => setOpen(allOpen ? {} : Object.fromEntries(groups.map((g) => [g, true])))} style={{ ...UI.btnSmall, padding: "4px 10px", fontSize: 11.5 }}>{allOpen ? "Hide the line details" : "Show every line"}</button>
      </div>
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead><tr><th style={{ ...th, textAlign: "left" }}>{view === "po" ? "EGP per order" : "EGP per month"}</th>{cols.map((c) => <th key={c.name} style={th}>{c.name}</th>)}{showDelta && <th style={th}>Change vs current</th>}</tr></thead>
          <tbody>{body}</tbody>
        </table>
      </div>
    </SimCard>
  );
}
function SimBench({ res, C }) {
  if (!res || res.gm2pct == null) return null;
  return <div style={{ marginTop: 10 }}><PrcGm2Badge res={res} C={C} /></div>;
}

// ---- merchant search, limited to what the viewer may open ----
function SimSearch({ store, viewer, value, onPick }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const hits = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (s.length < 2) return [];
    const out = [], mainNames = (store.idx && store.idx.mains) || {};
    for (const id of Object.keys(store.m)) {
      const main = store.main[id] || id;
      if (!(id.toLowerCase().includes(s) || (store.name[id] || "").toLowerCase().includes(s) || main.toLowerCase().includes(s) || String(mainNames[main] || "").toLowerCase().includes(s))) continue;
      if (!simAllowed(viewer, store, id)) continue;
      out.push(id);
      if (out.length >= 25) break;
    }
    return out;
  }, [q, store, viewer]);
  return (
    <div style={{ position: "relative" }}>
      <input data-testid="sim-search" style={SIM_IN} value={open || !value ? q : (store.name[value] || value)} placeholder="Search by merchant name or ID"
        onFocus={() => { setOpen(true); setQ(""); }} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onBlur={() => setTimeout(() => setOpen(false), 150)} />
      {open && q.trim().length >= 2 && (
        <div style={{ position: "absolute", zIndex: 5, left: 0, right: 0, top: "100%", marginTop: 2, background: COLORS.panel, border: `1px solid ${COLORS.panelBorder2}`, borderRadius: 8, maxHeight: 280, overflowY: "auto", boxShadow: "0 6px 18px rgba(0,0,0,0.12)" }}>
          {hits.length === 0 && <div style={{ padding: "9px 12px", fontSize: 12.5, color: COLORS.textMuted }}>No merchant found that you can open.</div>}
          {hits.map((id) => (
            <button key={id} onMouseDown={(e) => e.preventDefault()} onClick={() => { onPick(id); setOpen(false); setQ(""); }}
              style={{ display: "block", width: "100%", textAlign: "left", padding: "8px 12px", fontSize: 13, background: "transparent", border: "none", borderBottom: `1px solid ${COLORS.panelBorder}`, cursor: "pointer", color: COLORS.text }}>
              <b>{store.name[id] || id}</b> <span style={{ color: COLORS.textFaint, fontFamily: MP_MONO }}>{id}</span>
              <div style={{ fontSize: 11.5, color: COLORS.textMuted }}>{simOwnerLabel(store, id)}{(store.main[id] || id) !== id ? " · main account " + (((store.idx.mains || {})[store.main[id]]) || store.main[id]) + " (" + store.main[id] + ")" : ""}</div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// Monthly order target and incremental orders zone mix (with the current / incremental orders readout). One implementation, shown on the
// promo engine card and, when the promo engine is not selected, on the price plan change card (2026-12-06). simExisting reads P.target and P.inc.
function SimVolumeInputs({ sim, P, setPf }) {
  return (
    <>
      <SimField label="Monthly order target" hint={sim ? "Current orders " + fmt(sim.base.A.orders, 0) + " · incremental orders " + fmt(Math.max(0, P.target - sim.base.A.orders), 0) + (P.target > sim.base.A.orders ? " coming from " + (P.inc === "mix" ? "the same mix" : PRC_ENG.ZONE_NAME[+P.inc] + (sim.base.rows.some((x) => (x.t === "C" || x.t === "K" ? x.p : x.s) === +P.inc) ? " (priced like this merchant's " + PRC_ENG.ZONE_NAME[+P.inc] + " orders)" : " (no orders there this month, so the whole mix is moved to it)")) : "") + (P.target && P.target < sim.base.A.orders ? ". The target is below current orders, so volume stays at current." : "") : ""}><input data-testid="sim-target" style={SIM_IN} type="number" min="0" step="100" value={P.target} onChange={(e) => setPf("target", +e.target.value || 0)} /></SimField>
      <SimField label="Incremental orders zone mix"><select data-testid="sim-inc" style={SIM_IN} value={P.inc} onChange={(e) => setPf("inc", e.target.value)}><option value="mix">Same mix as today</option>{[1, 2, 3, 4, 5, 6, 7].map((z) => <option key={z} value={z}>All to {PRC_ENG.ZONE_NAME[z]}</option>)}</select></SimField>
    </>
  );
}

// ---------------------------------------------------------------- existing merchants
// 2026-12-13: no GM2 line is shown to anyone. Viewers who may see margin (heads, VP, leadership) get only the verdict: the simulated
// GM2 after compensation against the GM2 range. month / onMonth: shared with the Cost assumptions tab.
// 2026-12-30: showCost (prcCanSeeCost) adds the cost lines to the breakdown, per order and monthly total. The summary and the
// "What changes" lines stay without cost and GM2.
const SIM_SHOW_MARGIN = false;   // 2026-12-13: GM2 numbers (summary, steps, profit lines) are hidden for everyone, the VP included
function SimExistingTab({ store, viewer, canMargin, showCost, initialId, costVer, month: monthIn, onMonth }) {
  const [id, setId] = useState(initialId && prcHas(store, initialId) && simAllowed(viewer, store, initialId) ? String(initialId) : "");
  const [month0, setMonth0] = useState(store.months[0]);
  const month = monthIn || month0, setMonth = (m) => { setMonth0(m); if (onMonth) onMonth(m); };
  const [scope, setScope] = useState("id");
  const [types, setTypes] = useState({ plan: true, rto: false, promo: false });
  const [typesOpen, setTypesOpen] = useState(false);
  const [newPlan, setNewPlan] = useState("");
  const [colour, setColour] = useState({ R: 0, Y: 0, G: 0, N: 0 });
  const [P, setP] = useState({ type: "ship", sub: "all", zones: { 1: true, 2: true, 3: true, 4: true, 5: true, 6: true, 7: true }, dtype: "pct", val: 100, target: 0, max: 0, inc: "mix" });
  const setPf = (k, v) => setP((p) => ({ ...p, [k]: v }));
  const [keep, setKeep] = useState({ rto: true, promo: true });   // Settings: keep the merchant's own RTO and promo discounts
  const [compMode, setCompMode] = useState("month");             // Settings: compensation per order, selected month or 3-month average
  const ids = useMemo(() => {
    if (!id) return [];
    if (scope !== "main") return [id];
    const mainId = store.main[id] || id;
    const all = Object.keys(store.main).filter((x) => (store.main[x] || x) === mainId);
    if (all.indexOf(id) < 0) all.push(id);
    return all;
  }, [id, scope, store]);
  // 2026-12-30: the RTO colour discount is offered only when the plan being simulated is Dynamic (name ending in "Dynamic"): the new plan
  // when "Price plan change" is on and a plan is picked, otherwise the merchant's current plan. Leaving a Dynamic plan turns it off.
  const curPlan = id ? store.plan[id] : null;
  const simPlanName = types.plan && store.pricing.plans[newPlan] ? newPlan : curPlan;
  const dynamic = PRC_ENG.isDynamic(simPlanName), rtoOn = types.rto && dynamic;
  useEffect(() => { if (!dynamic && types.rto) setTypes((t) => ({ ...t, rto: false })); }, [dynamic]);
  const sim = useMemo(() => (id ? simExisting(store, ids, month, { types: { ...types, rto: rtoOn }, newPlan, colour, P, keepRto: keep.rto, keepPromo: keep.promo }, compMode) : null), [store, ids, month, types, rtoOn, newPlan, colour, P, id, keep, compMode, costVer]);
  const typeLabel = [types.plan && "Price plan change", rtoOn && "RTO colour discount", types.promo && "Promo engine discount"].filter(Boolean).join(", ") || "None selected";
  const verdict = canMargin && store.margin !== false, margin = SIM_SHOW_MARGIN && verdict;

  // 2026-12-30: orders by customer colour = the month's order counts by colour (o_r, o_y, o_g, o_n), which add up to the orders.
  // Before, this added up the order mix rows by colour, but only returned orders carry a colour there, so it showed returns.
  const colourOrders = useMemo(() => { const o = { R: 0, Y: 0, G: 0, N: 0 }, A = sim && sim.base.A; if (A) SIM_COLOURS.forEach(([k]) => { o[k] = A["o_" + k.toLowerCase()] || 0; }); return o; }, [sim]);
  const totalO = sim ? sim.base.A.orders : 0;
  const colourSum = SIM_COLOURS.reduce((t, [k]) => t + colourOrders[k], 0), colourGap = sim ? totalO - colourSum : 0;

  let right = null;
  if (!id) right = <SimCard><b>Pick a merchant to start</b><div style={{ fontSize: 12.5, color: COLORS.textMuted, marginTop: 4 }}>Search by name or business ID above, then choose a simulation type.</div></SimCard>;
  else if (!sim) right = <SimCard><b>No orders in {month}</b><div style={{ fontSize: 12.5, color: COLORS.textMuted, marginTop: 4 }}>Pick another month.</div></SimCard>;
  else {
    const { cur, s1, s2, fin, cols, finName, notes, pd, pool } = sim;
    const steps = [];
    if (sim.doPlan) steps.push(["Plan change", cur, s1]);
    if (sim.doRto) steps.push(["RTO discount", s1, s2]);
    if (sim.doPromo && fin !== s2) steps.push(["Promo engine", s2, fin]);
    const pz = (() => { const c = {}; sim.base.rows.forEach((r) => { c[r.p] = (c[r.p] || 0) + r.n; }); let b = 1, n = -1; for (const z in c) if (c[z] > n) { n = c[z]; b = +z || 1; } return b; })();
    const used = Object.keys(sim.base.plans).filter((k) => store.pricing.plans[k]).sort((a, b) => sim.base.plans[b] - sim.base.plans[a]);
    const curMain = simPlanOf(store, sim.parts[0]).plan;
    const other = used.find((k) => k !== curMain);
    const planCols = (other ? [{ label: "Also used this month", plan: other }] : []).concat([{ label: "Current", plan: curMain }], sim.doPlan ? [{ label: "New", plan: newPlan }] : []);
    const what = P.type === "ship" ? (SIM_PROMO_SHIP.find((x) => x[0] === P.sub) || [])[1] + " shipping fee" : (SIM_PROMO_VAS.find((x) => x[0] === P.sub) || [])[1];
    right = (
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <SimCard title="Merchant data">
          <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 18px", fontSize: 13 }}>
            <span><b>{store.name[id] || id}</b></span><span>ID <b style={{ fontFamily: MP_MONO }}>{id}</b></span>
            <span><b style={{ fontFamily: MP_MONO }}>{fmt(sim.base.A.orders, 0)}</b> orders in {month}</span>
            <span>Delivered <b style={{ fontFamily: MP_MONO }}>{pct(sim.base.A.orders ? 1 - sim.base.A.rto_orders / sim.base.A.orders : 0, 1)}</b></span>
            <span>Segment <b>{(store.seg || {})[scope === "main" ? (store.main[id] || id) : id] || (store.seg || {})[id] || "Not set"}</b></span>
            <span>Industry <b>{simIndOf(store, scope === "main" ? (store.main[id] || id) : id)}</b></span>
            <span>Current plan <b>{curPlan || "—"}</b></span><span>Owner <b>{simOwnerLabel(store, id)}</b></span>
            <span>Price plans used this month: <b>{Object.keys(sim.base.plans).sort((a, b) => sim.base.plans[b] - sim.base.plans[a]).map((k) => k + " (" + fmt(sim.base.plans[k], 0) + " · " + pct(totalO ? sim.base.plans[k] / totalO : 0, 0) + ")").join(", ") || "—"}</b></span>
          </div>
          {scope === "main" && (
            <div style={{ overflowX: "auto", marginTop: 10 }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
                <thead><tr style={{ color: COLORS.textFaint, fontSize: 11 }}><th style={{ textAlign: "left", padding: "4px 8px" }}>Account</th><th style={{ textAlign: "left", padding: "4px 8px" }}>Segment</th><th style={{ textAlign: "right", padding: "4px 8px" }}>Orders</th><th style={{ textAlign: "right", padding: "4px 8px" }}>Share</th><th style={{ textAlign: "left", padding: "4px 8px" }}>Current price plan</th></tr></thead>
                <tbody>{sim.parts.map((p) => (
                  <tr key={p.id} style={{ borderTop: `1px solid ${COLORS.panelBorder}` }}><td style={{ padding: "5px 8px" }}>{store.name[p.id] || p.id} <span style={{ color: COLORS.textFaint, fontFamily: MP_MONO }}>{p.id}</span></td><td style={{ padding: "5px 8px" }}>{(store.seg || {})[p.id] || "Not set"}</td>
                    <td style={{ padding: "5px 8px", textAlign: "right", fontFamily: MP_MONO }}>{fmt(p.base.A.orders, 0)}</td><td style={{ padding: "5px 8px", textAlign: "right", fontFamily: MP_MONO }}>{pct(totalO ? p.base.A.orders / totalO : 0, 1)}</td>
                    <td style={{ padding: "5px 8px" }}>{store.plan[p.id] || "—"}</td></tr>
                ))}</tbody>
              </table>
            </div>
          )}
          {notes.map((n) => <div key={n} style={{ fontSize: 12, color: COLORS.amber, marginTop: 6 }}>{n}</div>)}
          {verdict && sim.missCost > 0 && <div style={{ fontSize: 12, color: COLORS.amber, marginTop: 6 }}>{fmt(sim.missCost, 0)} orders belong to accounts that are not in the {sim.costMonth ? "P&L table (data_dev.gm_merchant_monthly) for " + sim.costMonth + ". Their first mile, last mile fixed and packaging materials costs use that month's averages per order." : "cost file. Their first mile, last mile fixed and packaging materials costs use the defaults on the Cost assumptions tab."}</div>}
          {!types.plan && !rtoOn && !types.promo && <div style={{ fontSize: 12.5, color: COLORS.textMuted, marginTop: 6 }}>Choose a simulation type at the top.</div>}
          {types.plan && !sim.validNew && <div style={{ fontSize: 12.5, color: COLORS.textMuted, marginTop: 6 }}>Pick a new plan on the left to simulate the plan change.</div>}
          {types.promo && !(P.max > 0) && <div style={{ fontSize: 12.5, color: COLORS.textMuted, marginTop: 6 }}>Set the max promo orders on the left to see the promo result.</div>}
          {pd && (pool.orders > 0
            ? <div style={{ fontSize: 12.5, color: COLORS.textMuted, marginTop: 6 }}>Promo on <b>{what}</b>. Cost: <b style={{ fontFamily: MP_MONO }}>EGP {fmt(pd.total, 0)}</b> = {fmt(pd.n, 0)} orders × EGP {fmt(pd.perDisc, 2)} off per order. {fmt(pool.orders, 0)} orders qualify at the target volume.{pd.capped ? " The fixed discount is capped at the average fee per order." : ""}</div>
            : <div style={{ fontSize: 12.5, color: COLORS.textMuted, marginTop: 6 }}>No orders qualify for this promo, so it costs nothing.</div>)}
        </SimCard>
        <SimSummary cols={cols} canMargin={margin} bench={verdict ? <SimBench res={cols[cols.length - 1].r} C={sim.C} /> : null} />
        {cur && finName && steps.length > 0 && <SimSteps steps={steps} canMargin={margin} cur={cur} fin={fin} />}
        <SimRateCard store={store} plans={planCols} pz={pz} />
        {cur && finName && <PrcAspBridge cur={cur} fin={fin} finName={finName} />}
        {cur && <PrcPerOrder cur={cur} fin={finName ? fin : null} finName={finName || ""} />}
        <PrcOrderMix base={sim.base} periodLabel={month} />
        <SimPnl cols={cols} kind="plan" margin={!!showCost && store.margin !== false} fileShare={sim.fileShare} costMonth={sim.costMonth} />
      </div>
    );
  }

  return (
    <div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 14, alignItems: "flex-end", marginBottom: 14 }}>
        <div style={{ flex: "1 1 280px", minWidth: 240 }}><SimField label="Merchant"><SimSearch store={store} viewer={viewer} value={id} onPick={(x) => { setId(x); setScope("id"); }} /></SimField></div>
        <SimField label="Month">
          <select style={{ ...SIM_IN, width: "auto" }} value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Month">{store.months.map((m) => <option key={m} value={m}>{m}</option>)}</select>
        </SimField>
        <SimField label="Simulation type">
          <div style={{ position: "relative" }}>
            <button data-testid="sim-types" onClick={() => setTypesOpen(!typesOpen)} style={{ ...SIM_IN, display: "flex", alignItems: "center", width: "auto", minWidth: 200, textAlign: "left", cursor: "pointer" }}>{typeLabel}<ChevronDown size={14} strokeWidth={1.75} aria-hidden="true" style={{ marginLeft: "auto" }} /></button>
            {typesOpen && (
              <div style={{ position: "absolute", zIndex: 5, top: "100%", left: 0, marginTop: 2, background: COLORS.panel, border: `1px solid ${COLORS.panelBorder2}`, borderRadius: 8, padding: "6px 12px", boxShadow: "0 6px 18px rgba(0,0,0,0.12)", minWidth: 220 }}>
                {[["plan", "Price plan change"]].concat(dynamic ? [["rto", "RTO colour discount"]] : [], [["promo", "Promo engine discount"]]).map(([k, l]) => (
                  <label key={k} style={{ display: "flex", gap: 8, padding: "5px 0", fontSize: 13, cursor: "pointer" }}><input type="checkbox" checked={types[k]} onChange={(e) => setTypes({ ...types, [k]: e.target.checked })} /> {l}</label>
                ))}
                {!dynamic && <div style={{ fontSize: 11.5, color: COLORS.textFaint, padding: "4px 0 2px", maxWidth: 240 }}>RTO colour discount is offered for Dynamic plans only.</div>}
              </div>
            )}
          </div>
        </SimField>
        <SimField label="Calculate on" hint={scope === "main" && id ? (ids.length + " accounts under main account " + (store.main[id] || id)) : "Main + sub accounts adds every account under the same main account."}>
          <SimSeg label="Calculate on" value={scope} onChange={setScope} options={[["id", "This account only"], ["main", "Main + sub accounts"]]} />
        </SimField>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 14, alignItems: "flex-start" }}>
        <div style={{ flex: "0 0 340px", maxWidth: "100%", display: "flex", flexDirection: "column", gap: 12 }}>
          {types.plan && (
            <SimCard title="New price plan">
              <SimField label="Plan to simulate" hint={newPlan && !store.pricing.plans[newPlan] ? "This plan is not in the rate card." : (store.pricing.card[newPlan] || {}).type || ""}>
                <select data-testid="sim-plan" aria-label="Plan to simulate" style={SIM_IN} value={newPlan} onChange={(e) => setNewPlan(e.target.value)}>
                  <option value="">Pick a plan…</option>
                  {prcPlanList(store).map((p) => <option key={p} value={p}>{p}</option>)}
                </select>
              </SimField>
              {simNeedsApproval(newPlan) && <div data-testid="sim-approval" style={{ fontSize: 12, color: COLORS.amber, fontWeight: 600, margin: "-2px 0 8px" }}>Band 8 plan: needs management approval.</div>}
              {!types.promo && <SimVolumeInputs sim={sim} P={P} setPf={setPf} />}
            </SimCard>
          )}
          {types.promo && (
            <SimCard title="Promo engine">
              <SimField label="Promo type"><select style={SIM_IN} value={P.type} onChange={(e) => setP((p) => ({ ...p, type: e.target.value, sub: e.target.value === "ship" ? "all" : "xcod" }))}><option value="ship">Shipping</option><option value="vas">VAS</option></select></SimField>
              <SimField label={P.type === "ship" ? "Order type" : "VAS fee"}><select style={SIM_IN} value={P.sub} onChange={(e) => setPf("sub", e.target.value)}>{(P.type === "ship" ? SIM_PROMO_SHIP : SIM_PROMO_VAS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></SimField>
              <SimField label="Promo drop-off zones">
                <div style={{ display: "flex", flexWrap: "wrap", gap: "2px 12px" }}>
                  {[1, 2, 3, 4, 5, 6, 7].map((z) => <label key={z} style={{ fontSize: 12.5, display: "flex", gap: 5 }}><input type="checkbox" checked={!!P.zones[z]} onChange={(e) => setP((p) => ({ ...p, zones: { ...p.zones, [z]: e.target.checked } }))} />{PRC_ENG.ZONE_NAME[z]}</label>)}
                </div>
              </SimField>
              <SimField label="Max promo orders"><input style={SIM_IN} type="number" min="0" step="50" value={P.max} onChange={(e) => setPf("max", +e.target.value || 0)} /></SimField>
              <SimField label="Discount type"><select style={SIM_IN} value={P.dtype} onChange={(e) => setP((p) => ({ ...p, dtype: e.target.value, val: e.target.value === "egp" ? 10 : 100 }))}><option value="pct">Percent (%)</option><option value="egp">Fixed EGP per order</option></select></SimField>
              <SimField label={"Discount value (" + (P.dtype === "egp" ? "EGP / order" : "%") + ")"}><input style={SIM_IN} type="number" min="0" value={P.val} onChange={(e) => setPf("val", +e.target.value || 0)} /></SimField>
              <SimVolumeInputs sim={sim} P={P} setPf={setPf} />
            </SimCard>
          )}
          <SimCard title={"Customer colour" + (id ? ", " + month : "")}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
              <thead><tr style={{ color: COLORS.textFaint, fontSize: 11 }}><th style={{ textAlign: "left", padding: "4px 4px" }}>Colour</th><th style={{ textAlign: "right", padding: "4px 4px" }}>Orders (share)</th><th style={{ textAlign: "right", padding: "4px 4px" }}>Delivered</th>{rtoOn && <th style={{ textAlign: "right", padding: "4px 4px" }}>RTO discount %</th>}</tr></thead>
              <tbody>{SIM_COLOURS.map(([k, l]) => (
                <tr key={k} style={{ borderTop: `1px solid ${COLORS.panelBorder}` }}>
                  <td style={{ padding: "5px 4px" }}>{l}</td>
                  <td style={{ padding: "5px 4px", textAlign: "right", fontFamily: MP_MONO }}>{sim ? fmt(colourOrders[k], 0) + " (" + pct(totalO ? colourOrders[k] / totalO : 0, 0) + ")" : "—"}</td>
                  <td style={{ padding: "5px 4px", textAlign: "right", fontFamily: MP_MONO }}>{(() => { const A = sim && sim.base.A, o = A ? A["o_" + k.toLowerCase()] || 0 : 0, rt = A ? A["r_" + k.toLowerCase()] || 0 : 0; return o ? pct(1 - rt / o, 0) : "—"; })()}</td>
                  {rtoOn && <td style={{ padding: "3px 4px", textAlign: "right" }}><input aria-label={"RTO discount % " + l} style={{ ...SIM_IN, width: 64, textAlign: "right" }} type="number" min="0" max="100" value={colour[k]} onChange={(e) => setColour({ ...colour, [k]: +e.target.value || 0 })} /></td>}
                </tr>
              ))}
              {sim && <tr data-testid="sim-colour-total" style={{ borderTop: `2px solid ${COLORS.panelBorder2}`, fontWeight: 600 }}><td style={{ padding: "5px 4px" }}>Total</td><td style={{ padding: "5px 4px", textAlign: "right", fontFamily: MP_MONO }}>{fmt(colourSum, 0)}</td><td style={{ padding: "5px 4px", textAlign: "right", fontFamily: MP_MONO }}>{colourSum ? pct(1 - SIM_COLOURS.reduce((t, [k]) => t + (sim.base.A["r_" + k.toLowerCase()] || 0), 0) / colourSum, 0) : "—"}</td>{rtoOn && <td />}</tr>}
              </tbody>
            </table>
            {sim && Math.abs(colourGap) >= 0.5 && <div data-testid="sim-colour-gap" style={{ fontSize: 11.5, color: COLORS.amber, marginTop: 6 }}>The colours add up to {fmt(colourSum, 0)} orders, but the merchant has {fmt(totalO, 0)} orders this month (a gap of {fmt(colourGap, 0)}). Check the customer colour data.</div>}
            {rtoOn && <div style={{ fontSize: 11.5, color: COLORS.textFaint, marginTop: 6 }}>The % you enter is taken off the return shipping fee of returns to customers of that colour, on the plan being simulated.</div>}
          </SimCard>
          <SimCard title="Settings">
            <label style={{ display: "flex", gap: 8, fontSize: 13, padding: "3px 0", cursor: "pointer" }}><input data-testid="sim-keep-rto" type="checkbox" checked={keep.rto} onChange={(e) => setKeep({ ...keep, rto: e.target.checked })} /> Keep the merchant's current RTO discount</label>
            <label style={{ display: "flex", gap: 8, fontSize: 13, padding: "3px 0", cursor: "pointer" }}><input data-testid="sim-keep-promo" type="checkbox" checked={keep.promo} onChange={(e) => setKeep({ ...keep, promo: e.target.checked })} /> Keep the merchant's current promo discount</label>
            <div style={{ fontSize: 11.5, color: COLORS.textFaint, marginTop: 4 }}>RTO discount: each discounted order keeps its discount as a % of its actual shipping fee, applied to its price on the plan. On a Dynamic plan it comes from the customer colour % instead. Promo discount: kept at the same % of shipping and add-on revenue as in the actual month.</div>
            {verdict && <div style={{ marginTop: 10 }}><SimField label="Compensation per order (for the GM2 check)"><SimSeg label="Compensation per order" value={compMode} onChange={setCompMode} options={[["month", "Selected month"], ["3m", "3-month average"]]} /></SimField></div>}
          </SimCard>
        </div>
        <div style={{ flex: "1 1 460px", minWidth: 0 }}>{right}</div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- industry and peers (New merchant tab)
// Industry of an account (or main account): store.ind, tags joined with commas. 2026-12-30: the industries of the Merchant Mapping -
// System Upload sheet (one industry and one sub-industry per merchant, shown as "Industry · Sub-industry"); accounts not in it are not set.
function simIndOf(store, id) {
  const I = store.ind;
  if (!I) return "Not available";
  const c = I.acc[id];
  if (c == null) return "Not set";
  const s = I.sub && I.subs ? I.sub[id] : null;
  return I.combos[c].map((t) => I.tags[t]).join(", ") + (s != null && I.subs[s] ? " \u00b7 " + I.subs[s] : "");
}
// Peers: main accounts grouped by monthly orders (all their accounts added up), last 3 months (store.peers, rebuilt from the pack's records
// by scripts/build_pricing.py build_peers, grouped by the industries of store.ind).
// A group is widened with its neighbours until it has at least SIM_PEER_MIN main accounts.
const SIM_PEER_MIN = 5, SIM_NVP = 13;   // per plan: orders, rto, revenue, file cost, mm cost, cod amount, comp, ato flagged, flexship paid, insurance, next day, ato charged, main accounts
// inds: industries picked (tag names); empty = all industries. With industries picked, a main account counts when any of its industries
// is picked, and main accounts with no industry are left out.
function simIndMatch(store, ci, inds) {
  if (!inds || !inds.length) return true;
  const I = store.ind;
  if (ci === "x" || !I || !I.combos[+ci]) return false;
  return I.combos[+ci].some((t) => inds.indexOf(I.tags[t]) >= 0);
}
function simPeerBand(store, b, inds) {
  const g = store.peers.data[b], r = { mains: 0, O: 0, plans: {} };
  if (!g) return r;
  for (const ci in g) {
    if (!simIndMatch(store, ci, inds)) continue;
    const x = g[ci]; r.mains += x.mains; r.O += x.O;
    for (const pl in x.plans) { const a = r.plans[pl] = r.plans[pl] || new Array(SIM_NVP).fill(0); for (let k = 0; k < SIM_NVP; k++) a[k] += x.plans[pl][k]; }
  }
  return r;
}
function simPeerSel(store, O, inds) {
  const B = store.peers.bands; let bi = 0; for (let i = 0; i < B.length; i++) if (O >= B[i][0]) bi = i;
  const BAND = {}, band = (b) => (BAND[b] = BAND[b] || simPeerBand(store, b, inds));
  let lo = bi, hi = bi, up = true;
  const cnt = () => { let n = 0; for (let j = lo; j <= hi; j++) n += band(j).mains; return n; };
  let allN = 0; for (let j = 0; j < B.length; j++) allN += band(j).mains;
  const need = Math.min(SIM_PEER_MIN, allN);
  while (cnt() < need && (lo > 0 || hi < B.length - 1)) { if ((up && hi < B.length - 1) || lo === 0) hi++; else lo--; up = !up; }
  const plans = {}, T = new Array(SIM_NVP).fill(0); let mains = 0, tot = 0;
  for (let b = lo; b <= hi; b++) {
    const g = band(b); mains += g.mains; tot += g.O;
    for (const pl in g.plans) { const a = plans[pl] = plans[pl] || new Array(SIM_NVP).fill(0); for (let k = 0; k < SIM_NVP; k++) { a[k] += g.plans[pl][k]; T[k] += g.plans[pl][k]; } }
  }
  return { bi, lo, hi, allN, mains, tot, plans, T, range: fmt(B[lo][0], 0) + "–" + fmt(B[hi][1], 0), own: fmt(B[bi][0], 0) + "–" + fmt(B[bi][1], 0) };
}
const SIM_TH = { padding: "6px 8px", fontSize: 11, color: COLORS.textFaint, fontWeight: 600, textAlign: "right", whiteSpace: "nowrap" };
const SIM_TD = { padding: "6px 8px", textAlign: "right", fontFamily: MP_MONO, fontSize: 12.5, whiteSpace: "nowrap" };
// 2027 price plan bands (2026-12-30, replaces the peer reference of the most used plans): the plans of the band whose volume range holds
// the orders entered, from the "Price Plans Bands" tab of the Price Increase Tracker (store.bands, scripts/build_plan_bands.py).
// Each plan is simulated as its 2027 version in the rate card (EGY-3A -> EGY-3A-V2, EGY-5A Dynamic -> EGY-5A-Dynamic), whose Cairo price
// is the sheet's 2027 price; "today" is the price of the plan without -V2 in the rate card (none for new plans). Plans for exceptions only
// (no volume range) are listed with the Red band. A plan name is a button that uses that plan.
function simBandRows(bands, orders) {
  if (!bands || !(orders > 0)) return { band: null, rows: [] };
  const inRange = (x) => !x.exception && orders >= x.from && (x.to == null || orders <= x.to);
  const rows = bands.plans.filter(inRange);
  const band = bands.bands.find((b) => orders >= b.from && (b.to == null || orders <= b.to)) || null;
  if (band && band.band === "Red") bands.plans.filter((x) => x.exception).forEach((x) => rows.push(x));
  return { band, rows };
}
function SimBandCard({ store, q, onPlan }) {
  const title = "Price plans for this volume (2027 bands)";
  const B = store.bands, PR = store.pricing;
  if (!B) return <SimCard title={title}><div style={{ fontSize: 12.5, color: COLORS.textMuted }}>The 2027 price plan bands are not in this pricing pack. Add them with scripts/build_plan_bands.py and scripts/patch_pricing_pack.py --bands.</div></SimCard>;
  const { band, rows } = simBandRows(B, q.orders);
  const cairo = (pl) => (PR.plans[pl] ? PRC_ENG.price(PR, pl, "S", 1, 1, "N") : null);
  const today = (x) => (/-dynamic$/i.test(x.sim) ? null : cairo(x.plan));
  const range = (b) => fmt(b.from, 0) + (b.to == null ? "+" : "\u2013" + fmt(b.to, 0));
  const tag = (t, c) => <span style={{ marginLeft: 6, fontSize: 10.5, padding: "1px 6px", borderRadius: 999, background: c === "amber" ? COLORS.amberDim || "rgba(217,119,6,0.12)" : COLORS.slateDim, color: c === "amber" ? COLORS.amber : COLORS.textMuted, fontWeight: 600, whiteSpace: "nowrap" }}>{t}</span>;
  return (
    <SimCard title={title} note={"From the " + B.source + ", read " + B.read + ". A plan you click is simulated at its 2027 price (its V2 or Dynamic version in the rate card)."}>
      {!band ? <div style={{ fontSize: 12.5, color: COLORS.textMuted }}>No band holds {fmt(q.orders, 0)} orders a month.</div> : (<>
        <div data-testid="sim-band-name" style={{ fontSize: 13, marginBottom: 8 }}><b>{band.band}</b> band: {range(band)} parcels a month · {fmt(q.orders, 0)} entered</div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead><tr><th style={{ ...SIM_TH, textAlign: "left" }}>Plan on the card</th><th style={{ ...SIM_TH, textAlign: "left" }}>Price plan</th><th style={{ ...SIM_TH, textAlign: "left" }}>Step in the band</th><th style={SIM_TH}>Cairo delivery 2027 (EGP)</th><th style={SIM_TH}>Cairo delivery today (EGP)</th></tr></thead>
            <tbody>{rows.map((x) => {
              const ok = !!PR.plans[x.sim] && PRC_SIM_PLAN(x.sim), t = today(x);
              return (
                <tr key={x.band + x.plan} data-testid="sim-band-row" style={{ borderTop: `1px solid ${COLORS.panelBorder}` }}>
                  <td style={{ padding: "6px 8px", fontSize: 12.5 }}>{x.card}{x.exception && tag("Exception only")}</td>
                  <td style={{ padding: "6px 8px", fontSize: 12.5 }}>
                    {ok ? <button data-testid="sim-band-plan" data-plan={x.sim} onClick={() => onPlan(x.sim)} title={"Use " + x.sim} style={{ background: "none", border: "none", padding: 0, color: COLORS.navy, fontWeight: 600, textDecoration: "underline", cursor: "pointer", fontSize: 12.5 }}>{x.plan}</button> : <span title="Not in the rate card">{x.plan}</span>}
                    <div style={{ fontSize: 11, color: COLORS.textFaint }}>{ok ? "simulated as " + x.sim : x.sim + " is not in the rate card"}</div>
                  </td>
                  <td style={{ padding: "6px 8px", fontSize: 12.5, color: COLORS.textMuted }}>{x.step}{(x.approval || simNeedsApproval(x.sim)) && tag("Needs approval", "amber")}</td>
                  <td style={SIM_TD}>{x.cairo == null ? "\u2013" : fmt(x.cairo, 0)}</td>
                  <td style={SIM_TD}>{t == null ? <span title="New plan, not in today's rate card">{"\u2013"}</span> : fmt(t, 0)}</td>
                </tr>);
            })}</tbody>
          </table>
        </div>
        <div style={{ fontSize: 11.5, color: COLORS.textFaint, marginTop: 6 }}>Cairo delivery: Cairo to Cairo, normal size, before VAT. Today: the plan's current version in the rate card (no value for new plans).</div>
      </>)}
    </SimCard>
  );
}
// Band 8 plans (Cairo delivery 55 EGP: EGY-8C-V2, EGY-8C-Dynamic) always need management approval (2026-12-30).
function simNeedsApproval(plan) { return /^EGY-8C(\b|-)/i.test(String(plan || "")); }
// Selected peer KPIs: main accounts of the same volume group and the picked industries, against this merchant's inputs.
function SimPeerKpis({ store, q, name, inds, setInds }) {
  const [open, setOpen] = useState(false);
  if (!store.peers) return null;
  const P1 = simPeerSel(store, q.orders, inds), v = P1.T, O = v[0];
  const tags = store.ind ? store.ind.tags : [];
  const label = !inds.length ? "All industries" : inds.length === 1 ? inds[0] : inds.length + " industries";
  const peer = O ? [(O - v[1]) / O, v[7] / O, v[8] / O, v[9] / O, v[10] / O] : [null, null, null, null, null];
  // this merchant: flexship is % of returns, shown as % of orders; next day COD counts only its cash on delivery part, like the peers
  const me = [q.deliveredPct, q.atoPct, q.flexPct * (1 - q.deliveredPct), q.insPct, q.ndPct * q.codPct];
  const kp = (x) => (x == null ? "–" : x > 0 && x < 0.005 ? "<1%" : pct(x, 0));
  const pp = (a, b) => { if (a == null || b == null) return "–"; const d = Math.round((a - b) * 100); return (d > 0 ? "+" : d < 0 ? "−" : "") + fmt(Math.abs(d), 0) + " pp"; };
  const heads = [["DSR %", "Delivered ÷ all orders"], ["Allow to open % (flagged)", "Flagged ÷ all orders"], ["Flexship %", "Paid flexship ÷ all orders"], ["Insurance %", "Insured ÷ all orders"], ["Next day COD %", "Next day COD ÷ all orders"]];
  const row = (l, cells, b) => <tr style={{ borderTop: `1px solid ${COLORS.panelBorder}` }}><td style={{ padding: "6px 8px", fontSize: 12.5, fontWeight: b ? 600 : 400 }}>{l}</td>{cells.map((c, i) => <td key={i} style={SIM_TD}>{c}</td>)}</tr>;
  return (
    <SimCard title="Selected peer KPIs" note={"Peers: " + fmt(P1.mains, 0) + " main account" + (P1.mains === 1 ? "" : "s") + " with " + P1.range + " orders a month · " + label + "."}>
      {tags.length > 0 && (
        <div style={{ position: "relative", marginBottom: 10 }}>
          <span style={{ ...UI.label, marginRight: 8 }}>Peer industry</span>
          <button data-testid="sim-peer-ind" onClick={() => setOpen(!open)} style={{ ...SIM_IN, width: "auto", minWidth: 200, display: "inline-flex", alignItems: "center", cursor: "pointer" }}>{label}<ChevronDown size={14} strokeWidth={1.75} aria-hidden="true" style={{ marginLeft: "auto", paddingLeft: 6 }} /></button>
          {open && (
            <div style={{ position: "absolute", zIndex: 5, top: "100%", left: 0, marginTop: 2, background: COLORS.panel, border: `1px solid ${COLORS.panelBorder2}`, borderRadius: 8, padding: "6px 12px", boxShadow: "0 6px 18px rgba(0,0,0,0.12)", maxHeight: 260, overflowY: "auto", minWidth: 240 }}>
              <label style={{ display: "flex", gap: 8, padding: "4px 0", fontSize: 13, fontWeight: 600 }}><input type="checkbox" checked={!inds.length} onChange={() => setInds([])} /> All industries</label>
              {tags.map((t) => <label key={t} style={{ display: "flex", gap: 8, padding: "4px 0", fontSize: 13 }}><input type="checkbox" checked={inds.indexOf(t) >= 0} onChange={(e) => setInds(e.target.checked ? inds.concat([t]) : inds.filter((x) => x !== t))} /> {t}</label>)}
            </div>
          )}
        </div>
      )}
      {!P1.mains ? <div style={{ fontSize: 12.5, color: COLORS.textMuted }}><b>No peers.</b> No main account in the picked industries. Pick more industries or All industries.</div> : (<>
        {P1.allN < SIM_PEER_MIN
          ? <div style={{ fontSize: 12, color: COLORS.amber, marginBottom: 8 }}>Only {fmt(P1.allN, 0)} main account{P1.allN === 1 ? "" : "s"} in the picked industries across all volumes{P1.lo !== P1.bi || P1.hi !== P1.bi ? ", so the range was widened to the nearest ones" : ""}. Treat these numbers with care.</div>
          : (P1.lo !== P1.bi || P1.hi !== P1.bi) && <div style={{ fontSize: 12, color: COLORS.textMuted, marginBottom: 8 }}>Fewer than {SIM_PEER_MIN} main accounts had {P1.own} orders a month{inds.length ? " in the picked industries" : ""}, so the range was widened.</div>}
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead><tr><th style={SIM_TH} />{heads.map(([h, s]) => <th key={h} style={SIM_TH}>{h}<div style={{ fontWeight: 400 }}>{s}</div></th>)}</tr></thead>
            <tbody>{row("Selected peers", peer.map(kp))}{row((name || "New merchant") + " (inputs)", me.map(kp), true)}{row("Variance vs peers", me.map((x, i) => pp(x, peer[i])))}</tbody>
          </table>
        </div>
      </>)}
    </SimCard>
  );
}

// ---------------------------------------------------------------- new merchant
const SIM_NEWMIX = { pick: [100, 0, 0, 0, 0, 0, 0], drop: [62, 12, 18, 8, 0, 0, 0], size: [100, 0, 0, 0, 0, 0] };
function SimNewTab({ store, canMargin, showCost, costVer, month }) {
  const [f, setF] = useState({ name: "", orders: 1000, del: 80, cod: 100, avgCod: 900, ato: 0, flex: 0, ins: 0, insRate: 1, nd: 0, pack: "0", stops: 20, plan: "", ind: "" });
  const [pick, setPick] = useState(SIM_NEWMIX.pick.slice(0, 6));
  const [drop, setDrop] = useState(SIM_NEWMIX.drop.slice(0, 6));
  const bi = PRC_ENG.SIZES.indexOf("B");
  const [size, setSize] = useState(SIM_NEWMIX.size.filter((_, i) => i !== bi));
  const [inds, setInds] = useState([]);   // Selected peer KPIs: industries picked (picking the merchant's industry sets it)
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const rest = (a) => Math.round((100 - a.reduce((t, v) => t + v, 0)) * 100) / 100;
  const pickAll = pick.concat([rest(pick)]), dropAll = drop.concat([rest(drop)]);
  const sizeAll = size.slice(0, bi).concat([rest(size)], size.slice(bi));
  const negMix = pickAll.some((v) => v < 0) || dropAll.some((v) => v < 0), negSize = sizeAll.some((v) => v < 0), neg = negMix || negSize;
  const verdict = canMargin && store.margin !== false, margin = SIM_SHOW_MARGIN && verdict;
  const C = useMemo(() => PRC_ENG.costSettings(store, "month", month), [store, costVer, month]);   // 2026-12-13: the month picked on the Existing merchants tab
  const valid = !!store.pricing.plans[f.plan];
  const q = { orders: +f.orders || 0, deliveredPct: Math.max(0, Math.min(1, (+f.del || 0) / 100)), pick: pickAll, drop: dropAll, size: sizeAll,
    atoPct: (+f.ato || 0) / 100, flexPct: (+f.flex || 0) / 100, codPct: (+f.cod || 0) / 100, insPct: (+f.ins || 0) / 100, insRate: (+f.insRate || 0) / 100, ndPct: (+f.nd || 0) / 100,
    avgCod: +f.avgCod || 0, packaging: f.pack === "1", stops: +f.stops || 0, plan: f.plan };
  const r = valid && q.orders > 0 && !neg ? PRC_ENG.acquisition(q, store.pricing, C, store.net || {}) : null;
  let pz = 1; for (let i = 2; i <= 7; i++) if (pickAll[i - 1] > pickAll[pz - 1]) pz = i;
  const num = (k, label, extra) => <SimField label={label}><input aria-label={label} style={SIM_IN} type="number" min="0" step={extra || 1} value={f[k]} onChange={(e) => set(k, e.target.value)} /></SimField>;
  const mixTable = (title, names, arr, setArr, all) => (
    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, marginBottom: 8 }}>
      <thead><tr style={{ color: COLORS.textFaint, fontSize: 11 }}><th style={{ textAlign: "left", padding: 4 }}>{title}</th><th style={{ textAlign: "right", padding: 4 }}>Share %</th></tr></thead>
      <tbody>{names.map((n, i) => (
        <tr key={n} style={{ borderTop: `1px solid ${COLORS.panelBorder}` }}><td style={{ padding: "4px" }}>{n}</td>
          <td style={{ padding: "3px 4px", textAlign: "right" }}>{i < arr.length ? <input aria-label={title + " " + n} style={{ ...SIM_IN, width: 72, textAlign: "right" }} type="number" value={arr[i]} onChange={(e) => setArr(arr.map((v, j) => (j === i ? +e.target.value || 0 : v)))} /> : <span style={{ fontFamily: MP_MONO, color: all[i] < 0 ? COLORS.coral : COLORS.textMuted }}>{all[i]} (calculated)</span>}</td></tr>
      ))}</tbody>
    </table>
  );
  const zn = [1, 2, 3, 4, 5, 6, 7].map((z) => PRC_ENG.ZONE_NAME[z]);
  const sn = PRC_ENG.SIZES.split("").map((z) => PRC_ENG.SIZE_NAME[z]);
  const sizeOrder = sn.slice(0, bi).concat(sn.slice(bi + 1), [sn[bi]]);   // light bulky (calculated) last
  const sizeArrAll = sizeAll.slice(0, bi).concat(sizeAll.slice(bi + 1), [sizeAll[bi]]);
  const tags = store.ind ? store.ind.tags : [];
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 14, alignItems: "flex-start" }}>
      <div style={{ flex: "0 0 340px", maxWidth: "100%", display: "flex", flexDirection: "column", gap: 12 }}>
        <SimCard title="Merchant profile">
          <SimField label="Name (optional)"><input style={SIM_IN} value={f.name} onChange={(e) => set("name", e.target.value)} /></SimField>
          {tags.length > 0 && <SimField label="Industry" hint="Also sets the peer industry of the Selected peer KPIs."><select data-testid="sim-new-ind" style={SIM_IN} value={f.ind} onChange={(e) => { set("ind", e.target.value); setInds(e.target.value ? [e.target.value] : []); }}><option value="">Not set</option>{tags.map((t) => <option key={t} value={t}>{t}</option>)}</select></SimField>}
          {num("orders", "Orders per month", 50)}{num("del", "Delivered % (DSR)")}{num("stops", "Pickup stops per month")}
          {num("cod", "Cash on delivery % of orders")}{num("avgCod", "Average cash on delivery (EGP)", 50)}
          {num("ato", "Allow to open % of orders (flagged)")}{num("flex", "Flexship paid % of returns")}{num("ins", "Insurance % of orders")}{num("insRate", "Insurance rate %", 0.1)}{num("nd", "Next day COD % of orders")}
          <SimField label="Uses Bosta packaging"><select style={SIM_IN} value={f.pack} onChange={(e) => set("pack", e.target.value)}><option value="0">No</option><option value="1">Yes</option></select></SimField>
          <SimField label="Price plan"><select data-testid="sim-new-plan" aria-label="Price plan" style={SIM_IN} value={f.plan} onChange={(e) => set("plan", e.target.value)}>
            <option value="">Pick a plan…</option>
            {prcPlanList(store).map((p) => <option key={p} value={p}>{p}</option>)}
          </select></SimField>
          {simNeedsApproval(f.plan) && <div data-testid="sim-approval" style={{ fontSize: 12, color: COLORS.amber, fontWeight: 600, margin: "-2px 0 8px" }}>Band 8 plan: needs management approval.</div>}
        </SimCard>
        <SimCard title="Order mix (%)">
          {mixTable("Pickup", zn, pick, setPick, pickAll)}{mixTable("Drop-off", zn, drop, setDrop, dropAll)}
          <div style={{ fontSize: 11.5, color: COLORS.textFaint, marginBottom: 10 }}>{zn[6]} is calculated: 100% minus the other zones, in each table.</div>
          <h3 style={{ fontSize: 13.5, fontWeight: 600, margin: "4px 0 6px" }}>Size mix (%)</h3>
          {mixTable("Size", sizeOrder, size, setSize, sizeArrAll)}
          <div style={{ fontSize: 11.5, color: COLORS.textFaint }}>{sn[bi]} is calculated: 100% minus the other sizes.</div>
        </SimCard>
      </div>
      <div style={{ flex: "1 1 460px", minWidth: 0, display: "flex", flexDirection: "column", gap: 12 }}>
        <SimCard title="Merchant data">
          <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 18px", fontSize: 13 }}>
            <span><b>{f.name || "New merchant"}</b></span><span><b style={{ fontFamily: MP_MONO }}>{fmt(q.orders, 0)}</b> orders per month</span>
            <span>DSR <b style={{ fontFamily: MP_MONO }}>{pct(q.deliveredPct, 0)}</b></span>{tags.length > 0 && <span>Industry <b>{f.ind || "Not set"}</b></span>}<span>Plan <b>{valid ? f.plan : "not picked"}</b></span>
          </div>
          {negMix && <div role="alert" style={{ fontSize: 12.5, color: COLORS.coral, marginTop: 8 }}>The order mix has a negative value. Adjust it so each table adds up to 100% without negative values.</div>}
          {negSize && <div role="alert" style={{ fontSize: 12.5, color: COLORS.coral, marginTop: 8 }}>The size mix has a negative value. Adjust it so it adds up to 100% without negative values.</div>}
        </SimCard>
        {!(q.orders > 0) && <SimCard><b>Enter orders per month</b><div style={{ fontSize: 12.5, color: COLORS.textMuted, marginTop: 4 }}>The peer reference and the results appear once orders per month is above 0.</div></SimCard>}
        {r && <SimSummary cols={[{ name: f.plan, r }]} canMargin={margin} bench={verdict && r.gm2pct != null ? <SimBench res={r} C={C} /> : null} />}
        {q.orders > 0 && <SimBandCard store={store} q={q} onPlan={(pl) => set("plan", pl)} />}
        {q.orders > 0 && <SimPeerKpis store={store} q={q} name={f.name} inds={inds} setInds={setInds} />}
        {q.orders > 0 && !valid && !neg && <SimCard><b>Pick a price plan</b><div style={{ fontSize: 12.5, color: COLORS.textMuted, marginTop: 4 }}>Choose a plan in the merchant profile, or click a plan in the 2027 bands above.</div></SimCard>}
        {r && (<>
          <SimRateCard store={store} plans={[{ label: "New", plan: f.plan }]} pz={pz} />
          <PrcPerOrder cur={r} fin={null} finName="" />
          <SimPnl cols={[{ name: f.plan, r }]} kind="new" margin={!!showCost && store.margin !== false} />
        </>)}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- cost assumptions (VP only)
// The VP can change them. There is no server to share them yet, so changes are kept in the VP's browser (prcSaveLocalCosts in
// m11_pricing.jsx) and apply to every tab of the portal in that browser. Defaults = the pack's values (profitability file, September 2026).
const SIM_COST_FIELDS = [   // [key, label, unit, multiplier shown, section, source]
  ["lmVar", "Last mile variable cost per delivered order", "EGP / delivered order", 1, "all", "September 2026 cost file: total last mile variable ÷ successful orders."],
  ["hub", "Hub cost per order", "EGP / order", 1, "all", "September 2026 cost file."],
  ["comm", "Communication cost per order", "EGP / order", 1, "all", "September 2026 cost file."],
  ["reverse", "Reverse cost per returned order", "EGP / returned order", 1, "all", "September 2026 cost file: total reverse cost ÷ returned orders."],
  ["codPct", "Cash collection cost, % of cash on delivery amount", "%", 100, "all", "September 2026 cost file: total cash collection cost ÷ cash on delivery amount."],
  ["fmPerStop", "First mile cost per pickup (new merchants)", "EGP / pickup", 1, "new", "Used for new merchants: pickup stops × this rate."],
  ["lmFixed", "Last mile fixed cost per order (new or missing merchants)", "EGP / order", 1, "new", "Network average, September 2026 cost file. Existing merchants use their own figure."],
  ["matCost", "Packaging cost per order (new merchants using Bosta packaging)", "EGP / order", 1, "new", "Weighted average of merchants with packaging cost and packaging revenue, September 2026 cost file."],
  ["packRev", "Packaging revenue per order (new merchants using Bosta packaging)", "EGP / order", 1, "new", "Packaging revenue ÷ orders, merchants with packaging revenue, last 3 months."],
  ["compDefault", "Compensation per order (new merchants, or no data)", "EGP / order", 1, "new", "Compensation ÷ parcels, last 3 months."],
  ["fmPerOrder", "First mile cost per order (merchants missing from the cost file)", "EGP / order", 1, "ex", "Network average, September 2026 cost file (total first mile ÷ parcels)."],
  ["matPerOrder", "Packaging materials cost per order (merchants missing from the cost file)", "EGP / order", 1, "ex", "Network average of total materials per parcel, September 2026 cost file."],
  ["atoChargeRate", "Allow to open: share of flagged orders that get charged", "%", 100, "ex", "New merchants: orders × allow to open % × this rate × plan fee. Existing merchants: fallback for months without delivery-attempt data."],
];
// 2026-12-13: the tab shows the cost of the month picked on the Existing merchants tab (month), and can change it (onMonth).
function SimCostTab({ store, month, onMonth, onChange }) {
  const [, bump] = useState(0);
  const [msg, setMsg] = useState("");
  const C = PRC_ENG.costSettings(store, "month", month);
  const D = PRC_ENG.costSettings({ ...store, cost_overrides: store.packOverrides || store.cost_overrides || {}, local_overrides: {} }, "month", month);   // the pack's values for the month, before this browser's changes
  const cm = C.costMonth, srcName = cm ? "data_dev.gm_merchant_monthly, " + cm : "September 2026 cost file";
  const srcOf = (txt) => (cm ? txt.replace(/September 2026 cost file/g, "the P&L table for " + cm).replace(/September 2026 profitability file/g, "the P&L table for " + cm) : txt);
  const can = store.margin !== false;
  const local = prcLocalCosts() || {};
  const nLocal = Object.keys(local).filter((k) => k !== "mm").length + Object.keys(local.mm || {}).length;
  const save = (o) => { const ok = prcSaveLocalCosts(store, o && (Object.keys(o).filter((k) => k !== "mm").length || Object.keys(o.mm || {}).length) ? o : null); setMsg(ok ? "" : "This browser does not allow saving, so the change applies until the page is closed."); bump((n) => n + 1); onChange(); };
  const setField = (k, raw, mult) => {
    const v = +raw / mult; if (raw === "" || !isFinite(v)) return;
    const o = { ...local, mm: { ...(local.mm || {}) } };
    if (Math.abs(v - D[k]) < 1e-9) delete o[k]; else o[k] = v;
    save(o);
  };
  const setMm = (g, raw) => {
    const v = +raw; if (raw === "" || !isFinite(v)) return;
    const o = { ...local, mm: { ...(local.mm || {}) } };
    if (Math.abs(v - D.mm[g]) < 1e-9) delete o.mm[g]; else o.mm[g] = v;
    save(o);
  };
  const inp = { ...SIM_IN, width: 110, textAlign: "right" };
  const field = ([k, l, u, m, , src]) => (
    <div key={k} style={{ padding: "8px 0", borderTop: `1px solid ${COLORS.panelBorder}` }}>
      <label style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center", fontSize: 13 }}>
        <span>{l} <span style={{ color: COLORS.textFaint }}>({u})</span></span>
        <input data-testid={"sim-cost-" + k} key={k + ":" + C[k]} aria-label={l} style={inp} type="number" step="any" defaultValue={C[k] == null ? "" : +(C[k] * m).toFixed(4)} disabled={!can} onBlur={(e) => setField(k, e.target.value, m)} onKeyDown={(e) => { if (e.key === "Enter") e.target.blur(); }} />
      </label>
      <div style={{ fontSize: 11.5, color: COLORS.textFaint, marginTop: 3 }}>Default {D[k] == null ? "—" : fmt(D[k] * m, 2) + (m === 100 ? "%" : "")}{Math.abs((C[k] || 0) - (D[k] || 0)) > 1e-9 ? " · changed in this browser" : ""}. {srcOf(src)}</div>
    </div>
  );
  const sec = (s) => SIM_COST_FIELDS.filter((f) => f[4] === s).map(field);
  const th = { textAlign: "left", padding: "5px 10px", fontSize: 11.5, color: COLORS.textMuted };
  const tol = (k, l) => <input data-testid={"sim-cost-" + k} key={k + ":" + C[k]} aria-label={l} style={{ ...inp, width: 80 }} type="number" step="0.01" defaultValue={(C[k] * 100).toFixed(2)} disabled={!can} onBlur={(e) => setField(k, e.target.value, 100)} onKeyDown={(e) => { if (e.key === "Enter") e.target.blur(); }} />;
  const gs = Object.keys(C.mm).sort();
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <SimCard title="Cost assumptions" note={can ? "You can change these. Changes are saved in this browser only (the portal has no server to share them yet) and apply right away to every tab in this browser." : "This pricing pack has no cost data, so there is nothing to change."}>
        <div data-testid="sim-cost-month" style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}>
          <label style={{ fontSize: 13, fontWeight: 600, display: "flex", gap: 8, alignItems: "center" }}>Month
            <select style={{ ...SIM_IN, width: "auto" }} value={month} onChange={(e) => onMonth && onMonth(e.target.value)} aria-label="Cost month">{store.months.map((m) => <option key={m} value={m}>{m}</option>)}</select></label>
          <span style={{ fontSize: 12.5, color: COLORS.textMuted }}>Same month as the Existing merchants simulation tab. Values below: {srcName}.{cm ? " Existing merchants with a row in this table use their own cost lines; these rates apply to merchants without a row and to new merchants." : ""}</span>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <span style={{ fontSize: 12.5, color: COLORS.textMuted }}>{nLocal ? nLocal + " value" + (nLocal === 1 ? "" : "s") + " changed in this browser." : "All values are the defaults."}</span>
          {nLocal > 0 && <button data-testid="sim-cost-reset" onClick={() => save(null)} style={UI.btnSmall}>Reset to defaults</button>}
        </div>
        {msg && <div role="alert" style={{ fontSize: 12.5, color: COLORS.amber, marginTop: 6 }}>{msg}</div>}
      </SimCard>
      <SimCard title="Applied on all merchants">{sec("all")}</SimCard>
      <SimCard title="Middle mile cost per leg, by governorate (EGP)" note={"Each order has two legs: pickup governorate and drop-off governorate. A merchant's middle mile cost = its legs × the rate of the governorate. Source: " + (C.mmMonth ? "data_dev.gm_MM_GOVERNORATE_MONTHLY for " + C.mmMonth + " (the month selected), mm_cost_per_leg" : "September 2026, total governorate middle mile cost ÷ legs") + "."}>
        <div style={{ columns: "3 240px", fontSize: 12.5 }}>
          {gs.map((g) => (
            <label key={g} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, padding: "3px 0", borderBottom: `1px solid ${COLORS.panelBorder}`, breakInside: "avoid" }}>
              <span>{g}</span><input key={g + ":" + C.mm[g]} aria-label={"Middle mile cost per leg, " + g} style={{ ...inp, width: 100, padding: "6px 8px" }} type="number" step="any" defaultValue={+C.mm[g].toFixed(3)} disabled={!can} onBlur={(e) => setMm(g, e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.target.blur(); }} />
            </label>
          ))}
          {gs.length === 0 && <div style={{ color: COLORS.textMuted }}>No cost data in this pack.</div>}
        </div>
      </SimCard>
      <SimCard title="Applied on new merchants" note="Used on the New merchant tab. Last mile fixed cost and compensation are also used for existing merchants that have no figure of their own.">{sec("new")}</SimCard>
      <SimCard title="Applied on existing merchants" note="Used on the Existing merchants simulation tab.">{sec("ex")}</SimCard>
      {store.month_cost && Object.keys(store.month_cost).length > 0 && (
        <SimCard title="Months with their own cost" note={"From " + store.month_cost_from + " on, the Existing merchants tab reads cost from the actual P&L table data_dev.gm_merchant_monthly: a merchant with a row keeps its own cost lines (they add up to cost_per_merchant); a merchant without one uses the month's rates below. A month not loaded yet uses the latest one that is. Earlier months use the September 2026 profitability file. The selected month is highlighted."}>
          <div style={{ overflowX: "auto" }}>
            <table data-testid="sim-month-cost" style={{ borderCollapse: "collapse", fontSize: 13 }}>
              <thead><tr><th style={th}>Month</th><th style={{ ...th, textAlign: "right" }}>Accounts with their own cost</th><th style={{ ...th, textAlign: "right" }}>Last mile variable / successful</th><th style={{ ...th, textAlign: "right" }}>Hub / order</th><th style={{ ...th, textAlign: "right" }}>Communication / order</th><th style={{ ...th, textAlign: "right" }}>Reverse / returned</th><th style={{ ...th, textAlign: "right" }}>Cash collection % of COD</th><th style={{ ...th, textAlign: "right" }}>First mile / order (default)</th><th style={{ ...th, textAlign: "right" }}>Last mile fixed / order (default)</th><th style={{ ...th, textAlign: "right" }}>Packaging materials / order (default)</th><th style={{ ...th, textAlign: "right" }}>Middle mile / order</th><th style={{ ...th, textAlign: "right" }}>Compensation / order</th></tr></thead>
              <tbody>{Object.keys(store.month_cost).sort().map((m) => { const d = store.month_cost[m].defaults || {}, n2 = (v) => (v == null ? "—" : fmt(v, 2)); return (
                <tr key={m} data-sel={m === cm ? "1" : "0"} style={{ borderTop: `1px solid ${COLORS.panelBorder}`, background: m === cm ? COLORS.slateDim : undefined, fontWeight: m === cm ? 700 : 400 }}><td style={{ padding: "5px 10px" }}>{m}</td><td style={{ padding: "5px 10px", textAlign: "right", fontFamily: MP_MONO }}>{fmt(store.month_cost[m].accounts || 0, 0)}</td>
                  {[d.lm_var_per_success, d.hub, d.comm, d.reverse_per_rto].map((v, i) => <td key={i} style={{ padding: "5px 10px", textAlign: "right", fontFamily: MP_MONO }}>{n2(v)}</td>)}
                  <td style={{ padding: "5px 10px", textAlign: "right", fontFamily: MP_MONO }}>{d.cod_pct == null ? "—" : pct(d.cod_pct, 3)}</td>
                  {[d.fm_per_order_default, d.lm_fixed, d.mat_per_order_default, d.mm_per_order, d.comp_per_order].map((v, i) => <td key={"d" + i} style={{ padding: "5px 10px", textAlign: "right", fontFamily: MP_MONO }}>{n2(v)}</td>)}</tr>); })}</tbody>
            </table>
          </div>
        </SimCard>
      )}
      <SimCard title="GM2 range" note="The merchant's orders per month picks the expected GM2 %. The simulated GM2 after compensation % is compared with the expected GM2 after compensation %, and the gap picks the colour of the verdict. The expected GM2 is never below 20%.">
        <div style={{ display: "flex", flexWrap: "wrap", gap: 24 }}>
          <div>
            <table style={{ borderCollapse: "collapse", fontSize: 13 }}>
              <thead><tr><th style={th}>Orders a month</th><th style={{ ...th, textAlign: "right" }}>Expected GM2 before compensation %</th><th style={{ ...th, textAlign: "right" }}>Expected GM2 after compensation %</th></tr></thead>
              <tbody>{PRC_ENG.GM2_RANGE.map((g) => <tr key={g[0]} data-testid="sim-band" style={{ borderTop: `1px solid ${COLORS.panelBorder}` }}><td style={{ padding: "5px 10px" }}>{PRC_ENG.gm2RangeLabel(g, true)}</td>
                {[g[2], g[4]].map((v, i) => <td key={i} style={{ padding: "5px 10px", textAlign: "right", fontFamily: MP_MONO }}>{pct(v, 1)}</td>)}</tr>)}</tbody>
            </table>
            <div style={{ fontSize: 11.5, color: COLORS.textFaint, marginTop: 6, maxWidth: 420 }}>Fixed, not editable: September 2026 actual profit and loss (data_dev.gm_merchant_monthly) by monthly orders range, over all accounts in the range. GM2 before compensation = revenue minus every cost line except compensation; GM2 after compensation = revenue minus every cost line. A range measured below 20% is set to 20%.</div>
          </div>
          <div>
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>GM2 variance tolerance</div>
            <table style={{ borderCollapse: "collapse", fontSize: 13 }}>
              <thead><tr><th style={th}>Colour</th><th style={th}>Simulated GM2 after compensation % minus expected %</th></tr></thead>
              <tbody>
                <tr style={{ borderTop: `1px solid ${COLORS.panelBorder}` }}><td style={{ padding: "5px 10px", color: COLORS.teal, fontWeight: 600 }}>Green</td><td style={{ padding: "5px 10px" }}>{tol("tolG", "Green from (percentage points)")} pp and above</td></tr>
                <tr style={{ borderTop: `1px solid ${COLORS.panelBorder}` }}><td style={{ padding: "5px 10px", color: COLORS.amber, fontWeight: 600 }}>Yellow</td><td style={{ padding: "5px 10px" }}>{tol("tolY", "Yellow from (percentage points)")} pp to just below green</td></tr>
                <tr style={{ borderTop: `1px solid ${COLORS.panelBorder}` }}><td style={{ padding: "5px 10px", color: COLORS.coral, fontWeight: 600 }}>Red</td><td style={{ padding: "5px 10px" }}>below {fmt(C.tolY * 100, 2)} pp</td></tr>
              </tbody>
            </table>
            <div style={{ fontSize: 11.5, color: COLORS.textFaint, marginTop: 6 }}>{C.tolY > C.tolG ? "Yellow starts above green, so no result can be yellow. Set yellow below green. " : ""}Defaults: green from {fmt(D.tolG * 100, 2)} pp, yellow from {fmt(D.tolY * 100, 2)} pp. pp = percentage points.</div>
          </div>
        </div>
      </SimCard>
    </div>
  );
}

// ---------------------------------------------------------------- how it's calculated
// Cost, GM2 and profit lines appear only for viewers who may see margin.
function SimHowTab({ store, canMargin }) {
  const H = ({ children }) => <h3 style={{ fontSize: 14, fontWeight: 700, margin: "16px 0 6px" }}>{children}</h3>;
  const L = ({ items }) => <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, lineHeight: 1.65 }}>{items.filter(Boolean).map((t, i) => <li key={i}>{t}</li>)}</ul>;
  const m = canMargin && store.margin !== false;
  return (
    <SimCard title="How the numbers are calculated">
      <H>Data</H>
      <L items={[
        "Orders: every order with a final status in the month (delivered or returned), from the deliveries table. Deleted orders and status 48 are excluded. Bosta internal accounts are excluded.",
        "Months: " + store.months.slice().sort().join(", ") + ". Merchant data as of " + store.asof + ".",
        "Prices: the rate card (plan prices and fee rules) from the table mart.v_pricing_rate_card, loaded on " + (store.pricing_asof || store.asof) + ".",
        m && "Costs per merchant (2026-12-13): every cost line of an existing merchant comes from its own row in the actual P&L table data_dev.gm_merchant_monthly for the selected month (first mile, middle mile, last mile fixed and variable, hub, communication, reverse, cash collection, packaging materials, compensation; they add up to cost_per_merchant), scaled with its volume. September and October 2026 are in the table; a later month uses the latest one; August uses the September 2026 profitability file. A merchant without a row, and a new merchant, use the month's network rates on the Cost assumptions tab.",
        m && "Compensation: the selected month's own compensation from the P&L table, or the 3-month average per order (Settings, Compensation per order).",
        "Industry (2026-12-30): one industry and one sub-industry per merchant, from the Merchant Mapping - System Upload sheet (17 industries, 55 sub-industries). An account not in the sheet takes its main account's industry; accounts with neither are not set and are left out when peer industries are picked.",
        m && "Cost assumptions: only the VP can change them, on the Cost assumptions tab. Changes are kept in that browser only.",
      ]} />
      <H>New merchant: 2027 bands and peer KPIs</H>
      <L items={[
        "Main accounts are grouped by monthly orders (all their accounts added up): 0–50, 51–99, 100–300, 301–600, 601–999, 1,000–1,500, 1,501–2,000, then steps of 500. Each main account is counted in the group of its orders that month, over the last 3 months.",
        "Selected peer KPIs: the merchant profile's orders per month picks the group. If fewer than " + SIM_PEER_MIN + " main accounts are in it, neighbouring groups are added.",
        "Price plans for this volume (2027 bands): the plans of the band whose volume range holds the orders per month (Self-Serve 1–100, Bronze 101–599, Silver 600–1,099, Gold 1,100–2,999, Red 3,000+), from the Price Plans Bands tab of the Price Increase Tracker. Plans for exceptions only are listed with the Red band. A plan is simulated as its 2027 version in the rate card (EGY-3A as EGY-3A-V2, EGY-5A Dynamic as EGY-5A-Dynamic). Band 8 plans need management approval.",
        "Selected peer KPIs: main accounts in the same volume group, filtered by Peer industry (All industries by default; picking an industry in the merchant profile sets it). With industries picked, a main account is a peer when any of its industries is picked; main accounts with no industry are left out.",
        "KPIs: DSR is delivered (not RTO) orders ÷ total orders. Allow to open (flagged), paid flexship, insurance and next day COD are orders ÷ total orders. The merchant row uses the merchant profile inputs; variance is merchant minus peers, in percentage points.",
        m && "Peers: their volume and plans only. GM2 is not shown in the simulator.",
        m && "GM2 numbers are not shown to anyone in the simulator (2026-12-13); they are only used for the GM2 check. Cost lines are shown in the breakdown to the VP, heads and leadership (2026-12-30), when the portal knows who is viewing.",
        m && "GM2 check: the simulated GM2 after compensation % is compared with the expected GM2 after compensation % of merchants with the same orders a month (GM2 range on the Cost assumptions tab, never below 20%). The gap is coloured by the GM2 variance tolerance; only the verdict is shown.",
        "VAS for new merchants: next day COD revenue = orders × next day COD % × the plan's next-day fee % × average cash on delivery × cash on delivery % (the plan's minimum fee is not modelled). Insurance revenue = orders × insurance % × insurance rate × average cash on delivery.",
        "Order mix: the last zone is 100% minus the other zones; in the size mix, light bulky is 100% minus the other sizes. A negative value stops the results until the mix is fixed.",
      ]} />
      <H>Repricing</H>
      <L items={[
        "Every order is repriced on the chosen plan by order type, pickup zone, drop-off zone and size.",
        "Customer return pickups and cash collections are priced on the reversed lane (merchant zone to customer zone), the way Bosta bills them.",
        "Bundle orders: the bundle discount equals the order's price on the simulated plan, so bundle orders always net to zero shipping. Bundle sales stay as actual.",
        "Allow to open, when the plan charges it: flagged orders with at least one delivery attempt × the plan's fee (customer return pickups and pick & choose orders are never charged).",
        "Flexship: paid flexship orders × the plan's flexship fee.",
        "Next day COD and extra COD on the current plan: actual revenue. Next day COD on another plan: actual × the new plan's next-day % ÷ the current plan's %. Minimum charges are not modelled.",
        "Extra COD on another plan: the plan's % × the cash on delivery amount above the plan's COD limit, over all orders. Only when the plan charges it.",
        "Fulfillment fee revenue and cost are excluded from every number. Drop-off zone fees are shown on their own line and kept as actual on every plan. Insurance, cash on delivery fee, packaging, packaging delivery, pickup and zero cash on delivery discount stay as actual.",
        "RTO discount (the merchant's own): per order, discount ÷ actual shipping fee × the order's price on the plan. Promo discount: kept at the same % of shipping and add-on revenue as in the actual month. Both can be switched off in Settings.",
        "RTO discount on a Dynamic plan (a plan whose name ends in Dynamic): for each customer colour, the % entered × the return shipping fee of returns to customers of that colour, on the plan. It replaces the merchant's own RTO discount when the merchant moves to the plan or the colour discount is applied, and shows on the RTO discount line.",
      ]} />
      <H>Existing merchants simulation</H>
      <L items={[
        "Simulation type: price plan change and promo engine discount, alone or together; RTO colour discount too when the plan being simulated is a Dynamic plan (the new plan, or the current plan without a plan change). Applied in that order: the new plan first, then the colour discount, then the promo engine on top.",
        "Customer colour: orders and delivered share by the colour of the customer (consignee delivery success rate). The four colours add up to the month's orders; a gap is shown in amber.",
        "Summary: actual, current plan (simulated), then the new plan; when discounts are also chosen, the new plan is shown before and after discounts. What changes compares the final scenario with the current plan, step by step.",
        "ASP bridge: current plan ASP to the final ASP, one bar per revenue line whose value per order changes.",
      ]} />
      <H>Promo engine</H>
      <L items={[
        "The month is scaled to the target: every order count, mix and cost line grows in the same proportion.",
        "Promo type Shipping: one order type (or all orders) and the drop-off zones; the promo applies to those orders' shipping fee at the target volume. Bundle orders are left out.",
        "Promo type VAS: one fee (extra COD, next day COD, allow to open, flexship); the promo applies to the orders that pay it. VAS fees are not split by zone in the data, so a zone choice applies the zones' share of orders.",
        "Promo cost = promo orders × discount per order. Promo orders = the smaller of max promo orders and the orders that qualify. Discount per order = % × the average fee per qualifying order, or the fixed EGP amount, capped at that average fee.",
      ]} />
      <H>{m ? "Revenue and profit" : "Revenue"}</H>
      <L items={[
        "Total revenue = shipping + add-on services + packaging and pickup fees + bundle sales − discounts.",
        "ASP = total revenue ÷ orders.",
        m && "GM2 = total revenue − total direct cost (compensation included). GM2 % = GM2 ÷ total revenue. GM2 before compensation leaves compensation out of the cost.",
      ]} />
      <H>Check</H>
      <p style={{ fontSize: 13, lineHeight: 1.6, margin: 0 }}>Simulating each merchant on the plan it actually used reproduces actual revenue within 0.1% (tests/pricing.mjs checks this on every build).</p>
    </SimCard>
  );
}

// ---------------------------------------------------------------- screen
// fromScreen: the screen the simulator was opened from. The simulator follows that view, not only who is signed in, so a VP
// who opens it from the team leaders view sees what a team leader sees (no margin), and the Cost assumptions tab
// appears only when it was opened from the VP view.
function PricingSimulatorScreen({ nav, viewerKey, initialId, fromScreen, onBack }) {
  const viewer = parseViewer(viewerKey);
  const canMargin = prcCanSeeMargin(viewerKey) && fromScreen !== "tl";
  const showCost = canMargin && prcCanSeeCost(viewerKey);   // 2026-12-30: cost lines in the breakdown
  const canCost = prcCanSeeCostTab(viewerKey) && (!fromScreen || fromScreen === "vp");
  const [tab, setTab] = useState("existing");
  const [costVer, setCostVer] = useState(0);
  const [simMonth, setSimMonth] = useState(null);   // 2026-12-13: the month picked on the Existing merchants tab; the Cost assumptions tab follows it   // bumps when the VP changes a cost assumption, so every tab recalculates
  const [store, setStore] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    let alive = true;
    prcLoadStore(canMargin).then((s) => { if (alive) setStore(s); }).catch((e) => { if (alive) setError("Could not load the pricing data (" + (e.message || e) + ")."); });
    return () => { alive = false; };
  }, [canMargin]);
  const tabs = [["existing", "Existing merchants simulation"], ["new", "New merchant"]].concat(canCost ? [["cost", "Cost assumptions"]] : [], [["how", "How it's calculated"]]);
  // Export PDF: the browser's print dialog ("Save as PDF"). The print style hides the buttons and keeps the inputs and results of the open tab.
  const exportPdf = () => {
    const t0 = document.title;
    document.title = "Pricing simulator · " + (tabs.find((x) => x[0] === tab) || [])[1] + " · " + new Date().toISOString().slice(0, 10);
    const done = () => { document.title = t0; window.removeEventListener("afterprint", done); };
    window.addEventListener("afterprint", done);
    try { window.print(); } catch (e) { done(); }
  };
  return (
    <div className="tt-shell" style={{ minHeight: "100vh", background: COLORS.bg, color: COLORS.text, fontFamily: THEME.font }}>
      <div className="tt-wrap" style={{ maxWidth: 1240 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 14, flexWrap: "wrap" }}>
          <button data-testid="sim-back" onClick={onBack} style={UI.btn}><ArrowLeft size={15} strokeWidth={1.75} aria-hidden="true" />Back</button>
          <h1 style={{ ...UI.title, margin: 0 }}>Pricing simulator</h1>
          <span style={{ fontSize: 12, color: COLORS.textMuted }}>{store ? "Data as of " + store.asof + ", rate card " + store.pricing_asof + (store.pricing_plans_added ? " (Dynamic and V2 plans: " + store.pricing_plans_added.asof + ")" : "") + ". EGP before VAT. Fulfillment revenue and cost are excluded." : ""}</span>
          {store && prcCanUse(viewerKey) && <button data-testid="sim-export" className="sim-noprint" onClick={exportPdf} style={{ ...UI.btn, marginLeft: "auto" }}><Download size={15} strokeWidth={1.75} aria-hidden="true" />Export PDF</button>}
        </div>
        <style>{"@media print{.sim-noprint,[data-testid=sim-back],[role=tablist]{display:none!important}.tt-shell{background:#fff!important;min-height:0!important}.tt-wrap{max-width:none!important;padding:0!important}*{box-shadow:none!important}}"}</style>
        {!prcCanUse(viewerKey) ? <MPBanner text="The pricing simulator is for team leaders, heads and the VP." /> : (
          <>
            <div role="tablist" style={{ display: "flex", gap: 6, marginBottom: 14, flexWrap: "wrap" }}>
              {tabs.map(([k, l]) => (
                <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
                  style={UI.pill(tab === k)}>{l}</button>
              ))}
            </div>
            {error && <MPBanner text={error} />}
            {!error && !store && <div style={{ fontSize: 13, color: COLORS.textMuted, padding: "20px 2px" }}>Loading the pricing data&hellip;</div>}
            {/* every tab stays mounted (hidden when not open), so inputs are kept when switching tabs */}
            {store && <div hidden={tab !== "existing"}><SimExistingTab store={store} viewer={viewer} canMargin={canMargin} showCost={showCost} initialId={initialId} costVer={costVer} month={simMonth || store.months[0]} onMonth={setSimMonth} /></div>}
            {store && <div hidden={tab !== "new"}><SimNewTab store={store} canMargin={canMargin} showCost={showCost} costVer={costVer} month={simMonth || store.months[0]} /></div>}
            {store && canCost && <div hidden={tab !== "cost"}><SimCostTab store={store} month={simMonth || store.months[0]} onMonth={setSimMonth} onChange={() => setCostVer((n) => n + 1)} /></div>}
            {store && tab === "how" && <SimHowTab store={store} canMargin={canMargin} />}
            {store && <div data-testid="sim-cost-note" style={{ fontSize: 12, color: COLORS.textFaint, marginTop: 14 }}>{showCost && store.margin !== false ? "Cost lines are shown to the VP, heads and leadership. GM2 numbers are not shown." : "Cost and margin are not shown in the simulator."}{canMargin ? " The GM2 check compares the simulated GM2 after compensation with the GM2 range, without showing the numbers." : ""}{canMargin && !showCost && PRC_SESSION && PRC_SESSION.assumed ? " Cost lines appear once the portal is told who is viewing (InsightHub passes the viewer's role)." : ""}</div>}
          </>
        )}
      </div>
    </div>
  );
}
