
// ============================================================================
// Overview tabs
// ============================================================================
const MP_MON3 = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MP_RANGE_MIN = "2026-01-01", MP_RANGE_MAX = DATA.asOf;
function mpShortDate(d) { return MP_MON3[Number(d.slice(5, 7)) - 1] + " " + Number(d.slice(8, 10)); }
function mpMonthStart(m) { return m + "-01"; }
function mpMonthEnd(m) { const [y, mo] = m.split("-").map(Number); return m + "-" + String(new Date(Date.UTC(y, mo, 0)).getUTCDate()).padStart(2, "0"); }
// ---- period mode: "calendar" (AM views: calendar months) or "sales" (sales views: the sales month, 25th of last month to the month end, no comparison with last month,
// Daily and Weekly only). mpSetPeriod runs right after a profile / portfolio is loaded and trims the loaded data to the sales month.
let MP_PERIOD = "calendar";
let MP_CM_MIN_DOM = 0;     // sales mode: first day of the month kept in the current-month detail (parcel issues, tickets, failed attempts)
function mpSetPeriod(period, statusOf) {
  MP_PERIOD = period === "sales" ? "sales" : "calendar"; MP_CM_MIN_DOM = 0;
  if (MP_PERIOD !== "sales") return;
  const s0 = SALES_M.start;
  const days = MP_COMBINED_DAILY.filter((d) => d.date >= s0);
  MP_DAILY_CUR = days; MP_DAILY_PREV = []; MP_COMBINED_DAILY = days;
  MP_CUR_WD = days.filter((d) => dayOfWeekName(d.date) !== "Friday").length;
  const a = mpAggregate(days, false);   // the running sales month: DSR / ASR shown with a "not final" note
  const li = MP_MONTHLY.length - 1, last = MP_MONTHLY[li];
  // the last row becomes "the sales month so far": the cards, chips and issue KPIs read it. Breakdowns the daily data does not have stay empty.
  MP_MONTHLY[li] = { month: last.month, salesPeriod: true, ecomm_pickups: a.ecomm_pickups, fulfillment_pickups: a.fulfillment_pickups, box_pickups: a.box_pickups, parcels_picked: a.parcels_picked,
    parcels_delivered: a.parcels_delivered, delivery_revenue_total: a.delivery_revenue_total, delivery_revenue_vas_total: a.delivery_revenue_vas_total, delivery_revenue_shipping: a.delivery_revenue_total - a.delivery_revenue_vas_total,
    dsr: a.dsr, asr: a.asr, dsr_avg: a.dsr, asr_avg: a.asr, fake_attempts: a.fake_attempts, rto_without_attempt: a.rto_without_attempt, parcels_lost: a.parcels_lost, parcels_damaged: a.parcels_damaged,
    compensation_amount: a.compensation_amount, active_merchants: a.active_merchants != null ? a.active_merchants : last.active_merchants };
  if (MP_PF) {
    const i0 = MP_PF.dateIdx ? MP_PF.dateIdx[s0] : null;
    MP_PF.parsed.forEach((p) => { p.periodPicked = i0 == null ? 0 : p.daily.slice(i0).reduce((x, v) => x + (v || 0), 0); });
    MP_PF.statusOf = statusOf || null;
  }
  if (MP_CM) MP_CM_MIN_DOM = s0.slice(0, 7) === String(MP_CM.asOf).slice(0, 7) ? Number(s0.slice(8)) : 1;
}
const MP_SALES = () => MP_PERIOD === "sales";
const mpGranTabs = () => (MP_SALES() ? ["Daily", "Weekly"] : ["Daily", "Weekly", "Monthly"]);
const mpCurLabel = (monthIdx, td) => (MP_SALES() ? "Sales month" : mpMonthLabel(monthIdx) + (td ? " (MTD)" : ""));
// weeks: Sunday-start calendar weeks, or in sales mode 7-day blocks counted from the 25th (the last block may be partial)
function mpWeekly(days) {
  if (!MP_SALES()) return weeklyFromDailyMP(days);
  const t0 = new Date(SALES_M.start + "T00:00:00Z").getTime(), b = {};
  days.forEach((d) => { const k = Math.floor((new Date(d.date + "T00:00:00Z").getTime() - t0) / (7 * 864e5)); (b[k] = b[k] || []).push(d); });
  return Object.keys(b).map(Number).sort((x, y) => x - y).map((k) => ({ week: "Week " + (k + 1), ...mpAggregate(b[k], false), _partial: b[k].length < 7 }));
}
// same-length pair for the change chips: in sales mode there is no previous period
function mpTdPairP(monthIdx) { return MP_SALES() ? { td: true, cur: mpAggregate(MP_DAILY_CUR, false), prev: null, label: "", curLabel: SALES_PERIOD } : mpTdPair(monthIdx); }
function mpDsrIdxP(monthIdx) { return MP_SALES() ? monthIdx : mpDsrIdx(monthIdx); }
function mpMonthIdxOf(dateStr) { const i = MP_MONTH_KEYS.indexOf(dateStr.slice(0, 7)); return i < 0 ? MP_MONTHLY.length - 1 : Math.min(i, MP_MONTHLY.length - 1); }

