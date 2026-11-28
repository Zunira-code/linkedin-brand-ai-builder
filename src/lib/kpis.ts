export interface MetricRow {
  branch_id: string; period: string; revenue: number; revenue_target: number; gross_margin_pct: number;
  overhead: number; cash_balance: number; headcount: number; utilization_pct: number; orders: number;
}
export interface ReceivableRow { branch_id: string; amount: number; due_on: string; paid: boolean; customer: string }

export function agingBuckets(rows: ReceivableRow[], today = new Date()) {
  const b = { current: 0, d30: 0, d60: 0, d90: 0 };
  for (const r of rows) {
    if (r.paid) continue;
    const days = Math.floor((today.getTime() - new Date(r.due_on).getTime()) / 86400000);
    if (days <= 0) b.current += Number(r.amount);
    else if (days <= 30) b.d30 += Number(r.amount);
    else if (days <= 60) b.d60 += Number(r.amount);
    else b.d90 += Number(r.amount);
  }
  return { ...b, overdue: b.d30 + b.d60 + b.d90 };
}

export type MetricCategory = "financial" | "receivables" | "workforce";
export interface Callout { id: string; level: "high" | "medium"; category: MetricCategory; branchId: string; text: string }

/** Percentage change from prev to cur; null when there is no baseline. */
export function pctDelta(cur: number, prev: number): number | null {
  if (!prev) return null;
  return (cur / prev - 1) * 100;
}

export type BranchStatus = "healthy" | "warning" | "critical";
/** Status from revenue-vs-target %, overdue share of revenue and utilisation. */
/** Per-organization alert thresholds, all in percent. */
export interface Thresholds { costWarningPct: number; costCriticalPct: number; revenueWatchPct: number; revenueCriticalPct: number }
/** Platform defaults applied to new organizations. */
export const DEFAULT_THRESHOLDS: Thresholds = { costWarningPct: 35, costCriticalPct: 45, revenueWatchPct: 10, revenueCriticalPct: 20 };

export function branchStatus(o: { vsTargetPct: number; overdueRatio: number; utilization: number; costRatio: number }, t: Thresholds = DEFAULT_THRESHOLDS): BranchStatus {
  const cost = o.costRatio * 100;
  if (o.vsTargetPct <= -t.revenueCriticalPct || o.overdueRatio > 0.75 || cost > t.costCriticalPct) return "critical";
  if (o.vsTargetPct <= -t.revenueWatchPct || o.overdueRatio > 0.5 || o.utilization < 62 || cost > t.costWarningPct) return "warning";
  return "healthy";
}

export function varianceCallouts(rows: MetricRow[], branchName: (id: string) => string, overdueByBranch: Record<string, number>, t: Thresholds = DEFAULT_THRESHOLDS): Callout[] {
  const out: Callout[] = [];
  const add = (c: Omit<Callout, "id">, key: string) => out.push({ ...c, id: `${c.branchId}:${key}` });
  const byBranch = new Map<string, MetricRow[]>();
  for (const r of rows) byBranch.set(r.branch_id, [...(byBranch.get(r.branch_id) ?? []), r]);
  for (const [id, list] of byBranch) {
    const s = [...list].sort((a, b) => a.period.localeCompare(b.period));
    const last = s[s.length - 1];
    const prev3 = s.slice(-4, -1);
    if (!last) continue;
    const n = branchName(id);
    const vsTarget = last.revenue_target ? (last.revenue / last.revenue_target - 1) * 100 : 0;
    if (vsTarget <= -t.revenueWatchPct) add({ level: vsTarget <= -t.revenueCriticalPct ? "high" : "medium", category: "financial", branchId: id, text: `${n} revenue is ${Math.abs(vsTarget).toFixed(0)}% below target this month.` }, "target");
    if (prev3.length === 3) {
      const avg = prev3.reduce((a, r) => a + Number(r.revenue), 0) / 3;
      const chg = avg ? (last.revenue / avg - 1) * 100 : 0;
      if (chg <= -12) add({ level: "medium", category: "financial", branchId: id, text: `${n} revenue dropped ${Math.abs(chg).toFixed(0)}% vs its 3-month average.` }, "trend");
    }
    const cost = last.revenue ? last.overhead / last.revenue * 100 : 0;
    if (cost > t.costWarningPct) add({ level: cost > t.costCriticalPct ? "high" : "medium", category: "financial", branchId: id, text: `${n} overhead is ${cost.toFixed(0)}% of revenue, above the ${cost > t.costCriticalPct ? `${t.costCriticalPct}% critical` : `${t.costWarningPct}% warning`} threshold.` }, "cost");
    const net = last.revenue * (last.gross_margin_pct / 100) - last.overhead;
    if (net < 0 && last.cash_balance / -net < 3) add({ level: "high", category: "financial", branchId: id, text: `${n} has under 3 months of cash runway at current burn.` }, "runway");
    if (last.utilization_pct < 62) add({ level: "medium", category: "workforce", branchId: id, text: `${n} workforce utilisation is low at ${Number(last.utilization_pct).toFixed(0)}%.` }, "util");
    const od = overdueByBranch[id] ?? 0;
    if (last.revenue > 0 && od > last.revenue * 0.5) add({ level: od > last.revenue ? "high" : "medium", category: "receivables", branchId: id, text: `${n} overdue receivables exceed ${od > last.revenue ? "a full" : "half a"} month of revenue.` }, "overdue");
  }
  return out.sort((a, b) => (a.level === b.level ? 0 : a.level === "high" ? -1 : 1));
}
