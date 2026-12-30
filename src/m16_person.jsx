// ============================================================================
// AMs and Sales home (2026-12-19). One page, in this order:
//   Live (as before) · 1 Where we stand · 2 Reports · 3 Comparison · 4 Actions (coming soon) · then the "Merchant detail" table of
//   the AM screen (src/tracker.jsx) or the sales screen (src/m7_org.jsx), unchanged.
// Daily numbers come from the merchant profile store (MP_STORE, src/head.jsx): for every merchant one row per day from the 1st of last
// month to the as-of day, 16 fields per day (sql/pull_daily_packs.sql). Sums are exact: ratios are summed as numerator and denominator.
// Consignee colours come from __P.consignee (sql/pull_consignee_scores.sql): per merchant, month and band: parcels, delivered, consignees.
// The AM view covers the calendar month to date against the same day numbers of last month.
// The sales view covers the sales month to date (25th to 24th) against the same day numbers of the previous sales month.
// "My reports" are kept in this browser only (localStorage), per person.
// ============================================================================
const PH_I = { pk: 3, dl: 4, rev: 5, dsrN: 7, dsrD: 8, asrN: 9, asrD: 10, lost: 13, dmg: 14, comp: 15 };   // field positions in a day of the pack
const PH_KEYS = Object.keys(PH_I);
const PH_MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const PH_DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const phDate = (i) => mpAddDays(MP_DAILY_START, i);
const phIdx = (d) => Math.round((Date.parse(d + "T00:00:00Z") - Date.parse(MP_DAILY_START + "T00:00:00Z")) / 864e5);
const PH_LAST = phIdx(DATA.asOf);
const phDM = (i) => { const d = phDate(i); return Number(d.slice(8, 10)) + " " + PH_MON[Number(d.slice(5, 7)) - 1]; };
const phDow = (i) => PH_DOW[new Date(phDate(i) + "T00:00:00Z").getUTCDay()];
const phDay = (i) => phDow(i) + " " + phDM(i);
const phRange = (a, b) => Array.from({ length: Math.max(0, b - a + 1) }, (_, k) => a + k);
function phPrevSame(i) {   // the same day number of the month before (none when that month is shorter)
  const d = phDate(i), y = +d.slice(0, 4), m = +d.slice(5, 7), dd = +d.slice(8, 10);
  const pm = m === 1 ? 12 : m - 1, py = m === 1 ? y - 1 : y, last = new Date(Date.UTC(py, pm, 0)).getUTCDate();
  if (dd > last) return null;
  const k = phIdx(py + "-" + String(pm).padStart(2, "0") + "-" + String(dd).padStart(2, "0"));
  return k >= 0 ? k : null;
}
// the period a person is judged on: AM = calendar month to date; sales rep = sales month to date
// sm: the sales month (the sales views: SALES_M; a team leader's page: this calendar month's, CAL_SALES_M). A sales rep's merchants are new or
// back, so a sales period is not compared with the days before they joined (noPrev, KPI fix issue 20).
function phPeriod(kind, sm = SALES_M) {
  if (kind === "sales" && sm.start) {
    const from = Math.max(0, phIdx(sm.start)), to = Math.min(PH_LAST, phIdx(sm.end));
    return { from, to, prevFrom: Math.max(0, phIdx(sm.prevStart)), prevTo: Math.min(PH_LAST, phIdx(sm.prevEnd)), name: "Sales month " + sm.label, short: "sales month to date", prevName: "sales month " + sm.prevLabel, unit: "sales month", noPrev: true };
  }
  const from = phIdx(MP_CUR_MONTH_START);
  return { from, to: PH_LAST, prevFrom: 0, prevTo: from - 1, name: CUR_MONTH_NAME + " to date", short: "month to date", prevName: PREV_MONTH_NAME, unit: "month" };
}
// windows of a period: every day, every week (7-day blocks from the first day) or the whole period to date. prev = the same days one month back.
function phWins(P, period) {
  const cur = phRange(P.from, P.to), prevOf = (days) => days.map(phPrevSame).filter((x) => x != null);
  if (period === "d") return cur.map((i) => ({ key: "d" + i, label: phDay(i), short: phDM(i), fri: phDow(i) === "Fri", days: [i], prev: prevOf([i]) }));
  if (period === "w") {
    const out = [];
    for (let a = P.from; a <= P.to; a += 7) { const b = Math.min(P.to, a + 6), days = phRange(a, b); out.push({ key: "w" + a, label: phDM(a) + " – " + phDM(b), short: phDM(a) + "–" + phDM(b).split(" ")[0], days, prev: prevOf(days) }); }
    return out;
  }
  return [{ key: "m", label: P.name, short: P.short, days: cur, prev: prevOf(cur) }];
}
function phWeeksOf(from, to) { const out = []; for (let a = from; a <= to; a += 7) { const b = Math.min(to, a + 6); out.push({ key: "w" + a, label: phDM(a) + " – " + phDM(b), days: phRange(a, b) }); } return out; }

// ---- the store: decoded once per merchant ----
const PH_CACHE = new Map();
function phRows(store, id) {
  if (!PH_CACHE.has(id)) {
    const e = store && store.p[id];
    PH_CACHE.set(id, e ? { d: e[1].split(";").map((s) => s.split(",").map(Number)), m: e[0].split(";").map((s) => Number(s.split(",")[3]) || 0) } : null);
  }
  return PH_CACHE.get(id);
}
const phZero = () => Object.fromEntries(PH_KEYS.map((k) => [k, 0]));
function phSum(store, ids, days) {
  const o = phZero();
  ids.forEach((id) => { const r = phRows(store, id); if (!r) return; days.forEach((i) => { const v = r.d[i]; if (v) PH_KEYS.forEach((k) => { o[k] += v[PH_I[k]] || 0; }); }); });
  return o;
}
function usePhStore() {
  const [st, setSt] = useState(MP_STORE);
  const [err, setErr] = useState(null);
  useEffect(() => { if (!st) mpLoadStore().then(setSt).catch((e) => setErr(String((e && e.message) || e))); }, []);
  return { store: st, err };
}

// ---- measures: [key, label, value of a sum, decimals ("%" = a share), higher is better, Excel label] ----
const PH_MEAS = [
  ["pk", "Pickups", (S) => S.pk, 0, true],
  ["rev", "Revenue (EGP)", (S) => S.rev, 0, true],
  ["asp", "ASP", (S) => (S.dl ? S.rev / S.dl : null), 1, true],
  ["dsr", "DSR", (S) => (S.dsrD ? S.dsrN / S.dsrD : null), "%", true],
  ["asr", "ASR", (S) => (S.asrD ? S.asrN / S.asrD : null), "%", true],
  ["lost", "Lost", (S) => S.lost, 0, false],
  ["dmg", "Damaged", (S) => S.dmg, 0, false],
  ["comp", "Compensations (EGP)", (S) => S.comp, 0, false],
];
const PH_MEAS_INFO = "Pickups: parcels picked up. Revenue: delivery revenue (shipping + VAS), EGP. ASP: revenue ÷ delivered parcels. DSR and ASR: delivery success rate and attempt success rate, the numerator ÷ denominator of mart.v_merchant_daily_wide summed over the days and merchants. Lost and damaged: parcels. Compensations: EGP paid for lost and damaged parcels. Days run from midnight to midnight; Fridays are included.";
const phM = (k) => PH_MEAS.find((m) => m[0] === k);
const phFmt = (m, v) => (v == null || Number.isNaN(v) ? "—" : m[3] === "%" ? fmt(v * 100, 1) + "%" : fmt(v, m[3]));
const phRaw = (m, v) => (v == null || Number.isNaN(v) ? "" : m[3] === "%" ? Math.round(v * 10000) / 100 : m[3] ? Math.round(v * 10) / 10 : Math.round(v));
const phDelta = (m, a, b) => (a == null || b == null ? "—" : m[3] === "%" ? vpSign((a - b) * 100, 1) + " pt" : vpSign(a - b, m[3]));
const phDeltaPct = (a, b) => (a == null || !b ? "—" : vpSign((a / b - 1) * 100, 1) + "%");
const phTone = (m, a, b) => (a == null || b == null || Math.abs(a - b) < 1e-9 ? undefined : (a > b) === m[4] ? COLORS.teal : COLORS.coral);