// range -> the rows each chart/table plots, per granularity
function mpSeriesForRange(granularity, range) {
  const from = MP_SALES() ? (range.from > SALES_M.start ? range.from : SALES_M.start) : range.from, to = range.to;   // sales mode: the sales month only
  if (MP_SALES() && granularity === "Monthly") granularity = "Daily";
  if (granularity === "Monthly") {
    const curMonth = MP_MONTHLY[MP_MONTHLY.length - 1].month;
    const rows = MP_MONTHLY.filter((m) => mpMonthEnd(m.month) >= from && mpMonthStart(m.month) <= to).map((m) => (m.month === curMonth ? { ...m, dsr_avg: null, asr_avg: null } : m)); // no DSR / ASR for the running month
    return { rows, labels: rows.map((m) => MP_MON3[Number(m.month.slice(5)) - 1]), kind: "month", partialLast: rows.length > 0 && rows[rows.length - 1].month === MP_MONTHLY[MP_MONTHLY.length - 1].month };
  }
  const allDays = MP_COMBINED_DAILY.filter((d) => d.date >= from && d.date <= to);
  if (granularity === "Weekly") {
    const w = mpWeekly(allDays);
    return { rows: w, labels: w.map((x) => mpShortDate(x.start)), kind: "week", partialLast: w.length > 1 && w[w.length - 1].dayCount < 7 };
  }
  const rows = allDays.filter((d) => dayOfWeekName(d.date) !== "Friday"); // Fridays are non-working days: skipping them removes the weekly saw-tooth
  return { rows, labels: rows.map((d) => mpShortDate(d.date)), kind: "day", partialLast: false };
}

function MPDateRange({ range, setRange }) {
  const set = (k, v) => {
    if (!v) return;
    let from = k === "from" ? v : range.from, to = k === "to" ? v : range.to;
    from = from < MP_RANGE_MIN ? MP_RANGE_MIN : from > MP_RANGE_MAX ? MP_RANGE_MAX : from;
    to = to < MP_RANGE_MIN ? MP_RANGE_MIN : to > MP_RANGE_MAX ? MP_RANGE_MAX : to;
    if (from > to) { if (k === "from") to = from; else from = to; }
    setRange({ from, to });
  };
  const inp = { padding: "6px 9px", borderRadius: 12, border: `1px solid ${COLORS.panelBorder2}`, fontSize: 12.5, fontFamily: MP_MONO, background: COLORS.panel, color: COLORS.text };
  const presets = [["YTD", MP_RANGE_MIN], ["Last 3 months", MP_MONTH_KEYS[Math.max(0, MP_MONTH_KEYS.length - 4)] + "-01"], [MP_PREV_LABEL + " → " + MP_CUR_LABEL, MP_DAILY_START]];
  return (
    <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
      <span style={{ fontSize: 12, color: COLORS.textMuted }}>From</span>
      <input type="date" value={range.from} min={MP_RANGE_MIN} max={MP_RANGE_MAX} onChange={(e) => set("from", e.target.value)} style={inp} />
      <span style={{ fontSize: 12, color: COLORS.textMuted }}>to</span>
      <input type="date" value={range.to} min={MP_RANGE_MIN} max={MP_RANGE_MAX} onChange={(e) => set("to", e.target.value)} style={inp} />
      {presets.map(([l, f]) => (
        <button key={l} onClick={() => setRange({ from: f, to: MP_RANGE_MAX })} style={{ padding: "5px 10px", fontSize: 11.5, borderRadius: 999, border: `1px solid ${COLORS.panelBorder2}`, background: range.from === f && range.to === MP_RANGE_MAX ? COLORS.slateDim : COLORS.panel, color: COLORS.textMuted, cursor: "pointer" }}>{l}</button>
      ))}
      <InfoTip text={"Filters every chart and table on this tab. Monthly shows every month the range touches (" + CUR_MONTH_NAME + " is month-to-date). Daily and weekly detail exists from " + PREV_MON3 + " 1. Hero cards, flags, issues and opportunities follow the month of the 'to' date."} />
    </div>
  );
}

