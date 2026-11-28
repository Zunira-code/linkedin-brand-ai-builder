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

export interface Callout { level: "high" | "medium"; text: string }
export function varianceCallouts(rows: MetricRow[], branchName: (id: string) => string, overdueByBranch: Record<string, number>): Callout[] {
  const out: Callout[] = [];
  const byBranch = new Map<string, MetricRow[]>();
  for (const r of rows) byBranch.set(r.branch_id, [...(byBranch.get(r.branch_id) ?? []), r]);
  for (const [id, list] of byBranch) {
    const s = [...list].sort((a, b) => a.period.localeCompare(b.period));
    const last = s[s.length - 1];
    const prev3 = s.slice(-4, -1);
    if (!last) continue;
    const vsTarget = last.revenue_target ? (last.revenue / last.revenue_target - 1) * 100 : 0;
    if (vsTarget <= -10) out.push({ level: vsTarget <= -20 ? "high" : "medium", text: `${branchName(id)} revenue is ${Math.abs(vsTarget).toFixed(0)}% below target this month.` });
    if (prev3.length === 3) {
      const avg = prev3.reduce((a, r) => a + Number(r.revenue), 0) / 3;
      const chg = avg ? (last.revenue / avg - 1) * 100 : 0;
      if (chg <= -12) out.push({ level: "medium", text: `${branchName(id)} revenue dropped ${Math.abs(chg).toFixed(0)}% vs its 3-month average.` });
    }
    const net = last.revenue * (last.gross_margin_pct / 100) - last.overhead;
    if (net < 0 && last.cash_balance / -net < 3) out.push({ level: "high", text: `${branchName(id)} has under 3 months of cash runway at current burn.` });
    if (last.utilization_pct < 62) out.push({ level: "medium", text: `${branchName(id)} workforce utilisation is low at ${Number(last.utilization_pct).toFixed(0)}%.` });
    const od = overdueByBranch[id] ?? 0;
    if (last.revenue > 0 && od > last.revenue * 0.5) out.push({ level: "medium", text: `${branchName(id)} overdue receivables exceed half a month of revenue.` });
  }
  return out.sort((a, b) => (a.level === b.level ? 0 : a.level === "high" ? -1 : 1));
}
