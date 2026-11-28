import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StatusBadge } from "@/components/brand-scope";
import { PushToReport } from "@/components/push-to-report";
import { useOrg } from "@/lib/org-context";
import {
  CURRENCIES, formatMoney, operationalRoi, marginScenario, complianceScore, TIER_DEFAULTS, KES_PER_UNIT, tierDefaults,
  type ImplementationTier, type OpsRoiInput,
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
const short = (v: number) => (Math.abs(v) >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : Math.abs(v) >= 1e3 ? `${(v / 1e3).toFixed(0)}K` : String(v));
function SliderNum({ label, value, min, max, step = 1, onChange, suffix }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; suffix?: string }) {
  return (
    <div>
      <div className="flex items-center justify-between gap-2"><Label>{label}</Label>
        <div className="flex items-center gap-1"><Input type="number" aria-label={label} className="h-8 w-24 text-right tabular" value={value} min={min} max={max} step={step} onChange={(e) => onChange(Math.min(max, Math.max(min, Number(e.target.value) || 0)))} />{suffix && <span className="text-sm text-muted-foreground">{suffix}</span>}</div>
      </div>
      <Slider className="mt-2" value={[value]} min={min} max={max} step={step} onValueChange={(v) => onChange(v[0] ?? value)} aria-label={`${label} slider`} />
    </div>
  );
}
function NumField({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return <div><Label>{label}</Label><Input type="number" className="mt-1 tabular" value={value} onChange={(e) => onChange(Number(e.target.value) || 0)} /></div>;
}
function Out({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return <div className={`rounded-lg border p-4 ${strong ? "bg-sidebar text-white" : "bg-card"}`}><p className="text-xs uppercase tracking-wide opacity-70">{label}</p><p className="mt-1 break-words font-display text-xl font-semibold tabular xl:text-2xl">{value}</p></div>;
}

function Simulator() {
  const { org } = useOrg();
  const [currency, setCurrency] = useState<Currency>(org!.currency);
  const { tab = "roi" } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><h1 className="text-3xl font-semibold">Interactive Simulators</h1><p className="text-sm text-muted-foreground">Results update instantly. Send any simulation to your report draft.</p></div>
        <Select value={currency} onValueChange={(v) => setCurrency(v as Currency)}>
          <SelectTrigger className="w-32" aria-label="Currency"><SelectValue /></SelectTrigger>
          <SelectContent>{CURRENCIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <Tabs value={tab} onValueChange={(v) => navigate({ search: { tab: v } })}>
        <TabsList className="flex-wrap">
          <TabsTrigger value="roi">Reporting ROI</TabsTrigger>
          <TabsTrigger value="compliance">Compliance readiness</TabsTrigger>
          <TabsTrigger value="margin">Multi-branch margin & runway</TabsTrigger>
        </TabsList>
        <TabsContent value="roi"><RoiCalc c={currency} /></TabsContent>
        <TabsContent value="margin"><MarginCalc c={currency} /></TabsContent>
        <TabsContent value="compliance"><ComplianceCalc /></TabsContent>
      </Tabs>
    </div>
  );
}

function RoiCalc({ c }: { c: Currency }) {
  const [tier, setTier] = useState<ImplementationTier>("growth");
  const [i, set] = useState<OpsRoiInput>({ mode: "hours", headcount: 24, hoursPerPersonMonth: 40, hourlyCost: 1500, monthlyVolume: 12000, costPerUnit: 180, efficiencyGainPct: 35, ...tierDefaults("growth", c) });
  const u = (k: keyof OpsRoiInput) => (v: number) => set({ ...i, [k]: v });
  const pickTier = (t: ImplementationTier) => { setTier(t); set({ ...i, ...tierDefaults(t, c) }); };
  // Switching currency rescales the tier defaults (and the money inputs) from the KES baseline.
  const prevC = useRef(c);
  useEffect(() => {
    if (prevC.current === c) return;
    const k = KES_PER_UNIT[prevC.current] / KES_PER_UNIT[c];
    prevC.current = c;
    set((p) => ({ ...p, ...tierDefaults(tier, c), hourlyCost: Math.max(1, Math.round(p.hourlyCost * k)), costPerUnit: +(p.costPerUnit * k).toFixed(2) }));
  }, [c, tier]);
  const d = tierDefaults(tier, c);
  const overridden = i.setupFee !== d.setupFee || i.monthlyFee !== d.monthlyFee;
  const r = operationalRoi(i);
  const m = (v: number) => formatMoney(v, c);
  const payback = Number.isFinite(r.paybackMonths) ? `${r.paybackMonths.toFixed(1)} months` : "Not reached";
  const chart = [
    { n: "Monthly cost", before: r.currentMonthly, after: r.afterMonthly },
    { n: "Annual cost", before: r.currentMonthly * 12, after: r.afterMonthly * 12 },
  ];
  return (
    <div className="mt-4 grid gap-6 lg:grid-cols-[380px_1fr]">
      <div className="card-surface space-y-5 p-5">
        <div>
          <Label>Cost basis</Label>
          <div className="mt-2 grid grid-cols-2 overflow-hidden rounded-md border text-sm" role="radiogroup" aria-label="Cost basis">
            {([["hours", "Manual hours"], ["unit", "Cost per unit"]] as const).map(([k, l]) => (
              <button key={k} role="radio" aria-checked={i.mode === k} onClick={() => set({ ...i, mode: k })} className={`px-3 py-1.5 ${i.mode === k ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}>{l}</button>
            ))}
          </div>
        </div>
        {i.mode === "hours" ? <>
          <SliderNum label="Headcount doing the work" value={i.headcount} min={1} max={500} onChange={u("headcount")} />
          <SliderNum label="Manual hours per person / month" value={i.hoursPerPersonMonth} min={1} max={176} onChange={u("hoursPerPersonMonth")} />
          <NumField label={`Fully-loaded hourly cost (${c})`} value={i.hourlyCost} onChange={u("hourlyCost")} />
        </> : <>
          <SliderNum label="Monthly volume (transactions / units)" value={i.monthlyVolume} min={100} max={200000} step={100} onChange={u("monthlyVolume")} />
          <NumField label={`Current cost per unit (${c})`} value={i.costPerUnit} onChange={u("costPerUnit")} />
        </>}
        <SliderNum label="Target efficiency gain" value={i.efficiencyGainPct} min={5} max={90} onChange={u("efficiencyGainPct")} suffix="%" />
        <div>
          <Label>Implementation tier</Label>
          <Select value={tier} onValueChange={(v) => pickTier(v as ImplementationTier)}>
            <SelectTrigger className="mt-1" aria-label="Implementation tier"><SelectValue /></SelectTrigger>
            <SelectContent>{(Object.keys(TIER_DEFAULTS) as ImplementationTier[]).map((t) => <SelectItem key={t} value={t}>{TIER_DEFAULTS[t].label}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <NumField label={`Setup fee (${c})`} value={i.setupFee} onChange={u("setupFee")} />
          <NumField label={`Monthly fee (${c})`} value={i.monthlyFee} onChange={u("monthlyFee")} />
        </div>
        <p className="text-xs text-muted-foreground">
          {TIER_DEFAULTS[tier].label} default: {formatMoney(d.setupFee, c)} setup + {formatMoney(d.monthlyFee, c)}/month{c !== "KES" && " (≈130 KES = 1 USD)"}.
          {overridden && <> Custom quote. <button className="underline" onClick={() => set({ ...i, ...d })}>Reset to tier default</button></>}
        </p>
      </div>
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <Out strong label="Net savings / month" value={m(r.netMonthlySaving)} />
          <Out label="Net savings / year" value={m(r.annualSaving)} />
          <Out label="Payback period" value={payback} />
          <Out label="Current cost / month" value={m(r.currentMonthly)} />
          <Out label="First-year ROI" value={`${r.firstYearRoiPct.toFixed(0)}%`} />
          <Out label={i.mode === "hours" ? "Hours freed / month" : "Gross saving / month"} value={i.mode === "hours" ? Math.round(r.hoursFreedMonthly).toLocaleString() : m(r.grossMonthlySaving)} />
        </div>
        <div className="card-surface h-72 p-4">
          <p className="text-sm font-medium">Before vs after</p>
          <ResponsiveContainer height="90%">
            <BarChart data={chart}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} /><XAxis dataKey="n" fontSize={11} /><YAxis tickFormatter={short} fontSize={11} />
              <Tooltip formatter={(v) => m(Number(v))} /><Legend />
              <Bar dataKey="before" name="Before" fill="var(--series-4)" radius={[4, 4, 0, 0]} /><Bar dataKey="after" name="After" fill="var(--series-1)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <PushToReport kind="roi" name="ROI & operational savings" inputs={{ ...i, tier }} block={{
          kind: "roi", name: "ROI & operational savings", currency: c,
          rows: [
            { label: "Cost basis", value: i.mode === "hours" ? `${i.headcount} people × ${i.hoursPerPersonMonth} h/month` : `${i.monthlyVolume.toLocaleString()} units × ${m(i.costPerUnit)}` },
            { label: "Implementation tier", value: `${TIER_DEFAULTS[tier].label}${overridden ? " (custom quote)" : ""}` },
            { label: "Setup fee", value: m(i.setupFee) },
            { label: "Monthly fee", value: m(i.monthlyFee) },
            { label: "Target efficiency gain", value: `${i.efficiencyGainPct}%` },
            { label: "Current cost / month", value: m(r.currentMonthly) },
            { label: "Net savings / month", value: m(r.netMonthlySaving) },
            { label: "Net savings / year", value: m(r.annualSaving) },
            { label: "First-year ROI", value: `${r.firstYearRoiPct.toFixed(0)}%` },
            { label: "Payback period", value: payback },
          ],
          chart: chart.map((x) => ({ label: x.n, a: x.before, b: x.after })), chartLabels: ["Before", "After"],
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
  const tone = r.tier === "Low" ? "healthy" : r.tier === "Moderate" ? "warning" : "critical";
  const prTone = (p: string) => (p === "Critical" ? "critical" : p === "High" ? "warning" : "healthy") as "critical" | "warning" | "healthy";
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
          <div className="mt-2"><StatusBadge tone={tone}>{r.tier} risk</StatusBadge></div>
        </div>
        <div className="h-56 rounded-lg border bg-card p-3">
          <ResponsiveContainer>
            <BarChart data={r.domains} layout="vertical"><XAxis type="number" domain={[0, 100]} fontSize={11} /><YAxis type="category" dataKey="domain" width={120} fontSize={10} /><Tooltip /><Bar dataKey="score" fill="var(--chart-1)" /></BarChart>
          </ResponsiveContainer>
        </div>
        <div className="card-surface p-4">
          <h3 className="font-semibold">Prioritized gaps & remediation <span className="text-sm font-normal text-muted-foreground tabular">({r.gaps.length})</span></h3>
          {r.gaps.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">No gaps found.</p> : (
            <ol className="mt-3 max-h-[28rem] space-y-3 overflow-y-auto pr-1 text-sm">
              {r.gaps.map((g, n) => (
                <li key={g.id} className="border-t pt-3 first:border-0 first:pt-0">
                  <div className="flex items-start justify-between gap-2"><p className="min-w-0 font-medium"><span className="tabular text-muted-foreground">{n + 1}.</span> {g.action}</p><StatusBadge tone={prTone(g.priority)}>{g.priority}</StatusBadge></div>
                  <p className="text-xs text-muted-foreground">{g.domain} · answered {g.answer}</p>
                  <ul className="mt-1 list-disc pl-5 text-xs text-muted-foreground">{g.steps.map((st) => <li key={st}>{st}</li>)}</ul>
                </li>
              ))}
            </ol>
          )}
        </div>
        <PushToReport kind="compliance" name="Compliance readiness" inputs={{ answers, branches }} block={{
          kind: "compliance", name: "Compliance readiness assessment", currency: "KES",
          rows: [{ label: "Readiness score", value: `${r.score}/100` }, { label: "Risk tier", value: `${r.tier} risk` },
            ...r.domains.map((d) => ({ label: d.domain, value: `${d.score}%` })),
            ...r.gaps.slice(0, 8).map((a, n) => ({ label: `${n + 1}. ${a.priority} · ${a.domain}`, value: `${a.action} — ${a.steps.join("; ")}` }))],
          chart: r.domains.map((d) => ({ label: d.domain, a: d.score, b: 100 })), chartLabels: ["Score", "Target"],
        }} />
      </div>
    </div>
  );
}
