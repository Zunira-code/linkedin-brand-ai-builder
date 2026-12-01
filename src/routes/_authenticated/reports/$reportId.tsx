import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { FileJson, FileSpreadsheet, Printer, Trash2 } from "lucide-react";
import { Bar, BarChart, ComposedChart, Legend, Line, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { BrandScope } from "@/components/brand-scope";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { useOrg } from "@/lib/org-context";
import { useBrand, useBranches, useCustomMetrics, useMetrics, useReceivables } from "@/lib/org-data";
import { customByBranch, customMetricDefs, formatCustom, UNIT_LABEL } from "@/lib/custom-metrics";
import { agingBuckets, branchStatus, varianceCallouts, type Thresholds } from "@/lib/kpis";
import { bestTextColor, formatMoney, type Currency } from "@/lib/calculators";
import type { ReportBlock } from "@/lib/report-blocks";
import { DEFAULT_BRAND, SECTION_LABELS, normalizeHex, readSettings, summaryToCsv, type ReportSettings, type SectionKey, type SummaryRow } from "@/lib/report-export";

export const Route = createFileRoute("/_authenticated/reports/$reportId")({
  head: () => ({ meta: [{ title: "Report Builder — Meridian" }, { name: "description", content: "Build and export a branded report." }] }),
  component: ReportEditor,
});

function download(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a"); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url);
}
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "report";
const STATUS_LABEL = { healthy: "Healthy", warning: "Watch", critical: "Critical" } as const;

function ReportEditor() {
  const { reportId } = Route.useParams();
  const { org, userId } = useOrg();
  const orgId = org!.id;
  const cur = org!.currency as Currency;
  const qc = useQueryClient();
  const report = useQuery({
    queryKey: ["report", reportId],
    queryFn: async () => {
      const { data, error } = await supabase.from("reports").select("*").eq("id", reportId).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const brand = useBrand(orgId);
  const metrics = useMetrics(orgId);
  const recv = useReceivables(orgId);
  const branches = useBranches(orgId);
  const customRows = useCustomMetrics(orgId);
  const p = brand.data?.profile;
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [blocks, setBlocks] = useState<ReportBlock[]>([]);
  const [settings, setSettings] = useState<ReportSettings>(readSettings({}));
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (report.data) {
      setTitle(report.data.title); setSubtitle(report.data.subtitle ?? "");
      setBlocks((report.data.blocks as unknown as ReportBlock[]) ?? []);
      setSettings(readSettings(report.data.settings, p?.prepared_by ?? ""));
      setDirty(false);
    }
  }, [report.data, p?.prepared_by]);

  const th: Thresholds = { costWarningPct: Number(org!.cost_warning_pct), costCriticalPct: Number(org!.cost_critical_pct), revenueWatchPct: Number(org!.revenue_watch_pct), revenueCriticalPct: Number(org!.revenue_critical_pct) };
  const summary = useMemo(() => {
    const all = metrics.data ?? [];
    const periods = [...new Set(all.map((r) => r.period))].sort();
    const lastP = periods[periods.length - 1];
    const last = all.filter((r) => r.period === lastP);
    const rev = last.reduce((a, r) => a + r.revenue, 0), tgt = last.reduce((a, r) => a + r.revenue_target, 0);
    const gp = last.reduce((a, r) => a + r.revenue * r.gross_margin_pct / 100, 0);
    const net = gp - last.reduce((a, r) => a + r.overhead, 0);
    const util = last.length ? last.reduce((a, r) => a + r.utilization_pct, 0) / last.length : 0;
    const aging = agingBuckets(recv.data ?? []);
    const series = periods.slice(-12).map((pp) => { const pr = all.filter((r) => r.period === pp); return { period: pp.slice(0, 7), revenue: pr.reduce((a, r) => a + r.revenue, 0), target: pr.reduce((a, r) => a + r.revenue_target, 0) }; });
    const name = (id: string) => branches.data?.find((b) => b.id === id)?.name ?? "Branch";
    const od: Record<string, number> = {};
    for (const b of branches.data ?? []) od[b.id] = agingBuckets((recv.data ?? []).filter((r) => r.branch_id === b.id)).overdue;
    const callouts = varianceCallouts(all.filter((r) => periods.slice(-12).includes(r.period)), name, od, th);
    const byBranch = (branches.data ?? []).map((b) => {
      const l = last.filter((r) => r.branch_id === b.id);
      const r = l.reduce((a, x) => a + x.revenue, 0), t = l.reduce((a, x) => a + x.revenue_target, 0);
      const vs = t ? (r / t - 1) * 100 : 0;
      const u = l.length ? l.reduce((a, x) => a + x.utilization_pct, 0) / l.length : 0;
      const cost = r ? l.reduce((a, x) => a + x.overhead, 0) / r : 0;
      return { id: b.id, name: b.name, revenue: r, vs, overdue: od[b.id] ?? 0, util: u, status: branchStatus({ vsTargetPct: vs, overdueRatio: r ? (od[b.id] ?? 0) / r : 0, utilization: u, costRatio: cost }, th) };
    }).sort((a, b) => b.revenue - a.revenue);
    return { lastP, rev, tgt, net, gm: rev ? gp / rev * 100 : 0, util, aging, series, callouts, byBranch };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [metrics.data, recv.data, branches.data, org]);

  if (report.isLoading) return <p className="text-muted-foreground">Loading report…</p>;
  if (!report.data) return <div><p>This report doesn't exist or you can't access it.</p><Link to="/reports" className="text-primary underline">Back to reports</Link></div>;

  const primary = normalizeHex(p?.primary_color, DEFAULT_BRAND.primary);
  const secondary = normalizeHex(p?.secondary_color, DEFAULT_BRAND.secondary);
  const accent = normalizeHex(p?.accent_color, DEFAULT_BRAND.accent);
  const darkHeader = bestTextColor(primary) === "#FFFFFF";
  const headerLogo = darkHeader ? brand.data?.darkUrl ?? brand.data?.lightUrl : brand.data?.lightUrl ?? brand.data?.darkUrl;
  const sims = blocks.filter((b): b is Extract<ReportBlock, { type: "scenario" }> => b.type === "scenario");
  const notes = blocks.filter((b): b is Extract<ReportBlock, { type: "text" }> => b.type === "text");
  const S = settings.sections;
  const customDefs = customMetricDefs(customRows.data ?? []);
  const customBy = customByBranch(customRows.data ?? [], summary.lastP);
  const shownCustom = customDefs.filter((d) => settings.customMetrics.includes(d.key));
  const customText = (id: string) => shownCustom.map((d) => ` | ${d.label} ${formatCustom(customBy[id]?.[d.key], cur)}`).join("");
  const vsT = summary.tgt ? (summary.rev / summary.tgt - 1) * 100 : 0;
  const kpis: [string, string][] = [
    ["Revenue", formatMoney(summary.rev, cur)], ["vs target", `${vsT >= 0 ? "+" : ""}${vsT.toFixed(1)}%`],
    ["Gross margin", `${summary.gm.toFixed(1)}%`], ["Net profit", formatMoney(summary.net, cur)],
    ["Overdue receivables", formatMoney(summary.aging.overdue, cur)], ["Utilisation", `${summary.util.toFixed(1)}%`],
  ];
  const setS = (patch: Partial<ReportSettings>) => { setSettings({ ...settings, ...patch }); setDirty(true); };
  const upd = (b: ReportBlock[]) => { setBlocks(b); setDirty(true); };

  async function save() {
    const { error } = await supabase.from("reports").update({ title, subtitle, blocks: blocks as unknown as Json, settings: settings as unknown as Json, updated_at: new Date().toISOString() }).eq("id", reportId);
    if (error) { toast.error("Could not save report", { description: error.message }); return false; }
    toast.success("Report saved"); setDirty(false); qc.invalidateQueries({ queryKey: ["reports", orgId] }); return true;
  }
  async function log(kind: string) { await supabase.from("audit_log").insert({ organization_id: orgId, user_id: userId, action: `report.exported.${kind}`, details: { reportId } }); }
  async function printPdf() { if (dirty) await save(); await log("pdf"); window.print(); }

  function summaryRows(): SummaryRow[] {
    const rows: SummaryRow[] = [{ section: "Report", label: "Title", value: title }, { section: "Report", label: "Prepared by", value: settings.preparedBy }, { section: "Report", label: "Date", value: settings.reportDate }, { section: "Report", label: "Period", value: summary.lastP?.slice(0, 7) ?? "" }];
    if (S.commentary && settings.commentary) rows.push({ section: "Commentary", label: "Executive note", value: settings.commentary });
    notes.forEach((n) => rows.push({ section: "Notes", label: n.heading, value: n.body }));
    if (S.kpis) kpis.forEach(([l, v]) => rows.push({ section: "KPI Summary", label: l, value: v }));
    if (S.callouts) summary.callouts.slice(0, 10).forEach((c) => rows.push({ section: "Anomalies & Risks", label: c.level === "high" ? "High" : "Medium", value: c.text }));
    if (S.branches) summary.byBranch.forEach((b) => rows.push({ section: "Branch Breakdown", label: b.name, value: `${formatMoney(b.revenue, cur)} | ${b.vs.toFixed(1)}% vs target | overdue ${formatMoney(b.overdue, cur)} | ${STATUS_LABEL[b.status]}${customText(b.id)}` }));
    if (S.simulations) sims.forEach((s) => s.rows.forEach((r) => rows.push({ section: s.name, label: r.label, value: r.value })));
    return rows;
  }
  async function exportJson() {
    const payload = { title, subtitle, organization: p?.display_name ?? org!.name, preparedBy: settings.preparedBy, reportDate: settings.reportDate, currency: cur, period: summary.lastP, sections: S,
      commentary: S.commentary ? settings.commentary : undefined, kpis: S.kpis ? Object.fromEntries(kpis) : undefined,
      callouts: S.callouts ? summary.callouts.slice(0, 10) : undefined, branches: S.branches ? summary.byBranch.map((b) => ({ ...b, custom: Object.fromEntries(shownCustom.map((d) => [d.label, customBy[b.id]?.[d.key]?.value ?? null])) })) : undefined,
      simulations: S.simulations ? sims.map((s) => ({ name: s.name, kind: s.kind, currency: s.currency, results: s.rows, inputs: s.inputs })) : undefined };
    download(`${slug(title)}.json`, JSON.stringify(payload, null, 2), "application/json"); await log("json");
  }
  async function exportCsv() { download(`${slug(title)}.csv`, summaryToCsv(summaryRows()), "text/csv"); await log("csv"); }

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap items-center gap-2">
        <Link to="/reports" className="text-sm text-muted-foreground">← Reports</Link>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={save} disabled={!dirty}>{dirty ? "Save changes" : "Saved"}</Button>
          <Button size="sm" variant="outline" onClick={exportCsv}><FileSpreadsheet className="h-4 w-4" />CSV summary</Button>
          <Button size="sm" variant="outline" onClick={exportJson}><FileJson className="h-4 w-4" />JSON</Button>
          <Button size="sm" onClick={printPdf}><Printer className="h-4 w-4" />Print / Save as PDF</Button>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[320px_minmax(0,1fr)] print:block">
        <aside className="no-print space-y-4">
          <section className="card-surface space-y-3 p-4">
            <h2 className="font-semibold">Details</h2>
            <div><Label htmlFor="t">Report title</Label><Input id="t" value={title} onChange={(e) => { setTitle(e.target.value); setDirty(true); }} /></div>
            <div><Label htmlFor="st">Subtitle</Label><Input id="st" value={subtitle} placeholder={p?.org_subtitle || "e.g. Q3 board pack"} onChange={(e) => { setSubtitle(e.target.value); setDirty(true); }} /></div>
            <div className="grid grid-cols-2 gap-2">
              <div><Label htmlFor="pb">Prepared by</Label><Input id="pb" value={settings.preparedBy} onChange={(e) => setS({ preparedBy: e.target.value })} /></div>
              <div><Label htmlFor="rd">Report date</Label><Input id="rd" type="date" value={settings.reportDate} onChange={(e) => setS({ reportDate: e.target.value })} /></div>
            </div>
          </section>
          <section className="card-surface space-y-3 p-4">
            <h2 className="font-semibold">Sections</h2>
            {(Object.keys(SECTION_LABELS) as SectionKey[]).map((k) => (
              <label key={k} className="flex items-center justify-between gap-2 text-sm">
                <span>{SECTION_LABELS[k]}{k === "simulations" && <span className="text-muted-foreground tabular"> ({sims.length})</span>}</span>
                <Switch checked={S[k]} onCheckedChange={(v) => setS({ sections: { ...S, [k]: v } })} aria-label={SECTION_LABELS[k]} />
              </label>
            ))}
            {S.commentary && <Textarea rows={5} value={settings.commentary} placeholder="Executive commentary for the board…" onChange={(e) => setS({ commentary: e.target.value })} aria-label="Executive commentary" />}
            {S.simulations && sims.length === 0 && <p className="text-xs text-muted-foreground">No simulations yet. Use "Send Simulation to Report Draft" in Interactive Simulators.</p>}
          </section>
          {customDefs.length > 0 && (
            <section className="card-surface space-y-3 p-4">
              <div><h2 className="font-semibold">Custom client KPIs</h2><p className="text-xs text-muted-foreground">Tick the KPIs to add as columns in the Branch Breakdown table and the PDF.</p></div>
              {customDefs.map((d) => (
                <label key={d.key} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={settings.customMetrics.includes(d.key)} onCheckedChange={(v) => setS({ customMetrics: v === true ? [...settings.customMetrics, d.key] : settings.customMetrics.filter((k) => k !== d.key) })} />
                  <span className="min-w-0 flex-1 truncate">{d.label}</span><span className="shrink-0 text-xs text-muted-foreground">{UNIT_LABEL[d.unit]}</span>
                </label>
              ))}
              {shownCustom.length > 0 && !S.branches && <p className="text-xs text-muted-foreground">Turn on "Branch Breakdown Table" to show them.</p>}
            </section>
          )}
          {notes.length > 0 && (
            <section className="card-surface space-y-3 p-4">
              <h2 className="font-semibold">Notes</h2>
              {notes.map((n) => (
                <div key={n.id} className="space-y-2 border-b pb-3 last:border-0 last:pb-0">
                  <div className="flex items-center gap-2">
                    <Input value={n.heading} aria-label="Note heading" onChange={(e) => upd(blocks.map((x) => x.id === n.id ? { ...n, heading: e.target.value } : x))} />
                    <Button size="icon" variant="ghost" className="h-8 w-8 shrink-0" onClick={() => upd(blocks.filter((x) => x.id !== n.id))} aria-label={`Remove ${n.heading}`}><Trash2 className="h-3.5 w-3.5" /></Button>
                  </div>
                  <Textarea rows={4} value={n.body} aria-label="Note text" onChange={(e) => upd(blocks.map((x) => x.id === n.id ? { ...n, body: e.target.value } : x))} />
                </div>
              ))}
            </section>
          )}
          {sims.length > 0 && (
            <section className="card-surface space-y-2 p-4">
              <h2 className="font-semibold">Attached simulations</h2>
              {sims.map((s) => (
                <div key={s.id} className="flex items-center justify-between gap-2 text-sm"><span className="min-w-0 truncate">{s.name}</span>
                  <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0" onClick={() => upd(blocks.filter((x) => x.id !== s.id))} aria-label={`Remove ${s.name}`}><Trash2 className="h-3.5 w-3.5" /></Button></div>
              ))}
            </section>
          )}
          <p className="text-xs text-muted-foreground">Branding comes from <Link to="/brand" className="underline">Brand Studio</Link>. In the print dialog choose "Save as PDF" and turn on "Background graphics" if colours are missing.</p>
        </aside>

        <BrandScope as="article" primary={primary} secondary={secondary} accent={accent} className="print-page mx-auto w-full max-w-[210mm] bg-white text-[#0B1220] shadow-lg">
          <header className="brand-primary-bg flex items-center justify-between gap-6 px-10 py-8">
            <div className="min-w-0">
              <p className="text-xs uppercase tracking-widest opacity-80">{p?.report_header || p?.display_name || org!.name}</p>
              <h1 className="mt-1 font-display text-3xl font-semibold">{title}</h1>
              <p className="mt-1 text-sm opacity-90">{subtitle || p?.org_subtitle || p?.display_name || org!.name}</p>
            </div>
            {headerLogo && <img src={headerLogo} alt="Logo" className="h-12 max-w-[170px] shrink-0 object-contain" />}
          </header>
          <div className="brand-accent-bg h-1.5" />
          <div className="flex flex-wrap justify-between gap-2 border-b px-10 py-3 text-xs text-gray-600 tabular">
            <span>Prepared by {settings.preparedBy || "—"}</span>
            <span>Report date {settings.reportDate ? new Date(settings.reportDate).toLocaleDateString() : "—"} · Data to {summary.lastP?.slice(0, 7) ?? "—"}</span>
          </div>
          <div className="space-y-8 px-10 py-8">
            {((S.commentary && settings.commentary) || notes.length > 0) && (
              <section className="print-avoid-break border-l-4 brand-accent-border pl-4">
                <h2 className="brand-primary-text font-display text-xl font-semibold">Executive commentary</h2>
                {S.commentary && settings.commentary && <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">{settings.commentary}</p>}
                {notes.map((n) => <div key={n.id} className="mt-3"><p className="text-sm font-semibold">{n.heading}</p><p className="whitespace-pre-wrap text-sm">{n.body}</p></div>)}
              </section>
            )}
            {S.kpis && (
              <section className="print-avoid-break">
                <h2 className="brand-primary-text font-display text-xl font-semibold">Executive KPI Summary · {summary.lastP?.slice(0, 7)}</h2>
                <div className="mt-3 grid grid-cols-3 gap-3">
                  {kpis.map(([k, v], n) => (
                    <div key={k} className={`rounded p-3 ${n === 0 ? "brand-secondary-bg" : "bg-[#F4F4F1]"}`}><p className="text-[10px] uppercase opacity-70">{k}</p><p className="font-semibold tabular">{v}</p></div>
                  ))}
                </div>
              </section>
            )}
            {S.trend && summary.series.length > 0 && (
              <section className="print-avoid-break">
                <h2 className="brand-primary-text font-display text-xl font-semibold">Revenue vs target</h2>
                <ComposedChart width={680} height={230} data={summary.series} className="mt-2 max-w-full">
                  <XAxis dataKey="period" fontSize={10} /><YAxis fontSize={10} tickFormatter={(v) => `${(v / 1e6).toFixed(0)}M`} /><Legend />
                  <Bar dataKey="revenue" name="Revenue" fill={secondary} isAnimationActive={false} />
                  <Line dataKey="target" name="Target" stroke={accent} strokeWidth={2} dot={false} isAnimationActive={false} />
                </ComposedChart>
              </section>
            )}
            {S.callouts && (
              <section className="print-avoid-break">
                <h2 className="brand-primary-text font-display text-xl font-semibold">Anomaly & Risk Callouts</h2>
                <ul className="mt-2 space-y-1.5 text-sm">
                  {summary.callouts.slice(0, 10).map((c) => (
                    <li key={c.id} className="flex gap-2"><span className={`mt-0.5 shrink-0 rounded px-1.5 text-[10px] font-semibold uppercase ${c.level === "high" ? "bg-[#FDE2E1] text-[#9B1C1C]" : "bg-[#FEF3C7] text-[#92400E]"}`}>{c.level === "high" ? "High" : "Medium"}</span>{c.text}</li>
                  ))}
                </ul>
                {!summary.callouts.length && <p className="text-sm text-gray-500">No material variances this period.</p>}
              </section>
            )}
            {S.branches && summary.byBranch.length > 0 && (
              <section className="print-avoid-break">
                <h2 className="brand-primary-text font-display text-xl font-semibold">Branch Breakdown</h2>
                <table className="mt-2 w-full text-sm tabular">
                  <thead><tr className="brand-primary-bg text-left text-[10px] uppercase"><th className="px-2 py-1.5">Branch</th><th className="px-2 text-right">Revenue</th><th className="px-2 text-right">vs target</th><th className="px-2 text-right">Overdue</th><th className="px-2 text-right">Utilisation</th>{shownCustom.map((d) => <th key={d.key} className="px-2 text-right">{d.label}</th>)}<th className="px-2 text-right">Status</th></tr></thead>
                  <tbody>{summary.byBranch.map((b) => (
                    <tr key={b.id} className="border-b border-gray-200"><td className="px-2 py-1.5">{b.name}</td><td className="px-2 text-right">{formatMoney(b.revenue, cur)}</td><td className="px-2 text-right">{b.vs >= 0 ? "+" : ""}{b.vs.toFixed(1)}%</td><td className="px-2 text-right">{formatMoney(b.overdue, cur)}</td><td className="px-2 text-right">{b.util.toFixed(1)}%</td>{shownCustom.map((d) => <td key={d.key} className="px-2 text-right">{formatCustom(customBy[b.id]?.[d.key], cur)}</td>)}
                      <td className="px-2 text-right"><span className={`rounded px-1.5 text-[10px] font-semibold ${b.status === "critical" ? "bg-[#FDE2E1] text-[#9B1C1C]" : b.status === "warning" ? "bg-[#FEF3C7] text-[#92400E]" : "bg-[#DCFCE7] text-[#166534]"}`}>{STATUS_LABEL[b.status]}</span></td></tr>
                  ))}</tbody>
                </table>
              </section>
            )}
            {S.simulations && sims.map((b, i) => (
              <section key={b.id} className={`print-avoid-break ${i === 0 ? "" : ""}`}>
                <h2 className="brand-primary-text font-display text-xl font-semibold">{b.name}</h2>
                <table className="mt-2 w-full text-sm tabular">
                  <tbody>{b.rows.map((r) => <tr key={r.label} className="border-b border-gray-200"><td className="py-1.5 pr-4 text-gray-600">{r.label}</td><td className="py-1.5 text-right font-semibold">{r.value}</td></tr>)}</tbody>
                </table>
                {b.chart && b.chartLabels && (
                  <BarChart width={680} height={190} data={b.chart} className="mt-3 max-w-full">
                    <XAxis dataKey="label" fontSize={10} /><YAxis fontSize={10} tickFormatter={(v) => (Math.abs(v) >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : String(v))} /><Legend />
                    <Bar dataKey="a" name={b.chartLabels[0]} fill="#B8B8B0" isAnimationActive={false} />
                    <Bar dataKey="b" name={b.chartLabels[1]} fill={secondary} isAnimationActive={false} />
                  </BarChart>
                )}
                <p className="mt-1 text-[10px] text-gray-500">Figures in {b.currency}.</p>
              </section>
            ))}
          </div>
          <footer className="border-t px-10 py-5 text-[10px] text-gray-500">
            {p?.disclaimer && <p className="font-medium">{p.disclaimer}</p>}
            <p className="mt-1">{p?.report_footer || p?.display_name || org!.name} · Generated {new Date().toLocaleDateString()}</p>
          </footer>
        </BrandScope>
      </div>
    </div>
  );
}