// ---- merchant activity groups (per window, against the same days one month back) ----
const PH_GROUPS = [
  ["grower", "Growers", COLORS.teal, COLORS.tealDim],
  ["dropper", "Droppers", COLORS.amber, COLORS.amberDim],
  ["stable", "Stable", COLORS.navy, COLORS.slateDim],
  ["newback", "New or back", COLORS.purple, THEME.color.violetBg],
  ["fresh", "Fresh churned", COLORS.coral, COLORS.coralDim],
  ["churned", "Churned", COLORS.slate, COLORS.slateDim],
];
const PH_GROUP_INFO = "Each merchant is in one group per period, comparing its pickups with the same days one month back. Growers: at least 15% more. Droppers: at least 15% fewer, still picking up. Stable: in between. New or back: pickups now, none in the same days one month back. Fresh churned: no pickup in the period, but pickups in the previous month. Churned: no pickup in the period or in the previous month, but pickups earlier this year.";
const phGrp = (k) => PH_GROUPS.find((g) => g[0] === k);
function phGroupOf(store, id, w, P) {
  const r = phRows(store, id); if (!r) return null;
  // one rule for every view (src/kpi.js kpiActivity, issue 14): average per working day in the window vs the same days one month back, 15% limit
  const s = (days) => days.reduce((x, i) => x + ((r.d[i] && r.d[i][PH_I.pk]) || 0), 0);
  const wd = (days) => days.filter((i) => phDow(i) !== "Fri").length;
  const cur = s(w.days), prev = s(w.prev), end = w.days.length ? w.days[w.days.length - 1] : PH_LAST;
  let last = null; for (let i = end; i >= 0; i--) if (r.d[i] && r.d[i][PH_I.pk] > 0) { last = i; break; }
  let stop = end, n = 0; while (stop > 0) { if (phDow(stop) !== "Fri") { n++; if (n === 3) break; } stop--; }   // the 3rd working day back, counting the last day
  const g = kpiActivity({ cur, prev, wdCur: wd(w.days), wdPrev: wd(w.prev), prevMonth: s(phRange(P.prevFrom, P.prevTo)), before: r.m.slice(0, Math.max(0, r.m.length - 2)).some((v) => v > 0),
    lastActivity: last == null ? null : last, stopFrom: stop, day30: Math.max(0, end - 30) });
  return g ? { g, cur, prev } : null;
}

// ---- consignee colours ----
const PH_COLOURS = [["Red", 2, COLORS.coral, "#fff"], ["Yellow", 1, "#E9B949", "#3B2A05"], ["Green", 0, COLORS.teal, "#fff"], ["No history", 3, COLORS.slate, "#fff"]];   // [label, band index, fill, text]
const PH_CONS_INFO = "Every parcel with a confirmed delivery attempt in the month, by the colour of the consignee (the phone it went to), from the consignee's delivery success rate in public.consignees_fraud_score. Red: below 40% (0% included). Yellow: 40% to below 70%. Green: 70% or more. No history: no score for the phone yet. Delivered: parcels with a successful attempt ÷ all parcels of the colour. Consignees: different phones per merchant; a phone that received parcels from two of your merchants counts once for each.";

// ---- small pieces ----
const PH_TH = { ...VP_TH, position: "sticky", top: 0, zIndex: 2 };
function PhTable({ head, children, testid, minWidth = 0, maxHeight = 520 }) {
  return (
    <div className="tt-scroll-x" data-tt="scroll" style={{ ...UI.table, overflow: "auto", maxHeight }}>
      <table data-testid={testid} style={{ width: "100%", minWidth, borderCollapse: "collapse", fontSize: 12.5 }}>
        <thead><tr>{head.map((h, i) => <th key={i} scope="col" style={{ ...PH_TH, textAlign: i === 0 ? "left" : "right", zIndex: i === 0 ? 3 : 2, left: i === 0 ? 0 : undefined }}>{h}</th>)}</tr></thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
const PH_TD = { ...VP_TD };
const phTdL = { ...VP_TD, textAlign: "left" };
function PhPill({ on, onClick, children, testid }) { return <button data-testid={testid} aria-pressed={on} onClick={onClick} style={{ ...UI.pill(on), flex: "0 0 auto" }}>{children}</button>; }
function PhField({ label, children }) { return <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5 }}><span style={{ ...UI.label }}>{label}</span>{children}</label>; }
const phSel = { ...UI.input, padding: "7px 10px", fontSize: 12.5, minHeight: 34, maxWidth: "100%" };
function PhChip({ g, children }) { const x = phGrp(g); return <span style={{ background: x[3], color: x[2], borderRadius: 999, padding: "2px 9px", fontSize: 11.5, fontWeight: 700, whiteSpace: "nowrap" }}>{children || x[1]}</span>; }
function PhTiles({ items }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 160px), 1fr))", gap: 10 }}>
      {items.map((x) => (
        <div key={x.k} data-testid={"ph-tile-" + x.k} style={{ ...UI.tile, display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
          <span style={{ ...UI.label, display: "inline-flex", alignItems: "center", gap: 6 }}>{x.dot && <span aria-hidden="true" style={{ width: 9, height: 9, borderRadius: 3, background: x.dot }} />}{x.l}</span>
          <span style={{ ...UI.kpi, margin: 0, fontSize: 22 }}>{x.v}</span>
          <span style={{ fontSize: 12, fontWeight: 600, color: x.c || COLORS.textMuted }}>{x.s}</span>
        </div>))}
    </div>
  );
}
function PhMore({ n, shown, onMore }) {
  return n > shown ? <button onClick={onMore} style={{ ...UI.btnSmall, marginTop: 8 }}>Show all {fmt(n)} merchants</button> : null;
}
const phStoreKey = (who) => "cp_my_reports_v1:" + who;
const phLoadMine = (who) => { try { return JSON.parse(window.localStorage.getItem(phStoreKey(who)) || "[]") || []; } catch (e) { return []; } };
const phSaveMine = (who, list) => { try { window.localStorage.setItem(phStoreKey(who), JSON.stringify(list)); return true; } catch (e) { return false; } };