// ---- trend cards with their own view buttons ----
function mpAvg(vals) { const t = vals.filter(mpOk); return t.length ? t.reduce((a, b) => a + b, 0) / t.length : null; }
// "Peak X (label) · Low Y (label)" under a trend
function MPRange({ vals, labels, f, partialLast }) {
  const idx = vals.map((v, i) => [v, i]).filter(([v, i]) => mpOk(v) && !(partialLast && i === vals.length - 1));
  if (idx.length < 2) return null;
  const hi = idx.reduce((a, b) => (b[0] > a[0] ? b : a)), lo = idx.reduce((a, b) => (b[0] < a[0] ? b : a));
  return <div style={{ fontSize: 11, color: COLORS.textMuted, marginTop: 4 }}>Peak <strong>{f(hi[0])}</strong> ({labels[hi[1]]}) · Low <strong>{f(lo[0])}</strong> ({labels[lo[1]]})</div>;
}
function MPActiveCard({ m, labels, kind, partialLast }) {
  const [mode, setMode] = useState("Merchants");
  const base = (MP_PF && MP_PF.count) || 0, pct = mode !== "Merchants";
  const vals = m.map((p) => (pct ? (base && mpOk(p.active) ? (p.active / base) * 100 : null) : p.active));
  const f = pct ? (v) => mpPctStr(v, 1) : (v) => fmt(v);
  const insight = mpInsight({ values: vals, labels, kind, partialLast, good: "up", rate: pct, fmtFn: f });
  return (
    <MPChartCard title="Active merchants" info={"Merchants with at least one pickup in the period. 'Share of portfolio' = active merchants ÷ the " + base + " merchants of this portfolio."} insight={insight}>
      <div style={{ marginBottom: 6 }}><MPPillRow tabs={["Merchants", "Share of portfolio"]} active={mode} onChange={setMode} /></div>
      <MPLineChart data={m.map((p, i) => ({ x: labels[i], v: pct ? vals[i] : p.active }))} xKey="x" series={[{ key: "v", label: pct ? "Share of portfolio" : "Active merchants", color: COLORS.chart }]}
        partialLast={partialLast} fmtFn={f} yFormat={pct ? "pct" : undefined} zeroBase={!pct} />
      <MPRange vals={vals} labels={labels} f={f} partialLast={partialLast} />
    </MPChartCard>
  );
}
function MPPerActiveCard({ m, labels, kind, partialLast }) {
  const vals = m.map((p) => (p.active > 0 ? p.vol / p.active : null));
  const insight = mpInsight({ values: vals, labels, kind, partialLast, good: "up", fmtFn: (v) => fmt(v, 1) });
  return (
    <MPChartCard title="Pickups per active merchant" info="Pickups ÷ merchants with at least one pickup in the same period: how much the average active merchant ships." insight={insight}>
      <MPLineChart height={150} data={m.map((p, i) => ({ x: labels[i], v: vals[i] }))} xKey="x" series={[{ key: "v", label: "Pickups per active merchant", color: COLORS.chart }]} zeroBase={false} partialLast={partialLast} fmtFn={(v) => fmt(v, 1)} />
      <MPRange vals={vals} labels={labels} f={(v) => fmt(v, 1)} partialLast={partialLast} />
    </MPChartCard>
  );
}
function MPAspCard({ m, labels, kind, partialLast }) {
  const tot = m.map((p) => p.asp);   // (shipping + VAS revenue) ÷ delivered parcels
  const insight = mpInsight({ values: tot, labels, kind, partialLast, good: "up", fmtFn: (v) => fmt(v, 1) });
  return (
    <MPChartCard title="ASP" info="Average selling price in EGP = (shipping revenue + VAS revenue) ÷ delivered parcels." insight={insight}>
      <MPLineChart height={150} data={m.map((p, i) => ({ x: labels[i], v: tot[i] }))} xKey="x" series={[{ key: "v", label: "ASP", color: COLORS.chart }]} zeroBase={false} partialLast={partialLast} fmtFn={(v) => fmt(v, 1)} />
      <MPRange vals={tot} labels={labels} f={(v) => fmt(v, 1)} partialLast={partialLast} />
    </MPChartCard>
  );
}
function MPRateCard({ title, field, color, threshold, info, m, labels, kind, partialLast }) {
  const vals = m.map((p) => p[field]);
  const insight = mpInsight({ values: vals, labels, kind, partialLast, good: "up", rate: true, fmtFn: (v) => mpPctStr(v, 1) });
  const complete = vals.filter((v, i) => mpOk(v) && !(partialLast && i === vals.length - 1));
  const below = threshold ? complete.filter((v) => v <= threshold.value).length : 0;
  return (
    <MPChartCard title={title} info={info} insight={insight}>
      <MPLineChart data={m.map((p, i) => ({ x: labels[i], v: vals[i] }))} xKey="x" series={[{ key: "v", label: title, color }]} zeroBase={false} yFormat="pct" partialLast={partialLast} />
      <MPRange vals={vals} labels={labels} f={(v) => mpPctStr(v, 1)} partialLast={partialLast} />
      {threshold && complete.length > 0 && <div style={{ fontSize: 11, marginTop: 2, color: below ? COLORS.coral : COLORS.teal }}>{below ? below + " of " + complete.length + " periods at or below " + threshold.value + "%" : "No period at or below " + threshold.value + "%"}</div>}
    </MPChartCard>
  );
}
function MPIncidentCard({ title, field, color, info, m, labels, kind, partialLast, countLabel = "Parcels" }) {
  const [mode, setMode] = useState(countLabel);
  const rate = mode !== countLabel;
  const vals = m.map((p) => (rate ? (p.vol ? (p[field] / p.vol) * 1000 : null) : p[field]));
  const f = rate ? (v) => fmt(v, 1) : (v) => fmt(v);
  const insight = mpInsight({ values: vals, labels, kind, partialLast, good: "down", fmtFn: f });
  return (
    <MPChartCard title={title} info={info} insight={insight}>
      <div style={{ marginBottom: 6 }}><MPPillRow tabs={[countLabel, "Per 1,000 pickups"]} active={mode} onChange={setMode} /></div>
      {rate
        ? <MPLineChart data={m.map((p, i) => ({ x: labels[i], v: vals[i] }))} xKey="x" series={[{ key: "v", label: title + " per 1,000 pickups", color }]} partialLast={partialLast} fmtFn={f} />
        : <MPBarChart data={m.map((p, i) => ({ x: labels[i], v: p[field] }))} xKey="x" series={[{ key: "v", label: title, color }]} partialLast={partialLast} />}
      <MPRange vals={vals} labels={labels} f={f} partialLast={partialLast} />
    </MPChartCard>
  );
}

