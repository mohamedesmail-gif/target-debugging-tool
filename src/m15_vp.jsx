// ============================================================================
// VP home (2026-12-13, design 1 of the VP home proposal): one page, no merchant lists.
//   Live (as before) · 1 Where we stand (targets and the previous month) · 2 Merchant activity (growers, droppers, stoppers, fresh churn,
//   churned: merchants and pickups gained / lost) · 3 Sales & AMs (top 10, every person by team) · 4 New base (sales month).
// One team filter drives sections 1 to 4. Every explanation sits behind an info icon; the cards hold numbers only.
// Data: the same scorecards as before (orgScore, leadScopeRows in m7_org.jsx / m8_lead.jsx), the merchants' own fields (mtd, ptd = the same
// days of last month, prevPicked, monthly, lastActivity, standing), DATA.prevOrg (scripts/assemble.py: last month's ASP and retention).
// ============================================================================
const VP_TEAMS5 = ["Key", "Growth - Fashion", "Growth - Cosmatics", "Growth - General Trade", "Startups"].filter((t) => LEAD_HEAD_BY_TEAM[t]);
// 2026-12-19: Box and No segment as two more filters (VP-only groups of merchants outside the five teams, with pickups this month).
// They have no targets and no AMs or sales reps, so their cards show actuals only and sections 3 and 4 have nothing for them.
const VP_GROUPS = ["Box", "No segment"].filter((g) => LEAD_EXTRA_ROWS.some((r) => r.seg === g));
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
    const rows = LEAD_EXTRA_ROWS.filter((r) => r.seg === team), pk = rows.reduce((x, m) => x + (m.mtd || 0), 0);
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
function vpGroupOf(r) {
  if (r.standing === "Churned") return (r.prevPicked || 0) > 0 ? "fresh" : "churned";
  if (r.standing !== "Grower" && r.standing !== "Dropper" && r.standing !== "Stable") return null;   // new, reactivation, not activated yet
  if ((r.mtd || 0) > 0 && r.lastActivity && r.lastActivity < VP_STOP_FROM && r.lastActivity >= VP_DAY30) return "stopper";
  return r.standing === "Grower" ? "grower" : r.standing === "Dropper" ? "dropper" : null;
}
function vpVolOf(r, g) {
  if (g === "fresh") return -(r.ptd || 0);
  if (g === "churned") {
    for (let i = VP_MONTH_KEYS.length - 1; i >= 0; i--) { const v = (r.monthly || {})[VP_MONTH_KEYS[i]] || 0; if (v > 0) return -v * VP_PACE; }
    return 0;
  }
  return (r.mtd || 0) - (r.ptd || 0);
}
function vpActivity(rows) {
  const o = {}; VP_ACT.forEach(([k]) => (o[k] = { n: 0, v: 0 }));
  rows.forEach((r) => { const g = vpGroupOf(r); if (g) { o[g].n++; o[g].v += vpVolOf(r, g); } });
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
// 2026-12-19: no sideways scroll. When the box is narrower than the table needs (minWidth), each row shows as a small card with the
// column name above each value (CSS .tt-cards in src/theme.js). The column names are copied onto the cells after each render.
function useNarrow(ref, min) {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const check = (w) => { if (w > 0) setNarrow(w < min); };
    check(el.clientWidth);
    if (typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver((e) => check(e[0].contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [min]);
  return narrow;
}
function useCellLabels(ref, head) {
  useEffect(() => {
    const t = ref.current && ref.current.querySelector("table");
    if (!t || !t.tBodies[0]) return;
    Array.from(t.tBodies[0].rows).forEach((r) => Array.from(r.cells).forEach((c, i) => { if (typeof head[i] === "string") c.setAttribute("data-label", head[i]); }));
  });
}
function VpTable({ head, children, testid, minWidth = 720 }) {
  const ref = useRef(null), narrow = useNarrow(ref, minWidth);
  useCellLabels(ref, head);
  return (
    <div ref={ref} className={narrow ? "tt-cards" : undefined} data-layout={narrow ? "cards" : "table"} style={{ ...UI.table }}>
      <table data-testid={testid} style={{ width: "100%", minWidth: narrow ? 0 : minWidth, borderCollapse: "collapse", fontSize: 12.5 }}>
        <thead><tr>{head.map((h, i) => <th key={i} scope="col" style={{ ...VP_TH, textAlign: i === 0 ? "left" : VP_TH.textAlign }}>{h}</th>)}</tr></thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
const vpStatus = (actual, target) => leadStanding(actual, target, 1, false);
const vpRun = (actual) => (DATA.wdElapsed ? actual + (actual / DATA.wdElapsed) * Math.max(0, DATA.wdFull - DATA.wdElapsed) : actual);   // pickups so far + average per working day x working days left
const vpStatusChip = (st) => (st ? <VpChip text={st.status} good={st.status === "Achieved" || st.status === "On track"} warn={st.status === "At risk"} /> : null);

// ---- 1 · Where we stand ----
function VpTargets({ team, onTeam }) {
  const S = useMemo(() => vpScope(team), [team]);
  const all = useMemo(() => ["all"].concat(VP_TEAMS).map((t) => ({ t, ...vpScope(t) })), []);
  const p = S.sc.pickups, a = S.sc.asp, r = S.sc.retention;
  const ptd = S.rows.reduce((x, m) => x + (m.ptd || 0), 0), prevFull = S.rows.reduce((x, m) => x + (m.prevPicked || 0), 0);
  const st = vpStatus(p.actual, p.target), ach = p.target ? p.actual / p.target : null, run = vpRun(p.actual);
  const pa = S.prev && S.prev.asp, pr = S.prev && S.prev.retention;
  const tone = (d) => (d == null ? undefined : d >= 0 ? COLORS.teal : COLORS.coral);
  return (
    <>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 250px), 1fr))", gap: 12, marginBottom: 12 }}>
        <VpCard testid="vp-pickups" label="Pickups" chip={vpStatusChip(st)} value={fmt(p.actual)} unit={p.target ? "of " + fmt(p.target) + " · " + vpPct(ach) : "no target"}
          info={"Pickups so far this month over every merchant of the view (AM portfolios, sales reps' merchants" + (team === "all" ? ", and for the VP Box, no segment and other segments" : "") + "), against the monthly target. The black line on the bar is where the month should be today (" + DATA.wdElapsed + " of " + DATA.wdFull + " working days). " + LEAD_INFO.status + " " + VP_PREV_NAME + ", same days: the same merchants' pickups in the same days of " + VP_PREV_NAME + ". " + VP_PREV_NAME + ", full month: their pickups in all of " + VP_PREV_NAME + "."}>
          {p.target ? (
            <div role="progressbar" aria-label="Share of the monthly target" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Math.min(100, ach * 100))} style={{ position: "relative", height: 10, borderRadius: 999, background: COLORS.slateDim }}>
              <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: Math.min(100, ach * 100) + "%", borderRadius: 999, background: fillOf(st ? LEAD_STATUS_COLOR[st.status] : COLORS.navy) }} />
              <div style={{ position: "absolute", top: -4, bottom: -4, left: VP_PACE * 100 + "%", width: 2, background: COLORS.text }} />
            </div>) : null}
          <div style={VP_FACTS}>
            <VpFact label={VP_PREV_NAME + ", same days"} value={fmt(ptd)} />
            <VpFact label="Change" value={vpSign(p.actual - ptd) + (ptd ? " (" + vpSign(((p.actual / ptd) - 1) * 100, 1) + "%)" : "")} tone={tone(p.actual - ptd)} />
            <VpFact label={VP_PREV_NAME + ", full month"} value={fmt(prevFull)} />
          </div>
        </VpCard>
        <VpCard testid="vp-runrate" label="Run rate" chip={prevFull ? <VpChip text={run >= prevFull ? "Above " + VP_PREV_NAME : "Below " + VP_PREV_NAME} good={run >= prevFull} /> : null} value={fmt(run, 0)} unit={"vs " + fmt(prevFull) + " in " + VP_PREV_NAME}
          info={"Run rate = pickups so far + average pickups per working day so far × working days left (" + Math.max(0, DATA.wdFull - DATA.wdElapsed) + " of " + DATA.wdFull + "). It is where the month ends at today's pace. Compared with the same merchants' pickups in all of " + VP_PREV_NAME + " (full month). Equal to pickups so far once the month is over."}>
          <div style={VP_FACTS}>
            <VpFact label={VP_PREV_NAME + ", full month"} value={fmt(prevFull)} />
            <VpFact label="Change" value={prevFull ? vpSign(run - prevFull) + " (" + vpSign((run / prevFull - 1) * 100, 1) + "%)" : "—"} tone={prevFull ? tone(run - prevFull) : undefined} />
            <VpFact label="Of monthly target" value={p.target ? vpPct(run / p.target, 1) : "no target"} />
          </div>
        </VpCard>
        <VpCard testid="vp-asp" label="ASP" chip={a.target && a.actual != null ? <VpChip text={a.actual >= a.target ? "Above target" : "Below target"} good={a.actual >= a.target} /> : null} value={a.actual == null ? "—" : fmt(a.actual, 1)} unit={a.target ? "target " + fmt(a.target, 1) : "no target"}
          info={ORG_INFO.asp + " " + VP_PREV_NAME + ": the ASP of " + VP_PREV_NAME + " from that month's scorecard."}>
          <div style={VP_FACTS}>
            <VpFact label="vs target" value={a.target && a.actual != null ? vpSign(a.actual - a.target, 1) : "—"} tone={a.target && a.actual != null ? tone(a.actual - a.target) : undefined} />
            <VpFact label={VP_PREV_NAME} value={pa == null ? "—" : fmt(pa, 1)} />
            <VpFact label="Change" value={pa == null || a.actual == null ? "—" : vpSign(a.actual - pa, 1)} tone={pa == null || a.actual == null ? undefined : tone(a.actual - pa)} />
          </div>
        </VpCard>
        <VpCard testid="vp-retention" label="Retention rate" chip={r && r.target != null ? <VpChip text={r.actual >= r.target ? "Above target" : "Below target"} good={r.actual >= r.target} /> : null} value={r ? vpPct(r.actual) : "—"} unit={r && r.target != null ? "target " + vpPct(r.target) : "no target"}
          info={ORG_INFO.retention + " " + VP_PREV_NAME + ": the retention of " + VP_PREV_NAME + " from that month's scorecard. Provisional until month end."}>
          <div style={VP_FACTS}>
            <VpFact label="vs target" value={r && r.target != null ? vpSign((r.actual - r.target) * 100, 1) + " pt" : "—"} tone={r && r.target != null ? tone(r.actual - r.target) : undefined} />
            <VpFact label={VP_PREV_NAME} value={pr == null ? "—" : vpPct(pr)} />
            <VpFact label="Change" value={pr == null || !r ? "—" : vpSign((r.actual - pr) * 100, 1) + " pt"} tone={pr == null || !r ? undefined : tone(r.actual - pr)} />
          </div>
        </VpCard>
      </div>
      <VpTable testid="vp-team-targets" head={["Team", "Pickups so far", "Of target", VP_PREV_NAME + ", same days", "Change", "Run rate vs " + VP_PREV_NAME + " full month", "ASP vs target", "Retention vs target"]} minWidth={900}>
        {all.map((x) => {
          const pp = x.sc.pickups, aa = x.sc.asp, rr = x.sc.retention, s2 = vpStatus(pp.actual, pp.target), pt = x.rows.reduce((q, m) => q + (m.ptd || 0), 0);
          const pf = x.rows.reduce((q, m) => q + (m.prevPicked || 0), 0), rn = vpRun(pp.actual);
          const sel = x.t === team;
          return (
            <tr key={x.t} style={{ background: sel ? COLORS.slateDim : undefined }}>
              <th scope="row" style={{ ...VP_TD, textAlign: "left" }}><button onClick={() => onTeam(x.t)} aria-pressed={sel} style={{ background: "none", border: "none", padding: 0, font: "inherit", fontWeight: x.t === "all" ? 700 : 600, color: COLORS.navy, cursor: "pointer", textDecoration: "underline", textUnderlineOffset: 2 }}>{VP_TEAM_LABEL(x.t)}</button></th>
              <td style={VP_TD}>{fmt(pp.actual)}</td>
              <td style={VP_TD}>{pp.target ? <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>{vpPct(pp.actual / pp.target)}{vpStatusChip(s2)}</span> : "—"}</td>
              <td style={{ ...VP_TD, color: COLORS.textMuted }}>{fmt(pt)}</td>
              <td style={{ ...VP_TD, fontWeight: 600, color: tone(pp.actual - pt) }}>{pt ? vpSign(((pp.actual / pt) - 1) * 100, 1) + "%" : "—"}</td>
              <td style={{ ...VP_TD, color: pf ? tone(rn - pf) : undefined }}>{fmt(rn, 0)}{pf ? " (" + vpSign((rn / pf - 1) * 100, 1) + "%)" : ""}</td>
              <td style={{ ...VP_TD, color: aa.target && aa.actual != null ? tone(aa.actual - aa.target) : undefined }}>{aa.actual == null ? "—" : fmt(aa.actual, 1) + (aa.target ? " (" + vpSign(aa.actual - aa.target, 1) + ")" : "")}</td>
              <td style={{ ...VP_TD, color: rr && rr.target != null ? tone(rr.actual - rr.target) : undefined }}>{rr ? vpPct(rr.actual) + (rr.target != null ? " (" + vpSign((rr.actual - rr.target) * 100, 1) + ")" : "") : "—"}</td>
            </tr>);
        })}
      </VpTable>
    </>
  );
}