// ============================================================================
// 1 · Where we stand
// ============================================================================
function PhStand({ kind, ent, rows }) {
  const isSales = kind === "sales";
  const sc = useMemo(() => orgScore(kind, ent), [kind, ent]);
  const p = sc.pickups, a = sc.asp;
  const tone = (d) => (d == null ? undefined : d >= 0 ? COLORS.teal : COLORS.coral);
  const st = leadStanding(p.actual, p.target, 1, isSales);
  const el = isSales ? SALES_M.wdElapsed : DATA.wdElapsed, full = isSales ? SALES_M.wdFull : DATA.wdFull;
  const run = kpiRunRate(p.actual, el, full), ach = p.target ? p.actual / p.target : null, pace = full ? el / full : 1;
  const ptd = rows.reduce((x, m) => x + (m.ptd || 0), 0), prevFull = rows.reduce((x, m) => x + (m.prevPicked || 0), 0);
  // previous month ASP: the same merchants, same days of last month (revenue ÷ delivered; pRev already holds shipping + VAS, as aspRev does)
  const pR = rows.reduce((x, m) => x + (m.pRev || 0), 0), pD = rows.reduce((x, m) => x + (m.pDlv || 0), 0), pAsp = pD ? pR / pD : null;
  // previous month retention, same portfolio: active two months ago and active last month ÷ active two months ago (monthly pickups)
  // (parcels_picked, src/kpi.js: the same "active" as every other retention); closed figures of last month (scripts/closed_month.py)
  const pRetK = kpiRetention(rows, "prev2Picked", "prevPicked"), pRet = pRetK ? pRetK.actual : null;
  const closed = kind === "am" && VP_PREV && VP_PREV.ams ? VP_PREV.ams[ent.name] || null : null;
  const r = sc.retention, c = sc.churn;
  const unitName = isSales ? "new pickups" : "pickups";
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 250px), 1fr))", gap: 12 }}>
      <VpCard testid="ph-pickups" label={isSales ? "New pickups" : "Pickups"} chip={vpStatusChip(st)} value={fmt(p.actual)} unit={p.target ? "of " + fmt(p.target) + " · " + vpPct(ach) : "no target"}
        info={isSales ? "Pickups of your new merchants and reactivations in the sales month " + SALES_M.label + " (" + SALES_PERIOD + "), against your new-pickups target. The black line is where the sales month should be today (" + el + " of " + full + " working days). " + LEAD_INFO.status
          : "Pickups of your portfolio so far this month, against your monthly target. The black line is where the month should be today (" + el + " of " + full + " working days). " + LEAD_INFO.status + " " + PREV_MONTH_NAME + ", same days: the same merchants in the same days of " + PREV_MONTH_NAME + "."}>
        {p.target ? (
          <div role="progressbar" aria-label="Share of the monthly target" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Math.min(100, ach * 100))} style={{ position: "relative", height: 10, borderRadius: 999, background: COLORS.slateDim }}>
            <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: Math.min(100, ach * 100) + "%", borderRadius: 999, background: fillOf(st ? LEAD_STATUS_COLOR[st.status] : COLORS.navy) }} />
            <div style={{ position: "absolute", top: -4, bottom: -4, left: pace * 100 + "%", width: 2, background: COLORS.text }} />
          </div>) : null}
        <div style={VP_FACTS}>
          {isSales ? (<>
            <VpFact label="Daily average" value={fmt(el ? p.actual / el : 0, 0)} />
            <VpFact label="Still needed" value={p.target ? fmt(Math.max(0, p.target - p.actual)) : "—"} />
          </>) : (<>
            <VpFact label={PREV_MONTH_NAME + ", same days"} value={fmt(ptd)} />
            <VpFact label="Change" value={vpSign(p.actual - ptd) + (ptd ? " (" + vpSign((p.actual / ptd - 1) * 100, 1) + "%)" : "")} tone={tone(p.actual - ptd)} />
          </>)}
        </div>
      </VpCard>
      <VpCard testid="ph-runrate" label="Run rate" chip={!isSales && prevFull ? <VpChip text={run >= prevFull ? "Above " + PREV_MONTH_NAME : "Below " + PREV_MONTH_NAME} good={run >= prevFull} /> : p.target ? <VpChip text={run >= p.target ? "Reaches target" : "Short of target"} good={run >= p.target} /> : null}
        value={fmt(run, 0)} unit={isSales ? (p.target ? vpPct(run / p.target, 0) + " of target" : "") : "vs " + fmt(prevFull) + " in " + PREV_MONTH_NAME}
        info={"Run rate = " + unitName + " so far + average per working day so far × working days left (" + Math.max(0, full - el) + " of " + full + "): where the " + (isSales ? "sales month" : "month") + " ends at today's pace." + (isSales ? "" : " Compared with the same merchants' pickups in all of " + PREV_MONTH_NAME + " (full month).")}>
        <div style={VP_FACTS}>
          {!isSales && <VpFact label={PREV_MONTH_NAME + ", full month"} value={fmt(prevFull)} />}
          {!isSales && <VpFact label="Change" value={prevFull ? vpSign(run - prevFull) + " (" + vpSign((run / prevFull - 1) * 100, 1) + "%)" : "—"} tone={prevFull ? tone(run - prevFull) : undefined} />}
          <VpFact label="Of monthly target" value={p.target ? vpPct(run / p.target, 1) : "no target"} tone={p.target ? tone(run - p.target) : undefined} />
        </div>
      </VpCard>
      <VpCard testid="ph-asp" label={isSales ? "ASP (fresh sales)" : "ASP"} chip={a.target && a.actual != null ? <VpChip text={a.actual >= a.target ? "Above target" : "Below target"} good={a.actual >= a.target} /> : null} value={a.actual == null ? "—" : fmt(a.actual, 1)} unit={a.target ? "target " + fmt(a.target, 1) : "no target"}
        info={(isSales ? "Revenue ÷ delivered parcels of your new merchants and reactivations, sales month so far." : ORG_INFO.asp + " " + PREV_MONTH_NAME + ", same days: the same merchants in the same days of " + PREV_MONTH_NAME + ".")}>
        <div style={VP_FACTS}>
          <VpFact label="vs target" value={a.target && a.actual != null ? vpSign(a.actual - a.target, 1) : "—"} tone={a.target && a.actual != null ? tone(a.actual - a.target) : undefined} />
          {!isSales && <VpFact label={PREV_MONTH_NAME + ", same days"} value={pAsp == null ? "—" : fmt(pAsp, 1)} />}
          {closed ? <VpFact label={"Closed " + PREV_MONTH_NAME} value={closed.asp == null ? "—" : fmt(closed.asp, 1)} /> : null}
          {!isSales && <VpFact label="Change" value={pAsp == null || a.actual == null ? "—" : vpSign(a.actual - pAsp, 1)} tone={pAsp == null || a.actual == null ? undefined : tone(a.actual - pAsp)} />}
        </div>
      </VpCard>
      {isSales ? (
        <VpCard testid="ph-churn" label="Churn" chip={c && c.target != null ? <VpChip text={c.actual <= c.target ? "Better than target" : "Worse than target"} good={c.actual <= c.target} /> : null} value={c ? vpPct(c.actual) : "—"} unit={c && c.target != null ? "target ≤ " + vpPct(c.target) : "no target"}
          info="Last sales month's new merchants with no pickup yet in this sales month ÷ all of last sales month's new merchants. Lower is better. Provisional until the sales month ends.">
          <div style={VP_FACTS}>
            <VpFact label="vs target" value={c && c.target != null ? vpSign((c.actual - c.target) * 100, 1) + " pt" : "—"} tone={c && c.target != null ? tone(c.target - c.actual) : undefined} />
            <VpFact label="Merchants" value={c ? fmt(Math.round(c.actual * c.base)) + " of " + fmt(c.base) : "—"} />
          </div>
        </VpCard>
      ) : (
        <VpCard testid="ph-retention" label="Retention rate" chip={r && r.target != null ? <VpChip text={r.actual >= r.target ? "Above target" : "Below target"} good={r.actual >= r.target} /> : null} value={r ? vpPct(r.actual) : "—"} unit={r && r.target != null ? "target " + vpPct(r.target) : "no target"}
          info={ORG_INFO.retention + " " + PREV_MONTH_NAME + ": the same portfolio, merchants that picked up two months ago and again last month ÷ merchants that picked up two months ago."}>
          <div style={VP_FACTS}>
            <VpFact label="vs target" value={r && r.target != null ? vpSign((r.actual - r.target) * 100, 1) + " pt" : "—"} tone={r && r.target != null ? tone(r.actual - r.target) : undefined} />
            <VpFact label={PREV_MONTH_NAME} value={pRet == null ? "—" : vpPct(pRet)} />
            {closed ? <VpFact label={"Closed " + PREV_MONTH_NAME} value={closed.retention == null ? "—" : vpPct(closed.retention)} /> : null}
            <VpFact label="Change" value={pRet == null || !r ? "—" : vpSign((r.actual - pRet) * 100, 1) + " pt"} tone={pRet == null || !r ? undefined : tone(r.actual - pRet)} />
          </div>
        </VpCard>
      )}
    </div>
  );
}

// ============================================================================
// 2 · Reports. Each report returns { head, rows (plain values for Excel), node }.
// ============================================================================
const PH_BASE = { mtd: "Total portfolio MTD", act: "Merchant activity analysis", cons: "Overall consignee score" };
const PH_LIMIT = 30;
function phLevelWord(kind) { return kind === "sales" ? "your merchants" : "your portfolio"; }

