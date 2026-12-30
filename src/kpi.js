// ============================================================================
// KPI formulas (2026-12-30: one KPI, one definition, one number). Every view takes its numbers from these functions; tests/kpi.mjs
// tests them on made-up data. The definitions are in docs/KPI_DICTIONARY.md. Plain functions only (no page state), so they run in Node too.
// A row is one merchant of the view: mtd = pickups this month so far, ptd = the same days of last month, prevPicked = last month,
// prev2Picked = the month before, rev / dl = revenue / delivered parcels this month so far, pRev / pDlv = the same days of last month.
// ============================================================================
const kpiSum = (rows, k) => rows.reduce((x, r) => x + (r[k] || 0), 0);

// Pickups = sum(parcels_picked) of the view's merchants in the period. A comparison uses the same merchants on both sides.
function kpiPickups(rows) { return kpiSum(rows, "mtd"); }
function kpiSameDays(rows) { return kpiSum(rows, "ptd"); }          // the same merchants, day 1 to the same day number of last month
function kpiPrevFull(rows) { return kpiSum(rows, "prevPicked"); }   // the same merchants, all of last month

// Active merchant = at least one pickup in the period (k = "mtd" this month, "prevPicked" last month).
function kpiActive(rows, k = "mtd") { return rows.filter((r) => (r[k] || 0) > 0).length; }

// ASP = sum(delivery_revenue_total) / sum(parcels_delivered) of the same merchants and days. Revenue includes shipping, VAS and bundles.
function kpiAsp(rows, rev = "rev", dl = "dl") { const d = kpiSum(rows, dl); return d ? kpiSum(rows, rev) / d : null; }

// Retention = merchants active last month that also picked up this month / merchants active last month.
// kpiRetention(rows, "prev2Picked", "prevPicked") is last month's retention for the same merchants.
function kpiRetention(rows, prevKey = "prevPicked", curKey = "mtd") {
  const base = rows.filter((r) => (r[prevKey] || 0) > 0);
  return base.length ? { actual: base.filter((r) => (r[curKey] || 0) > 0).length / base.length, base: base.length } : null;
}

// Working days = every day except Fridays, from one ISO date to another (both included).
function kpiWorkingDays(from, to) {
  let n = 0;
  for (let t = Date.parse(from + "T00:00:00Z"), e = Date.parse(to + "T00:00:00Z"); t <= e; t += 864e5) if (new Date(t).getUTCDay() !== 5) n++;
  return n;
}
// Run rate = so far + average per working day so far x working days left. A sales rep uses the working days of the sales month.
function kpiRunRate(actual, wdElapsed, wdFull) { return wdElapsed ? actual + (actual / wdElapsed) * Math.max(0, wdFull - wdElapsed) : actual; }

// Change in % between two numbers of the same merchants (null when there is nothing to compare with).
function kpiChangePct(a, b) { return b ? (a / b - 1) * 100 : null; }

// Merchant activity, one rule for every view (KPI fix issue 14): average pickups per working day in the period against the same days of
// the period before, with a 15% limit. Groups, in this order:
//   fresh    Fresh churn: no pickup in the period, picked up last month
//   churned  Churned: no pickup in the period nor last month, picked up before
//   newback  New or back: picks up in the period, nothing in the days compared (a new merchant or a return)
//   stopper  Stopper: picks up in the period, none in the last 3 working days, a pickup in the last 30 days
//   grower / dropper / stable: average per working day at least 15% above / at least 15% below / within 15% of the days compared
// x = { cur, prev, wdCur, wdPrev, prevMonth, before, lastActivity, stopFrom, day30, isNew }
function kpiActivity(x) {
  if (!(x.cur > 0)) return x.prevMonth > 0 ? "fresh" : x.before ? "churned" : null;
  if (x.isNew || !(x.prev > 0)) return "newback";
  if (x.lastActivity && x.stopFrom && x.lastActivity < x.stopFrom && (!x.day30 || x.lastActivity >= x.day30)) return "stopper";
  const a = x.cur / Math.max(1, x.wdCur || 1), b = x.prev / Math.max(1, x.wdPrev || 1);
  return a >= b * 1.15 ? "grower" : a <= b * 0.85 ? "dropper" : "stable";
}

// A target outside its range counts as no target (the data job reports the row; the page never changes it). Retention and churn are 0..1.
function kpiTargetOk(type, v) {
  if (v == null || typeof v !== "number" || !isFinite(v)) return false;
  if (type === "retention") return v > 0 && v <= 1;
  if (type === "churn") return v >= 0 && v <= 1;
  if (type === "asp") return v > 0 && v < 1000;
  return v >= 0;
}

const KPI = { kpiSum, kpiPickups, kpiSameDays, kpiPrevFull, kpiActive, kpiAsp, kpiRetention, kpiWorkingDays, kpiRunRate, kpiChangePct, kpiActivity, kpiTargetOk };
