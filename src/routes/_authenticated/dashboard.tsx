import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, ArrowDown, ArrowUp, ArrowUpDown, FileUp, Minus, Search } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend } from "recharts";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/brand-scope";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { useOrg } from "@/lib/org-context";
import { useBranches, useCustomMetrics, useMetrics, useReceivables } from "@/lib/org-data";
import { customByBranch, customMetricDefs, formatCustom } from "@/lib/custom-metrics";
import { agingBuckets, branchStatus, pctDelta, varianceCallouts, type MetricCategory, type MetricRow, type Thresholds } from "@/lib/kpis";
import { formatMoney } from "@/lib/calculators";
import { newId } from "@/lib/report-blocks";

type Cat = "all" | MetricCategory;
export const Route = createFileRoute("/_authenticated/dashboard")({
  validateSearch: (s: Record<string, unknown>): { branch?: string; months?: number; cat?: Cat } => {
    const out: { branch?: string; months?: number; cat?: Cat } = {};
    if (typeof s["branch"] === "string") out.branch = s["branch"];
    const m = Number(s["months"]);
    if ([3, 6, 12, 18].includes(m)) out.months = m;
    if (s["cat"] === "financial" || s["cat"] === "receivables" || s["cat"] === "workforce") out.cat = s["cat"];
    return out;
  },
  head: () => ({ meta: [{ title: "Command Center — Meridian" }, { name: "description", content: "Multi-branch executive KPIs." }] }),
  component: Dashboard,
});

const sum = (rows: MetricRow[], k: keyof MetricRow) => rows.reduce((a, r) => a + Number(r[k]), 0);
const avg = (rows: MetricRow[], k: keyof MetricRow) => (rows.length ? sum(rows, k) / rows.length : 0);
const short = (v: number) => (Math.abs(v) >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : Math.abs(v) >= 1e3 ? `${(v / 1e3).toFixed(0)}K` : v.toFixed(0));
const tip = { contentStyle: { background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 } };

