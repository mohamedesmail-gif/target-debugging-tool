// ============================================================================
// VP home (2026-12-13, design 1 of the VP home proposal): one page, no merchant lists. From 2026-12-19 the same page serves a head
// (filter: team leaders) and a team leader (filter: AMs and sales reps), with a 5th section "Merchants to watch" (see VpBody below).
//   Live (as before) · 1 Where we stand (targets and the previous month) · 2 Merchant activity (growers, droppers, stoppers, fresh churn,
//   churned: merchants and pickups gained / lost) · 3 Sales & AMs (top 10, every person by team) · 4 New base (sales month).
// One team filter drives sections 1 to 4. Every explanation sits behind an info icon; the cards hold numbers only.
// Data: the same scorecards as before (orgScore, leadScopeRows in m7_org.jsx / m8_lead.jsx), the merchants' own fields (mtd, ptd = the same
// days of last month, prevPicked, monthly, lastActivity, standing), DATA.prevOrg (scripts/assemble.py: last month's ASP and retention).
// ============================================================================
const VP_TEAMS5 = ["Key", "Growth - Fashion", "Growth - Cosmatics", "Growth - General Trade", "Startups"].filter((t) => LEAD_HEAD_BY_TEAM[t]);
// VP-only groups: the merchants of no AM portfolio and no sales rep (LEAD_GROUP_ROWS, m8_lead.jsx), active last month or this month.
// 2026-12-30 (issue 16): No AM and Other segments are rows too, so the five teams + the groups add up to the VP total.
// They have no targets and no AMs or sales reps, so their cards show actuals only and sections 3 and 4 have nothing for them.
const VP_GROUPS = ["Box", "No segment", "No AM", "Other segments"].filter((g) => LEAD_GROUP_ROWS.some((r) => r.seg === g));
const VP_TEAMS = VP_TEAMS5.concat(VP_GROUPS);
const vpIsGroup = (t) => VP_GROUPS.includes(t);
const VP_TEAM_LABEL = (t) => (t === "all" ? "All teams" : LEAD_TAB_LABEL[t] || t);
const VP_PACE = DATA.wdFull ? DATA.wdElapsed / DATA.wdFull : 1;   // share of the month's working days gone
const VP_PREV = DATA.prevOrg || null;
const VP_MON = (k) => { if (!k) return ""; const d = new Date(k + "-01T00:00:00Z"); return d.toLocaleString("en-US", { month: "long", timeZone: "UTC" }); };
const VP_PREV_NAME = VP_PREV ? VP_MON(VP_PREV.key) : "last month";
const vpSign = (v, d = 0) => (v == null || Number.isNaN(v) ? "—" : (v > 0 ? "+" : v < 0 ? "−" : "±") + fmt(Math.abs(v), d));
const vpPct = (v, d = 1) => (v == null || Number.isNaN(v) ? "—" : fmt(v * 100, d) + "%");

// ---- the merchants and scorecard of a team ("all" = the VP's every merchant) ----
function vpScope(team) {
  if (team === "all") return { sc: orgScore("vp", LEAD_VP_ENT), rows: leadScopeRows("vp", LEAD_VP_ENT).rows, mem: orgMembers("vp", LEAD_VP_ENT), prev: VP_PREV && VP_PREV.vp };
  if (vpIsGroup(team)) {
    const rows = LEAD_GROUP_ROWS.filter((r) => r.seg === team), pk = kpiPickups(rows);
    const R = rows.reduce((x, m) => x + (m.rev || 0), 0), D = rows.reduce((x, m) => x + (m.dl || 0), 0);
    return { group: true, sc: { pickups: { actual: pk, target: 0 }, asp: { actual: D ? R / D : null, target: null }, retention: null }, rows, mem: { ams: [], sales: [] }, prev: null };
  }
  const h = LEAD_HEAD_BY_TEAM[team];
  return { sc: orgScore("head", h), rows: leadScopeRows("head", h).rows, mem: orgMembers("head", h), prev: VP_PREV && VP_PREV.teams && VP_PREV.teams[team] };
}

// ---- merchant activity groups ----
// A stopper still has pickups this month but none in the last 3 working days (Fridays are not working days), with a pickup in the last 30 days.
const VP_STOP_FROM = (() => {
  const d = new Date(DATA.asOf + "T00:00:00Z"); let n = 0;
  while (true) { if (d.getUTCDay() !== 5) { n++; if (n === 3) break; } d.setUTCDate(d.getUTCDate() - 1); }
  return d.toISOString().slice(0, 10);   // the 3rd working day back, counting the as-of day
})();
const VP_DAY30 = (() => { const d = new Date(DATA.asOf + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() - 30); return d.toISOString().slice(0, 10); })();
const VP_MONTH_KEYS = (DATA.monthKeys || []).slice();   // jan .. last month
const VP_ACT = [
  ["grower", "Growers", COLORS.tealFill, "Average pickups per working day this month at least 15% above the same days of last month. Pickups: this month minus the same days of last month (volume gained)."],
  ["dropper", "Droppers", COLORS.amberFill, "Average pickups per working day this month at least 15% below the same days of last month, still picking up. Pickups: this month minus the same days of last month (volume lost)."],
  ["stopper", "Stoppers", COLORS.coral, "Picked up this month and in the last 30 days, but no pickup in the last 3 working days (" + NEW_DM(VP_STOP_FROM) + " to " + NEW_DM(DATA.asOf) + "). Pickups: this month minus the same days of last month."],
  ["fresh", "Fresh churn", COLORS.purple, "Picked up last month, no pickup yet this month. Pickups: their pickups in the same days of last month, lost."],
  ["churned", "Churned", COLORS.slate, "No pickup last month and none yet this month (picked up before). Pickups: their last active month, scaled to the working days gone this month, lost."],
];
// one activity rule for every view (src/kpi.js kpiActivity, issue 14): average per working day this month vs the same days of last month, 15% limit
function vpGroupOf(r) {
  return kpiActivity({ cur: r.mtd || 0, prev: r.ptd || 0, wdCur: DATA.wdElapsed, wdPrev: DATA.wdPtd, prevMonth: r.prevPicked || 0, before: !!r.lastActivity || (r.lastPk || 0) > 0,
    lastActivity: r.lastActivity, stopFrom: VP_STOP_FROM, day30: VP_DAY30, isNew: !!(r.newThisMonth || r.reactivated) });
}
function vpVolOf(r, g) {
  if (g === "fresh") return -(r.ptd || 0);
  if (g === "churned") {
    if (r.lastPk) return -r.lastPk * VP_PACE;   // parcels_picked of its last active month (scripts/build_tracker_data.py)
    for (let i = VP_MONTH_KEYS.length - 1; i >= 0; i--) { const v = (r.monthly || {})[VP_MONTH_KEYS[i]] || 0; if (v > 0) return -v * VP_PACE; }
    return 0;
  }
  return (r.mtd || 0) - (r.ptd || 0);
}
function vpActivity(rows) {
  const o = {}; VP_ACT.forEach(([k]) => (o[k] = { n: 0, v: 0 }));
  rows.forEach((r) => { const g = vpGroupOf(r); if (g && o[g]) { o[g].n++; o[g].v += vpVolOf(r, g); } });   // Stable and New or back are not shown here
  return o;
}