function phRunMtd(X, c) {
  const { store, P, M } = X, inc = PH_MEAS.filter((m) => c.inc.includes(m[0]));
  if (!inc.length) return { head: [], rows: [], node: <div style={{ color: COLORS.textMuted }}>Include at least one measure.</div> };
  const ids = M.map((m) => m.id), wins = phWins(P, c.period);
  if (c.level === "p" && c.period === "m") {
    const w = wins[0], A = phSum(store, ids, w.days), B = phSum(store, ids, w.prev);
    if (P.noPrev) {   // a sales rep's merchants are new or back: no comparison with the days before they joined (issue 20)
      const items = inc.map((m) => ({ k: m[0], l: m[1], v: phFmt(m, m[2](A)), s: "new and returning merchants: no last month to compare with" }));
      return { head: ["Measure", P.name], rows: inc.map((m) => [m[1], phRaw(m, m[2](A))]), node: <PhTiles items={items} /> };
    }
    const items = inc.map((m) => { const a = m[2](A), b = m[2](B); return { k: m[0], l: m[1], v: phFmt(m, a), s: phDelta(m, a, b) + " vs " + P.prevName + ", same days", c: phTone(m, a, b) }; });
    return { head: ["Measure", P.name, P.prevName + ", same days", "Change"], rows: inc.map((m) => { const a = m[2](A), b = m[2](B); return [m[1], phRaw(m, a), phRaw(m, b), a == null || b == null ? "" : phRaw(m, a - b)]; }), node: <PhTiles items={items} /> };
  }
  if (c.level === "p") {
    const head = [c.period === "d" ? "Day" : "Week"].concat(inc.map((m) => m[1]));
    const data = wins.map((w) => ({ w, S: phSum(store, ids, w.days) }));
    return { head, rows: data.map(({ w, S }) => [w.label].concat(inc.map((m) => phRaw(m, m[2](S))))),
      node: <PhTable head={head} testid="ph-mtd-table">{data.map(({ w, S }) => <tr key={w.key}><th scope="row" style={{ ...phTdL, color: w.fri ? COLORS.textMuted : undefined }}>{w.label}</th>{inc.map((m) => <td key={m[0]} style={PH_TD}>{phFmt(m, m[2](S))}</td>)}</tr>)}</PhTable> };
  }
  // merchant level: days (or weeks) as columns, one row per merchant and measure
  const all = M.map((x) => ({ x, T: phSum(store, [x.id], wins.length === 1 ? wins[0].days : phRange(P.from, P.to)) })).filter((r) => PH_KEYS.some((k) => r.T[k] > 0)).sort((u, v) => v.T.pk - u.T.pk);
  const shown = c.all ? all : all.slice(0, PH_LIMIT);
  if (c.period === "m") {
    const head = ["Merchant", "Business ID"].concat(inc.map((m) => m[1]));
    return { head, rows: all.map(({ x, T }) => [x.name, x.id].concat(inc.map((m) => phRaw(m, m[2](T))))),
      node: <><PhTable head={head} testid="ph-mtd-table">{shown.map(({ x, T }) => <tr key={x.id}><th scope="row" style={{ ...phTdL, whiteSpace: "normal", minWidth: 160 }}>{x.name}</th><td style={{ ...PH_TD, color: COLORS.textMuted }}>{x.id}</td>{inc.map((m) => <td key={m[0]} style={PH_TD}>{phFmt(m, m[2](T))}</td>)}</tr>)}</PhTable><PhMore n={all.length} shown={shown.length} onMore={c.onAll} /></> };
  }
  const head = ["Merchant", "Measure"].concat(wins.map((w) => w.short), [P.short]);
  const cells = shown.map(({ x }) => ({ x, per: wins.map((w) => phSum(store, [x.id], w.days)), T: phSum(store, [x.id], phRange(P.from, P.to)) }));
  const rowsX = all.flatMap(({ x }) => { const per = wins.map((w) => phSum(store, [x.id], w.days)), T = phSum(store, [x.id], phRange(P.from, P.to)); return inc.map((m) => [x.name, m[1]].concat(per.map((S) => phRaw(m, m[2](S))), [phRaw(m, m[2](T))])); });
  return { head: ["Merchant", "Measure"].concat(wins.map((w) => w.label), [P.name]), rows: rowsX,
    node: <><div style={{ fontSize: 12, color: COLORS.textMuted, marginBottom: 6 }}>{fmt(all.length)} merchants · {c.period === "d" ? "one column per day (Fridays in grey)" : "one column per week"} · scroll sideways for more {c.period === "d" ? "days" : "weeks"}</div>
      <PhTable head={head} testid="ph-mtd-pivot" minWidth={260 + wins.length * 84}>
        {cells.map(({ x, per, T }) => inc.map((m, j) => (
          <tr key={x.id + m[0]} style={{ borderTop: j === 0 ? "2px solid " + COLORS.panelBorder : undefined }}>
            <th scope="row" style={{ ...phTdL, whiteSpace: "normal", minWidth: 150, fontWeight: j === 0 ? 600 : 400, color: j === 0 ? COLORS.text : "transparent" }}>{x.name}</th>
            <td style={{ ...phTdL, color: COLORS.textMuted }}>{m[1]}</td>
            {per.map((S, i) => <td key={i} style={{ ...PH_TD, color: wins[i].fri ? COLORS.textMuted : undefined }}>{phFmt(m, m[2](S))}</td>)}
            <td style={{ ...PH_TD, fontWeight: 700 }}>{phFmt(m, m[2](T))}</td>
          </tr>)))}
      </PhTable><PhMore n={all.length} shown={shown.length} onMore={c.onAll} /></> };
}

function phRunAct(X, c) {
  const { store, P, M } = X, wins = phWins(P, c.period), on = (g) => c.groups.includes(g), G = PH_GROUPS.filter((g) => on(g[0]));
  const per = M.map((x) => ({ x, r: wins.map((w) => phGroupOf(store, x.id, w, P)) }));
  if (c.level === "p" && c.period === "m") {
    const items = G.map(([k, l, col]) => { const L = per.filter((p) => p.r[0] && p.r[0].g === k), v = L.reduce((s, p) => s + p.r[0].cur - p.r[0].prev, 0); return { k, l, dot: col, v: fmt(L.length), s: vpSign(v) + " pickups", c: v > 0 ? COLORS.teal : v < 0 ? COLORS.coral : undefined, n: L.length, vv: v }; });
    return { head: ["Group", "Merchants", "Pickups vs " + P.prevName + ", same days"], rows: items.map((x) => [x.l, x.n, Math.round(x.vv)]), node: <PhTiles items={items} /> };
  }
  if (c.level === "p") {
    const head = [c.period === "d" ? "Day" : "Week"].concat(G.map((g) => g[1]));
    const data = wins.map((w, i) => ({ w, n: G.map(([k]) => per.filter((p) => p.r[i] && p.r[i].g === k).length) }));
    return { head, rows: data.map(({ w, n }) => [w.label].concat(n)),
      node: <PhTable head={head} testid="ph-act-table">{data.map(({ w, n }) => <tr key={w.key}><th scope="row" style={{ ...phTdL, color: w.fri ? COLORS.textMuted : undefined }}>{w.label}</th>{n.map((v, j) => <td key={j} style={{ ...PH_TD, color: G[j][2], fontWeight: 600 }}>{fmt(v)}</td>)}</tr>)}</PhTable> };
  }
  if (c.period === "m") {
    const L = per.filter((p) => p.r[0] && on(p.r[0].g)).sort((a, b) => PH_GROUPS.findIndex((g) => g[0] === a.r[0].g) - PH_GROUPS.findIndex((g) => g[0] === b.r[0].g) || (b.r[0].cur - b.r[0].prev) - (a.r[0].cur - a.r[0].prev));
    const shown = c.all ? L : L.slice(0, PH_LIMIT);
    const head = ["Merchant", "Business ID", "Group", "Pickups", P.prevName + ", same days", "Change", "GR %"];
    return { head, rows: L.map(({ x, r }) => [x.name, x.id, phGrp(r[0].g)[1], r[0].cur, r[0].prev, r[0].cur - r[0].prev, r[0].prev ? Math.round((r[0].cur / r[0].prev - 1) * 1000) / 10 : ""]),
      node: <><PhTable head={head} testid="ph-act-table">{shown.map(({ x, r }) => { const z = r[0], d = z.cur - z.prev; return (
        <tr key={x.id}><th scope="row" style={{ ...phTdL, whiteSpace: "normal", minWidth: 160 }}>{x.name}</th><td style={{ ...PH_TD, color: COLORS.textMuted }}>{x.id}</td><td style={PH_TD}><PhChip g={z.g} /></td><td style={PH_TD}>{fmt(z.cur)}</td><td style={{ ...PH_TD, color: COLORS.textMuted }}>{fmt(z.prev)}</td><td style={{ ...PH_TD, fontWeight: 600, color: d > 0 ? COLORS.teal : d < 0 ? COLORS.coral : undefined }}>{vpSign(d)}</td><td style={PH_TD}>{z.prev ? vpSign((z.cur / z.prev - 1) * 100, 1) + "%" : "—"}</td></tr>); })}</PhTable>
        <PhMore n={L.length} shown={shown.length} onMore={c.onAll} /></> };
  }
  // merchant level, days or weeks as columns: each cell = the merchant's group in that day or week and its change in pickups
  const L = per.filter((p) => p.r.some((z) => z && on(z.g)));
  const shown = c.all ? L : L.slice(0, PH_LIMIT);
  const head = ["Merchant"].concat(wins.map((w) => w.short));
  return { head: ["Merchant", "Business ID"].concat(wins.map((w) => w.label)), rows: L.map(({ x, r }) => [x.name, x.id].concat(r.map((z) => (z && on(z.g) ? phGrp(z.g)[1] + " (" + vpSign(z.cur - z.prev) + ")" : "")))),
    node: <><div style={{ fontSize: 12, color: COLORS.textMuted, marginBottom: 6 }}>{fmt(L.length)} merchants · each cell: the group and the change in pickups against the same {c.period === "d" ? "day" : "days"} one month back · scroll sideways for more</div>
      <PhTable head={head} testid="ph-act-pivot" minWidth={180 + wins.length * 96}>
        {shown.map(({ x, r }) => (
          <tr key={x.id}>
            <th scope="row" style={{ ...phTdL, whiteSpace: "normal", minWidth: 150, fontWeight: 600 }}>{x.name}</th>
            {r.map((z, i) => <td key={i} style={{ ...PH_TD, textAlign: "center" }}>{z && on(z.g) ? <span style={{ display: "inline-flex", flexDirection: "column", alignItems: "center", gap: 2 }}><PhChip g={z.g} /><span style={{ fontSize: 11, color: COLORS.textMuted }}>{vpSign(z.cur - z.prev)}</span></span> : <span style={{ color: COLORS.textFaint }}>·</span>}</td>)}
          </tr>))}
      </PhTable><PhMore n={L.length} shown={shown.length} onMore={c.onAll} /></> };
}