// ---- the chart set (shared by Overall overview and Current month) ----
function MPMetricCharts({ data }) {
  const { rows, labels, kind, partialLast } = data;
  if (!rows.length) return <MPBanner text={"No data in this range for the chosen view — daily and weekly detail starts on " + PREV_MON3 + " 1. Widen the range or switch to Monthly."} />;
  const m = rows.map(mpRowMetrics);
  const hasFul = m.some((p) => p.ful > 0);
  const ins = (vals, o) => mpInsight({ values: vals, labels, kind, partialLast, ...o });
  const pctIns = (vals, good) => ins(vals, { rate: true, good, fmtFn: (v) => mpPctStr(v, 1) });
  return (
    <>
      <MPSection title="Growth" />
      <MPGrid2>
        <MPChartCard title="Volume" info="Pickups per period, split LM vs Box (mart: ecomm, box and fulfillment pickups)." insight={ins(m.map((p) => p.vol), { good: "up" })}>
          <MPBarChart data={m.map((p, i) => ({ x: labels[i], LM: p.lm, Box: p.box, ...(hasFul ? { Fulfillment: p.ful } : {}) }))} xKey="x" stacked partialLast={partialLast}
            series={[{ key: "LM", label: "LM", color: COLORS.chart }, { key: "Box", label: "Box", color: COLORS.chart2 }, ...(hasFul ? [{ key: "Fulfillment", label: "Fulfillment", color: COLORS.sand }] : [])]} />
        </MPChartCard>
        <MPChartCard title="Revenue" info="Delivery revenue in EGP = shipping + VAS (mart: delivery_revenue_shipping and delivery_revenue_vas_total)." insight={ins(m.map((p) => p.rev), { good: "up" })}>
          <MPBarChart data={m.map((p, i) => ({ x: labels[i], Shipping: p.ship, VAS: p.vas }))} xKey="x" stacked partialLast={partialLast}
            series={[{ key: "Shipping", label: "Shipping", color: COLORS.chart }, { key: "VAS", label: "VAS", color: COLORS.chart2 }]} />
        </MPChartCard>
      </MPGrid2>
      {MP_MODE === "portfolio" && <MPGrid2><MPActiveCard m={m} labels={labels} kind={kind} partialLast={partialLast} /><MPPerActiveCard m={m} labels={labels} kind={kind} partialLast={partialLast} /></MPGrid2>}

      <MPSection title="Pricing & cost" />
      <MPGrid2>
        <MPAspCard m={m} labels={labels} kind={kind} partialLast={partialLast} />
        <MPChartCard title="Compensation" info="Compensation paid to merchants, in EGP (mart: compensation_amount). Lower is better." insight={ins(m.map((p) => p.comp), { good: "down" })}>
          <MPBarChart data={m.map((p, i) => ({ x: labels[i], Compensation: p.comp }))} xKey="x" series={[{ key: "Compensation", label: "Compensation", color: COLORS.chart }]} partialLast={partialLast} />
        </MPChartCard>
      </MPGrid2>

      <MPSection title="Service quality" />
      <MPGrid2>
        <MPRateCard title="DSR" field="dsr" color={COLORS.chart} threshold={{ value: 65, label: "Low ≤65%" }} m={m} labels={labels} kind={kind} partialLast={partialLast}
          info="Delivery success rate = dsr_numerator ÷ dsr_denominator from the mart. 'Low' means 65% or below. Complete periods only: recent parcels have no final outcome yet, so a running month or partial week is left blank." />
        <MPRateCard title="ASR" field="asr" color={COLORS.chart} m={m} labels={labels} kind={kind} partialLast={partialLast}
          info="Attempt success rate = asr_numerator ÷ asr_denominator from the mart (no value on days without delivery attempts). Complete periods only: a running month or partial week is left blank." />
      </MPGrid2>

      <MPSection title="Issues" />
      <MPGrid2>
        <MPIncidentCard title="Lost parcels" field="lost" color={COLORS.chart} m={m} labels={labels} kind={kind} partialLast={partialLast} info="Parcels flagged lost in the period (mart: parcels_lost). Lower is better. 'Per 1,000 pickups' removes the effect of volume." />
        <MPIncidentCard title="Damaged parcels" field="dam" color={COLORS.chart} m={m} labels={labels} kind={kind} partialLast={partialLast} info="Parcels flagged damaged in the period (mart: parcels_damaged). Lower is better. 'Per 1,000 pickups' removes the effect of volume." />
      </MPGrid2>
    </>
  );
}