// ---- small pieces ----
function VpSection({ id, n, title, info, sub, right, children }) {
  return (
    <section id={id} aria-labelledby={id + "-h"} style={{ scrollMarginTop: 12, marginBottom: 30 }}>
      <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: "6px 12px", marginBottom: 12 }}>
        <h2 id={id + "-h"} style={{ margin: 0, fontSize: 18, fontWeight: 700, display: "flex", alignItems: "center" }}>{n ? n + " · " : ""}{title}{info && <InfoTip text={info} />}</h2>
        {sub && <span style={{ fontSize: 12.5, color: COLORS.textMuted }}>{sub}</span>}
        {right && <div style={{ marginLeft: "auto" }}>{right}</div>}
      </div>
      {children}
    </section>
  );
}
function VpCard({ label, info, chip, value, unit, children, testid }) {
  return (
    <div data-testid={testid} style={{ ...UI.tile, display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <span style={{ ...UI.label, display: "flex", alignItems: "center" }}>{label}{info && <InfoTip text={info} />}</span>{chip}
      </div>
      <div style={{ display: "flex", alignItems: "baseline", gap: 6, flexWrap: "wrap" }}><span style={{ ...UI.kpi, margin: 0 }}>{value}</span>{unit && <span style={{ fontSize: 12, color: COLORS.textMuted }}>{unit}</span>}</div>
      {children}
    </div>
  );
}
function VpFact({ label, value, tone }) {   // one small label + number pair inside a card
  return <div style={{ minWidth: 0 }}><div style={{ fontSize: 11.5, color: COLORS.textFaint }}>{label}</div><div style={{ fontSize: 14, fontWeight: 700, color: tone || COLORS.text, whiteSpace: "normal" }}>{value}</div></div>;
}
function VpChip({ text, good, warn }) {
  const c = good ? [COLORS.tealDim, COLORS.teal] : warn ? [COLORS.amberDim, COLORS.amber] : [COLORS.coralDim, COLORS.coral];
  return <span style={{ background: c[0], color: c[1], borderRadius: 999, padding: "2px 10px", fontSize: 11.5, fontWeight: 700, whiteSpace: "nowrap" }}>{text}</span>;
}
function VpSeg({ value, options, onChange, label }) {
  return (
    <div role="group" aria-label={label} style={{ display: "inline-flex", padding: 3, borderRadius: 999, background: COLORS.slateDim }}>
      {options.map(([k, l]) => <button key={k} aria-pressed={value === k} onClick={() => onChange(k)} style={{ border: "none", borderRadius: 999, padding: "7px 14px", minHeight: 34, fontSize: 12.5, fontWeight: 600, cursor: "pointer", background: value === k ? COLORS.navy : "transparent", color: value === k ? "#fff" : COLORS.text }}>{l}</button>)}
    </div>
  );
}
const VP_FACTS = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(112px, 1fr))", gap: "8px 12px", borderTop: `1px solid ${COLORS.panelBorder}`, paddingTop: 10 };
const VP_TH = { padding: "9px 12px", textAlign: "right", fontSize: 11.5, color: COLORS.textMuted, fontWeight: 600, whiteSpace: "nowrap", background: COLORS.card, borderBottom: `1px solid ${COLORS.panelBorder}` };
const VP_TD = { padding: "9px 12px", textAlign: "right", whiteSpace: "nowrap", borderTop: `1px solid ${COLORS.panelBorder}` };
// 2026-12-19 (second pass): a normal table again, no row cards. Headers wrap so the columns can shrink and the table fits the page
// on a computer; on a narrow screen it scrolls sideways, and its first column stays in place with a solid background (no overlap).
function VpTable({ head, children, testid, minWidth = 560 }) {
  return (
    <div className="tt-scroll-x" data-tt="scroll" style={{ ...UI.table, overflowX: "auto" }}>
      <table data-testid={testid} style={{ width: "100%", minWidth, borderCollapse: "collapse", fontSize: 12.5 }}>
        <thead><tr>{head.map((h, i) => <th key={i} scope="col" style={{ ...VP_TH, whiteSpace: "normal", verticalAlign: "bottom", textAlign: i === 0 ? "left" : VP_TH.textAlign }}>{h}</th>)}</tr></thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
const vpStatus = (actual, target) => leadStanding(actual, target, 1, false);
// run rate (src/kpi.js): the calendar month's working days; a sales rep (sales = true) the working days of this month's sales month (issue 13)
const vpRun = (actual, sales) => (sales ? kpiRunRate(actual, CAL_SALES_M.wdElapsed, CAL_SALES_M.wdFull) : kpiRunRate(actual, DATA.wdElapsed, DATA.wdFull));
const vpStatusChip = (st) => (st ? <VpChip text={st.status} good={st.status === "Achieved" || st.status === "On track"} warn={st.status === "At risk"} /> : null);

// ============================================================================
// One page for the VP, a head and a team leader (2026-12-19). A "ctx" says what the filter chips are and how to read each one:
//   VP: teams (+ Box and No segment) · head: the head's team leaders · team leader: the team leader's AMs and sales reps.
//   ctx.keys      ["all", unit keys...]       ctx.label(k)  the chip and row label
//   ctx.scope(k)  {sc, rows, mem, prev}       the scorecard, merchants, people and last month's ASP / retention of a unit
//   ctx.groups    the unit keys that people are grouped by in "Sales & AMs" (VP: the five teams; head: team leaders; team leader: one group)
//   ctx.unitOf(x) the unit key of a person row (vpPeople)   ctx.inScope(x) the person belongs to the page
//   ctx.isGroup(k) a VP-only group with no people (Box, No segment)
// ============================================================================
const VP_CTX = {
  id: "vp", keys: ["all"].concat(VP_TEAMS), label: VP_TEAM_LABEL, scope: vpScope, isGroup: vpIsGroup, groups: VP_TEAMS5,
  unitOf: (x) => x.team, inScope: () => true, chipLabel: "Team", watch: false,
  chipInfo: "Filters sections 1 to 4. All teams also counts merchants outside the five teams (Box, no segment, other segments). Box and No segment: merchants of those groups with pickups this month; they have no targets, AMs or sales reps. Live always shows every business.",
};
function leadHomeCtx(kind, ent) {
  if (kind === "head") {
    const tls = ORG.tls.filter((t) => t.headId === ent.id);
    const prev = VP_PREV && VP_PREV.teams && VP_PREV.teams[ent.team];
    // people of the head with no team leader ("Directly under the head"): their AM portfolios and sales reps' merchants, actuals only (no target row)
    const dAms = ORG.ams.filter((a) => a.headId === ent.id && !a.tlId), dSales = ORG_CAL_SALES.filter((x) => x.headId === ent.id && !x.tlId);
    const direct = dAms.length + dSales.length > 0 ? (() => {
      const rows = [], seen = new Set(), add = (r) => { if (r && !seen.has(r.id)) { seen.add(r.id); rows.push(r); } };
      dAms.forEach((a) => LEAD_ROWS.filter((r) => r.amName === a.name).forEach(add));
      dSales.forEach((x) => (x.newList || []).concat(x.cohortList || [], x.reactList || []).forEach((l) => add(LEAD_BY_ID.get(l[0]))));
      const pk = rows.reduce((q, m) => q + (m.mtd || 0), 0), R = rows.reduce((q, m) => q + (m.rev || 0), 0), D = rows.reduce((q, m) => q + (m.dl || 0), 0);
      return { sc: { pickups: { actual: pk, target: 0 }, asp: { actual: D ? R / D : null, target: null }, retention: null }, rows, mem: { ams: dAms, sales: dSales }, prev: null };
    })() : null;
    return {
      id: "head", keys: ["all"].concat(tls.map((t) => t.id), direct ? ["direct"] : []), groups: tls.map((t) => t.id).concat(direct ? ["direct"] : []), isGroup: () => false, watch: true,
      label: (k) => (k === "all" ? "All team leaders" : k === "direct" ? "Directly under the head" : (ORG_TL[k] || {}).name || k),
      scope: (k) => (k === "all" ? { sc: orgScore("head", ent), rows: leadScopeRows("head", ent).rows, mem: orgMembers("head", ent), prev }
        : k === "direct" ? direct : { sc: orgScore("tl", ORG_TL[k]), rows: leadScopeRows("tl", ORG_TL[k]).rows, mem: orgMembers("tl", ORG_TL[k]), prev: VP_PREV && VP_PREV.tls ? VP_PREV.tls[ORG_TL[k].name] || null : null }),
      unitOf: (x) => x.e.tlId || "direct", inScope: (x) => x.e.headId === ent.id, chipLabel: "Team leader",
      open: (k, nav) => (k === "direct" || !nav || !nav.can.tl(k) ? null : { label: "Open the team leader view for " + ORG_TL[k].name, go: () => nav.go("tl", k) }),
      chipInfo: "Filters sections 1 to 5. All team leaders = the whole team of the head. Live always shows the whole team.",
    };
  }
  const mem = orgMembers("tl", ent);
  const keys = mem.ams.map((a) => "am:" + a.name).concat(mem.sales.map((s) => "s:" + s.id));
  const byKey = (k) => (k.startsWith("am:") ? ORG_AM[k.slice(3)] : ORG_CAL_SALES.find((s) => "s:" + s.id === k));   // this calendar month's sales month
  return {
    id: "tl", entId: ent.id, keys: ["all"].concat(keys), groups: ["all"], isGroup: () => false, watch: true, reports: true,
    label: (k) => (k === "all" ? "Whole team" : (byKey(k) || {}).name + (k.startsWith("s:") ? " (sales)" : "")),
    scope: (k) => {
      // last month's closed figures (scripts/closed_month.py): the team leader, or the AM picked; a sales rep has none (issue 17)
      if (k === "all") return { sc: orgScore("tl", ent), rows: leadScopeRows("tl", ent).rows, mem, prev: VP_PREV && VP_PREV.tls ? VP_PREV.tls[ent.name] || null : null };
      const e = byKey(k), am = k.startsWith("am:");
      return { sc: orgScore(am ? "am" : "sales", e), rows: leadScopeRows(am ? "am" : "sales", e).rows, mem: am ? { ams: [e], sales: [] } : { ams: [], sales: [e] }, prev: am && VP_PREV && VP_PREV.ams ? VP_PREV.ams[e.name] || null : null, sales: !am };
    },
    unitOf: () => "all", inScope: (x) => x.e.tlId === ent.id, chipLabel: "Person",
    open: (k, nav) => { if (!nav) return null; const e = byKey(k); if (!e) return null;
      if (k.startsWith("am:")) return nav.can.am(e.name) ? { label: "Open the Target Tracker for " + e.name, go: () => nav.goAm(e.name) } : null;
      return nav.can.sales(e.id) ? { label: "Open the sales view for " + e.name, go: () => nav.go("sales", e.id) } : null; },
    chipInfo: "Filters sections 1 to 5: the whole team, one account manager or one sales rep (a sales rep's pickups are new pickups of the sales month). Live always shows the whole team.",
  };
}
const vpMerchStats = (rows) => ({ n: rows.length, active: kpiActive(rows), prevActive: kpiActive(rows, "prevPicked") });   // src/kpi.js

// ---- 1 · Where we stand ----
function VpTargets({ ctx, team, onTeam }) {
  const S = useMemo(() => ctx.scope(team), [ctx, team]);
  const all = useMemo(() => ctx.keys.map((t) => ({ t, ...ctx.scope(t) })), [ctx]);
  const p = S.sc.pickups, a = S.sc.asp, r = S.sc.retention;
  // last month (src/kpi.js): the same merchants of the view (today's portfolio), the same days and the full month. A sales rep's new merchants
  // have no last month to compare with: "—" (issue 2). Closed <month>: that month's own figures (scripts/closed_month.py, issues 9 and 17).
  const ptd = S.sales ? null : kpiSameDays(S.rows), prevFull = S.sales ? null : kpiPrevFull(S.rows);
  const st = leadStanding(p.actual, p.target, 1, !!S.sales), ach = p.target ? p.actual / p.target : null, run = vpRun(p.actual, !!S.sales);
  const pa = S.prev && S.prev.asp, pr = S.prev && S.prev.retention, pp = S.prev && S.prev.pickups;
  const M = vpMerchStats(S.rows);
  const isVp = ctx.id === "vp" && team === "all";
  // ASP and retention are measured on the AM portfolios of the view: last month for the same merchants (today's portfolio)
  const amNames = new Set(((S.mem && S.mem.ams) || []).map((x) => x.name)), amRows = S.rows.filter((m) => amNames.has(m.amName) && !m.vpOnly && !m.salesOnly);
  const paToday = kpiAsp(amRows, "pRev", "pDlv"), prToday = kpiRetention(amRows, "prev2Picked", "prevPicked"), aspAll = kpiAsp(S.rows);
  const tone = (d) => (d == null ? undefined : d >= 0 ? COLORS.teal : COLORS.coral);
  const scopeWord = ctx.id === "vp" ? "every merchant of the view (AM portfolios, sales reps' merchants" + (team === "all" ? ", and for the VP Box, no segment and other segments" : "") + ")" : "the portfolios of the view's AMs and the merchants of its sales reps";
  return (
    <>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 210px), 1fr))", gap: 12, marginBottom: 12 }}>
        <VpCard testid="vp-pickups" label={S.sales ? "New pickups" : "Pickups"} chip={vpStatusChip(st)} value={fmt(p.actual)} unit={p.target ? "of " + fmt(p.target) + " · " + vpPct(ach) : "no target"}
          info={"Pickups so far this month over " + scopeWord + ", against the monthly target. The black line on the bar is where the month should be today (" + DATA.wdElapsed + " of " + DATA.wdFull + " working days). " + LEAD_INFO.status + " " + VP_PREV_NAME + ", same days: the same merchants' pickups in the same days of " + VP_PREV_NAME + ". " + VP_PREV_NAME + ", full month: their pickups in all of " + VP_PREV_NAME + "."}>
          {p.target ? (
            <div role="progressbar" aria-label="Share of the monthly target" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Math.min(100, ach * 100))} style={{ position: "relative", height: 10, borderRadius: 999, background: COLORS.slateDim }}>
              <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: Math.min(100, ach * 100) + "%", borderRadius: 999, background: fillOf(st ? LEAD_STATUS_COLOR[st.status] : COLORS.navy) }} />
              <div style={{ position: "absolute", top: -4, bottom: -4, left: VP_PACE * 100 + "%", width: 2, background: COLORS.text }} />
            </div>) : null}
          <div style={VP_FACTS}>
            <VpFact label={VP_PREV_NAME + ", same days"} value={ptd == null ? "—" : fmt(ptd)} />
            <VpFact label="Change" value={ptd == null ? "—" : vpSign(p.actual - ptd) + (ptd ? " (" + vpSign(kpiChangePct(p.actual, ptd), 1) + "%)" : "")} tone={ptd == null ? undefined : tone(p.actual - ptd)} />
            <VpFact label={VP_PREV_NAME + ", full month"} value={prevFull == null ? "—" : fmt(prevFull)} />
            {!isVp && pp != null ? <VpFact label={"Closed " + VP_PREV_NAME} value={fmt(pp)} /> : null}
          </div>
        </VpCard>
        <VpCard testid="vp-runrate" label="Run rate" chip={prevFull ? <VpChip text={run >= prevFull ? "Above " + VP_PREV_NAME : "Below " + VP_PREV_NAME} good={run >= prevFull} /> : null} value={fmt(run, 0)} unit={prevFull == null ? (S.sales ? "sales month " + CAL_SALES_M.label : "") : "vs " + fmt(prevFull) + " in " + VP_PREV_NAME}
          info={"Run rate = pickups so far + average pickups per working day so far × working days left (" + Math.max(0, DATA.wdFull - DATA.wdElapsed) + " of " + DATA.wdFull + "). It is where the month ends at today's pace. Compared with the same merchants' pickups in all of " + VP_PREV_NAME + " (full month). Equal to pickups so far once the month is over."}>
          <div style={VP_FACTS}>
            <VpFact label={VP_PREV_NAME + ", full month"} value={prevFull == null ? "—" : fmt(prevFull)} />
            <VpFact label="Change" value={prevFull ? vpSign(run - prevFull) + " (" + vpSign(kpiChangePct(run, prevFull), 1) + "%)" : "—"} tone={prevFull ? tone(run - prevFull) : undefined} />
            <VpFact label="Of monthly target" value={p.target ? vpPct(run / p.target, 1) : "no target"} />
          </div>
        </VpCard>
        <VpCard testid="vp-merchants" label="Active merchants" chip={M.prevActive ? <VpChip text={M.active >= M.prevActive ? "Above " + VP_PREV_NAME : "Below " + VP_PREV_NAME} good={M.active >= M.prevActive} /> : null} value={fmt(M.active)} unit={"of " + fmt(M.n) + " in the portfolio · " + vpPct(M.n ? M.active / M.n : null, 0)}
          info={"Total portfolio: every merchant of the view (the same merchants as Pickups), active or not. Active merchants: those with at least one pickup this month so far. " + VP_PREV_NAME + ": merchants of the same portfolio with a pickup in " + VP_PREV_NAME + " (full month)." + (ctx.id === "vp" && team === "all" ? " Box, no segment and other segments hold only their merchants with pickups this month." : "")}>
          <div style={VP_FACTS}>
            <VpFact label="Total portfolio" value={fmt(M.n)} />
            <VpFact label={"Active in " + VP_PREV_NAME} value={fmt(M.prevActive)} />
            <VpFact label="Change" value={vpSign(M.active - M.prevActive)} tone={tone(M.active - M.prevActive)} />
          </div>
        </VpCard>
        <VpCard testid="vp-asp" label={isVp ? "ASP (AM portfolios)" : "ASP"} chip={a.target && a.actual != null ? <VpChip text={a.actual >= a.target ? "Above target" : "Below target"} good={a.actual >= a.target} /> : null} value={a.actual == null ? "—" : fmt(a.actual, 1)} unit={a.target ? "target " + fmt(a.target, 1) : "no target"}
          info={ORG_INFO.asp + (isVp ? " The main number counts the AM portfolios (the ASP target is theirs); All merchants counts every merchant of the company." : "") + " " + VP_PREV_NAME + ", same days: the same merchants in the same days of " + VP_PREV_NAME + " (today's portfolio). Closed " + VP_PREV_NAME + ": that month's own figure, with that month's portfolios."}>
          <div style={VP_FACTS}>
            <VpFact label="vs target" value={a.target && a.actual != null ? vpSign(a.actual - a.target, 1) : "—"} tone={a.target && a.actual != null ? tone(a.actual - a.target) : undefined} />
            {isVp ? <VpFact label="All merchants" value={aspAll == null ? "—" : fmt(aspAll, 1)} /> : <VpFact label={VP_PREV_NAME + ", same days"} value={paToday == null ? "—" : fmt(paToday, 1)} />}
            <VpFact label={"Closed " + VP_PREV_NAME} value={pa == null ? "—" : fmt(pa, 1)} />
            <VpFact label="Change" value={pa == null || a.actual == null ? "—" : vpSign(a.actual - pa, 1)} tone={pa == null || a.actual == null ? undefined : tone(a.actual - pa)} />
          </div>
        </VpCard>
        <VpCard testid="vp-retention" label="Retention rate" chip={r && r.target != null ? <VpChip text={r.actual >= r.target ? "Above target" : "Below target"} good={r.actual >= r.target} /> : null} value={r ? vpPct(r.actual) : "—"} unit={r && r.target != null ? "target " + vpPct(r.target) : "no target"}
          info={ORG_INFO.retention + " " + VP_PREV_NAME + ": the same merchants (today's portfolio), active two months ago and again last month. Closed " + VP_PREV_NAME + ": that month's own figure, with that month's portfolios. Provisional until month end."}>
          <div style={VP_FACTS}>
            <VpFact label="vs target" value={r && r.target != null ? vpSign((r.actual - r.target) * 100, 1) + " pt" : "—"} tone={r && r.target != null ? tone(r.actual - r.target) : undefined} />
            <VpFact label={VP_PREV_NAME} value={prToday == null ? "—" : vpPct(prToday.actual)} />
            <VpFact label={"Closed " + VP_PREV_NAME} value={pr == null ? "—" : vpPct(pr)} />
            <VpFact label="Change" value={pr == null || !r ? "—" : vpSign((r.actual - pr) * 100, 1) + " pt"} tone={pr == null || !r ? undefined : tone(r.actual - pr)} />
          </div>
        </VpCard>
      </div>
      <VpTable testid="vp-team-targets" head={[ctx.chipLabel, "Pickups so far", "Of target", VP_PREV_NAME + ", same days", "Change", "Run rate vs " + VP_PREV_NAME + " full month", "Total portfolio", "Active merchants", "ASP vs target", "Retention vs target"]} minWidth={720}>
        {all.map((x) => {
          const pp = x.sc.pickups, aa = x.sc.asp, rr = x.sc.retention, s2 = leadStanding(pp.actual, pp.target, 1, !!x.sales), pt = x.sales ? 0 : kpiSameDays(x.rows);
          const pf = x.sales ? 0 : kpiPrevFull(x.rows), rn = vpRun(pp.actual, !!x.sales), mm = vpMerchStats(x.rows);   // a sales rep: sales-month run rate, no last month (issues 2, 13)
          const sel = x.t === team;
          return (
            <tr key={x.t} style={{ background: sel ? COLORS.slateDim : undefined }}>
              <th scope="row" style={{ ...VP_TD, textAlign: "left", whiteSpace: "normal" }}><button onClick={() => onTeam(x.t)} aria-pressed={sel} style={{ background: "none", border: "none", padding: 0, font: "inherit", fontWeight: x.t === "all" ? 700 : 600, color: COLORS.navy, cursor: "pointer", textDecoration: "underline", textUnderlineOffset: 2, textAlign: "left" }}>{ctx.label(x.t)}</button></th>
              <td style={VP_TD}>{fmt(pp.actual)}</td>
              <td style={VP_TD}>{pp.target ? <span style={{ display: "inline-flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>{vpPct(pp.actual / pp.target)}{vpStatusChip(s2)}</span> : "—"}</td>
              <td style={{ ...VP_TD, color: COLORS.textMuted }}>{fmt(pt)}</td>
              <td style={{ ...VP_TD, fontWeight: 600, color: tone(pp.actual - pt) }}>{pt ? vpSign(((pp.actual / pt) - 1) * 100, 1) + "%" : "—"}</td>
              <td style={{ ...VP_TD, color: pf ? tone(rn - pf) : undefined }}>{fmt(rn, 0)}{pf ? " (" + vpSign((rn / pf - 1) * 100, 1) + "%)" : ""}</td>
              <td style={VP_TD}>{fmt(mm.n)}</td>
              <td style={VP_TD}>{fmt(mm.active)}{mm.n ? " (" + vpPct(mm.active / mm.n, 0) + ")" : ""}</td>
              <td style={{ ...VP_TD, color: aa.target && aa.actual != null ? tone(aa.actual - aa.target) : undefined }}>{aa.actual == null ? "—" : fmt(aa.actual, 1) + (aa.target ? " (" + vpSign(aa.actual - aa.target, 1) + ")" : "")}</td>
              <td style={{ ...VP_TD, color: rr && rr.target != null ? tone(rr.actual - rr.target) : undefined }}>{rr ? vpPct(rr.actual) + (rr.target != null ? " (" + vpSign((rr.actual - rr.target) * 100, 1) + ")" : "") : "—"}</td>
            </tr>);
        })}
      </VpTable>
    </>
  );
}

// ---- 2 · Merchant activity ----
function VpActivity({ ctx, team }) {
  const [mode, setMode] = useState("pk");
  const S = useMemo(() => vpActivity(ctx.scope(team).rows), [ctx, team]);
  const rowsAll = useMemo(() => ctx.keys.map((t) => ({ t, a: vpActivity(ctx.scope(t).rows) })), [ctx]);
  const pk = mode === "pk", net = VP_ACT.reduce((x, [k]) => x + S[k].v, 0);
  const vcol = (v) => (v > 0.5 ? COLORS.teal : v < -0.5 ? COLORS.coral : COLORS.text);
  return (
    <>
      <div style={{ marginBottom: 12 }}><VpSeg label="Show" value={mode} onChange={setMode} options={[["pk", "Pickups"], ["n", "Merchants"]]} /></div>
      <div className="tt-kpis" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 170px), 1fr))", gap: 12, marginBottom: 12 }}>
        {VP_ACT.map(([k, l, c, info]) => (
          <VpCard key={k} testid={"vp-act-" + k} label={<span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><span aria-hidden="true" style={{ width: 9, height: 9, borderRadius: 3, background: c }} />{l}</span>} info={info}
            value={pk ? <span style={{ color: vcol(S[k].v) }}>{vpSign(Math.round(S[k].v))}</span> : fmt(S[k].n)} unit={pk ? fmt(S[k].n) + " merchants" : vpSign(Math.round(S[k].v)) + " pickups"} />
        ))}
        <VpCard testid="vp-act-net" label="Net change" info="Pickups gained by growers minus pickups lost by the other four groups (stoppers can go either way). Stable, new and reactivated merchants are not in these groups."
          value={<span style={{ color: vcol(net) }}>{vpSign(Math.round(net))}</span>} unit={fmt(VP_ACT.reduce((x, [k]) => x + S[k].n, 0)) + " merchants"} />
      </div>
      <VpTable testid="vp-act-table" head={[ctx.chipLabel].concat(VP_ACT.map(([, l]) => l), [pk ? "Net change" : "In these groups"])}>
        {rowsAll.map(({ t, a }) => {
          const n = VP_ACT.reduce((x, [k]) => x + a[k].n, 0), v = VP_ACT.reduce((x, [k]) => x + a[k].v, 0);
          return (
            <tr key={t} style={{ background: t === team ? COLORS.slateDim : undefined }}>
              <th scope="row" style={{ ...VP_TD, textAlign: "left", fontWeight: t === "all" ? 700 : 600, whiteSpace: "normal" }}>{ctx.label(t)}</th>
              {VP_ACT.map(([k]) => <td key={k} style={{ ...VP_TD, color: pk ? vcol(a[k].v) : undefined }}>{pk ? vpSign(Math.round(a[k].v)) : fmt(a[k].n)}</td>)}
              <td style={{ ...VP_TD, fontWeight: 700, color: pk ? vcol(v) : undefined }}>{pk ? vpSign(Math.round(v)) : fmt(n)}</td>
            </tr>);
        })}
      </VpTable>
    </>
  );
}

