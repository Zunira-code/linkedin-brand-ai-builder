import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Printer, Trash2 } from "lucide-react";
import { Bar, BarChart, ComposedChart, Legend, Line, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { useOrg } from "@/lib/org-context";
import { useBrand, useBranches, useMetrics, useReceivables } from "@/lib/org-data";
import { agingBuckets, varianceCallouts } from "@/lib/kpis";
import { bestTextColor, formatMoney, isHex, type Currency } from "@/lib/calculators";
import { newId, type ReportBlock } from "@/lib/report-blocks";

export const Route = createFileRoute("/_authenticated/reports/$reportId")({
  head: () => ({ meta: [{ title: "Report — Meridian" }, { name: "description", content: "Edit and export a branded report." }] }),
  component: ReportEditor,
});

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
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [blocks, setBlocks] = useState<ReportBlock[]>([]);
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (report.data) { setTitle(report.data.title); setSubtitle(report.data.subtitle ?? ""); setBlocks((report.data.blocks as unknown as ReportBlock[]) ?? []); setDirty(false); }
  }, [report.data]);

  const summary = useMemo(() => {
    const all = metrics.data ?? [];
    const periods = [...new Set(all.map((r) => r.period))].sort();
    const lastP = periods[periods.length - 1];
    const last = all.filter((r) => r.period === lastP);
    const rev = last.reduce((a, r) => a + r.revenue, 0), tgt = last.reduce((a, r) => a + r.revenue_target, 0);
    const net = last.reduce((a, r) => a + r.revenue * r.gross_margin_pct / 100 - r.overhead, 0);
    const cash = last.reduce((a, r) => a + r.cash_balance, 0);
    const aging = agingBuckets(recv.data ?? []);
    const series = periods.slice(-12).map((p) => { const pr = all.filter((r) => r.period === p); return { period: p.slice(0, 7), revenue: pr.reduce((a, r) => a + r.revenue, 0), target: pr.reduce((a, r) => a + r.revenue_target, 0) }; });
    const name = (id: string) => branches.data?.find((b) => b.id === id)?.name ?? "Branch";
    const od: Record<string, number> = {};
    for (const b of branches.data ?? []) od[b.id] = agingBuckets((recv.data ?? []).filter((r) => r.branch_id === b.id)).overdue;
    const callouts = varianceCallouts(all.filter((r) => periods.slice(-12).includes(r.period)), name, od);
    return { lastP, rev, tgt, net, cash, aging, series, callouts };
  }, [metrics.data, recv.data, branches.data]);

  if (report.isLoading) return <p className="text-muted-foreground">Loading report…</p>;
  if (!report.data) return <div><p>This report doesn't exist or you can't access it.</p><Link to="/reports" className="text-primary underline">Back to reports</Link></div>;

  const p = brand.data?.profile;
  const primary = p?.primary_color && isHex(p.primary_color) ? p.primary_color : "#0B1F4D";
  const secondary = p?.secondary_color && isHex(p.secondary_color) ? p.secondary_color : "#1E6F5C";
  const accent = p?.accent_color && isHex(p.accent_color) ? p.accent_color : "#F2A93B";
  const upd = (b: ReportBlock[]) => { setBlocks(b); setDirty(true); };
  const move = (i: number, d: number) => { const b = [...blocks]; const [x] = b.splice(i, 1); if (x) b.splice(i + d, 0, x); upd(b); };

  async function save() {
    const { error } = await supabase.from("reports").update({ title, subtitle, blocks: blocks as unknown as Json, updated_at: new Date().toISOString() }).eq("id", reportId);
    if (error) toast.error(error.message); else { toast.success("Report saved"); setDirty(false); qc.invalidateQueries({ queryKey: ["reports", orgId] }); }
  }
  async function exportPdf() {
    if (dirty) await save();
    await supabase.from("audit_log").insert({ organization_id: orgId, user_id: userId, action: "report.exported", details: { reportId } });
    window.print();
  }

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap items-center gap-2">
        <Link to="/reports" className="text-sm text-muted-foreground">← Reports</Link>
        <div className="ml-auto flex flex-wrap gap-2">
          {(["text", "kpis", "revenue_chart", "callouts"] as const).map((t) => (
            <Button key={t} size="sm" variant="outline" onClick={() => upd([...blocks, t === "text" ? { id: newId(), type: "text", heading: "Commentary", body: "" } : { id: newId(), type: t }])}>
              + {t === "text" ? "Text" : t === "kpis" ? "KPI summary" : t === "revenue_chart" ? "Revenue chart" : "Callouts"}
            </Button>
          ))}
          <Button size="sm" variant="secondary" onClick={save} disabled={!dirty}>Save</Button>
          <Button size="sm" onClick={exportPdf}><Printer className="mr-1 h-4 w-4" />Export PDF</Button>
        </div>
      </div>
      <div className="no-print grid gap-2 sm:grid-cols-2">
        <Input value={title} onChange={(e) => { setTitle(e.target.value); setDirty(true); }} aria-label="Report title" />
        <Input value={subtitle} placeholder="Subtitle (e.g. Q3 board pack)" onChange={(e) => { setSubtitle(e.target.value); setDirty(true); }} aria-label="Report subtitle" />
      </div>

      <article className="print-page mx-auto w-full max-w-[210mm] bg-white text-[#0B1220] shadow-lg" style={{ fontFamily: "var(--font-sans)" }}>
        <header className="flex items-center justify-between px-10 py-8" style={{ background: primary, color: bestTextColor(primary), printColorAdjust: "exact", WebkitPrintColorAdjust: "exact" }}>
          <div>
            <p className="text-xs uppercase tracking-widest opacity-80">{p?.report_header || p?.display_name || org!.name}</p>
            <h1 className="mt-1 font-display text-3xl font-semibold">{title}</h1>
            {subtitle && <p className="mt-1 text-sm opacity-90">{subtitle}</p>}
          </div>
          {(bestTextColor(primary) === "#FFFFFF" ? brand.data?.darkUrl : brand.data?.lightUrl) && (
            <img src={(bestTextColor(primary) === "#FFFFFF" ? brand.data?.darkUrl : brand.data?.lightUrl) ?? ""} alt="Logo" className="h-12 max-w-[160px] object-contain" />
          )}
        </header>
        <div className="h-1.5" style={{ background: accent, printColorAdjust: "exact", WebkitPrintColorAdjust: "exact" }} />
        <div className="space-y-8 px-10 py-8">
          {blocks.map((b, i) => (
            <section key={b.id} className="group relative break-inside-avoid">
              <div className="no-print absolute -right-2 -top-2 hidden gap-1 group-hover:flex group-focus-within:flex">
                <Button size="icon" variant="outline" className="h-7 w-7" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up"><ArrowUp className="h-3 w-3" /></Button>
                <Button size="icon" variant="outline" className="h-7 w-7" disabled={i === blocks.length - 1} onClick={() => move(i, 1)} aria-label="Move down"><ArrowDown className="h-3 w-3" /></Button>
                <Button size="icon" variant="outline" className="h-7 w-7" onClick={() => upd(blocks.filter((x) => x.id !== b.id))} aria-label="Remove block"><Trash2 className="h-3 w-3" /></Button>
              </div>
              {b.type === "text" && (
                <div>
                  <input className="w-full bg-transparent font-display text-xl font-semibold outline-hidden" value={b.heading} onChange={(e) => upd(blocks.map((x) => x.id === b.id ? { ...b, heading: e.target.value } : x))} aria-label="Section heading" />
                  <Textarea className="no-print mt-2" value={b.body} placeholder="Write commentary…" onChange={(e) => upd(blocks.map((x) => x.id === b.id ? { ...b, body: e.target.value } : x))} />
                  <p className="hidden whitespace-pre-wrap text-sm print:block">{b.body}</p>
                </div>
              )}
              {b.type === "kpis" && (
                <div>
                  <h2 className="font-display text-xl font-semibold" style={{ color: primary }}>Key metrics · {summary.lastP?.slice(0, 7)}</h2>
                  <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
                    {[["Revenue", formatMoney(summary.rev, cur)], ["vs target", `${summary.tgt ? ((summary.rev / summary.tgt - 1) * 100).toFixed(1) : "0"}%`], ["Net profit", formatMoney(summary.net, cur)], ["Overdue receivables", formatMoney(summary.aging.overdue, cur)]].map(([k, v], n) => (
                      <div key={k} className="rounded p-3" style={n === 0 ? { background: secondary, color: bestTextColor(secondary), printColorAdjust: "exact", WebkitPrintColorAdjust: "exact" } : { background: "#F4F4F1" }}>
                        <p className="text-[10px] uppercase opacity-70">{k}</p><p className="font-semibold tabular">{v}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {b.type === "revenue_chart" && (
                <div>
                  <h2 className="font-display text-xl font-semibold" style={{ color: primary }}>Revenue vs target</h2>
                  <ComposedChart width={680} height={240} data={summary.series} className="mt-2 max-w-full">
                    <XAxis dataKey="period" fontSize={10} /><YAxis fontSize={10} tickFormatter={(v) => `${(v / 1e6).toFixed(0)}M`} /><Legend />
                    <Bar dataKey="revenue" name="Revenue" fill={secondary} isAnimationActive={false} />
                    <Line dataKey="target" name="Target" stroke={accent} strokeWidth={2} dot={false} isAnimationActive={false} />
                  </ComposedChart>
                </div>
              )}
              {b.type === "callouts" && (
                <div>
                  <h2 className="font-display text-xl font-semibold" style={{ color: primary }}>Variance callouts</h2>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">{summary.callouts.slice(0, 8).map((c, n) => <li key={n}>{c.text}</li>)}</ul>
                  {!summary.callouts.length && <p className="text-sm text-gray-500">No material variances this period.</p>}
                </div>
              )}
              {b.type === "scenario" && (
                <div>
                  <h2 className="font-display text-xl font-semibold" style={{ color: primary }}>{b.name}</h2>
                  <table className="mt-2 w-full text-sm tabular">
                    <tbody>{b.rows.map((r) => <tr key={r.label} className="border-b border-gray-200"><td className="py-1.5 pr-4 text-gray-600">{r.label}</td><td className="py-1.5 text-right font-semibold">{r.value}</td></tr>)}</tbody>
                  </table>
                  {b.chart && b.chartLabels && (
                    <BarChart width={680} height={200} data={b.chart} className="mt-3 max-w-full">
                      <XAxis dataKey="label" fontSize={10} /><YAxis fontSize={10} tickFormatter={(v) => `${(v / 1e6).toFixed(1)}M`} /><Legend />
                      <Bar dataKey="a" name={b.chartLabels[0]} fill="#B8B8B0" isAnimationActive={false} />
                      <Bar dataKey="b" name={b.chartLabels[1]} fill={secondary} isAnimationActive={false} />
                    </BarChart>
                  )}
                  <p className="mt-1 text-[10px] text-gray-500">Figures in {b.currency}.</p>
                </div>
              )}
            </section>
          ))}
          {!blocks.length && <p className="no-print text-sm text-gray-500">Add blocks with the buttons above.</p>}
        </div>
        <footer className="border-t px-10 py-5 text-[10px] text-gray-500">
          {p?.disclaimer && <p>{p.disclaimer}</p>}
          <p className="mt-1">{p?.report_footer || p?.display_name || org!.name} · Generated {new Date().toLocaleDateString()}</p>
        </footer>
      </article>
    </div>
  );
}
