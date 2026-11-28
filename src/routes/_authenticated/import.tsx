import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useOrg } from "@/lib/org-context";
import { useBranches } from "@/lib/org-data";
import { FIELDS, autoMap, parseCsv, parseJson, validate, type CheckedRow, type Target } from "@/lib/ingest";

export const Route = createFileRoute("/_authenticated/import")({
  head: () => ({ meta: [{ title: "Data import — Meridian" }, { name: "description", content: "Import CSV or JSON data." }] }),
  component: ImportPage,
});

function ImportPage() {
  const { org, userId, canWriteData } = useOrg();
  const orgId = org!.id;
  const qc = useQueryClient();
  const branches = useBranches(orgId);
  const [target, setTarget] = useState<Target>("monthly_metrics");
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [map, setMap] = useState<Record<string, string>>({});
  const [checked, setChecked] = useState<CheckedRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const history = useQuery({
    queryKey: ["imports", orgId],
    queryFn: async () => (await supabase.from("import_jobs").select("*").eq("organization_id", orgId).order("created_at", { ascending: false }).limit(10)).data ?? [],
  });
  const headers = rows[0] ? Object.keys(rows[0]) : [];

  async function load(file: File) {
    try {
      const text = await file.text();
      const parsed = file.name.toLowerCase().endsWith(".json") ? parseJson(text) : parseCsv(text);
      if (!parsed.length) throw new Error("The file has no data rows.");
      if (parsed.length > 20000) throw new Error("Please split files over 20,000 rows.");
      setFileName(file.name); setRows(parsed); setMap(autoMap(target, Object.keys(parsed[0]!))); setChecked(null);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not read file"); }
  }

  async function runCheck() {
    const keys = new Set<string>();
    if (target === "monthly_metrics") {
      const { data } = await supabase.from("monthly_metrics").select("branch_id, period").eq("organization_id", orgId).limit(20000);
      for (const r of data ?? []) keys.add(`${r.branch_id}|${r.period}`);
    } else {
      const { data } = await supabase.from("receivables").select("invoice_no").eq("organization_id", orgId).limit(20000);
      for (const r of data ?? []) keys.add(r.invoice_no);
    }
    setChecked(validate(target, rows, map, branches.data ?? [], keys));
  }

  async function commit() {
    if (!checked) return;
    const good = checked.filter((r) => !r.errors.length).map((r) => ({ ...r.values, organization_id: orgId }));
    setBusy(true);
    const res = target === "monthly_metrics"
      ? await supabase.from("monthly_metrics").upsert(good as never, { onConflict: "branch_id,period" })
      : await supabase.from("receivables").upsert(good as never, { onConflict: "organization_id,invoice_no" });
    setBusy(false);
    if (res.error) { toast.error(`Nothing was imported: ${res.error.message}`); return; }
    await supabase.from("import_jobs").insert({ organization_id: orgId, created_by: userId, target, file_name: fileName, rows_committed: good.length, rows_skipped: checked.length - good.length });
    await supabase.from("audit_log").insert({ organization_id: orgId, user_id: userId, action: "import.committed", details: { target, rows: good.length } });
    toast.success(`Imported ${good.length} rows`);
    setRows([]); setChecked(null); setFileName("");
    qc.invalidateQueries({ queryKey: ["metrics", orgId] }); qc.invalidateQueries({ queryKey: ["receivables", orgId] }); qc.invalidateQueries({ queryKey: ["imports", orgId] });
  }

  if (!canWriteData) return (
    <div className="rounded-lg border bg-card p-8"><h1 className="text-2xl font-semibold">Data import</h1>
      <p className="mt-2 text-muted-foreground">{org!.is_demo ? "Demo data can't be changed. Switch off Demo mode to import into your organization." : "Your role can view data but not import it."}</p></div>
  );
  const errCount = checked?.filter((r) => r.errors.length).length ?? 0;
  const flagCount = checked?.filter((r) => r.flags.length && !r.errors.length).length ?? 0;
  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-semibold">Data import</h1>
      <div className="flex flex-wrap items-center gap-3">
        <Select value={target} onValueChange={(v) => { setTarget(v as Target); setMap(autoMap(v as Target, headers)); setChecked(null); }}>
          <SelectTrigger className="w-64" aria-label="Import type"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="monthly_metrics">Monthly branch metrics</SelectItem><SelectItem value="receivables">Receivables / invoices</SelectItem></SelectContent>
        </Select>
        <span className="text-sm text-muted-foreground">Branches are matched by name or code: {branches.data?.map((b) => b.name).join(", ") || "add branches in Team & branches first"}</span>
      </div>
      <label onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) load(f); }}
        className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed p-10 text-center ${drag ? "border-primary bg-accent" : "bg-card"}`}>
        <Upload className="h-8 w-8 text-primary" />
        <span className="mt-2 font-medium">{fileName || "Drop a CSV or JSON file, or click to choose"}</span>
        <span className="text-xs text-muted-foreground">{rows.length ? `${rows.length} rows read` : "Up to 20,000 rows"}</span>
        <input type="file" accept=".csv,.json,text/csv,application/json" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) load(f); }} />
      </label>

      {rows.length > 0 && (
        <section className="rounded-lg border bg-card p-5">
          <h2 className="text-lg font-semibold">Column mapping</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {FIELDS[target].map((f) => (
              <div key={f.key} className="text-sm">
                <span>{f.label}{f.required && " *"}</span>
                <Select value={map[f.key] ?? "__none"} onValueChange={(v) => { const m = { ...map }; if (v === "__none") delete m[f.key]; else m[f.key] = v; setMap(m); setChecked(null); }}>
                  <SelectTrigger className="mt-1" aria-label={`Map ${f.label}`}><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="__none">— not mapped —</SelectItem>{headers.map((h) => <SelectItem key={h} value={h}>{h}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            ))}
          </div>
          <Button className="mt-4" onClick={runCheck}>Validate & preview</Button>
        </section>
      )}

      {checked && (
        <section className="rounded-lg border bg-card p-5">
          <div className="flex flex-wrap items-center gap-4">
            <h2 className="text-lg font-semibold">Preview</h2>
            <span className="text-sm text-success">{checked.length - errCount} ready</span>
            <span className="text-sm text-destructive">{errCount} with errors (skipped)</span>
            <span className="text-sm text-warning-foreground">{flagCount} flagged</span>
            <Button className="ml-auto" onClick={commit} disabled={busy || checked.length === errCount}>{busy ? "Importing…" : `Commit ${checked.length - errCount} rows`}</Button>
          </div>
          <div className="mt-3 max-h-96 overflow-auto">
            <table className="w-full text-xs tabular">
              <thead className="sticky top-0 bg-card text-left uppercase text-muted-foreground"><tr><th className="p-1">#</th>{FIELDS[target].map((f) => <th key={f.key} className="p-1">{f.label}</th>)}<th className="p-1">Status</th></tr></thead>
              <tbody>
                {checked.slice(0, 300).map((r) => (
                  <tr key={r.index} className={`border-t ${r.errors.length ? "bg-destructive/10" : r.flags.length ? "bg-warning/15" : ""}`}>
                    <td className="p-1">{r.index + 1}</td>
                    {FIELDS[target].map((f) => <td key={f.key} className="p-1">{f.key === "branch" ? (branches.data?.find((b) => b.id === r.values["branch_id"])?.name ?? rows[r.index]?.[map["branch"] ?? ""] ?? "") : String(r.values[f.key] ?? "")}</td>)}
                    <td className="p-1">{[...r.errors, ...r.flags].join("; ") || "OK"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {checked.length > 300 && <p className="mt-2 text-xs text-muted-foreground">Showing first 300 rows.</p>}
          </div>
        </section>
      )}

      <section className="rounded-lg border bg-card p-5">
        <h2 className="text-lg font-semibold">Recent imports</h2>
        <ul className="mt-2 divide-y text-sm">
          {history.data?.map((h) => <li key={h.id} className="py-2">{new Date(h.created_at).toLocaleString()} · {h.file_name} · {h.target.replace("_", " ")} · {h.rows_committed} imported, {h.rows_skipped} skipped</li>)}
          {!history.data?.length && <li className="py-2 text-muted-foreground">No imports yet.</li>}
        </ul>
      </section>
    </div>
  );
}