// ---- 3 · Sales & AMs ----
function vpPeople(kind) {
  const list = kind === "am" ? ORG.ams : ORG_CAL_SALES;   // this calendar month's sales month
  return list.map((e) => {
    const sc = orgScore(kind === "am" ? "am" : "sales", e), p = sc.pickups, st = vpStatus(p.actual, p.target);
    const pace = p.target ? p.actual / (p.target * (kind === "am" ? VP_PACE : (CAL_SALES_M.wdFull ? CAL_SALES_M.wdElapsed / CAL_SALES_M.wdFull : 1))) : null;
    return { e, team: e.team, name: e.name, actual: p.actual, target: p.target, pace, st, extra: kind === "am" ? (sc.retention ? vpPct(sc.retention.actual) : "—") : fmt(sc.g.newMerchants + (sc.g.reactMerchants || 0)) };
  });
}
function VpGroupNote({ team, what }) {
  return <div data-testid="vp-group-note" style={{ ...UI.tile, color: COLORS.textMuted, fontSize: 13 }}>{team} has no {what}: its merchants sit outside the five teams. Pick another team, or All teams.</div>;
}
function VpPeople({ ctx, team, nav }) {
  if (ctx.isGroup(team)) return <VpGroupNote team={team} what="account managers or sales reps" />;
  return <VpPeopleBody ctx={ctx} team={team} nav={nav} />;
}
function VpPeopleBody({ ctx, team, nav }) {
  const [kind, setKind] = useState("am");
  const [open, setOpen] = useState(ctx.id === "tl" ? { all: true } : {});
  const P = useMemo(() => ({ am: vpPeople("am").filter(ctx.inScope), sales: vpPeople("sales").filter(ctx.inScope) }), [ctx]);
  const list = P[kind];
  const pick = (x) => team === "all" || (ctx.id === "tl" ? (kind === "am" ? "am:" + x.name : "s:" + x.e.id) === team : ctx.unitOf(x) === team);
  const top = list.filter(pick).filter((x) => x.pace != null).sort((a, b) => b.pace - a.pace).slice(0, 10);
  const grp = (s) => (!s ? "none" : s.status === "Achieved" || s.status === "On track" ? "on" : s.status === "At risk" ? "risk" : "beh");
  const COL = { on: [COLORS.tealDim, COLORS.teal], risk: [COLORS.amberDim, COLORS.amber], beh: [COLORS.coralDim, COLORS.coral] };
  const isAm = kind === "am";
  const gLabel = (g) => (ctx.id === "tl" ? (isAm ? "Account managers" : "Sales reps") : ctx.label(g));
  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10, marginBottom: 12 }}>
        <VpSeg label="People" value={kind} onChange={setKind} options={[["sales", "Sales reps"], ["am", "Account managers"]]} />
        {nav && nav.can && (isAm ? nav.scope.ams.size : nav.scope.sales.size) > 0 && <button onClick={() => nav.go(isAm ? "am" : "sales")} style={UI.btnSmall}>Open the {isAm ? "AMs" : "Sales"} view<ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" /></button>}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "flex-start" }}>
        <div style={{ flex: "999 1 520px", minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 8, display: "flex", alignItems: "center" }}>Top 10 · {ctx.label(team)}<InfoTip text={(isAm ? "Account managers, ranked by pickups against their monthly target at today's pace" : "Sales reps, ranked by new pickups (new merchants and reactivations) against their monthly target at today's pace") + " (100% = exactly on pace; " + LEAD_INFO.status + ")"} /></div>
          <VpTable testid="vp-top10" minWidth={560} head={["#", "Name", "Team", "Of target (pace)", isAm ? "Pickups" : "New pickups", isAm ? "Retention" : "New merchants"]}>
            {top.map((x, i) => (
              <tr key={x.name}>
                <td style={{ ...VP_TD, textAlign: "left", color: COLORS.textMuted, fontWeight: 700 }}>{i + 1}</td>
                <th scope="row" style={{ ...VP_TD, textAlign: "left", fontWeight: 600, whiteSpace: "normal" }}>{x.name}</th>
                <td style={{ ...VP_TD, textAlign: "left", color: COLORS.textMuted, whiteSpace: "normal" }}>{ctx.id === "head" ? ctx.label(ctx.unitOf(x)) : VP_TEAM_LABEL(x.team)}</td>
                <td style={{ ...VP_TD }}><span style={{ display: "inline-flex", alignItems: "center", gap: 8, minWidth: 150 }}><span style={{ flex: 1, height: 8, borderRadius: 999, background: COLORS.slateDim, position: "relative" }}><span style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: Math.min(100, x.pace / 1.5 * 100) + "%", borderRadius: 999, background: fillOf((COL[grp(x.st)] || COL.beh)[1]) }} /></span><b>{vpPct(x.pace, 0)}</b></span></td>
                <td style={VP_TD}>{fmt(x.actual)}</td>
                <td style={VP_TD}>{x.extra}</td>
              </tr>))}
          </VpTable>
        </div>
        <div style={{ flex: "1 1 400px", minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 8, display: "flex", alignItems: "center" }}>{isAm ? "All AMs" : "All sales reps"}{ctx.id === "tl" ? "" : " by " + ctx.chipLabel.toLowerCase()}<InfoTip text="Click a row to open it: each person's pace sits under their status (on track includes achieved; at risk = run rate within 10% below the target; behind = further below)." /></div>
          <VpTable testid="vp-people-teams" minWidth={340} head={[ctx.id === "tl" ? "People" : ctx.chipLabel, "On track", "At risk", "Behind"]}>
            {ctx.groups.map((t) => {
              const L = list.filter((x) => ctx.id === "tl" || ctx.unitOf(x) === t).sort((a, b) => (b.pace || 0) - (a.pace || 0)), o = !!open[t], cnt = (g) => L.filter((x) => grp(x.st) === g).length;
              if (!L.length) return null;
              return (
                <React.Fragment key={t}>
                  <tr style={{ background: t === team ? COLORS.slateDim : undefined }}>
                    <th scope="row" style={{ ...VP_TD, textAlign: "left", whiteSpace: "normal" }}><button data-testid={"vp-team-" + t} aria-expanded={o} onClick={() => setOpen((s) => ({ ...s, [t]: !s[t] }))} style={{ background: "none", border: "none", padding: "4px 0", minHeight: 32, font: "inherit", fontWeight: 600, color: COLORS.navy, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6, textAlign: "left" }}><span aria-hidden="true" style={{ width: 12, color: COLORS.textMuted }}>{o ? "▾" : "▸"}</span>{gLabel(t)} <span style={{ fontWeight: 400, color: COLORS.textMuted }}>({L.length})</span></button></th>
                    <td style={{ ...VP_TD, color: COLORS.teal, fontWeight: 700 }}>{cnt("on")}</td>
                    <td style={{ ...VP_TD, color: COLORS.amber, fontWeight: 700 }}>{cnt("risk")}</td>
                    <td style={{ ...VP_TD, color: COLORS.coral, fontWeight: 700 }}>{cnt("beh")}</td>
                  </tr>
                  {o && L.map((x) => (
                    <tr key={x.name} data-testid="vp-person" style={{ background: COLORS.card }}>
                      <th scope="row" style={{ ...VP_TD, textAlign: "left", fontWeight: 400, paddingLeft: 30, whiteSpace: "normal" }}>{x.name} <span style={{ color: COLORS.textMuted }}>· {fmt(x.actual)}</span></th>
                      {["on", "risk", "beh"].map((g) => <td key={g} style={VP_TD}>{grp(x.st) === g ? <span style={{ background: COL[g][0], color: COL[g][1], borderRadius: 999, padding: "1px 8px", fontWeight: 700 }}>{vpPct(x.pace, 0)}</span> : null}</td>)}
                    </tr>))}
                </React.Fragment>);
            })}
          </VpTable>
        </div>
      </div>
    </>
  );
}