function MPPeriodTable({ data }) {
  if (!data.rows.length) return null;
  const labelName = data.kind === "month" ? "Month" : data.kind === "week" ? "Week of" : "Day";
  const cols = mpTableCols().map((c, i) => (i === 0 ? { ...c, label: labelName } : c));
  const dayPrev = data.kind === "day" ? (rows, i) => rows.findIndex((x) => x._date === mpAddDays(rows[i]._date, -7)) : undefined;
  return (
    <>
      <MPSection title="Period by period" />
      <MPHeatLegend />
      <MPTable columns={cols} rows={mpMetricTableRows(data.rows.map((r, i) => ({ ...r, _partial: data.partialLast && i === data.rows.length - 1 })), (r, i) => data.labels[i] + (data.partialLast && i === data.rows.length - 1 ? " (MTD)" : ""))} tol={MP_TOL} prevOf={dayPrev} />
    </>
  );
}

// ---- flags ----
function MPFlagChips({ monthIdx }) {
  const cur = MP_MONTHLY[monthIdx];
  if (MP_MODE === "portfolio") {
    const pf = MP_PF, st = pf.stats;
    const dIdx = mpDsrIdxP(monthIdx), dm = MP_MONTHLY[dIdx];
    const lowDsr = dm.dsr_avg != null && dm.dsr_avg <= 0.65;
    const vasShare = cur.active_merchants ? Math.round((cur.vas_merchants / cur.active_merchants) * 100) : 0;
    return (
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 6 }}>
        <MPChip label="Merchants" value={`${pf.count} · ${cur.active_merchants} active in ${MP_SALES() ? "the sales month" : MP_MON3[Number(cur.month.slice(5)) - 1]}`} info="Merchants currently assigned to this AM; 'active' = at least one pickup in the selected month." />
        <MPChip label="Segments" value={st.segmentMix} info="Merchant segment as tagged in the mart, share of this AM's merchants." />
        <MPChip label="DSR status" value={(lowDsr ? "Low DSR" : "Healthy") + (dIdx !== monthIdx ? " (" + mpMonthLabel(dIdx) + ")" : "")} tone={lowDsr ? "coral" : "teal"} info={"Portfolio DSR of " + mpMonthLabel(dIdx) + (dIdx !== monthIdx ? ", the last complete month (DSR is not shown for a running month)" : "") + ". Low = 65% or below."} />
        <MPChip label="Seasonality" value="Coming soon" tag="soon" info="Seasonality tagging is coming soon." />
        {!MP_SALES() && <MPChip label="VAS adoption" value={`${vasShare}% of active merchants`} tone={vasShare >= 50 ? "teal" : "amber"} info="Active merchants with any VAS revenue in the selected month ÷ active merchants." />}
        <MPChip label="Sub-accounts" value={`${st.subs} sub · ${st.parents} parent`} tone="purple" info="Sub-account = accepted invitation under a parent in public.business_invitations. Parent = has accepted sub-accounts." />
        <MPChip label="Websites known" value={`${st.websites} of ${pf.count}`} info="Merchants with a website in public.businesses." />
        <MPChip label="FB ads" value="Coming soon" tag="soon" info="Facebook ads detection is not available yet." />
      </div>
    );
  }
  const flags = computeFlagsMP(monthIdx);
  const dIdx = mpDsrIdxP(monthIdx), dm = MP_MONTHLY[dIdx];
  const lowD = dm.dsr_avg != null && dm.dsr_avg <= 0.65;
  const subInfo = "Sub-account = accepted invitation under a main account (public.business_invitations). " + (MP_X.parentId
    ? "This is a sub-account. Main account ID: " + MP_X.parentId + (MP_X.nSubs ? ". It also has " + MP_X.nSubs + " sub-account" + (MP_X.nSubs > 1 ? "s" : "") + "." : ".")
    : MP_X.nSubs ? "This is a main account with " + MP_X.nSubs + " sub-account" + (MP_X.nSubs > 1 ? "s" : "") + "." : "This is a main account with no sub-accounts.");
  const sub = MP_X.parentId ? { v: "Sub-account of " + (MP_X.parentName || MP_X.parentId) + (MP_X.nSubs ? " · also parent of " + MP_X.nSubs : ""), tone: "purple" }
    : MP_X.nSubs ? { v: "Parent · " + MP_X.nSubs + " sub-account" + (MP_X.nSubs > 1 ? "s" : ""), tone: "blue" } : { v: "Main account" };
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 6 }}>
      <MPChip label="Segment" value={MP_MERCHANT.segment || "—"} info="Merchant segment as tagged in the mart." />
      {!MP_SALES() && <MPChip label="Lifecycle" value={flags.lifecycle} tone={flags.lifecycle === "Retained" ? "teal" : flags.lifecycle === "Reactivated" ? "purple" : "blue"}
        info="New = joined in the selected month. Retained = active last month and this month. Reactivated = active in an earlier month, no pickup last month, pickups again now (calendar months here; the tracker views use 25th-to-25th months). Active = any pickup in the month." />}
      <MPChip label="Account" value={sub.v} tone={sub.tone} info={subInfo} />
      <MPChip label="Seasonality" value="Coming soon" tag="soon" info="Seasonality tagging is coming soon." />
      <MPChip label="DSR status" value={(lowD ? "Low DSR" : "Healthy") + (dIdx !== monthIdx ? " (" + mpMonthLabel(dIdx) + ")" : "")} tone={lowD ? "coral" : "teal"} info={"Low DSR when the DSR of " + mpMonthLabel(dIdx) + " is 65% or below" + (dIdx !== monthIdx ? " (last complete month: DSR is not shown for a running month)." : ".")} />
      {!MP_SALES() && <MPChip label="VAS" value={flags.vasFlag} tone={flags.vasFlag === "None" ? "coral" : flags.vasFlag === "Full" ? "teal" : "amber"}
        info="Core VAS types with revenue in the selected month or the 2 before: Insurance, Next-day, Allow to open, Extra COD, Flexship, Materials. 0 None · 1 Single · 2–5 Multiple · 6 Full." />}
      <MPChip label="Creation source" value={MP_X.source ? MP_X.source + (MP_X.sourcePct != null ? " (" + MP_X.sourcePct + "%)" : "") : "n/a"} info="Most common way this merchant's parcels were created since Jul 1 (mart.v_parcel_lifecycle)." />
      <MPChip label="Website" value={MP_X.website ? <a href={"https://" + MP_X.website} target="_blank" rel="noopener noreferrer" style={{ color: COLORS.blue, textDecoration: "none" }}>{MP_X.website}</a> : "n/a"} info="public.businesses.website, shown as the domain." />
      <MPChip label="FB ads" value="Coming soon" tag="soon" info="Facebook ads detection is not available yet." />
      <MPChip label="Pickup locations" value={MP_X.locations.length ? MP_X.locations.join("  |  ") : "n/a"} info="Top 2 pickup city / zone by parcels since Jul 1 (mart.v_parcel_lifecycle). City and zone, not street addresses." />
    </div>
  );
}

