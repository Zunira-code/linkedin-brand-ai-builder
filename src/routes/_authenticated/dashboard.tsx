import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo } from "react";
import { AlertTriangle, TrendingDown, TrendingUp } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Line, ComposedChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend } from "recharts";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useOrg } from "@/lib/org-context";
import { useBranches, useMetrics, useReceivables } from "@/lib/org-data";
import { agingBuckets, varianceCallouts } from "@/lib/kpis";
import { formatMoney } from "@/lib/calculators";

export const Route = createFileRoute("/_authenticated/dashboard")({
  validateSearch: (s: Record<string, unknown>): { branch?: string; months?: number } => {
    const out: { branch?: string; months?: number } = {};
    if (typeof s["branch"] === "string") out.branch = s["branch"];
    const m = Number(s["months"]);
    if ([3, 6, 12, 18].includes(m)) out.months = m;
    return out;
  },
  head: () => ({ meta: [{ title: "Command Center — Meridian" }, { name: "description", content: "Multi-branch executive KPIs." }] }),
  component: Dashboard,
});

function Kpi({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "up" | "down" }) {
  return (
    <div className="rounded-lg border bg-card p-5">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-2 font-display text-2xl font-semibold tabular">{value}</p>
      {sub && <p className={`mt-1 flex items-center gap-1 text-xs ${tone === "down" ? "text-destructive" : tone === "up" ? "text-success" : "text-muted-foreground"}`}>
        {tone === "down" ? <TrendingDown className="h-3 w-3" /> : tone === "up" ? <TrendingUp className="h-3 w-3" /> : null}{sub}</p>}
    </div>
  );
}