// ---- 4 · New base ----
function vpNewBase(S) {
  const sales = S.mem.sales;
  const z = { n: 0, picked: 0, target: 0, rev: 0, dlv: 0, aspWT: 0, aspW: 0 };
  const ids = new Set();
  sales.forEach((s) => {
    z.n += (s.a.newMerchants || 0) + (s.a.reactMerchants || 0); z.picked += s.a.newPicked || 0; z.target += s.t.newPickups || 0; z.rev += s.a.newRevenue || 0; z.dlv += s.a.newDelivered || 0;
    if (s.t.asp && s.t.newPickups) { z.aspWT += s.t.asp * s.t.newPickups; z.aspW += s.t.newPickups; }
    (s.newList || []).concat(s.reactList || []).forEach((x) => ids.add(x[0]));
  });
  // share of pickups (issue 18): new base pickups ÷ every pickup of the view's merchants in the same days (the sales month so far, from the 25th)
  const total = S.rows.reduce((x, m) => x + (m.smPicked != null ? m.smPicked : m.mtd || 0), 0);
  const R = S.rows.reduce((x, m) => x + (m.rev || 0), 0), D = S.rows.reduce((x, m) => x + (m.dl || 0), 0);
  const r = S.rows.filter((m) => ids.has(m.id)).reduce((x, m) => x + (m.rev || 0), 0), d = S.rows.filter((m) => ids.has(m.id)).reduce((x, m) => x + (m.dl || 0), 0);
  const aspAll = D ? R / D : null, aspWithout = D - d > 0 ? (R - r) / (D - d) : null;
  const contrib = aspAll != null && aspWithout != null ? aspAll - aspWithout : null;
  return { ...z, asp: z.dlv ? z.rev / z.dlv : null, aspT: z.aspW ? z.aspWT / z.aspW : null, share: total ? z.picked / total : null, total, aspAll, contrib, contribPct: contrib != null && aspWithout ? contrib / aspWithout : null };
}
function VpNewBase({ ctx, team }) {
  if (ctx.isGroup(team)) return <VpGroupNote team={team} what="sales reps, so no new base" />;
  return <VpNewBaseBody ctx={ctx} team={team} />;
}
function VpNewBaseBody({ ctx, team }) {
  const N = useMemo(() => vpNewBase(ctx.scope(team)), [ctx, team]);
  const all = useMemo(() => ctx.keys.filter((k) => !ctx.isGroup(k) && !(ctx.id === "tl" && k.startsWith("am:"))).map((t) => ({ t, x: vpNewBase(ctx.scope(t)) })), [ctx]);
  const salesPace = CAL_SALES_M.wdFull ? CAL_SALES_M.wdElapsed / CAL_SALES_M.wdFull : 1;
  const achTone = (x) => (!x.target ? undefined : x.picked / x.target >= salesPace ? COLORS.teal : x.picked / x.target >= 0.9 * salesPace ? COLORS.amber : COLORS.coral);
  const t = (v) => (v == null ? undefined : v >= 0 ? COLORS.teal : COLORS.coral);
  return (
    <>
      <div className="tt-kpis" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 170px), 1fr))", gap: 12, marginBottom: 12 }}>
        <VpCard testid="vp-nb-merchants" label="New merchants" info={"New merchants and reactivations of the sales reps of the view in the sales month " + CAL_SALES_M.label + ": " + CAL_SALES_NEW_PHRASE + "."} value={fmt(N.n)} />
        <VpCard testid="vp-nb-pickups" label="Pickups" info={"Their pickups " + CAL_SALES_PERIOD + ", against the sales reps' new-pickups targets."} value={<span style={{ color: achTone(N) }}>{fmt(N.picked)}</span>} unit={N.target ? vpPct(N.picked / N.target, 0) + " of " + fmt(N.target) : "no target"} />
        <VpCard testid="vp-nb-share" label="Share of pickups" info={"New base pickups ÷ every pickup of the view's merchants in the same days (" + CAL_SALES_PERIOD + ", so far)."} value={vpPct(N.share, 2)} unit={"of " + fmt(N.total)} />
        <VpCard testid="vp-nb-revenue" label="Revenue" info="Delivery revenue of the new base (EGP), the same revenue its ASP uses." value={fmt(N.rev)} unit="EGP" />
        <VpCard testid="vp-nb-asp" label="ASP" info="New base revenue ÷ delivered parcels. Target: the sales reps' ASP targets, weighted by their new-pickups targets." value={N.asp == null ? "—" : fmt(N.asp, 1)} unit={N.aspT ? "target " + fmt(N.aspT, 1) : "no target"} />
        <VpCard testid="vp-nb-contrib" label="ASP contribution" info="How much the new base moves the ASP of the view: the ASP of all its merchants minus their ASP without the new base, in EGP and as a share of that ASP." value={<span style={{ color: t(N.contrib) }}>{N.contrib == null ? "—" : vpSign(N.contrib, 2)}</span>} unit={N.contribPct == null ? "" : "EGP · " + vpSign(N.contribPct * 100, 2) + "%"} />
      </div>
      <VpTable testid="vp-nb-table" head={[ctx.chipLabel, "New merchants", "Pickups", "Of target", "Share of pickups", "Revenue (EGP)", "ASP vs target", "ASP contribution"]}>
        {all.map(({ t: k, x }) => (
          <tr key={k} style={{ background: k === team ? COLORS.slateDim : undefined }}>
            <th scope="row" style={{ ...VP_TD, textAlign: "left", fontWeight: k === "all" ? 700 : 600, whiteSpace: "normal" }}>{ctx.label(k)}</th>
            <td style={VP_TD}>{fmt(x.n)}</td>
            <td style={VP_TD}>{fmt(x.picked)}</td>
            <td style={{ ...VP_TD, fontWeight: 600, color: achTone(x) }}>{x.target ? vpPct(x.picked / x.target, 0) : "—"}</td>
            <td style={VP_TD}>{vpPct(x.share, 2)}</td>
            <td style={VP_TD}>{fmt(x.rev)}</td>
            <td style={{ ...VP_TD, color: x.aspT && x.asp != null ? t(x.asp - x.aspT) : undefined }}>{x.asp == null ? "—" : fmt(x.asp, 1) + (x.aspT ? " (" + vpSign(x.asp - x.aspT, 1) + ")" : "")}</td>
            <td style={{ ...VP_TD, fontWeight: 600, color: t(x.contrib) }}>{x.contrib == null ? "—" : vpSign(x.contrib, 2) + " (" + vpSign((x.contribPct || 0) * 100, 2) + "%)"}</td>
          </tr>))}
      </VpTable>
    </>
  );
}