// ---- portfolio-only story blocks ----
function MPPortfolioBlocks({ monthIdx, onOpenMerchant }) {
  const pf = MP_PF; const cur = MP_MONTHLY[monthIdx];
  const sales = MP_SALES();
  const rank = sales ? pf.parsed.map((p) => ({ label: p.item.name, value: p.periodPicked || 0, item: p.item })).filter((r) => r.value > 0).sort((x, y) => y.value - x.value).slice(0, 8) : mpPfRank(monthIdx, "parcels_picked", 8);
  const total = sales ? pf.parsed.reduce((s, p) => s + (p.periodPicked || 0), 0) : pf.parsed.reduce((s, p) => s + (p.monthly[monthIdx].parcels_picked || 0), 0);
  const top5 = rank.slice(0, 5).reduce((s, r) => s + r.value, 0);
  const share = total ? Math.round((top5 / total) * 100) : 0;
  const a = pf.analysis;
  const stc = (k) => (pf.statusOf ? [...pf.statusOf.values()].filter((v) => v === k).length : 0);
  const mix = sales ? [{ label: "New", value: stc("New"), color: COLORS.purple }, { label: "Reactivation", value: stc("Reactivation"), color: COLORS.chart }, { label: "Churned", value: stc("Churned"), color: COLORS.slate }] : [{ label: "Grower", value: a.growerCount, color: COLORS.teal }, { label: "Dropper", value: a.dropperCount, color: COLORS.coral }, { label: "Stable", value: a.stableCount, color: COLORS.blue }, { label: "Churned", value: a.churnedCount, color: COLORS.slate }, { label: "Not activated yet", value: a.notActivatedCount || 0, color: COLORS.amber }, { label: "New", value: a.newCount, color: COLORS.purple }, { label: "Reactivation", value: a.reactivationCount || 0, color: COLORS.chart }];
  return (
    <>
      <MPSection title="Who drives this portfolio" />
      <MPGrid2>
        <MPChartCard title="Top merchants" info={"Top merchants by pickups in " + (sales ? "the sales month (" + SALES_PERIOD + ")" : MP_MON3[Number(cur.month.slice(5)) - 1]) + ". Click a name to open its profile."} insight={total ? { text: `Top 5 = ${share}% of ${mpCompact(total)} pickups`, tone: share >= 70 ? "bad" : "flat" } : null}>
          <MPRankBars data={rank.map((r) => ({ label: r.label, value: r.value, item: r.item }))} onItemClick={onOpenMerchant} fmtFn={(v) => mpCompact(v)} />
        </MPChartCard>
        <MPChartCard title="Where merchants stand now" info={sales ? "Sales month (" + SALES_PERIOD + "): new merchants, reactivations and churned (last sales month's new merchants with no pickup yet)." : "Current month, month-to-date. Growth compares each merchant's daily average so far with the same days of last month (GR %): +15% or more = Grower, -15% or less = Dropper, in between = Stable. Churned = picked up before, no pickups yet this month; not activated yet = never had a parcel picked up; new = first pickup from the 25th of last month, counted from that day; reactivation = active before, with no pickup in the previous 25th-to-25th month (the 25th of two months ago to the 24th of last month) and pickups again since the 25th of last month; their numbers count from the 25th of last month."}>
          <MPRankBars data={mix} fmtFn={(v) => fmt(v)} />
        </MPChartCard>
      </MPGrid2>
    </>
  );
}