function phRunCons(X, c) {
  const { M } = X, CU = typeof CU_DATA !== "undefined" ? CU_DATA : null;
  if (!CU) return { head: [], rows: [], node: <div style={{ color: COLORS.textMuted }}>Consignee scores are not loaded yet (sql/pull_consignee_scores.sql).</div> };
  const mi = Math.min(CU.months.length - 1, Math.max(0, c.month == null ? CU.months.length - 1 : +c.month));
  const q1 = (c.bid || "").trim().toLowerCase(), q2 = (c.name || "").trim().toLowerCase();
  const ms = M.filter((x) => (!q1 || x.id.toLowerCase().includes(q1)) && (!q2 || String(x.name).toLowerCase().includes(q2)));
  const of = (ids) => { const o = PH_COLOURS.map(() => ({ p: 0, d: 0, c: 0 })); ids.forEach((id) => (CU.p[id] || []).forEach((e) => { if (e[0] !== mi) return; const j = PH_COLOURS.findIndex((x) => x[1] === e[1]); if (j < 0) return; o[j].p += e[2]; o[j].d += e[3]; o[j].c += e[4] || 0; })); return o; };
  const pct = (a, b) => (b ? fmt((a / b) * 100, 1) + "%" : "—");
  const mLabel = cuMonthLabel(CU.months[mi]);
  if (!ms.length) return { head: [], rows: [], node: <div style={{ color: COLORS.textMuted }}>No merchant matches the filters.</div> };
  const chip = (j) => <span style={{ display: "inline-block", minWidth: 96, textAlign: "center", background: PH_COLOURS[j][2], color: PH_COLOURS[j][3], borderRadius: 999, padding: "4px 12px", fontWeight: 700, fontSize: 12.5 }}>{PH_COLOURS[j][0]}</span>;
  if (c.level === "p") {
    const o = of(ms.map((x) => x.id)), P = o.reduce((s, x) => s + x.p, 0), D = o.reduce((s, x) => s + x.d, 0), C = o.reduce((s, x) => s + x.c, 0);
    const head = ["Colour", "Orders (share)", "Delivered", "Consignees"];
    if (!P) return { head: [], rows: [], node: <div style={{ color: COLORS.textMuted }}>No parcels with a confirmed delivery attempt in {mLabel}.</div> };
    return { head: ["Colour", "Orders", "Share of orders %", "Delivered %", "Consignees"], rows: o.map((x, j) => [PH_COLOURS[j][0], x.p, P ? Math.round((x.p / P) * 1000) / 10 : "", x.p ? Math.round((x.d / x.p) * 1000) / 10 : "", x.c]).concat([["Total", P, 100, P ? Math.round((D / P) * 1000) / 10 : "", C]]),
      node: (
        <div style={{ ...UI.table, maxWidth: 680 }}>
          <table data-testid="ph-cons-table" style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <caption style={{ textAlign: "left", padding: "12px 14px 4px", ...UI.label, textTransform: "uppercase", letterSpacing: 0.4 }}>Customer colour, {mLabel}</caption>
            <thead><tr>{head.map((h, i) => <th key={h} scope="col" style={{ ...VP_TH, textAlign: i ? "right" : "left", position: "static" }}>{h}</th>)}</tr></thead>
            <tbody>
              {o.map((x, j) => (
                <tr key={j} data-testid={"ph-cons-" + PH_COLOURS[j][0]}>
                  <th scope="row" style={{ ...phTdL, position: "static" }}>{chip(j)}</th>
                  <td style={PH_TD}><b>{fmt(x.p)}</b> <span style={{ color: COLORS.textMuted }}>({pct(x.p, P)})</span></td>
                  <td style={PH_TD}>{pct(x.d, x.p)}</td>
                  <td style={PH_TD}>{fmt(x.c)}</td>
                </tr>))}
              <tr style={{ fontWeight: 700, background: COLORS.card }}>
                <th scope="row" style={{ ...phTdL, position: "static" }}>Total</th>
                <td style={PH_TD}>{fmt(P)} <span style={{ color: COLORS.textMuted, fontWeight: 400 }}>(100%)</span></td>
                <td style={PH_TD}>{pct(D, P)}</td>
                <td style={PH_TD}>{fmt(C)}</td>
              </tr>
            </tbody>
          </table>
        </div>) };
  }
  const L = ms.map((x) => { const o = of([x.id]), P = o.reduce((s, y) => s + y.p, 0); return { x, o, P, D: o.reduce((s, y) => s + y.d, 0) }; }).filter((r) => r.P > 0).sort((a, b) => b.o[0].p / b.P - a.o[0].p / a.P || b.P - a.P);
  const shown = c.all ? L : L.slice(0, PH_LIMIT);
  const head = ["Merchant", "Business ID", "Orders"].concat(PH_COLOURS.map((x) => x[0] + " %"), ["Delivered %"]);
  return { head, rows: L.map((r) => [r.x.name, r.x.id, r.P].concat(r.o.map((y) => Math.round((y.p / r.P) * 1000) / 10), [Math.round((r.D / r.P) * 1000) / 10])),
    node: <><div style={{ fontSize: 12, color: COLORS.textMuted, marginBottom: 6 }}>{fmt(L.length)} merchants with parcels in {mLabel} · highest share of red first · red share of 25% or more in bold</div>
      <PhTable head={head} testid="ph-cons-merchants" minWidth={760}>
        {shown.map((r) => (
          <tr key={r.x.id}>
            <th scope="row" style={{ ...phTdL, whiteSpace: "normal", minWidth: 150, fontWeight: 600 }}>{r.x.name}</th>
            <td style={{ ...PH_TD, color: COLORS.textMuted }}>{r.x.id}</td>
            <td style={PH_TD}>{fmt(r.P)}</td>
            {r.o.map((y, j) => <td key={j} style={{ ...PH_TD, fontWeight: j === 0 && y.p / r.P >= 0.25 ? 700 : 400, color: j === 0 && y.p / r.P >= 0.25 ? COLORS.coral : undefined }}>{pct(y.p, r.P)}</td>)}
            <td style={PH_TD}>{pct(r.D, r.P)}</td>
          </tr>))}
      </PhTable><PhMore n={L.length} shown={shown.length} onMore={c.onAll} /></> };
}
const PH_RUN = { mtd: phRunMtd, act: phRunAct, cons: phRunCons };