// ---- 5 · Merchants to watch (heads and team leaders only; the VP view has no merchant lists) ----
function VpWatch({ ctx, team }) {
  const rows = useMemo(() => ctx.scope(team).rows.filter((m) => (m.mtd || 0) > 0 || (m.ptd || 0) > 0).map((m) => ({ m, d: (m.mtd || 0) - (m.ptd || 0) })), [ctx, team]);
  const up = rows.filter((x) => x.d > 0).sort((a, b) => b.d - a.d).slice(0, 10), down = rows.filter((x) => x.d < 0).sort((a, b) => a.d - b.d).slice(0, 10);
  const list = (title, L, testid) => (
    <div style={{ flex: "1 1 420px", minWidth: 0 }}>
      <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 8 }}>{title}</div>
      <VpTable testid={testid} minWidth={420} head={["Merchant", "Pickups", VP_PREV_NAME + ", same days", "Change"]}>
        {L.map((x, i) => (
          <tr key={x.m.id}>
            <th scope="row" style={{ ...VP_TD, textAlign: "left", fontWeight: 600, whiteSpace: "normal" }}><span style={{ color: COLORS.textMuted, marginRight: 6 }}>{i + 1}</span>{x.m.name}<div style={{ fontSize: 11.5, fontWeight: 400, color: COLORS.textMuted }}>{x.m.amName}</div></th>
            <td style={VP_TD}>{fmt(x.m.mtd || 0)}</td>
            <td style={{ ...VP_TD, color: COLORS.textMuted }}>{fmt(x.m.ptd || 0)}</td>
            <td style={{ ...VP_TD, fontWeight: 700, color: x.d >= 0 ? COLORS.teal : COLORS.coral }}>{vpSign(x.d)}{x.m.ptd ? <div style={{ fontSize: 11.5, fontWeight: 600 }}>{vpSign((x.d / x.m.ptd) * 100, 1) + "%"}</div> : null}</td>
          </tr>))}
      </VpTable>
    </div>);
  return <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "flex-start" }}>{list("Top 10 by pickups gained", up, "vp-watch-up")}{list("Top 10 by pickups lost", down, "vp-watch-down")}</div>;
}