function Delta({ v, invert, suffix = "%" }: { v: number | null; invert?: boolean; suffix?: string }) {
  if (v === null || !Number.isFinite(v)) return <span className="text-xs text-muted-foreground">no prior period</span>;
  const good = invert ? v < 0 : v > 0;
  const flat = Math.abs(v) < 0.05;
  const cls = flat ? "bg-muted text-muted-foreground" : good ? "status-healthy" : "status-critical";
  const Icon = flat ? Minus : v > 0 ? ArrowUp : ArrowDown;
  return <span className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-xs font-medium tabular ${cls}`}><Icon className="h-3 w-3" />{Math.abs(v).toFixed(1)}{suffix}</span>;
}

function Kpi({ label, value, delta, children }: { label: string; value: string; delta: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="card-surface p-5">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
        {delta}
      </div>
      <p className="mt-2 font-display text-2xl font-semibold figure">{value}</p>
      <div className="mt-2 text-xs text-muted-foreground tabular">{children}</div>
    </div>
  );
}

type SortKey = "name" | "revenue" | "vsTarget" | "gm" | "overdue" | "util" | "headcount" | "status";

function Dashboard() {
  const { org, userId } = useOrg();
  const orgId = org!.id;
  const cur = org!.currency;
  const { branch = "all", months = 12, cat = "all" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const go = useNavigate();
  const branches = useBranches(orgId);
  const metrics = useMetrics(orgId);
  const recv = useReceivables(orgId);
  const customRows = useCustomMetrics(orgId);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<{ k: SortKey; dir: 1 | -1 }>({ k: "revenue", dir: -1 });
  const storeKey = `cc:report-callouts:${orgId}`;
  const [included, setIncluded] = useState<string[]>([]);
  useEffect(() => { try { setIncluded(JSON.parse(localStorage.getItem(storeKey) ?? "[]")); } catch { setIncluded([]); } }, [storeKey]);
  const toggle = (id: string, on: boolean) => setIncluded((p) => { const n = on ? [...new Set([...p, id])] : p.filter((x) => x !== id); localStorage.setItem(storeKey, JSON.stringify(n)); return n; });
  const [busy, setBusy] = useState(false);
  const th: Thresholds = { costWarningPct: Number(org!.cost_warning_pct), costCriticalPct: Number(org!.cost_critical_pct), revenueWatchPct: Number(org!.revenue_watch_pct), revenueCriticalPct: Number(org!.revenue_critical_pct) };
  const thKey = `${th.costWarningPct}-${th.costCriticalPct}-${th.revenueWatchPct}-${th.revenueCriticalPct}`;

  const view = useMemo(() => {
    const bl = branches.data ?? [];
    const name = (id: string) => bl.find((b) => b.id === id)?.name ?? "Branch";
    const all = metrics.data ?? [];
    const allPeriods = [...new Set(all.map((r) => r.period))].sort();
    const periods = allPeriods.slice(-months);
    const inBranch = (id: string) => branch === "all" || id === branch;
    const rows = all.filter((r) => periods.includes(r.period) && inBranch(r.branch_id));
    const lastP = periods[periods.length - 1];
    const prevP = periods[periods.length - 2];
    const last = rows.filter((r) => r.period === lastP);
    const prev = rows.filter((r) => r.period === prevP);
    const gp = (l: MetricRow[]) => l.reduce((a, r) => a + r.revenue * r.gross_margin_pct / 100, 0);
    const rev = sum(last, "revenue"), tgt = sum(last, "revenue_target");
    const prevRev = sum(prev, "revenue");
    const gm = rev ? gp(last) / rev * 100 : 0;
    const prevGm = prevRev ? gp(prev) / prevRev * 100 : 0;
    const util = avg(last, "utilization_pct"), prevUtil = avg(prev, "utilization_pct");
    const headcount = sum(last, "headcount"), prevHead = sum(prev, "headcount");

    const rc = (recv.data ?? []).filter((r) => inBranch(r.branch_id));
    const aging = agingBuckets(rc);
    const prevDate = new Date(); prevDate.setDate(prevDate.getDate() - 30);
    const agingPrev = agingBuckets(rc.filter((r) => new Date(r.due_on) <= prevDate), prevDate);
    const overdueBy: Record<string, ReturnType<typeof agingBuckets>> = {};
    for (const b of bl) overdueBy[b.id] = agingBuckets(rc.filter((r) => r.branch_id === b.id));

    const series = periods.map((p) => {
      const pr = rows.filter((r) => r.period === p);
      const r = sum(pr, "revenue");
      return { period: p.slice(0, 7), revenue: r, target: sum(pr, "revenue_target"), gm: r ? +(gp(pr) / r * 100).toFixed(1) : 0, util: +avg(pr, "utilization_pct").toFixed(1), headcount: sum(pr, "headcount") };
    });

    const byBranch = bl.filter((b) => inBranch(b.id)).map((b) => {
      const l = last.filter((r) => r.branch_id === b.id);
      const r = sum(l, "revenue"), t = sum(l, "revenue_target");
      const vsTarget = t ? (r / t - 1) * 100 : 0;
      const od = overdueBy[b.id] ?? { current: 0, d30: 0, d60: 0, d90: 0, overdue: 0 };
      const u = avg(l, "utilization_pct");
      const costRatio = r ? sum(l, "overhead") / r : 0;
      return {
        id: b.id, name: b.name, region: b.region as string | null, revenue: r, target: t, vsTarget,
        gm: r ? gp(l) / r * 100 : 0, overdue: od.overdue, d30: od.d30, d60: od.d60, d90: od.d90,
        util: u, headcount: sum(l, "headcount"),
        status: branchStatus({ vsTargetPct: vsTarget, overdueRatio: r ? od.overdue / r : 0, utilization: u, costRatio }, th),
      };
    });
    const odTotals: Record<string, number> = Object.fromEntries(Object.entries(overdueBy).map(([k, v]) => [k, v.overdue]));
    const callouts = varianceCallouts(rows, name, odTotals, th);
    return { rev, tgt, gm, util, headcount, aging, agingPrev, series, byBranch, callouts, lastP, prevP,
      dRev: pctDelta(rev, prevRev), dGm: prevGm ? gm - prevGm : null, dUtil: prevUtil ? util - prevUtil : null,
      dHead: pctDelta(headcount, prevHead), dOverdue: pctDelta(aging.overdue, agingPrev.overdue) };
  }, [metrics.data, recv.data, branches.data, branch, months, thKey]);

  const tableRows = useMemo(() => {
    const rank = { critical: 0, warning: 1, healthy: 2 };
    const f = view.byBranch.filter((b) => `${b.name} ${b.region ?? ""}`.toLowerCase().includes(q.toLowerCase()));
    return [...f].sort((a, b) => {
      const av = sort.k === "status" ? rank[a.status] : a[sort.k];
      const bv = sort.k === "status" ? rank[b.status] : b[sort.k];
      return (typeof av === "string" ? av.localeCompare(bv as string) : (av as number) - (bv as number)) * sort.dir;
    });
  }, [view.byBranch, q, sort]);

  const customDefs = customMetricDefs(customRows.data ?? []);
  const customBy = customByBranch(customRows.data ?? [], view.lastP);
  const callouts = view.callouts.filter((c) => cat === "all" || c.category === cat);
  const selected = view.callouts.filter((c) => included.includes(c.id));

  async function addToReport() {
    if (!selected.length) return;
    setBusy(true);
    try {
      const { data, error } = await supabase.from("reports").insert({
        organization_id: orgId, created_by: userId, title: `Command Center brief · ${view.lastP?.slice(0, 7)}`,
        blocks: [
          { id: newId(), type: "kpis" },
          { id: newId(), type: "text", heading: "Key anomalies & actions", body: selected.map((c) => `• ${c.text}`).join("\n") },
          { id: newId(), type: "revenue_chart" },
        ] as unknown as Json,
      }).select("id").single();
      if (error) throw error;
      toast.success("Report created");
      go({ to: "/reports/$reportId", params: { reportId: data.id } });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not create report");
    } finally { setBusy(false); }
  }

  if (metrics.isLoading || branches.isLoading) return <p className="text-muted-foreground">Loading metrics…</p>;
  if (!metrics.data?.length) return (
    <div className="card-surface p-8">
      <h1 className="text-2xl font-semibold">No data yet</h1>
      <p className="mt-2 text-muted-foreground">Import monthly branch metrics and receivables to light up the Command Center.</p>
      <Link to="/import" className="mt-4 inline-block text-primary underline">Go to Data import</Link>
    </div>
  );

  const vs = view.tgt ? (view.rev / view.tgt - 1) * 100 : 0;
  const show = (c: MetricCategory) => cat === "all" || cat === c;
  const colHead = (k: SortKey, label: string, right = true) => (
    <th className={`py-2 font-medium ${right ? "text-right" : "text-left"}`}>
      <button className="inline-flex items-center gap-1 hover:text-foreground" onClick={() => setSort((s) => ({ k, dir: s.k === k ? (s.dir === 1 ? -1 : 1) : -1 }))}>
        {label}{sort.k === k ? (sort.dir === 1 ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />) : <ArrowUpDown className="h-3 w-3 opacity-40" />}
      </button>
    </th>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Period ending {view.lastP?.slice(0, 7)} · compared with {view.prevP?.slice(0, 7) ?? "—"}</p>
          <h1 className="text-3xl font-semibold">Executive Command Center</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Select value={branch} onValueChange={(v) => navigate({ search: (p) => ({ ...p, branch: v === "all" ? undefined : v }) })}>
            <SelectTrigger className="w-44" aria-label="Branch"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">All branches</SelectItem>{branches.data?.map((b) => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}</SelectContent>
          </Select>
          <Select value={String(months)} onValueChange={(v) => navigate({ search: (p) => ({ ...p, months: Number(v) }) })}>
            <SelectTrigger className="w-36" aria-label="Timeframe"><SelectValue /></SelectTrigger>
            <SelectContent>{[3, 6, 12, 18].map((m) => <SelectItem key={m} value={String(m)}>Last {m} months</SelectItem>)}</SelectContent>
          </Select>
          <Select value={cat} onValueChange={(v) => navigate({ search: (p) => ({ ...p, cat: v === "all" ? undefined : (v as Cat) }) })}>
            <SelectTrigger className="w-40" aria-label="Metric category"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All metrics</SelectItem>
              <SelectItem value="financial">Financial</SelectItem>
              <SelectItem value="receivables">Receivables</SelectItem>
              <SelectItem value="workforce">Workforce</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {show("financial") && (
          <Kpi label="Revenue vs target" value={formatMoney(view.rev, cur)} delta={<Delta v={view.dRev} />}>
            Target {formatMoney(view.tgt, cur)} · <span className={vs >= 0 ? "text-healthy-foreground" : "text-critical-foreground"}>{vs >= 0 ? "+" : ""}{vs.toFixed(1)}%</span>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted"><div className={`h-full ${vs >= 0 ? "bg-healthy" : "bg-caution"}`} style={{ width: `${Math.min(100, view.tgt ? view.rev / view.tgt * 100 : 0)}%` }} /></div>
          </Kpi>
        )}
        {show("financial") && (
          <Kpi label="Gross margin" value={`${view.gm.toFixed(1)}%`} delta={<Delta v={view.dGm} suffix=" pts" />}>
            Gross profit {formatMoney(view.rev * view.gm / 100, cur)}
          </Kpi>
        )}
        {show("receivables") && (
          <Kpi label="Overdue receivables" value={formatMoney(view.aging.overdue, cur)} delta={<Delta v={view.dOverdue} invert />}>
            <div className="grid grid-cols-3 gap-2">
              {([["1–30d", view.aging.d30, "bg-series-5"], ["31–60d", view.aging.d60, "bg-caution"], ["60d+", view.aging.d90, "bg-critical"]] as const).map(([l, v, c]) => (
                <div key={l}><div className="flex items-center gap-1"><span className={`h-2 w-2 rounded-full ${c}`} />{l}</div><p className="font-medium text-foreground">{short(v)}</p></div>
              ))}
            </div>
          </Kpi>
        )}
        {show("workforce") && (
          <Kpi label="Workforce utilisation" value={`${view.util.toFixed(1)}%`} delta={<Delta v={view.dUtil} suffix=" pts" />}>
            Headcount {view.headcount.toLocaleString()} <Delta v={view.dHead} /> · {formatMoney(view.headcount ? view.rev / view.headcount : 0, cur)} / head
          </Kpi>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <section className="card-surface p-5 lg:col-span-3">
          <h2 className="text-lg font-semibold">Branch performance comparison</h2>
          <p className="text-xs text-muted-foreground">{cat === "receivables" ? "Overdue balance by aging bucket" : cat === "workforce" ? "Utilisation % by branch" : "Revenue vs target, latest month"}</p>
          <div className="mt-4 h-72">
            <ResponsiveContainer>
              <BarChart data={view.byBranch}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis dataKey="name" fontSize={11} tickLine={false} />
                {cat === "workforce" ? (
                  <><YAxis fontSize={11} domain={[0, 100]} unit="%" /><Tooltip {...tip} formatter={(v) => `${Number(v).toFixed(1)}%`} /><Bar dataKey="util" fill="var(--series-2)" name="Utilisation" radius={[4, 4, 0, 0]} /></>
                ) : cat === "receivables" ? (
                  <><YAxis fontSize={11} tickFormatter={short} /><Tooltip {...tip} formatter={(v) => formatMoney(Number(v), cur)} /><Legend />
                    <Bar dataKey="d30" stackId="a" fill="var(--series-5)" name="1–30 days" />
                    <Bar dataKey="d60" stackId="a" fill="var(--caution)" name="31–60 days" />
                    <Bar dataKey="d90" stackId="a" fill="var(--critical)" name="60+ days" radius={[4, 4, 0, 0]} /></>
                ) : (
                  <><YAxis fontSize={11} tickFormatter={short} /><Tooltip {...tip} formatter={(v) => formatMoney(Number(v), cur)} /><Legend />
                    <Bar dataKey="revenue" fill="var(--series-1)" name="Revenue" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="target" fill="var(--series-3)" name="Target" radius={[4, 4, 0, 0]} /></>
                )}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
        <section className="card-surface p-5 lg:col-span-2">
          <h2 className="text-lg font-semibold">Trend over time</h2>
          <p className="text-xs text-muted-foreground">{cat === "workforce" ? "Average utilisation %" : cat === "receivables" ? "Gross margin % (collections context)" : "Monthly revenue vs target"}</p>
          <div className="mt-4 h-72">
            <ResponsiveContainer>
              <LineChart data={view.series}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis dataKey="period" fontSize={11} tickLine={false} />
                {cat === "workforce" ? (
                  <><YAxis fontSize={11} unit="%" domain={["auto", "auto"]} /><Tooltip {...tip} /><Line dataKey="util" stroke="var(--series-2)" strokeWidth={2} dot={false} name="Utilisation %" /></>
                ) : cat === "receivables" ? (
                  <><YAxis fontSize={11} unit="%" domain={["auto", "auto"]} /><Tooltip {...tip} /><Line dataKey="gm" stroke="var(--series-4)" strokeWidth={2} dot={false} name="Gross margin %" /></>
                ) : (
                  <><YAxis fontSize={11} tickFormatter={short} /><Tooltip {...tip} formatter={(v) => formatMoney(Number(v), cur)} /><Legend />
                    <Line dataKey="revenue" stroke="var(--series-1)" strokeWidth={2} dot={false} name="Revenue" />
                    <Line dataKey="target" stroke="var(--series-3)" strokeWidth={2} strokeDasharray="5 4" dot={false} name="Target" /></>
                )}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      <section className="card-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-semibold"><AlertTriangle className="h-5 w-5 text-caution" />Key Anomalies & Action Callouts</h2>
            <p className="text-xs text-muted-foreground">Detected automatically from the filtered data. Toggle the ones to include in a report.</p>
          </div>
          <Button size="sm" onClick={addToReport} disabled={busy || selected.length === 0}><FileUp className="h-4 w-4" />Create report with {selected.length} selected</Button>
        </div>
        {callouts.length === 0 ? <p className="mt-4 text-sm text-muted-foreground">No anomalies in this view. Everything is within thresholds.</p> : (
          <ul className="mt-4 divide-y">
            {callouts.map((c) => (
              <li key={c.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3">
                <div className="flex min-w-0 items-start gap-3">
                  <StatusBadge tone={c.level === "high" ? "critical" : "warning"}>{c.level === "high" ? "High" : "Medium"}</StatusBadge>
                  <div className="min-w-0"><p className="text-sm">{c.text}</p><p className="text-xs capitalize text-muted-foreground">{c.category}</p></div>
                </div>
                <label className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                  <Switch checked={included.includes(c.id)} onCheckedChange={(v) => toggle(c.id, v)} aria-label={`Include in report: ${c.text}`} />
                  <span className="hidden sm:inline">Include in Report</span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Branch breakdown</h2>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search branch or region" className="pl-8" aria-label="Search branches" />
          </div>
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm tabular">
            <thead className="border-b text-xs uppercase text-muted-foreground">
              <tr>{colHead("name", "Branch", false)}{show("financial") && <>{colHead("revenue", "Revenue")}{colHead("vsTarget", "vs target")}{colHead("gm", "GM %")}</>}{show("receivables") && colHead("overdue", "Overdue")}{show("workforce") && <>{colHead("util", "Utilisation")}{colHead("headcount", "Headcount")}</>}{customDefs.map((d) => <th key={d.key} className="py-2 text-right font-medium">{d.label}</th>)}{colHead("status", "Status")}</tr>
            </thead>
            <tbody className="divide-y">
              {tableRows.map((b) => (
                <tr key={b.id} className="hover:bg-muted/40">
                  <td className="py-2.5"><Link to="/dashboard" search={(p) => ({ ...p, branch: b.id })} className="font-medium hover:underline">{b.name}</Link>{b.region && <span className="ml-2 text-xs text-muted-foreground">{b.region}</span>}</td>
                  {show("financial") && <>
                    <td className="text-right">{formatMoney(b.revenue, cur)}</td>
                    <td className={`text-right ${b.vsTarget >= 0 ? "text-healthy-foreground" : "text-critical-foreground"}`}>{b.vsTarget >= 0 ? "+" : ""}{b.vsTarget.toFixed(1)}%</td>
                    <td className="text-right">{b.gm.toFixed(1)}%</td>
                  </>}
                  {show("receivables") && <td className="text-right">{formatMoney(b.overdue, cur)}</td>}
                  {show("workforce") && <>
                    <td className="text-right">{b.util.toFixed(1)}%</td>
                    <td className="text-right">{b.headcount.toLocaleString()}</td>
                  </>}
                  {customDefs.map((d) => <td key={d.key} className="text-right">{formatCustom(customBy[b.id]?.[d.key], cur)}</td>)}
                  <td className="text-right"><StatusBadge tone={b.status}>{b.status === "healthy" ? "Healthy" : b.status === "warning" ? "Watch" : "Critical"}</StatusBadge></td>
                </tr>
              ))}
              {tableRows.length === 0 && <tr><td colSpan={9 + customDefs.length} className="py-6 text-center text-muted-foreground">No branches match “{q}”.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