function MPOverallOverview({ range, setRange, granularity, setGranularity, monthIdx, onOpenMerchant }) {
  const data = mpSeriesForRange(granularity, range);
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", flexWrap: "wrap", marginBottom: 14 }}>
        {MP_SALES() ? <div data-testid="mp-sales-period" style={{ padding: "7px 14px", borderRadius: 999, background: COLORS.control, border: `1px solid ${COLORS.panelBorder}`, color: COLORS.text, fontWeight: 600, fontSize: 12.5, display: "inline-flex", alignItems: "center", gap: 6 }}><CalendarDays size={14} strokeWidth={1.75} color={COLORS.icon} aria-hidden="true" />Sales month {SALES_M.label}: {SALES_PERIOD} · {MP_CUR_WD} working days so far</div> : <MPDateRange range={range} setRange={setRange} />}
        <MPPillRow tabs={mpGranTabs()} active={MP_SALES() && granularity === "Monthly" ? "Daily" : granularity} onChange={setGranularity} />
      </div>
      <MPFlagChips monthIdx={monthIdx} />
      {(granularity === "Daily" || (MP_SALES() && granularity === "Monthly")) && <div style={{ fontSize: 11, color: COLORS.textFaint, margin: "8px 0 0" }}>Daily view skips Fridays (non-working days).</div>}
      {MP_SALES() && <div style={{ fontSize: 11, color: COLORS.textFaint, margin: "4px 0 0" }}>Sales month only, no comparison with last month. Weeks are 7-day blocks from {NEW_DM(SALES_M.start)}. DSR and ASR of a running month are not final.</div>}
      {MP_MODE === "portfolio" && <MPPortfolioBlocks monthIdx={monthIdx} onOpenMerchant={onOpenMerchant} />}
      <MPMetricCharts data={data} />
      <MPPeriodTable data={data} />
    </div>
  );
}