// ---- 2 · Merchant activity ----
function VpActivity({ team }) {
  const [mode, setMode] = useState("pk");
  const S = useMemo(() => vpActivity(vpScope(team).rows), [team]);
  const rowsAll = useMemo(() => ["all"].concat(VP_TEAMS).map((t) => ({ t, a: vpActivity(vpScope(t).rows) })), []);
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
      <VpTable testid="vp-act-table" head={["Team"].concat(VP_ACT.map(([, l]) => l), [pk ? "Net change" : "In these groups"])}>
        {rowsAll.map(({ t, a }) => {
          const n = VP_ACT.reduce((x, [k]) => x + a[k].n, 0), v = VP_ACT.reduce((x, [k]) => x + a[k].v, 0);
          return (
            <tr key={t} style={{ background: t === team ? COLORS.slateDim : undefined }}>
              <th scope="row" style={{ ...VP_TD, textAlign: "left", fontWeight: t === "all" ? 700 : 600 }}>{VP_TEAM_LABEL(t)}</th>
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
  const list = kind === "am" ? ORG.ams : ORG.sales;
  return list.map((e) => {
    const sc = orgScore(kind === "am" ? "am" : "sales", e), p = sc.pickups, st = vpStatus(p.actual, p.target);
    const pace = p.target ? p.actual / (p.target * (kind === "am" ? VP_PACE : (SALES_M.wdFull ? SALES_M.wdElapsed / SALES_M.wdFull : 1))) : null;
    return { e, team: e.team, name: e.name, actual: p.actual, target: p.target, pace, st, extra: kind === "am" ? (sc.retention ? vpPct(sc.retention.actual) : "—") : fmt(sc.g.newMerchants + (sc.g.reactMerchants || 0)) };
  });
}
function VpPeople({ team, nav }) {
  if (vpIsGroup(team)) return <VpGroupNote team={team} what="account managers or sales reps" />;
  return <VpPeopleBody team={team} nav={nav} />;
}
function VpPeopleBody({ team, nav }) {
  const [kind, setKind] = useState("am");
  const [open, setOpen] = useState({});
  const P = useMemo(() => ({ am: vpPeople("am"), sales: vpPeople("sales") }), []);
  const list = P[kind];
  const top = list.filter((x) => team === "all" || x.team === team).filter((x) => x.pace != null).sort((a, b) => b.pace - a.pace).slice(0, 10);
  const grp = (s) => (!s ? "none" : s.status === "Achieved" || s.status === "On track" ? "on" : s.status === "At risk" ? "risk" : "beh");
  const COL = { on: [COLORS.tealDim, COLORS.teal], risk: [COLORS.amberDim, COLORS.amber], beh: [COLORS.coralDim, COLORS.coral] };
  const isAm = kind === "am";
  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10, marginBottom: 12 }}>
        <VpSeg label="People" value={kind} onChange={setKind} options={[["sales", "Sales reps"], ["am", "Account managers"]]} />
        {nav && nav.can && (isAm ? nav.scope.ams.size : nav.scope.sales.size) > 0 && <button onClick={() => nav.go(isAm ? "am" : "sales")} style={UI.btnSmall}>Open the {isAm ? "AMs" : "Sales"} view<ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" /></button>}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "flex-start" }}>
        <div style={{ flex: "999 1 520px", minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 8, display: "flex", alignItems: "center" }}>Top 10 · {VP_TEAM_LABEL(team)}<InfoTip text={(isAm ? "Account managers, ranked by pickups against their monthly target at today's pace" : "Sales reps, ranked by new pickups (new merchants and reactivations) against their monthly target at today's pace") + " (100% = exactly on pace; " + LEAD_INFO.status + ")"} /></div>
          <VpTable testid="vp-top10" minWidth={560} head={["#", "Name", "Team", "Of target (pace)", isAm ? "Pickups" : "New pickups", isAm ? "Retention" : "New merchants"]}>
            {top.map((x, i) => (
              <tr key={x.name}>
                <td style={{ ...VP_TD, textAlign: "left", color: COLORS.textMuted, fontWeight: 700 }}>{i + 1}</td>
                <th scope="row" style={{ ...VP_TD, textAlign: "left", fontWeight: 600 }}>{x.name}</th>
                <td style={{ ...VP_TD, textAlign: "left", color: COLORS.textMuted }}>{VP_TEAM_LABEL(x.team)}</td>
                <td style={{ ...VP_TD }}><span style={{ display: "inline-flex", alignItems: "center", gap: 8, minWidth: 150 }}><span style={{ flex: 1, height: 8, borderRadius: 999, background: COLORS.slateDim, position: "relative" }}><span style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: Math.min(100, x.pace / 1.5 * 100) + "%", borderRadius: 999, background: fillOf((COL[grp(x.st)] || COL.beh)[1]) }} /></span><b>{vpPct(x.pace, 0)}</b></span></td>
                <td style={VP_TD}>{fmt(x.actual)}</td>
                <td style={VP_TD}>{x.extra}</td>
              </tr>))}
          </VpTable>
        </div>
        <div style={{ flex: "1 1 400px", minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 8, display: "flex", alignItems: "center" }}>{isAm ? "All AMs" : "All sales reps"} by team<InfoTip text="Click a team to open it: each person's pace sits under their status (on track includes achieved; at risk = run rate within 10% below the target; behind = further below)." /></div>
          <VpTable testid="vp-people-teams" minWidth={340} head={["Team", "On track", "At risk", "Behind"]}>
            {VP_TEAMS5.map((t) => {
              const L = list.filter((x) => x.team === t).sort((a, b) => (b.pace || 0) - (a.pace || 0)), o = !!open[t], cnt = (g) => L.filter((x) => grp(x.st) === g).length;
              return (
                <React.Fragment key={t}>
                  <tr style={{ background: t === team ? COLORS.slateDim : undefined }}>
                    <th scope="row" style={{ ...VP_TD, textAlign: "left", whiteSpace: "normal" }}><button data-testid={"vp-team-" + t} aria-expanded={o} onClick={() => setOpen((s) => ({ ...s, [t]: !s[t] }))} style={{ background: "none", border: "none", padding: "4px 0", minHeight: 32, font: "inherit", fontWeight: 600, color: COLORS.navy, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6 }}><span aria-hidden="true" style={{ width: 12, color: COLORS.textMuted }}>{o ? "▾" : "▸"}</span>{VP_TEAM_LABEL(t)} <span style={{ fontWeight: 400, color: COLORS.textMuted }}>({L.length})</span></button></th>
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
function vpNewBase(team) {
  const S = vpScope(team), sales = S.mem.sales;
  const z = { n: 0, picked: 0, target: 0, rev: 0, dlv: 0, aspWT: 0, aspW: 0 };
  const ids = new Set();
  sales.forEach((s) => {
    z.n += (s.a.newMerchants || 0) + (s.a.reactMerchants || 0); z.picked += s.a.newPicked || 0; z.target += s.t.newPickups || 0; z.rev += s.a.newRevenue || 0; z.dlv += s.a.newDelivered || 0;
    if (s.t.asp && s.t.newPickups) { z.aspWT += s.t.asp * s.t.newPickups; z.aspW += s.t.newPickups; }
    (s.newList || []).concat(s.reactList || []).forEach((x) => ids.add(x[0]));
  });
  const total = S.rows.reduce((x, m) => x + (m.mtd || 0), 0);
  const R = S.rows.reduce((x, m) => x + (m.rev || 0), 0), D = S.rows.reduce((x, m) => x + (m.dl || 0), 0);
  const r = S.rows.filter((m) => ids.has(m.id)).reduce((x, m) => x + (m.rev || 0), 0), d = S.rows.filter((m) => ids.has(m.id)).reduce((x, m) => x + (m.dl || 0), 0);
  const aspAll = D ? R / D : null, aspWithout = D - d > 0 ? (R - r) / (D - d) : null;
  const contrib = aspAll != null && aspWithout != null ? aspAll - aspWithout : null;
  return { ...z, asp: z.dlv ? z.rev / z.dlv : null, aspT: z.aspW ? z.aspWT / z.aspW : null, share: total ? z.picked / total : null, total, aspAll, contrib, contribPct: contrib != null && aspWithout ? contrib / aspWithout : null };
}
function VpGroupNote({ team, what }) {
  return <div data-testid="vp-group-note" style={{ ...UI.tile, color: COLORS.textMuted, fontSize: 13 }}>{team} has no {what}: its merchants sit outside the five teams. Pick another team, or All teams.</div>;
}
function VpNewBase({ team }) {
  if (vpIsGroup(team)) return <VpGroupNote team={team} what="sales reps, so no new base" />;
  return <VpNewBaseBody team={team} />;
}
function VpNewBaseBody({ team }) {
  const N = useMemo(() => vpNewBase(team), [team]);
  const all = useMemo(() => ["all"].concat(VP_TEAMS5).map((t) => ({ t, x: vpNewBase(t) })), []);
  const salesPace = SALES_M.wdFull ? SALES_M.wdElapsed / SALES_M.wdFull : 1;
  const achTone = (x) => (!x.target ? undefined : x.picked / x.target >= salesPace ? COLORS.teal : x.picked / x.target >= 0.9 * salesPace ? COLORS.amber : COLORS.coral);
  const t = (v) => (v == null ? undefined : v >= 0 ? COLORS.teal : COLORS.coral);
  return (
    <>
      <div className="tt-kpis" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 170px), 1fr))", gap: 12, marginBottom: 12 }}>
        <VpCard testid="vp-nb-merchants" label="New merchants" info={"New merchants and reactivations of the sales reps of the view in the sales month " + SALES_M.label + ": " + SALES_NEW_PHRASE + "."} value={fmt(N.n)} />
        <VpCard testid="vp-nb-pickups" label="Pickups" info={"Their pickups " + SALES_PERIOD + ", against the sales reps' new-pickups targets."} value={<span style={{ color: achTone(N) }}>{fmt(N.picked)}</span>} unit={N.target ? vpPct(N.picked / N.target, 0) + " of " + fmt(N.target) : "no target"} />
        <VpCard testid="vp-nb-share" label="Share of pickups" info="New base pickups ÷ every pickup of the view this month." value={vpPct(N.share, 2)} unit={"of " + fmt(N.total)} />
        <VpCard testid="vp-nb-revenue" label="Revenue" info="Delivery revenue of the new base (EGP), the same revenue its ASP uses." value={fmt(N.rev)} unit="EGP" />
        <VpCard testid="vp-nb-asp" label="ASP" info="New base revenue ÷ delivered parcels. Target: the sales reps' ASP targets, weighted by their new-pickups targets." value={N.asp == null ? "—" : fmt(N.asp, 1)} unit={N.aspT ? "target " + fmt(N.aspT, 1) : "no target"} />
        <VpCard testid="vp-nb-contrib" label="ASP contribution" info="How much the new base moves the ASP of the view: the ASP of all its merchants minus their ASP without the new base, in EGP and as a share of that ASP." value={<span style={{ color: t(N.contrib) }}>{N.contrib == null ? "—" : vpSign(N.contrib, 2)}</span>} unit={N.contribPct == null ? "" : "EGP · " + vpSign(N.contribPct * 100, 2) + "%"} />
      </div>
      <VpTable testid="vp-nb-table" head={["Team", "New merchants", "Pickups", "Of target", "Share of pickups", "Revenue (EGP)", "ASP vs target", "ASP contribution"]}>
        {all.map(({ t: k, x }) => (
          <tr key={k} style={{ background: k === team ? COLORS.slateDim : undefined }}>
            <th scope="row" style={{ ...VP_TD, textAlign: "left", fontWeight: k === "all" ? 700 : 600 }}>{VP_TEAM_LABEL(k)}</th>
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

// ---- the page ----
const VP_SECTIONS = [["vp-live", "Live"], ["vp-targets", "Where we stand"], ["vp-activity", "Merchant activity"], ["vp-people", "Sales & AMs"], ["vp-newbase", "New base"]];
function VpHome({ nav }) {
  const [team, setTeam] = useState("all");
  const go = (id) => { try { const el = document.getElementById(id); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (e) { /* no layout in tests */ } };
  return (
    <LeadShell nav={nav} current="vp">
      <div data-testid="vp-home">
        <div style={{ ...UI.eyebrow, marginBottom: 6 }}>{DATA.month} · data to {NEW_DM(DATA.asOf)}</div>
        <h1 style={{ ...UI.title, margin: "0 0 12px", display: "flex", alignItems: "center" }}>{ORG.vp.name}<InfoTip text={"VP home: the company at a glance. " + ORG.heads.length + " teams, " + ORG.tls.length + " team leaders, " + ORG.ams.length + " AMs and " + ORG.sales.length + " sales reps. " + DATA.wdElapsed + " of " + DATA.wdFull + " working days gone. No merchant lists here: the Heads, Team leaders, Sales and AMs views have them."} /></h1>
        <nav aria-label="Sections" style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 16 }}>
          {VP_SECTIONS.map(([id, l], i) => <button key={id} data-testid={"vp-go-" + id} onClick={() => go(id)} style={{ ...UI.pill(false), flex: "0 0 auto" }}>{i ? i + " · " : ""}{l}</button>)}
        </nav>
        <VpSection id="vp-live" title="Live" info="Every business in the live table, all teams. Not filtered by the team filter."><LiveSection kind="vp" ent={LEAD_VP_ENT} /></VpSection>
        <div role="group" aria-label="Team" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, padding: "10px 12px", marginBottom: 20, background: COLORS.card, border: `1px solid ${COLORS.panelBorder}`, borderRadius: THEME.radius.tile }}>
          <span style={{ ...UI.label, marginRight: 4, display: "inline-flex", alignItems: "center" }}>Team<InfoTip text="Filters sections 1 to 4. All teams also counts merchants outside the five teams (Box, no segment, other segments). Box and No segment: merchants of those groups with pickups this month; they have no targets, AMs or sales reps. Live always shows every business." /></span>
          {["all"].concat(VP_TEAMS).map((t) => <button key={t} data-testid={"vp-chip-" + t} aria-pressed={team === t} onClick={() => setTeam(t)} style={{ ...UI.pill(team === t), flex: "0 0 auto" }}>{VP_TEAM_LABEL(t)}</button>)}
        </div>
        <VpSection id="vp-targets" n={1} title="Where we stand" sub={VP_TEAM_LABEL(team)} info={"Against the monthly targets and against " + VP_PREV_NAME + ". Click a team in the table to filter the page."}><VpTargets team={team} onTeam={setTeam} /></VpSection>
        <VpSection id="vp-activity" n={2} title="Merchant activity" sub={VP_TEAM_LABEL(team) + " · as of " + NEW_DM(DATA.asOf)} info={"Merchants in each group and the pickups they gained or lost this month against the same days of " + VP_PREV_NAME + ". Updated with every daily refresh. A merchant is in one group only."}><VpActivity team={team} /></VpSection>
        <VpSection id="vp-people" n={3} title="Sales & AMs" sub={VP_TEAM_LABEL(team)} info="Top 10 by pace against target, and every person by team."><VpPeople team={team} nav={nav} /></VpSection>
        <VpSection id="vp-newbase" n={4} title="New base" sub={VP_TEAM_LABEL(team) + " · sales month " + SALES_M.label} info={"New merchants and reactivations of the sales month " + SALES_M.label + " (" + SALES_PERIOD + ")."}><VpNewBase team={team} /></VpSection>
      </div>
    </LeadShell>
  );
}