function Dashboard() {
  const { org } = useOrg();
  const orgId = org!.id;
  const cur = org!.currency;
  const { branch = "all", months = 12 } = Route.useSearch();
  const navigate = Route.useNavigate();
  const branches = useBranches(orgId);
  const metrics = useMetrics(orgId);
  const recv = useReceivables(orgId);
  const name = (id: string) => branches.data?.find((b) => b.id === id)?.name ?? "Branch";

  const view = useMemo(() => {
    const all = metrics.data ?? [];
    const periods = [...new Set(all.map((r) => r.period))].sort().slice(-months);
    const rows = all.filter((r) => periods.includes(r.period) && (branch === "all" || r.branch_id === branch));
    const series = periods.map((p) => {
      const pr = rows.filter((r) => r.period === p);
      return { period: p.slice(0, 7), revenue: sum(pr, "revenue"), target: sum(pr, "revenue_target") };
    });
    const lastP = periods[periods.length - 1];
    const last = rows.filter((r) => r.period === lastP);
    const rev = sum(last, "revenue"), tgt = sum(last, "revenue_target"), oh = sum(last, "overhead"), cash = sum(last, "cash_balance");
    const gp = last.reduce((a, r) => a + r.revenue * r.gross_margin_pct / 100, 0);
    const net = gp - oh;
    const headcount = sum(last, "headcount");
    const util = last.length ? last.reduce((a, r) => a + r.utilization_pct, 0) / last.length : 0;
    const orders = sum(last, "orders");
    const rc = (recv.data ?? []).filter((r) => branch === "all" || r.branch_id === branch);
    const aging = agingBuckets(rc);
    const overdueByBranch: Record<string, number> = {};
    for (const b of branches.data ?? []) overdueByBranch[b.id] = agingBuckets(rc.filter((r) => r.branch_id === b.id)).overdue;
    const byBranch = (branches.data ?? []).filter((b) => branch === "all" || b.id === branch).map((b) => {
      const l = last.filter((r) => r.branch_id === b.id);
      return { id: b.id, name: b.name, revenue: sum(l, "revenue"), target: sum(l, "revenue_target"), overdue: overdueByBranch[b.id] ?? 0, headcount: sum(l, "headcount") };
    });
    const callouts = varianceCallouts(all.filter((r) => periods.includes(r.period) && (branch === "all" || r.branch_id === branch)), name, overdueByBranch);
    return { series, rev, tgt, net, cash, runway: net < 0 ? cash / -net : Infinity, gm: rev ? gp / rev * 100 : 0, headcount, util, orders, aging, byBranch, callouts, lastP };
  }, [metrics.data, recv.data, branches.data, branch, months]);

  if (metrics.isLoading || branches.isLoading) return <p className="text-muted-foreground">Loading metrics…</p>;
  if (!metrics.data?.length) return (
    <div className="rounded-lg border bg-card p-8">
      <h1 className="text-2xl font-semibold">No data yet</h1>
      <p className="mt-2 text-muted-foreground">Import monthly branch metrics and receivables to light up the Command Center.</p>
      <Link to="/import" className="mt-4 inline-block text-primary underline">Go to Data import</Link>
    </div>
  );
  const vs = view.tgt ? (view.rev / view.tgt - 1) * 100 : 0;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Period ending {view.lastP?.slice(0, 7)}</p>
          <h1 className="text-3xl font-semibold">Executive Command Center</h1>
        </div>
        <div className="flex gap-2">
          <Select value={branch} onValueChange={(v) => navigate({ search: (p) => ({ ...p, branch: v === "all" ? undefined : v }) })}>
            <SelectTrigger className="w-48" aria-label="Branch"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">All branches</SelectItem>{branches.data?.map((b) => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}</SelectContent>
          </Select>
          <Select value={String(months)} onValueChange={(v) => navigate({ search: (p) => ({ ...p, months: Number(v) }) })}>
            <SelectTrigger className="w-36" aria-label="Range"><SelectValue /></SelectTrigger>
            <SelectContent>{[3, 6, 12, 18].map((m) => <SelectItem key={m} value={String(m)}>Last {m} months</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Revenue (month)" value={formatMoney(view.rev, cur)} sub={`${vs >= 0 ? "+" : ""}${vs.toFixed(1)}% vs target`} tone={vs >= 0 ? "up" : "down"} />
        <Kpi label="Net profit (month)" value={formatMoney(view.net, cur)} sub={`Gross margin ${view.gm.toFixed(1)}%`} />
        <Kpi label="Overdue receivables" value={formatMoney(view.aging.overdue, cur)} sub={`${formatMoney(view.aging.d90, cur)} over 60 days`} tone={view.aging.d90 > 0 ? "down" : undefined} />
        <Kpi label="Cash runway" value={Number.isFinite(view.runway) ? `${view.runway.toFixed(1)} months` : "Cash positive"} sub={`Cash ${formatMoney(view.cash, cur)}`} />
        <Kpi label="Headcount" value={String(view.headcount)} />
        <Kpi label="Utilisation" value={`${view.util.toFixed(1)}%`} />
        <Kpi label="Orders (month)" value={view.orders.toLocaleString()} />
        <Kpi label="Revenue per head" value={formatMoney(view.headcount ? view.rev / view.headcount : 0, cur)} />
      </div>

      {view.callouts.length > 0 && (
        <section className="rounded-lg border border-warning/60 bg-warning/10 p-5">
          <h2 className="flex items-center gap-2 text-lg font-semibold"><AlertTriangle className="h-5 w-5" /> Variance callouts</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {view.callouts.map((c, i) => <li key={i} className="flex gap-2"><span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${c.level === "high" ? "bg-destructive" : "bg-warning"}`} />{c.text}</li>)}
          </ul>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="rounded-lg border bg-card p-5 lg:col-span-2">
          <h2 className="text-lg font-semibold">Revenue vs target</h2>
          <div className="mt-4 h-72">
            <ResponsiveContainer>
              <ComposedChart data={view.series}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="period" fontSize={11} />
                <YAxis fontSize={11} tickFormatter={(v) => `${(v / 1e6).toFixed(0)}M`} />
                <Tooltip formatter={(v) => formatMoney(Number(v), cur)} />
                <Legend />
                <Bar dataKey="revenue" fill="var(--chart-1)" name="Revenue" />
                <Line dataKey="target" stroke="var(--chart-3)" strokeWidth={2} dot={false} name="Target" />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </section>
        <section className="rounded-lg border bg-card p-5">
          <h2 className="text-lg font-semibold">Receivables aging</h2>
          <div className="mt-4 h-72">
            <ResponsiveContainer>
              <BarChart data={[{ n: "Current", v: view.aging.current }, { n: "1–30", v: view.aging.d30 }, { n: "31–60", v: view.aging.d60 }, { n: "60+", v: view.aging.d90 }]}>
                <XAxis dataKey="n" fontSize={11} /><YAxis fontSize={11} tickFormatter={(v) => `${(v / 1e6).toFixed(1)}M`} />
                <Tooltip formatter={(v) => formatMoney(Number(v), cur)} />
                <Bar dataKey="v" fill="var(--chart-2)" name="Amount" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      <section className="rounded-lg border bg-card p-5">
        <h2 className="text-lg font-semibold">Branch drill-down</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm tabular">
            <thead className="text-left text-xs uppercase text-muted-foreground"><tr><th className="py-2">Branch</th><th>Revenue</th><th>Target</th><th>Variance</th><th>Overdue</th><th>Headcount</th></tr></thead>
            <tbody>
              {view.byBranch.map((b) => {
                const v = b.target ? (b.revenue / b.target - 1) * 100 : 0;
                return (
                  <tr key={b.id} className="border-t">
                    <td className="py-2"><button className="text-primary underline-offset-2 hover:underline" onClick={() => navigate({ search: (p) => ({ ...p, branch: b.id }) })}>{b.name}</button></td>
                    <td>{formatMoney(b.revenue, cur)}</td><td>{formatMoney(b.target, cur)}</td>
                    <td className={v < 0 ? "text-destructive" : "text-success"}>{v.toFixed(1)}%</td>
                    <td>{formatMoney(b.overdue, cur)}</td><td>{b.headcount}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function sum<T extends Record<string, unknown>>(rows: T[], k: keyof T) {
  return rows.reduce((a, r) => a + Number(r[k] ?? 0), 0);
}