function MPCurrentMonthOverview({ granularity, setGranularity }) {
  const monthRow = MP_MONTHLY[MP_MONTHLY.length - 1];
  const days = MP_DAILY_CUR;
  let data;
  if (granularity === "Monthly") { const tdp = mpTdPair(MP_MONTHLY.length - 1); data = { rows: [tdp.prev, tdp.cur], labels: [tdp.label, tdp.curLabel], kind: "month", partialLast: false }; }
  else if (granularity === "Weekly") { const w = mpWeekly(days); data = { rows: w, labels: w.map((x) => mpShortDate(x.start)), kind: "week", partialLast: false }; }
  else { const rows = days.filter((d) => dayOfWeekName(d.date) !== "Friday"); data = { rows, labels: rows.map((d) => mpShortDate(d.date)), kind: "day", partialLast: false }; }
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10, marginBottom: 6 }}>
        <MPPillRow tabs={["Daily", "Weekly", "Monthly"]} active={granularity} onChange={setGranularity} />
        <div style={{ padding: "7px 14px", borderRadius: 999, background: COLORS.control, border: `1px solid ${COLORS.panelBorder}`, color: COLORS.text, fontWeight: 600, fontSize: 12.5, display: "inline-flex", alignItems: "center", gap: 6 }}>
          <CalendarDays size={14} strokeWidth={1.75} color={COLORS.icon} aria-hidden="true" />
          Current month: {monthRow.month}
        </div>
      </div>
      <div style={{ fontSize: 11, color: COLORS.textFaint, marginBottom: 4 }}>{MP_CUR_NAME} so far: {days.length} calendar days of data ({MP_CUR_WD} working days). {granularity === "Monthly" ? "Monthly view compares the same days of both months." : granularity === "Daily" ? "Daily view skips Fridays." : ""}</div>
      <MPMetricCharts data={data} />
      <MPPeriodTable data={data} />
    </div>
  );
}