function PhReport({ id, title, tag, base, cfg, setCfg, open, onToggle, X, onDelete, who }) {
  const c = { ...cfg, onAll: () => setCfg({ all: true }) };
  const R = open && X.store ? PH_RUN[base](X, c) : null;
  const seg = (name, key, opts) => (
    <div role="group" aria-label={name} style={{ display: "inline-flex", padding: 3, borderRadius: 999, background: COLORS.slateDim }}>
      {opts.map(([k, l]) => <button key={k} data-testid={"ph-" + id + "-" + key + "-" + k} aria-pressed={cfg[key] === k} onClick={() => setCfg({ [key]: k, all: false })} style={{ border: "none", borderRadius: 999, padding: "6px 12px", minHeight: 32, fontSize: 12.5, fontWeight: 600, background: cfg[key] === k ? COLORS.navy : "transparent", color: cfg[key] === k ? "#fff" : COLORS.text }}>{l}</button>)}
    </div>);
  const info = base === "mtd" ? PH_MEAS_INFO : base === "act" ? PH_GROUP_INFO : PH_CONS_INFO;
  return (
    <div data-testid={"ph-rep-" + id} style={{ ...UI.card, padding: 0, marginBottom: 12, overflow: "hidden" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", padding: "12px 16px" }}>
        <button aria-expanded={open} onClick={onToggle} style={{ display: "inline-flex", alignItems: "center", gap: 8, background: "none", border: "none", padding: "4px 0", minHeight: 36, font: "inherit", fontSize: 15, fontWeight: 700, color: COLORS.text, textAlign: "left" }}>
          {open ? <ChevronDown size={16} aria-hidden="true" /> : <ChevronRight size={16} aria-hidden="true" />}{title}
        </button>
        <InfoTip text={info} />
        <span style={{ fontSize: 11, fontWeight: 700, color: tag === "Default" ? COLORS.textMuted : COLORS.navy, background: tag === "Default" ? COLORS.slateDim : THEME.color.navyTint, borderRadius: 999, padding: "2px 9px" }}>{tag}</span>
        <span style={{ flex: 1 }} />
        {open && R && R.head.length > 0 && <button data-testid={"ph-" + id + "-xlsx"} onClick={() => downloadXlsx(who + " - " + title + ".xlsx", R.head, R.rows, title.slice(0, 31))} style={UI.btnSmall}>Download Excel</button>}
        {onDelete && <button onClick={onDelete} style={{ ...UI.btnSmall, color: COLORS.coral }}>Delete</button>}
      </div>
      {open && (
        <div style={{ padding: "0 16px 16px" }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", marginBottom: 12 }}>
            {base !== "cons" && seg("Period", "period", [["d", "Daily"], ["w", "Weekly"], ["m", X.P.unit === "month" ? "MTD" : "To date"]])}
            {seg("Level", "level", [["p", "Total portfolio"], ["m", "Merchant level"]])}
            {base === "cons" && typeof CU_DATA !== "undefined" && CU_DATA && (
              <PhField label="Month"><select aria-label="Month" value={cfg.month == null ? CU_DATA.months.length - 1 : cfg.month} onChange={(e) => setCfg({ month: +e.target.value })} style={phSel}>{CU_DATA.months.map((m, i) => <option key={m} value={i}>{cuMonthLabel(m)}{i === CU_DATA.months.length - 1 ? " (to date)" : ""}</option>)}</select></PhField>)}
            {base === "cons" && <input aria-label="Business ID" placeholder="Business ID" value={cfg.bid || ""} onChange={(e) => setCfg({ bid: e.target.value })} style={{ ...phSel, minWidth: 150 }} />}
            {base === "cons" && <input aria-label="Business name" placeholder="Business name" value={cfg.name || ""} onChange={(e) => setCfg({ name: e.target.value })} style={{ ...phSel, minWidth: 150 }} />}
          </div>
          {base === "mtd" && (
            <div role="group" aria-label="Measures" style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", marginBottom: 12 }}>
              <span style={{ ...UI.label, marginRight: 2 }}>Include</span>
              {PH_MEAS.map(([k, l]) => <PhPill key={k} testid={"ph-" + id + "-inc-" + k} on={cfg.inc.includes(k)} onClick={() => setCfg({ inc: cfg.inc.includes(k) ? cfg.inc.filter((x) => x !== k) : PH_MEAS.map((m) => m[0]).filter((x) => x === k || cfg.inc.includes(x)) })}>{l}</PhPill>)}
            </div>)}
          {base === "act" && (
            <div role="group" aria-label="Status" style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", marginBottom: 12 }}>
              <span style={{ ...UI.label, marginRight: 2 }}>Status</span>
              <PhPill testid={"ph-" + id + "-grp-all"} on={cfg.groups.length === PH_GROUPS.length} onClick={() => setCfg({ groups: PH_GROUPS.map((g) => g[0]), all: false })}>All</PhPill>
              {PH_GROUPS.map(([k, l, col]) => <PhPill key={k} testid={"ph-" + id + "-grp-" + k} on={cfg.groups.length < PH_GROUPS.length && cfg.groups.includes(k)} onClick={() => { const only = cfg.groups.length === PH_GROUPS.length; const g = only ? [k] : cfg.groups.includes(k) ? cfg.groups.filter((x) => x !== k) : cfg.groups.concat(k); setCfg({ groups: g.length ? g : PH_GROUPS.map((x) => x[0]), all: false }); }}><span aria-hidden="true" style={{ display: "inline-block", width: 8, height: 8, borderRadius: 2, background: col, marginRight: 6 }} />{l}</PhPill>)}
            </div>)}
          {!X.store ? <div role="status" style={{ color: COLORS.textMuted }}>{X.err ? "Could not read the daily data: " + X.err : "Loading the daily data…"}</div> : R.node}
          <div style={{ fontSize: 11.5, color: COLORS.textMuted, marginTop: 10 }}>{base === "cons" ? "Parcels by the month of their first confirmed delivery attempt. Data to " + NEW_DM(DATA.asOf) + "." : <>{X.P.name} ({phDM(X.P.from)} – {phDM(X.P.to)}) against the same day numbers of {X.P.prevName}. Data to {NEW_DM(DATA.asOf)}.</>}</div>
        </div>)}
    </div>
  );
}

function PhBuilder({ onSave, onCancel }) {
  const [d, setD] = useState({ name: "", base: "mtd", period: "w", level: "m", inc: ["pk", "rev", "asp", "dsr"] });
  const set = (o) => setD((x) => ({ ...x, ...o }));
  return (
    <div data-testid="ph-builder" style={{ ...UI.card, marginBottom: 12, display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ fontWeight: 700, fontSize: 14 }}>Build your own report</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
        <PhField label="Name"><input data-testid="ph-b-name" value={d.name} onChange={(e) => set({ name: e.target.value })} placeholder="My weekly report" style={{ ...phSel, minWidth: 200 }} /></PhField>
        <PhField label="Based on"><select data-testid="ph-b-base" value={d.base} onChange={(e) => set({ base: e.target.value })} style={phSel}>{Object.entries(PH_BASE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></PhField>
        {d.base !== "cons" && <PhField label="Period"><select value={d.period} onChange={(e) => set({ period: e.target.value })} style={phSel}><option value="d">Daily</option><option value="w">Weekly</option><option value="m">Month to date</option></select></PhField>}
        <PhField label="Level"><select value={d.level} onChange={(e) => set({ level: e.target.value })} style={phSel}><option value="p">Total portfolio</option><option value="m">Merchant level</option></select></PhField>
      </div>
      {d.base === "mtd" && <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}><span style={UI.label}>Include</span>{PH_MEAS.map(([k, l]) => <PhPill key={k} on={d.inc.includes(k)} onClick={() => set({ inc: d.inc.includes(k) ? d.inc.filter((x) => x !== k) : PH_MEAS.map((m) => m[0]).filter((x) => x === k || d.inc.includes(x)) })}>{l}</PhPill>)}</div>}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button data-testid="ph-b-save" onClick={() => onSave({ ...d, name: d.name.trim() || "My report" })} style={UI.btnPrimary}>Save report</button>
        <button onClick={onCancel} style={UI.btn}>Cancel</button>
        <span style={{ fontSize: 12, color: COLORS.textMuted, alignSelf: "center" }}>Saved in this browser only, for you.</span>
      </div>
    </div>
  );
}

function PhReports({ X, who }) {
  const defCfg = (base, o) => ({ period: "m", level: "p", inc: PH_MEAS.map((m) => m[0]), groups: PH_GROUPS.map((g) => g[0]), month: null, bid: "", name: "", all: false, ...(o || {}) });
  const [mine, setMine] = useState(() => phLoadMine(who));
  const [open, setOpen] = useState({ mtd: true });
  const [cfg, setCfgAll] = useState({});
  const [build, setBuild] = useState(false);
  useEffect(() => { setMine(phLoadMine(who)); setCfgAll({}); }, [who]);
  const list = [{ id: "mtd", base: "mtd", title: PH_BASE.mtd, tag: "Default" }, { id: "act", base: "act", title: PH_BASE.act, tag: "Default" }, { id: "cons", base: "cons", title: PH_BASE.cons, tag: "Default" }]
    .concat(mine.map((r) => ({ id: r.id, base: r.base, title: r.name, tag: "My report", mine: r })));
  const cfgOf = (r) => ({ ...defCfg(r.base, r.mine ? { period: r.mine.period || "m", level: r.mine.level, inc: r.mine.inc || PH_MEAS.map((m) => m[0]) } : null), ...(cfg[r.id] || {}) });
  return (
    <div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        <button data-testid="ph-expand-all" onClick={() => setOpen(Object.fromEntries(list.map((r) => [r.id, true])))} style={UI.btnSmall}>Expand all</button>
        <button onClick={() => setOpen({})} style={UI.btnSmall}>Collapse all</button>
        <button data-testid="ph-build" onClick={() => setBuild(true)} style={{ ...UI.btnSmall, color: COLORS.navy }}>+ Build your own report</button>
      </div>
      {build && <PhBuilder onCancel={() => setBuild(false)} onSave={(d) => { const r = { ...d, id: "r" + Date.now() }; const L = mine.concat(r); setMine(L); phSaveMine(who, L); setOpen((o) => ({ ...o, [r.id]: true })); setBuild(false); }} />}
      {list.map((r) => (
        <PhReport key={r.id} id={r.id} title={r.title} tag={r.tag} base={r.base} cfg={cfgOf(r)} setCfg={(o) => setCfgAll((x) => ({ ...x, [r.id]: { ...(x[r.id] || {}), ...o } }))}
          open={!!open[r.id]} onToggle={() => setOpen((o) => ({ ...o, [r.id]: !o[r.id] }))} X={X} who={who}
          onDelete={r.mine ? () => { const L = mine.filter((x) => x.id !== r.id); setMine(L); phSaveMine(who, L); } : null} />))}
    </div>
  );
}

// ============================================================================
// 3 · Comparison: any measure, portfolio or merchant level; day vs day, week vs week, month vs month, or a day vs the same day last week
// ============================================================================
function PhCompare({ X }) {
  const { store, P, M } = X;
  const days = phRange(0, PH_LAST).reverse();
  const weeks = phWeeksOf(P.prevFrom, P.prevTo).concat(phWeeksOf(P.from, P.to)).reverse();
  const [c, setC] = useState({ level: "p", type: P.noPrev ? "ww" : "mm", a: null, b: null, meas: "pk", dir: "all", all: false, inc: PH_MEAS.map((m) => m[0]) });
  const INC = PH_MEAS.filter((m) => c.inc.includes(m[0]));   // 2026-12-19: include or exclude measures
  const set = (o) => setC((x) => ({ ...x, all: false, ...o }));
  let A, B, aSel = null, bSel = null;
  const dayOpt = days.map((i) => <option key={i} value={i}>{phDay(i)}</option>);
  if (c.type === "dd") {
    const a = c.a == null ? PH_LAST : +c.a, b = c.b == null ? Math.max(0, a - 1) : +c.b;
    A = { label: phDay(a), days: [a] }; B = { label: phDay(b), days: [b] };
    aSel = <select aria-label="Day A" value={a} onChange={(e) => set({ a: e.target.value })} style={phSel}>{dayOpt}</select>; bSel = <select aria-label="Day B" value={b} onChange={(e) => set({ b: e.target.value })} style={phSel}>{dayOpt}</select>;
  } else if (c.type === "sw") {
    const a = c.a == null ? PH_LAST : Math.max(7, +c.a), b = a - 7;
    A = { label: phDay(a), days: [a] }; B = { label: phDay(b) + " (same day last week)", days: [b] };
    aSel = <select aria-label="Day" value={a} onChange={(e) => set({ a: e.target.value })} style={phSel}>{days.filter((i) => i >= 7).map((i) => <option key={i} value={i}>{phDay(i)}</option>)}</select>;
  } else if (c.type === "ww") {
    const full7 = Math.max(0, weeks.findIndex((w) => w.days.length === 7));   // default: the latest full week against the week before
    const a = c.a == null ? full7 : +c.a, b = c.b == null ? Math.min(weeks.length - 1, a + 1) : +c.b;
    A = weeks[a]; B = weeks[b];
    const wo = weeks.map((w, i) => <option key={w.key} value={i}>{w.label}{w.days.length < 7 ? " (" + w.days.length + " days)" : ""}</option>);
    aSel = <select aria-label="Week A" value={a} onChange={(e) => set({ a: e.target.value })} style={phSel}>{wo}</select>; bSel = <select aria-label="Week B" value={b} onChange={(e) => set({ b: e.target.value })} style={phSel}>{wo}</select>;
  } else {
    const cur = phRange(P.from, P.to), full = c.b === "full";
    A = { label: P.name, days: cur }; B = full ? { label: P.prevName + ", full", days: phRange(P.prevFrom, P.prevTo) } : { label: P.prevName + ", same days", days: cur.map(phPrevSame).filter((x) => x != null) };
    bSel = <select aria-label="Compare with" value={full ? "full" : "same"} onChange={(e) => set({ b: e.target.value })} style={phSel}><option value="same">{P.prevName}, same days</option><option value="full">{P.prevName}, full</option></select>;
  }
  // a sales rep's merchants are new or back: only the merchants that had already joined when the earlier period starts are compared (issue 20)
  const bFrom = B && B.days && B.days.length ? phDate(Math.min.apply(null, B.days)) : null;
  const MC = P.noPrev && bFrom ? M.filter((x) => x.jd && x.jd < bFrom) : M;
  const ids = MC.map((x) => x.id), leftOut = M.length - MC.length;
  let head = [], rows = [], node = null;
  if (!store) node = <div role="status" style={{ color: COLORS.textMuted }}>{X.err ? "Could not read the daily data: " + X.err : "Loading the daily data…"}</div>;
  else if (c.level === "p") {
    const SA = phSum(store, ids, A.days), SB = phSum(store, ids, B.days);
    head = ["Measure", A.label, B.label, "Change", "Change %"];
    rows = INC.map((m) => { const a = m[2](SA), b = m[2](SB); return [m[1], phRaw(m, a), phRaw(m, b), a == null || b == null ? "" : phRaw(m, a - b), a == null || !b ? "" : Math.round((a / b - 1) * 1000) / 10]; });
    node = !INC.length ? <div style={{ color: COLORS.textMuted }}>Include at least one measure.</div> : <PhTable head={head} testid="ph-cmp-table">{INC.map((m) => { const a = m[2](SA), b = m[2](SB); return <tr key={m[0]}><th scope="row" style={{ ...phTdL, fontWeight: 600 }}>{m[1]}</th><td style={PH_TD}>{phFmt(m, a)}</td><td style={{ ...PH_TD, color: COLORS.textMuted }}>{phFmt(m, b)}</td><td style={{ ...PH_TD, fontWeight: 600, color: phTone(m, a, b) }}>{phDelta(m, a, b)}</td><td style={{ ...PH_TD, color: phTone(m, a, b) }}>{m[3] === "%" ? "—" : phDeltaPct(a, b)}</td></tr>; })}</PhTable>;
  } else {
    const m = phM(INC.some((x) => x[0] === c.meas) ? c.meas : (INC[0] || PH_MEAS[0])[0]);   // the measure the rows are sorted and filtered by
    const L = MC.map((x) => { const SA = phSum(store, [x.id], A.days), SB = phSum(store, [x.id], B.days); const a = m[2](SA), b = m[2](SB);
        return { x, SA, SB, a, b, d: a == null || b == null ? null : a - b }; })
      .filter((r) => PH_KEYS.some((k) => r.SA[k] || r.SB[k])).filter((r) => c.dir === "all" || (r.d != null && (c.dir === "up" ? r.d > 0 : r.d < 0)))
      .sort((u, v) => (c.dir === "down" ? (u.d || 0) - (v.d || 0) : (v.d || 0) - (u.d || 0)));
    const shown = c.all ? L : L.slice(0, PH_LIMIT);
    head = ["Merchant", "Business ID"].concat(...INC.map((q) => [q[1] + " · " + A.label, q[1] + " · " + B.label, q[1] + " · change"]));
    rows = L.map((r) => [r.x.name, r.x.id].concat(...INC.map((q) => { const a = q[2](r.SA), b = q[2](r.SB); return [phRaw(q, a), phRaw(q, b), a == null || b == null ? "" : phRaw(q, a - b)]; })));
    const sh = ["Merchant"].concat(...INC.map((q) => [q[1] + " · A", "B", "Change"]));
    node = !INC.length ? <div style={{ color: COLORS.textMuted }}>Include at least one measure.</div> : <><div style={{ fontSize: 12, color: COLORS.textMuted, marginBottom: 6 }}>{fmt(L.length)} merchants · A = {A.label}, B = {B.label} · sorted by the change in {m[1]}{c.dir === "up" ? ", increases only" : c.dir === "down" ? ", decreases only (biggest first)" : ""}{INC.length > 2 ? " · scroll sideways for more measures" : ""}</div>
      <PhTable head={sh} testid="ph-cmp-merchants" minWidth={200 + INC.length * 270}>{shown.map((r) => <tr key={r.x.id}><th scope="row" style={{ ...phTdL, whiteSpace: "normal", minWidth: 150, fontWeight: 600 }}>{r.x.name}</th>
        {INC.map((q) => { const a = q[2](r.SA), b = q[2](r.SB); return <React.Fragment key={q[0]}><td style={{ ...PH_TD, borderLeft: "1px solid " + COLORS.panelBorder }}>{phFmt(q, a)}</td><td style={{ ...PH_TD, color: COLORS.textMuted }}>{phFmt(q, b)}</td><td style={{ ...PH_TD, fontWeight: 600, color: phTone(q, a, b) }}>{phDelta(q, a, b)}</td></React.Fragment>; })}</tr>)}</PhTable>
      <PhMore n={L.length} shown={shown.length} onMore={() => setC((x) => ({ ...x, all: true }))} /></>;
  }
  const seg = (name, key, opts) => (
    <div role="group" aria-label={name} style={{ display: "inline-flex", flexWrap: "wrap", padding: 3, borderRadius: 18, background: COLORS.slateDim }}>
      {opts.map(([k, l]) => <button key={k} data-testid={"ph-cmp-" + key + "-" + k} aria-pressed={c[key] === k} onClick={() => set({ [key]: k, ...(key === "type" ? { a: null, b: null } : {}) })} style={{ border: "none", borderRadius: 999, padding: "6px 12px", minHeight: 32, fontSize: 12.5, fontWeight: 600, background: c[key] === k ? COLORS.navy : "transparent", color: c[key] === k ? "#fff" : COLORS.text }}>{l}</button>)}
    </div>);
  return (
    <div style={{ ...UI.card, display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
        {seg("Compare", "type", [["dd", "Day vs day"], ["sw", "Day vs same day last week"], ["ww", "Week vs week"]].concat(P.noPrev ? [] : [["mm", "Month vs month"]]))}
        {leftOut > 0 ? <div data-testid="ph-cmp-leftout" style={{ fontSize: 12, color: COLORS.textMuted }}>{fmt(leftOut) + " merchant" + (leftOut > 1 ? "s" : "") + " left out: they joined after " + NEW_DM(bFrom) + ", so the earlier period has nothing to compare."}</div> : null}
        {seg("Level", "level", [["p", "Total portfolio"], ["m", "Merchant level"]])}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
        {aSel && <PhField label={c.type === "sw" ? "Day" : "A"}>{aSel}</PhField>}
        {c.type === "mm" && <span style={{ fontSize: 12.5, fontWeight: 600 }}>{A.label}</span>}
        <span style={{ fontSize: 12.5, color: COLORS.textMuted }}>vs</span>
        {bSel ? <PhField label={c.type === "mm" ? "" : "B"}>{bSel}</PhField> : <span style={{ fontSize: 12.5, fontWeight: 600 }}>{B.label}</span>}
        {c.level === "m" && <PhField label="Sort by"><select aria-label="Sort by" value={c.meas} onChange={(e) => set({ meas: e.target.value })} style={phSel}>{INC.map((m) => <option key={m[0]} value={m[0]}>{m[1]}</option>)}</select></PhField>}
        {c.level === "m" && seg("Show", "dir", [["all", "All"], ["up", "Increases"], ["down", "Decreases"]])}
        <span style={{ flex: 1 }} />
        {store && head.length > 0 && <button data-testid="ph-cmp-xlsx" onClick={() => downloadXlsx("Comparison - " + A.label + " vs " + B.label + ".xlsx", head, rows, "Comparison")} style={UI.btnSmall}>Download Excel</button>}
      </div>
      <div role="group" aria-label="Measures" style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
        <span style={{ ...UI.label, marginRight: 2 }}>Include</span>
        {PH_MEAS.map(([k, l]) => <PhPill key={k} testid={"ph-cmp-inc-" + k} on={c.inc.includes(k)} onClick={() => setC((x) => ({ ...x, all: false, inc: x.inc.includes(k) ? x.inc.filter((y) => y !== k) : PH_MEAS.map((m) => m[0]).filter((y) => y === k || x.inc.includes(y)) }))}>{l}</PhPill>)}
      </div>
      {node}
      <div style={{ fontSize: 11.5, color: COLORS.textMuted }}>{PH_MEAS_INFO}</div>
    </div>
  );
}

// ============================================================================
// Reports on a team leader's page (2026-12-19): the same three reports and "Build your own report", on the merchants of the page's filter
// (the whole team, one AM or one sales rep), on the calendar month (the 25th rule is for the sales views only). Saved reports: per team leader.
// ============================================================================
function TeamReports({ ctx, team }) {
  const S = ctx.scope(team), isSales = !!S.sales;
  // the whole team or an AM: calendar month, the merchants of section 1. A sales rep: this calendar month's sales month and the merchants
  // of his new pickups and ASP (new and reactivated), as in section 1 (issues 1, 6 and 20)
  const P = useMemo(() => (isSales ? phPeriod("sales", CAL_SALES_M) : phPeriod("am")), [isSales]);
  const { store, err } = usePhStore();
  const M = useMemo(() => {
    if (!isSales) return S.rows.map((r) => ({ id: r.id, name: r.name || r.id, jd: r.jd }));
    const e = S.mem.sales[0], L = (e.newList || []).concat(e.reactList || []);
    return L.map((x) => { const r = LEAD_BY_ID.get(x[0]); return { id: x[0], name: (r && r.name) || x[1] || x[0], jd: (r && r.jd) || x[2] }; });
  }, [ctx, team]);
  if (IS_HISTORY) return <div style={{ ...UI.tile, color: COLORS.textMuted }}>Reports use the daily data of the current month. Switch the month back to the current month to see them.</div>;
  return <div data-testid="team-reports"><div style={{ fontSize: 12, color: COLORS.textMuted, marginBottom: 8 }}>{fmt(M.length)} merchants · {ctx.label(team)}</div><PhReports X={{ store, err, P, M }} who={"tl:" + ctx.entId} /></div>;
}

// ============================================================================
// the page
// ============================================================================
const PH_SECTIONS = [["ph-live", "Live"], ["ph-stand", "Where we stand"], ["ph-reports", "Reports"], ["ph-compare", "Comparison"], ["ph-actions", "Actions"], ["ph-detail", "Merchant detail"]];
function PersonHome({ kind, amName, s }) {
  const ent = kind === "am" ? ORG_AM[amName] : s;
  const who = kind === "am" ? "am:" + amName : "sales:" + (s && s.id);
  const P = useMemo(() => phPeriod(kind), [kind]);
  const { store, err } = usePhStore();
  const rows = useMemo(() => {
    if (kind === "am") return LEAD_ROWS.filter((r) => r.amName === amName);
    if (!s) return [];
    // the merchants of the sales rep's new pickups and ASP: new and reactivated (last month's new that did not pick up are in the Churn card), so
    // Reports and Where we stand count the same merchants (issue 6)
    const ids = new Set((s.newList || []).concat(s.reactList || []).map((x) => x[0]));
    return Array.from(ids).map((id) => LEAD_BY_ID.get(id) || { id });
  }, [kind, amName, s]);
  const M = useMemo(() => {
    if (kind === "am") return rows.map((r) => ({ id: r.id, name: r.name, jd: r.jd }));
    const nm = new Map((s.newList || []).concat(s.reactList || [], s.cohortList || []).map((x) => [x[0], x]));
    return rows.map((r) => ({ id: r.id, name: r.name || (nm.get(r.id) || [])[1] || r.id, jd: r.jd || (nm.get(r.id) || [])[2] }));
  }, [rows]);
  const X = { store, err, P, M };
  const go = (id) => { try { const el = document.getElementById(id); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (e) { /* no layout in tests */ } };
  if (!ent) return null;
  return (
    <div data-testid="ph-home" style={{ marginTop: 4 }}>
      <nav aria-label="Sections" style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 18 }}>
        {PH_SECTIONS.map(([id, l], i) => <button key={id} data-testid={"ph-go-" + id} onClick={() => go(id)} style={{ ...UI.pill(false), flex: "0 0 auto" }}>{i ? i + " · " : ""}{l}</button>)}
      </nav>
      <VpSection id="ph-live" title="Live" info={kind === "am" ? "Parcels created and picked up today for your portfolio, against the same minute yesterday. As before." : "Parcels created and picked up today for your merchants, against the same minute yesterday. As before."}><LiveSection kind={kind} ent={ent} /></VpSection>
      <VpSection id="ph-stand" n={1} title="Where we stand" sub={kind === "am" ? DATA.month + " · your portfolio" : "Sales month " + SALES_M.label + " · " + SALES_PERIOD} info={kind === "am" ? "Against your monthly targets and against " + PREV_MONTH_NAME + "." : "Against your sales-month targets."}><PhStand kind={kind} ent={ent} rows={rows} /></VpSection>
      <VpSection id="ph-reports" n={2} title="Reports" sub={P.name + " · " + fmt(M.length) + " merchants"} info="Click a report to open or close it. Total portfolio MTD is open when you arrive. Pick the period (daily, weekly or to date) and the level (your total or merchant by merchant); at merchant level the days or weeks are columns. Every report downloads as Excel. Build your own report to keep your settings. Reports count calendar days from the daily table, so a new merchant's pickups before the 1st (from the 25th of last month) are in Where we stand but not in the reports.">
        {IS_HISTORY ? <div style={{ ...UI.tile, color: COLORS.textMuted }}>Reports use the daily data of the current month. Switch the month back to the current month to see them.</div> : <PhReports X={X} who={who} />}
      </VpSection>
      <VpSection id="ph-compare" n={3} title="Comparison" info="Compare any measure of the reports: a day with another day, a day with the same day last week, a week with another week, or this month to date with last month (same days or full month). Total portfolio or merchant by merchant.">
        {IS_HISTORY ? <div style={{ ...UI.tile, color: COLORS.textMuted }}>Comparison uses the daily data of the current month.</div> : <PhCompare X={X} />}
      </VpSection>
      <VpSection id="ph-actions" n={4} title="Actions">
        <div data-testid="ph-actions" style={{ ...UI.tile, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <span style={{ fontSize: 11, fontWeight: 700, color: COLORS.navy, background: THEME.color.navyTint, borderRadius: 999, padding: "3px 10px" }}>Coming soon</span>
          <span style={{ color: COLORS.textMuted }}>Suggested next steps for your merchants (calls, visits, price reviews) will show here.</span>
        </div>
      </VpSection>
      <div id="ph-detail" style={{ scrollMarginTop: 12 }} />
    </div>
  );
}
