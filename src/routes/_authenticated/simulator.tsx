import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PushToReport } from "@/components/push-to-report";
import { useOrg } from "@/lib/org-context";
import {
  CURRENCIES, formatMoney, reportingRoi, marginScenario, complianceScore,
  COMPLIANCE_DOMAINS, COMPLIANCE_ITEMS, type Answer, type Currency,
} from "@/lib/calculators";

export const Route = createFileRoute("/_authenticated/simulator")({
  validateSearch: (s: Record<string, unknown>): { tab?: string } => (typeof s["tab"] === "string" ? { tab: s["tab"] } : {}),
  head: () => ({ meta: [{ title: "Simulator — Meridian" }, { name: "description", content: "ROI, margin and compliance simulators." }] }),
  component: Simulator,
});

function SliderField({ label, value, min, max, step = 1, onChange, fmt }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; fmt?: (v: number) => string }) {
  return (
    <div>
      <div className="flex justify-between text-sm"><Label>{label}</Label><span className="font-mono tabular">{fmt ? fmt(value) : value}</span></div>
      <Slider className="mt-2" value={[value]} min={min} max={max} step={step} onValueChange={(v) => onChange(v[0] ?? value)} aria-label={label} />
    </div>
  );
}
function NumField({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return <div><Label>{label}</Label><Input type="number" className="mt-1 tabular" value={value} onChange={(e) => onChange(Number(e.target.value) || 0)} /></div>;
}
function Out({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return <div className={`rounded-lg border p-4 ${strong ? "bg-sidebar text-white" : "bg-card"}`}><p className="text-xs uppercase tracking-wide opacity-70">{label}</p><p className="mt-1 font-display text-2xl font-semibold tabular">{value}</p></div>;
}

function Simulator() {
  const { org } = useOrg();
  const [currency, setCurrency] = useState<Currency>(org!.currency);
  const { tab = "roi" } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-3xl font-semibold">Interactive Simulator</h1>
        <Select value={currency} onValueChange={(v) => setCurrency(v as Currency)}>
          <SelectTrigger className="w-32" aria-label="Currency"><SelectValue /></SelectTrigger>
          <SelectContent>{CURRENCIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <Tabs value={tab} onValueChange={(v) => navigate({ search: { tab: v } })}>
        <TabsList className="flex-wrap">
          <TabsTrigger value="roi">Reporting ROI</TabsTrigger>
          <TabsTrigger value="margin">Margin & runway</TabsTrigger>
          <TabsTrigger value="compliance">Compliance readiness</TabsTrigger>
        </TabsList>
        <TabsContent value="roi"><RoiCalc c={currency} /></TabsContent>
        <TabsContent value="margin"><MarginCalc c={currency} /></TabsContent>
        <TabsContent value="compliance"><ComplianceCalc /></TabsContent>
      </Tabs>
    </div>
  );
}

function RoiCalc({ c }: { c: Currency }) {
  const [i, set] = useState({ branches: 6, staff: 12, hoursPerWeek: 9, hourlyCost: 1500, errorRate: 12, automationPct: 70, annualPlatformCost: 1_800_000 });
  const u = (k: keyof typeof i) => (v: number) => set({ ...i, [k]: v });
  const r = reportingRoi(i);
  const m = (v: number) => formatMoney(v, c);
  const payback = Number.isFinite(r.paybackMonths) ? `${r.paybackMonths.toFixed(1)} months` : "—";
  return (
    <div className="mt-4 grid gap-6 lg:grid-cols-[360px_1fr]">
      <div className="space-y-5 rounded-lg border bg-card p-5">
        <SliderField label="Branches / departments" value={i.branches} min={1} max={50} onChange={u("branches")} />
        <SliderField label="Staff involved in reporting" value={i.staff} min={1} max={200} onChange={u("staff")} />
        <SliderField label="Manual hours per person / week" value={i.hoursPerWeek} min={1} max={40} onChange={u("hoursPerWeek")} />
        <NumField label={`Fully-loaded hourly cost (${c})`} value={i.hourlyCost} onChange={u("hourlyCost")} />
        <SliderField label="Error / rework rate" value={i.errorRate} min={0} max={50} onChange={u("errorRate")} fmt={(v) => `${v}%`} />
        <SliderField label="Hours automated" value={i.automationPct} min={10} max={95} onChange={u("automationPct")} fmt={(v) => `${v}%`} />
        <NumField label={`Annual platform cost (${c})`} value={i.annualPlatformCost} onChange={u("annualPlatformCost")} />
      </div>
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <Out strong label="Cost of inaction / year" value={m(r.costOfInaction)} />
          <Out label="Hours saved / year" value={Math.round(r.hoursSaved).toLocaleString()} />
          <Out label="Money saved / year" value={m(r.moneySaved)} />
          <Out label="Net savings / year" value={m(r.netSavings)} />
          <Out label="Net ROI" value={`${r.roiPct.toFixed(0)}%`} />
          <Out label="Payback period" value={payback} />
        </div>
        <div className="h-64 rounded-lg border bg-card p-4">
          <ResponsiveContainer>
            <BarChart data={[{ n: "Annual cost", before: r.costOfInaction, after: r.afterCost }]}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" /><XAxis dataKey="n" /><YAxis tickFormatter={(v) => `${(v / 1e6).toFixed(1)}M`} fontSize={11} />
              <Tooltip formatter={(v) => m(Number(v))} /><Legend />
              <Bar dataKey="before" name="Before" fill="var(--chart-4)" /><Bar dataKey="after" name="After" fill="var(--chart-1)" />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <PushToReport kind="roi" name="Manual reporting ROI" inputs={i} block={{
          kind: "roi", name: "Manual reporting cost-savings", currency: c,
          rows: [
            { label: "Cost of inaction / year", value: m(r.costOfInaction) }, { label: "Hours saved / year", value: Math.round(r.hoursSaved).toLocaleString() },
            { label: "Money saved / year", value: m(r.moneySaved) }, { label: "Net ROI", value: `${r.roiPct.toFixed(0)}%` }, { label: "Payback", value: payback },
          ],
          chart: [{ label: "Annual cost", a: r.costOfInaction, b: r.afterCost }], chartLabels: ["Before", "After"],
        }} />
      </div>
    </div>
  );
}

function MarginCalc({ c }: { c: Currency }) {
  const [i, set] = useState({ monthlyRevenue: 45_000_000, grossMarginPct: 34, fixedOverhead: 14_500_000, overdueReceivables: 38_000_000, cashOnHand: 60_000_000, overheadChangePct: -5, collectionImprovementPct: 10, newBranch: false, newBranchRevenue: 4_000_000, newBranchOverhead: 2_200_000 });
  const u = (k: keyof typeof i) => (v: number) => set({ ...i, [k]: v });
  const r = marginScenario(i);
  const m = (v: number) => formatMoney(v, c);
  const rw = (v: number) => (Number.isFinite(v) ? `${v.toFixed(1)} mo` : "Cash positive");
  return (
    <div className="mt-4 grid gap-6 lg:grid-cols-[360px_1fr]">
      <div className="space-y-5 rounded-lg border bg-card p-5">
        <NumField label={`Monthly revenue (${c})`} value={i.monthlyRevenue} onChange={u("monthlyRevenue")} />
        <SliderField label="Gross margin" value={i.grossMarginPct} min={5} max={90} onChange={u("grossMarginPct")} fmt={(v) => `${v}%`} />
        <NumField label={`Fixed overhead / month (${c})`} value={i.fixedOverhead} onChange={u("fixedOverhead")} />
        <NumField label={`Overdue receivables (${c})`} value={i.overdueReceivables} onChange={u("overdueReceivables")} />
        <NumField label={`Cash on hand (${c})`} value={i.cashOnHand} onChange={u("cashOnHand")} />
        <SliderField label="Overhead change" value={i.overheadChangePct} min={-30} max={30} onChange={u("overheadChangePct")} fmt={(v) => `${v > 0 ? "+" : ""}${v}%`} />
        <SliderField label="Overdue collected" value={i.collectionImprovementPct} min={0} max={100} onChange={u("collectionImprovementPct")} fmt={(v) => `${v}%`} />
        <div className="flex items-center gap-2"><Switch checked={i.newBranch} onCheckedChange={(v) => set({ ...i, newBranch: v })} id="nb" /><Label htmlFor="nb">Open a new branch</Label></div>
        {i.newBranch && <>
          <NumField label={`New branch revenue / month (${c})`} value={i.newBranchRevenue} onChange={u("newBranchRevenue")} />
          <NumField label={`New branch overhead / month (${c})`} value={i.newBranchOverhead} onChange={u("newBranchOverhead")} />
        </>}
      </div>
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Out strong label="Net profit / month" value={m(r.scenario.netProfit)} />
          <Out label="Break-even revenue" value={m(r.scenario.breakEvenRevenue)} />
          <Out label="Cash recovered" value={m(r.cashRecovered)} />
          <Out label="Cash runway" value={rw(r.scenario.runwayMonths)} />
        </div>
        <div className="overflow-x-auto rounded-lg border bg-card p-4">
          <table className="w-full text-sm tabular">
            <thead className="text-left text-xs uppercase text-muted-foreground"><tr><th className="py-2"></th><th>Baseline</th><th>Scenario</th></tr></thead>
            <tbody>
              {([["Revenue", "revenue"], ["Overhead", "overhead"], ["Net profit", "netProfit"], ["Break-even revenue", "breakEvenRevenue"]] as const).map(([l, k]) => (
                <tr key={k} className="border-t"><td className="py-2">{l}</td><td>{m(r.base[k])}</td><td className="font-semibold">{m(r.scenario[k])}</td></tr>
              ))}
              <tr className="border-t"><td className="py-2">Net margin</td><td>{r.base.netMarginPct.toFixed(1)}%</td><td className="font-semibold">{r.scenario.netMarginPct.toFixed(1)}%</td></tr>
              <tr className="border-t"><td className="py-2">Runway</td><td>{rw(r.base.runwayMonths)}</td><td className="font-semibold">{rw(r.scenario.runwayMonths)}</td></tr>
            </tbody>
          </table>
        </div>
        <PushToReport kind="margin" name="Margin & runway scenario" inputs={i} block={{
          kind: "margin", name: "Margin, break-even & cash runway", currency: c,
          rows: [
            { label: "Net profit / month", value: `${m(r.base.netProfit)} → ${m(r.scenario.netProfit)}` },
            { label: "Net margin", value: `${r.base.netMarginPct.toFixed(1)}% → ${r.scenario.netMarginPct.toFixed(1)}%` },
            { label: "Break-even revenue", value: m(r.scenario.breakEvenRevenue) },
            { label: "Cash recovered from receivables", value: m(r.cashRecovered) },
            { label: "Cash runway", value: `${rw(r.base.runwayMonths)} → ${rw(r.scenario.runwayMonths)}` },
          ],
          chart: [{ label: "Net profit", a: r.base.netProfit, b: r.scenario.netProfit }, { label: "Overhead", a: r.base.overhead, b: r.scenario.overhead }], chartLabels: ["Baseline", "Scenario"],
        }} />
      </div>
    </div>
  );
}

function ComplianceCalc() {
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [branches, setBranches] = useState(5);
  const r = complianceScore(answers, branches);
  const tierCls = r.tier === "Low" ? "bg-success text-success-foreground" : r.tier === "Moderate" ? "bg-warning text-warning-foreground" : "bg-destructive text-destructive-foreground";
  return (
    <div className="mt-4 grid gap-6 lg:grid-cols-[1fr_380px]">
      <div className="space-y-5 rounded-lg border bg-card p-5">
        <SliderField label="Branch count" value={branches} min={1} max={50} onChange={setBranches} />
        {COMPLIANCE_DOMAINS.map((d) => (
          <div key={d}>
            <h3 className="font-semibold">{d}</h3>
            <div className="mt-2 space-y-2">
              {COMPLIANCE_ITEMS.filter((x) => x.domain === d).map((it) => (
                <div key={it.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-t pt-2 text-sm">
                  <span className="min-w-0">{it.text}</span>
                  <div className="flex shrink-0 overflow-hidden rounded-md border" role="radiogroup" aria-label={it.text}>
                    {(["yes", "partial", "no"] as const).map((a) => (
                      <button key={a} role="radio" aria-checked={(answers[it.id] ?? "no") === a}
                        onClick={() => setAnswers({ ...answers, [it.id]: a })}
                        className={`px-2.5 py-1 text-xs capitalize ${(answers[it.id] ?? "no") === a ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}>{a}</button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="space-y-4">
        <div className="rounded-lg border bg-sidebar p-5 text-white">
          <p className="text-xs uppercase opacity-70">Readiness score</p>
          <p className="font-display text-5xl font-semibold tabular">{r.score}<span className="text-xl opacity-60">/100</span></p>
          <span className={`mt-2 inline-block rounded px-2 py-1 text-xs font-semibold ${tierCls}`}>{r.tier} risk</span>
        </div>
        <div className="h-56 rounded-lg border bg-card p-3">
          <ResponsiveContainer>
            <BarChart data={r.domains} layout="vertical"><XAxis type="number" domain={[0, 100]} fontSize={11} /><YAxis type="category" dataKey="domain" width={120} fontSize={10} /><Tooltip /><Bar dataKey="score" fill="var(--chart-1)" /></BarChart>
          </ResponsiveContainer>
        </div>
        <div className="rounded-lg border bg-card p-4">
          <h3 className="font-semibold">Top priority actions</h3>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">{r.actions.map((a) => <li key={a.id}>{a.action}</li>)}</ol>
          {r.actions.length === 0 && <p className="text-sm text-muted-foreground">No gaps found.</p>}
        </div>
        <PushToReport kind="compliance" name="Compliance readiness" inputs={{ answers, branches }} block={{
          kind: "compliance", name: "Compliance readiness assessment", currency: "KES",
          rows: [{ label: "Readiness score", value: `${r.score}/100` }, { label: "Risk tier", value: `${r.tier} risk` },
            ...r.domains.map((d) => ({ label: d.domain, value: `${d.score}%` })),
            ...r.actions.map((a, n) => ({ label: `Priority ${n + 1}`, value: a.action }))],
        }} />
      </div>
    </div>
  );
}
