import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Download, FileJson, FileSpreadsheet, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StatusBadge } from "@/components/brand-scope";
import { supabase } from "@/integrations/supabase/client";
import { useOrg } from "@/lib/org-context";
import { useBranches } from "@/lib/org-data";
import { FIELDS, autoMap, parseCsv, parseJson, rowsToCommit, sampleCsv, validate, type CheckedRow, type Target } from "@/lib/ingest";

export const Route = createFileRoute("/_authenticated/import")({
  head: () => ({ meta: [{ title: "Data Hub — Meridian" }, { name: "description", content: "Import CSV or JSON data into your organization." }] }),
  component: ImportPage,
});

const MAX_ROWS = 20000;
const TARGET_LABEL: Record<Target, string> = { monthly_metrics: "Monthly branch metrics", receivables: "Receivables / invoices" };

function Step({ n, title, children, hint }: { n: number; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="card-surface p-5">
      <div className="flex items-baseline gap-3">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground tabular">{n}</span>
        <div className="min-w-0"><h2 className="text-lg font-semibold">{title}</h2>{hint && <p className="text-xs text-muted-foreground">{hint}</p>}</div>
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function ImportPage() {
  const { org, userId, canWriteData } = useOrg();
  const orgId = org!.id;
  const qc = useQueryClient();
  const branches = useBranches(orgId);
  const [target, setTarget] = useState<Target>("monthly_metrics");
  const [defaultBranch, setDefaultBranch] = useState<string>("none");
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [map, setMap] = useState<Record<string, string>>({});
  const [checked, setChecked] = useState<CheckedRow[] | null>(null);
  const [excluded, setExcluded] = useState<Set<number>>(new Set());
  const [filter, setFilter] = useState<"all" | "errors" | "flagged">("all");
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const history = useQuery({
    queryKey: ["imports", orgId],
    queryFn: async () => (await supabase.from("import_jobs").select("id, created_at, file_name, target, rows_committed, rows_skipped, rows_flagged, default_branch_id").eq("organization_id", orgId).order("created_at", { ascending: false }).limit(25)).data ?? [],
  });
  const headers = rows[0] ? Object.keys(rows[0]) : [];
  const defBranchId = defaultBranch === "none" ? null : defaultBranch;
  const branchName = (id: unknown) => branches.data?.find((b) => b.id === id)?.name ?? "";

  const reset = () => { setRows([]); setChecked(null); setFileName(""); setExcluded(new Set()); setMap({}); };

  async function load(file: File) {
    const lower = file.name.toLowerCase();
    if (!lower.endsWith(".csv") && !lower.endsWith(".json")) return toast.error("Please choose a .csv or .json file.");
    if (file.size > 15 * 1024 * 1024) return toast.error("Files over 15 MB are not supported. Please split the file.");
    try {
      const text = await file.text();
      const parsed = lower.endsWith(".json") ? parseJson(text) : parseCsv(text);
      if (!parsed.length) throw new Error("The file has no data rows.");
      if (parsed.length > MAX_ROWS) throw new Error(`The file has ${parsed.length.toLocaleString()} rows. Please split files over ${MAX_ROWS.toLocaleString()} rows.`);
      setFileName(file.name); setRows(parsed); setMap(autoMap(target, Object.keys(parsed[0]!))); setChecked(null); setExcluded(new Set());
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not read file"); }
  }

  function downloadTemplate() {
    const csv = sampleCsv(target, (branches.data ?? []).map((b) => b.name));
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url; a.download = target === "receivables" ? "receivables-template.csv" : "branch-metrics-template.csv"; a.click();
    URL.revokeObjectURL(url);
  }

  const missingRequired = FIELDS[target].filter((f) => f.required && !map[f.key] && !(f.type === "branch" && defBranchId));

  async function runCheck() {
    const keys = new Set<string>();
    if (target === "monthly_metrics") {
      const { data } = await supabase.from("monthly_metrics").select("branch_id, period").eq("organization_id", orgId).limit(20000);
      for (const r of data ?? []) keys.add(`${r.branch_id}|${r.period}`);
    } else {
      const { data } = await supabase.from("receivables").select("invoice_no").eq("organization_id", orgId).limit(20000);
      for (const r of data ?? []) keys.add(r.invoice_no);
    }
    setChecked(validate(target, rows, map, branches.data ?? [], keys, { defaultBranchId: defBranchId }));
    setExcluded(new Set()); setFilter("all");
  }

  const stats = useMemo(() => {
    const c = checked ?? [];
    const errors = c.filter((r) => r.errors.length).length;
    const flagged = c.filter((r) => !r.errors.length && r.flags.length).length;
    return { total: c.length, errors, flagged, clean: c.length - errors - flagged, toSave: checked ? rowsToCommit(checked, excluded).length : 0 };
  }, [checked, excluded]);

  const setExcludeFlagged = (on: boolean) => {
    const ids = (checked ?? []).filter((r) => !r.errors.length && r.flags.length).map((r) => r.index);
    setExcluded((p) => { const n = new Set(p); ids.forEach((i) => (on ? n.add(i) : n.delete(i))); return n; });
  };
  const allFlaggedExcluded = stats.flagged > 0 && (checked ?? []).filter((r) => !r.errors.length && r.flags.length).every((r) => excluded.has(r.index));

  async function commit() {
    if (!checked) return;
    const good = rowsToCommit(checked, excluded).map((r) => ({ ...r.values, organization_id: orgId }));
    if (!good.length) return;
    setBusy(true);
    let saved = 0, err: string | null = null;
    for (let i = 0; i < good.length && !err; i += 500) {
      const chunk = good.slice(i, i + 500);
      const res = target === "monthly_metrics"
        ? await supabase.from("monthly_metrics").upsert(chunk as never, { onConflict: "branch_id,period", defaultToNull: false })
        : await supabase.from("receivables").upsert(chunk as never, { onConflict: "organization_id,invoice_no", defaultToNull: false });
      if (res.error) err = res.error.message; else saved += chunk.length;
    }
    const flaggedSaved = rowsToCommit(checked, excluded).filter((r) => r.flags.length).length;
    await supabase.from("import_jobs").insert({ organization_id: orgId, created_by: userId, target, file_name: fileName, rows_committed: saved, rows_skipped: checked.length - saved, rows_flagged: flaggedSaved, default_branch_id: defBranchId });
    await supabase.from("audit_log").insert({ organization_id: orgId, user_id: userId, action: "import.committed", details: { target, rows: saved, error: err } });
    setBusy(false);
    qc.invalidateQueries({ queryKey: ["metrics", orgId] }); qc.invalidateQueries({ queryKey: ["receivables", orgId] }); qc.invalidateQueries({ queryKey: ["imports", orgId] });
    if (err) { toast.error(`Saved ${saved} of ${good.length} rows before an error`, { description: err }); return; }
    toast.success(`Imported ${saved.toLocaleString()} rows`, { description: `${checked.length - saved} skipped. Command Center figures are refreshed.` });
    reset();
  }

  if (!canWriteData) return (
    <div className="card-surface p-8"><h1 className="text-2xl font-semibold">Data Hub</h1>
      <p className="mt-2 text-muted-foreground">{org!.is_demo ? "Demo sample data can't be changed. Switch off Demo Sample Data to import into your organization." : "Your role can view data but not import it."}</p>
      <HistoryTable rows={history.data ?? []} branchName={branchName} />
    </div>
  );

  const visible = (checked ?? []).filter((r) => filter === "all" || (filter === "errors" ? r.errors.length : !r.errors.length && r.flags.length));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-3xl font-semibold">Data Hub</h1>
          <p className="text-sm text-muted-foreground">Import CSV or JSON into <span className="font-medium text-foreground">{org!.name}</span>.</p>
        </div>
        <Button variant="outline" onClick={downloadTemplate}><Download className="h-4 w-4" />Download Sample CSV Template</Button>
      </div>

      <Step n={1} title="Choose data and file" hint="Branches are matched by name or code. Rows without a branch use the default branch.">
        <div className="flex flex-wrap gap-3">
          <Select value={target} onValueChange={(v) => { setTarget(v as Target); setMap(autoMap(v as Target, headers)); setChecked(null); }}>
            <SelectTrigger className="w-64" aria-label="Import type"><SelectValue /></SelectTrigger>
            <SelectContent>{(Object.keys(TARGET_LABEL) as Target[]).map((t) => <SelectItem key={t} value={t}>{TARGET_LABEL[t]}</SelectItem>)}</SelectContent>
          </Select>
          <Select value={defaultBranch} onValueChange={(v) => { setDefaultBranch(v); setChecked(null); }}>
            <SelectTrigger className="w-60" aria-label="Default branch"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">No default branch</SelectItem>
              {branches.data?.map((b) => <SelectItem key={b.id} value={b.id}>Default: {b.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <label onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) load(f); }}
          className={`mt-4 flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed p-10 text-center transition-colors ${drag ? "border-primary bg-accent" : "bg-surface-sunken hover:border-border-strong"}`}>
          <div className="flex gap-2 text-primary"><FileSpreadsheet className="h-7 w-7" /><FileJson className="h-7 w-7" /></div>
          <span className="mt-2 font-medium">{fileName || "Drag & drop a .csv or .json file, or click to browse"}</span>
          <span className="text-xs text-muted-foreground tabular">{rows.length ? `${rows.length.toLocaleString()} rows · ${headers.length} columns read` : `Up to ${MAX_ROWS.toLocaleString()} rows · JSON as an array or { "rows": [...] }`}</span>
          <input type="file" accept=".csv,.json,text/csv,application/json" className="sr-only" aria-label="Upload file" onChange={(e) => { const f = e.target.files?.[0]; if (f) load(f); e.target.value = ""; }} />
        </label>
        {fileName && <Button variant="ghost" size="sm" className="mt-2" onClick={reset}><X className="h-4 w-4" />Clear file</Button>}
      </Step>

      {rows.length > 0 && (
        <Step n={2} title="Map fields to standard metrics" hint="Columns were matched automatically where possible. * marks required fields.">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {FIELDS[target].map((f) => {
              const missing = missingRequired.includes(f);
              return (
                <div key={f.key} className="text-sm">
                  <span className={missing ? "text-critical-foreground" : ""}>{f.label}{f.required && " *"}</span>
                  <Select value={map[f.key] ?? "__none"} onValueChange={(v) => { const m = { ...map }; if (v === "__none") delete m[f.key]; else m[f.key] = v; setMap(m); setChecked(null); }}>
                    <SelectTrigger className={`mt-1 ${missing ? "border-critical" : ""}`} aria-label={`Map ${f.label}`}><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="__none">— not mapped —</SelectItem>{headers.map((h) => <SelectItem key={h} value={h}>{h}</SelectItem>)}</SelectContent>
                  </Select>
                  {f.type === "branch" && !map[f.key] && defBranchId && <p className="mt-1 text-xs text-muted-foreground">Using default: {branchName(defBranchId)}</p>}
                </div>
              );
            })}
          </div>
          {missingRequired.length > 0 && <p className="mt-3 rounded-md status-critical p-2 text-sm">Map the required fields: {missingRequired.map((f) => f.label).join(", ")}.</p>}
          <Button className="mt-4" onClick={runCheck} disabled={missingRequired.length > 0}>Run hygiene check</Button>
        </Step>
      )}

      {checked && (
        <Step n={3} title="Review anomalies & hygiene" hint="Rows with errors are skipped. Flagged rows are saved unless you exclude them.">
          <div className="grid gap-3 sm:grid-cols-4">
            {[["Rows read", stats.total, ""], ["Clean", stats.clean, "status-healthy"], ["Flagged", stats.flagged, "status-warning"], ["Errors (skipped)", stats.errors, "status-critical"]].map(([l, v, c]) => (
              <div key={l as string} className={`rounded-lg border p-3 ${c}`}><p className="text-xs uppercase tracking-wide opacity-80">{l}</p><p className="font-display text-2xl font-semibold tabular">{(v as number).toLocaleString()}</p></div>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Select value={filter} onValueChange={(v) => setFilter(v as typeof filter)}>
              <SelectTrigger className="w-44" aria-label="Show rows"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="all">All rows</SelectItem><SelectItem value="flagged">Flagged only</SelectItem><SelectItem value="errors">Errors only</SelectItem></SelectContent>
            </Select>
            {stats.flagged > 0 && (
              <label className="flex items-center gap-2 text-sm"><Checkbox checked={allFlaggedExcluded} onCheckedChange={(v) => setExcludeFlagged(v === true)} />Exclude all flagged rows</label>
            )}
            <Button className="ml-auto" onClick={commit} disabled={busy || stats.toSave === 0}>
              {busy ? "Importing…" : stats.flagged && !allFlaggedExcluded ? `Import ${stats.toSave.toLocaleString()} rows (with warnings)` : `Import ${stats.toSave.toLocaleString()} rows`}
            </Button>
          </div>
          <div className="mt-3 max-h-[28rem] overflow-auto rounded-md border">
            <table className="w-full text-xs tabular">
              <thead className="sticky top-0 bg-surface text-left uppercase text-muted-foreground"><tr><th className="p-2">Include</th><th className="p-2">Row</th>{FIELDS[target].map((f) => <th key={f.key} className="p-2">{f.label}</th>)}<th className="p-2">Check</th></tr></thead>
              <tbody className="divide-y">
                {visible.slice(0, 300).map((r) => (
                  <tr key={r.index} className={r.errors.length ? "bg-critical-soft/60" : r.flags.length ? "bg-caution-soft/60" : ""}>
                    <td className="p-2"><Checkbox aria-label={`Include row ${r.index + 1}`} disabled={!!r.errors.length} checked={!r.errors.length && !excluded.has(r.index)}
                      onCheckedChange={(v) => setExcluded((p) => { const n = new Set(p); if (v === true) n.delete(r.index); else n.add(r.index); return n; })} /></td>
                    <td className="p-2">{r.index + 1}</td>
                    {FIELDS[target].map((f) => <td key={f.key} className="whitespace-nowrap p-2">{f.key === "branch" ? (branchName(r.values["branch_id"]) || rows[r.index]?.[map["branch"] ?? ""] || "") : String(r.values[f.key] ?? "")}</td>)}
                    <td className="p-2">
                      {r.errors.length ? <StatusBadge tone="critical">{r.errors.join("; ")}</StatusBadge> : r.flags.length ? <StatusBadge tone="warning">{r.flags.join("; ")}</StatusBadge> : <StatusBadge tone="healthy">OK</StatusBadge>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {visible.length > 300 && <p className="mt-2 text-xs text-muted-foreground">Showing the first 300 of {visible.length.toLocaleString()} rows. Counts above cover the whole file.</p>}
        </Step>
      )}

      <section className="card-surface p-5">
        <div className="flex items-center justify-between gap-3"><h2 className="text-lg font-semibold">Import History</h2><Link to="/dashboard" className="text-sm text-primary underline">View Command Center</Link></div>
        <HistoryTable rows={history.data ?? []} branchName={branchName} />
      </section>
    </div>
  );
}

function HistoryTable({ rows, branchName }: { rows: { id: string; created_at: string; file_name: string | null; target: string; rows_committed: number; rows_skipped: number; rows_flagged: number; default_branch_id: string | null }[]; branchName: (id: unknown) => string }) {
  if (!rows.length) return <p className="mt-3 text-sm text-muted-foreground">No imports yet.</p>;
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm tabular">
        <thead className="border-b text-left text-xs uppercase text-muted-foreground"><tr><th className="py-2">When</th><th>File</th><th>Type</th><th>Default branch</th><th className="text-right">Imported</th><th className="text-right">Flagged</th><th className="text-right">Skipped</th><th className="text-right">Status</th></tr></thead>
        <tbody className="divide-y">
          {rows.map((h) => (
            <tr key={h.id}>
              <td className="py-2">{new Date(h.created_at).toLocaleString()}</td>
              <td className="max-w-48 truncate">{h.file_name ?? "—"}</td>
              <td>{TARGET_LABEL[h.target as Target] ?? h.target}</td>
              <td>{h.default_branch_id ? branchName(h.default_branch_id) : "—"}</td>
              <td className="text-right">{h.rows_committed.toLocaleString()}</td>
              <td className="text-right">{h.rows_flagged.toLocaleString()}</td>
              <td className="text-right">{h.rows_skipped.toLocaleString()}</td>
              <td className="text-right"><StatusBadge tone={h.rows_committed === 0 ? "critical" : h.rows_skipped || h.rows_flagged ? "warning" : "healthy"}>{h.rows_committed === 0 ? "Failed" : h.rows_skipped || h.rows_flagged ? "With warnings" : "Complete"}</StatusBadge></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