// ---- the page body, shared by the VP, a head and a team leader ----
// Targets: when the table was loaded (everyone), the rows left out by the range check and the totals that do not add up (VP only).
// Report only: the page never changes a target; the targets owner corrects the table (KPI fix issues 8 and 21, scripts/build_org.py).
function VpTargetsNote({ ctx }) {
  const issues = ctx.id === "vp" ? ORG.targetIssues || [] : [], checks = ctx.id === "vp" ? ORG.targetChecks || [] : [];
  const when = ORG.targetsLoadedAt ? String(ORG.targetsLoadedAt).slice(0, 16) : null;
  if (!when && !issues.length && !checks.length) return null;
  return (
    <div data-testid="vp-targets-note" style={{ fontSize: 12, color: COLORS.textMuted, marginTop: 10, lineHeight: 1.5 }}>
      {when ? "Targets: public.commercial_monthly_targets, loaded " + when + ". " : ""}
      {issues.length ? <span style={{ color: COLORS.coral }}>{issues.length + " target row" + (issues.length > 1 ? "s" : "") + " left out until corrected in the table: " + issues.map((x) => x.name + ", " + x.type + " " + x.value + " (must be " + x.rule + ")").join("; ") + ". "}</span> : null}
      {checks.length ? <span>{"Target totals that do not add up: " + checks.map((c) => c.who + " " + fmt(c.target) + " vs " + fmt(c.sum) + (c.kind === "head-sales" ? " (fresh pickups, sales reps)" : c.kind === "tl-ams" ? " (team leader vs AMs)" : " (head vs AMs)")).join("; ") + "."}</span> : null}
    </div>
  );
}
function VpBody({ ctx, nav, liveKind, liveEnt, idp = "vp" }) {
  const [team, setTeam] = useState("all");
  const sel = ctx.keys.includes(team) ? team : "all";
  const go = (id) => { try { const el = document.getElementById(id); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (e) { /* no layout in tests */ } };
  const secs = [[idp + "-live", "Live"], [idp + "-targets", "Where we stand"], [idp + "-activity", "Merchant activity"], [idp + "-people", ctx.id === "tl" ? "My team" : "Sales & AMs"], [idp + "-newbase", "New base"]].concat(ctx.watch ? [[idp + "-watch", "Merchants to watch"]] : [], ctx.reports ? [[idp + "-reports", "Reports"]] : []);
  const nm = ctx.label(sel);
  return (
    <>
      <nav aria-label="Sections" style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 16 }}>
        {secs.map(([id, l], i) => <button key={id} data-testid={"vp-go-" + id} onClick={() => go(id)} style={{ ...UI.pill(false), flex: "0 0 auto" }}>{i ? i + " · " : ""}{l}</button>)}
      </nav>
      <VpSection id={idp + "-live"} title="Live" info={ctx.id === "vp" ? "Every business in the live table, all teams. Not filtered by the team filter." : "Parcels created and picked up today for the whole team. Not filtered by the " + ctx.chipLabel.toLowerCase() + " filter."}><LiveSection kind={liveKind} ent={liveEnt} /></VpSection>
      {/* the filter chips scroll sideways on one line, as before (2026-12-19) */}
      <div role="group" aria-label={ctx.chipLabel} className="tt-scroll-x" data-tt="scroll" style={{ display: "flex", alignItems: "center", gap: 6, whiteSpace: "nowrap", padding: "10px 12px", marginBottom: 20, background: COLORS.card, border: `1px solid ${COLORS.panelBorder}`, borderRadius: THEME.radius.tile }}>
        <span style={{ ...UI.label, marginRight: 4, display: "inline-flex", alignItems: "center" }}>{ctx.chipLabel}<InfoTip text={ctx.chipInfo} /></span>
        {ctx.keys.map((t) => <button key={t} data-testid={"vp-chip-" + t} aria-pressed={sel === t} onClick={() => setTeam(t)} style={{ ...UI.pill(sel === t), flex: "0 0 auto" }}>{ctx.label(t)}</button>)}
      </div>
      {sel !== "all" && ctx.open && (() => { const o = ctx.open(sel, nav); return o ? <div style={{ margin: "-8px 0 18px" }}><button data-testid="vp-open-unit" onClick={o.go} style={{ ...UI.btnSmall, color: COLORS.navy }}>{o.label}<ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" /></button></div> : null; })()}
      <VpSection id={idp + "-targets"} n={1} title="Where we stand" sub={nm} info={"Against the monthly targets and against " + VP_PREV_NAME + ". Click a row in the table to filter the page."}><VpTargets ctx={ctx} team={sel} onTeam={setTeam} /><VpTargetsNote ctx={ctx} /></VpSection>
      <VpSection id={idp + "-activity"} n={2} title="Merchant activity" sub={nm + " · as of " + NEW_DM(DATA.asOf)} info={"Merchants in each group and the pickups they gained or lost this month against the same days of " + VP_PREV_NAME + ". Updated with every daily refresh. A merchant is in one group only."}><VpActivity ctx={ctx} team={sel} /></VpSection>
      <VpSection id={idp + "-people"} n={3} title={ctx.id === "tl" ? "My team" : "Sales & AMs"} sub={nm} info="Top 10 by pace against target, and every person with their status."><VpPeople ctx={ctx} team={sel} nav={nav} /></VpSection>
      <VpSection id={idp + "-newbase"} n={4} title="New base" sub={nm + " · sales month " + CAL_SALES_M.label} info={"New merchants and reactivations of the sales month " + CAL_SALES_M.label + " (" + CAL_SALES_PERIOD + "), against " + CAL_SALES_M.label + " targets. This is the only part of the page on the sales month (25th to 24th); the rest is the calendar month. From the 25th the sales views show the next sales month; this page keeps the sales month of its calendar month."}><VpNewBase ctx={ctx} team={sel} /></VpSection>
      {ctx.watch && <VpSection id={idp + "-watch"} n={5} title="Merchants to watch" sub={nm} info={"The merchants with the biggest change in pickups this month against the same days of " + VP_PREV_NAME + "."}><VpWatch ctx={ctx} team={sel} /></VpSection>}
      {ctx.reports && <VpSection id={idp + "-reports"} n={6} title="Reports" sub={nm + " · " + CUR_MONTH_NAME + " to date"} info="The same reports as the AMs and Sales views, on the merchants of the filter above (the whole team, or one person). Click a report to open or close it. Build your own report to keep your settings; it is saved in this browser, for you."><TeamReports ctx={ctx} team={sel} /></VpSection>}
    </>
  );
}

// ---- the VP page ----
function VpHome({ nav }) {
  return (
    <LeadShell nav={nav} current="vp">
      <div data-testid="vp-home">
        <div style={{ ...UI.eyebrow, marginBottom: 6 }}>{DATA.month} · data to {NEW_DM(DATA.asOf)}</div>
        <h1 style={{ ...UI.title, margin: "0 0 12px", display: "flex", alignItems: "center" }}>{ORG.vp.name}<InfoTip text={"VP home: the company at a glance. " + ORG.heads.length + " teams, " + ORG.tls.length + " team leaders, " + ORG.ams.length + " AMs and " + ORG.sales.length + " sales reps. " + DATA.wdElapsed + " of " + DATA.wdFull + " working days gone. No merchant lists here: the Heads, Team leaders, Sales and AMs views have them."} /></h1>
        <VpBody ctx={VP_CTX} nav={nav} liveKind="vp" liveEnt={LEAD_VP_ENT} />
      </div>
    </LeadShell>
  );
}
// ---- a head's or a team leader's page (inside the Heads tabs or the team leader screen) ----
function LeadHome({ kind, ent, nav }) {
  const ctx = useMemo(() => leadHomeCtx(kind, ent), [kind, ent]);
  return <div data-testid={kind === "head" ? "head-home" : "tl-home"}><VpBody key={ent.id} ctx={ctx} nav={nav} liveKind={kind} liveEnt={ent} idp={kind} /></div>;
}
