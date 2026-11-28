import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, RotateCcw, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { BrandScope } from "@/components/brand-scope";
import { supabase } from "@/integrations/supabase/client";
import { useOrg } from "@/lib/org-context";
import { useBrand } from "@/lib/org-data";
import { bestTextColor, contrastRatio, isHex } from "@/lib/calculators";
import { BRAND_PRESETS, DEFAULT_BRAND, brandContrastWarnings, normalizeHex } from "@/lib/report-export";

export const Route = createFileRoute("/_authenticated/brand")({
  head: () => ({ meta: [{ title: "Brand Studio — Meridian" }, { name: "description", content: "Client branding for reports." }] }),
  component: BrandPage,
});

type Form = {
  display_name: string; primary_color: string; secondary_color: string; accent_color: string;
  report_title: string; org_subtitle: string; prepared_by: string;
  report_header: string; report_footer: string; disclaimer: string;
};
const ACCEPT = ["image/png", "image/jpeg", "image/svg+xml", "image/webp"];

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const ok = isHex(value);
  const text = ok ? bestTextColor(value) : "#000000";
  const ratio = ok ? contrastRatio(value, text) : 0;
  return (
    <div>
      <Label>{label}</Label>
      <div className="mt-1 flex items-center gap-2">
        <input type="color" value={ok ? normalizeHex(value, "#000000").toLowerCase() : "#000000"} onChange={(e) => onChange(e.target.value.toUpperCase())} className="h-9 w-12 shrink-0 cursor-pointer rounded border" aria-label={`${label} picker`} />
        <Input value={value} onChange={(e) => onChange(e.target.value)} className="font-mono uppercase" aria-label={`${label} hex`} maxLength={7} />
        {ok && <span className="shrink-0 rounded px-2 py-1 text-xs font-medium" style={{ background: value, color: text }}>Aa</span>}
      </div>
      {ok ? (
        <p className="mt-1 text-xs text-muted-foreground tabular">Auto text: {text === "#FFFFFF" ? "white" : "dark"} · {ratio.toFixed(1)}:1 · {ratio >= 7 ? "AAA" : ratio >= 4.5 ? "AA" : ratio >= 3 ? "large text only" : "fails"}</p>
      ) : <p className="mt-1 text-xs text-critical-foreground">Enter a hex colour like #0B1F4D</p>}
    </div>
  );
}

function LogoSlot({ kind, url, disabled, onFile }: { kind: "light" | "dark"; url: string | null | undefined; disabled: boolean; onFile: (f: File) => void }) {
  const [drag, setDrag] = useState(false);
  return (
    <div>
      <Label>Logo for {kind} backgrounds <span className="text-muted-foreground">(optional)</span></Label>
      <label onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f && !disabled) onFile(f); }}
        className={`mt-1 flex h-24 cursor-pointer flex-col items-center justify-center rounded-md border-2 border-dashed ${kind === "dark" ? "bg-sidebar text-sidebar-foreground" : "bg-white text-muted-foreground"} ${drag ? "border-primary" : ""}`}>
        {url ? <img src={url} alt={`${kind} background logo`} className="max-h-16 max-w-[80%] object-contain" /> : <><Upload className="h-5 w-5" /><span className="mt-1 text-xs">Drop or click to upload</span></>}
        <input type="file" accept={ACCEPT.join(",")} className="sr-only" disabled={disabled} aria-label={`Upload ${kind} logo`} onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ""; }} />
      </label>
    </div>
  );
}

function BrandPage() {
  const { org, isOrgAdmin } = useOrg();
  const orgId = org!.id;
  const qc = useQueryClient();
  const brand = useBrand(orgId);
  const [f, setF] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const p = brand.data?.profile;
    setF({
      display_name: p?.display_name ?? org!.name,
      primary_color: p?.primary_color ?? DEFAULT_BRAND.primary, secondary_color: p?.secondary_color ?? DEFAULT_BRAND.secondary, accent_color: p?.accent_color ?? DEFAULT_BRAND.accent,
      report_title: p?.report_title ?? "Executive performance report", org_subtitle: p?.org_subtitle ?? "", prepared_by: p?.prepared_by ?? "",
      report_header: p?.report_header ?? "", report_footer: p?.report_footer ?? "", disclaimer: p?.disclaimer ?? "",
    });
  }, [brand.data, org]);
  if (!f) return <p className="text-muted-foreground">Loading…</p>;
  const readOnly = !isOrgAdmin;
  const colorsOk = [f.primary_color, f.secondary_color, f.accent_color].every(isHex);
  const warnings = colorsOk ? brandContrastWarnings(normalizeHex(f.primary_color, ""), normalizeHex(f.secondary_color, ""), normalizeHex(f.accent_color, "")) : [];

  async function save() {
    if (!colorsOk) { toast.error("Fix the colour values first"); return; }
    setBusy(true);
    const { error } = await supabase.from("brand_profiles").upsert({
      organization_id: orgId, ...f!,
      primary_color: normalizeHex(f!.primary_color, DEFAULT_BRAND.primary), secondary_color: normalizeHex(f!.secondary_color, DEFAULT_BRAND.secondary), accent_color: normalizeHex(f!.accent_color, DEFAULT_BRAND.accent),
      updated_at: new Date().toISOString(),
    });
    setBusy(false);
    if (error) toast.error("Could not save brand settings", { description: error.message });
    else { toast.success("Brand settings saved"); qc.invalidateQueries({ queryKey: ["brand", orgId] }); }
  }
  async function upload(kind: "light" | "dark", file: File) {
    if (!ACCEPT.includes(file.type)) { toast.error("Use a PNG, JPG, SVG or WebP image"); return; }
    if (file.size > 5 * 1024 * 1024) { toast.error("Logos must be under 5 MB"); return; }
    if (file.type !== "image/svg+xml") {
      const dims = await new Promise<{ w: number; h: number } | null>((res) => { const img = new Image(); img.onload = () => res({ w: img.naturalWidth, h: img.naturalHeight }); img.onerror = () => res(null); img.src = URL.createObjectURL(file); });
      if (dims && dims.w < 300) toast.warning("This logo is small and may look blurry in print. 600 px wide or more is recommended.");
      if (dims && dims.h > dims.w) toast.warning("Tall logos shrink in report headers. A wide (landscape) logo works best.");
    }
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "png";
    const path = `${orgId}/logo-${kind}-${Date.now()}.${ext}`;
    const up = await supabase.storage.from("brand-assets").upload(path, file, { upsert: true, contentType: file.type });
    if (up.error) { toast.error("Upload failed", { description: up.error.message }); return; }
    const col = kind === "light" ? { logo_light_path: path } : { logo_dark_path: path };
    const { error } = await supabase.from("brand_profiles").upsert({ organization_id: orgId, ...col });
    if (error) toast.error(error.message); else { toast.success("Logo uploaded"); qc.invalidateQueries({ queryKey: ["brand", orgId] }); }
  }
  const set = (k: keyof Form) => (v: string) => setF({ ...f, [k]: v });
  const darkHeader = colorsOk && bestTextColor(f.primary_color) === "#FFFFFF";
  const headerLogo = darkHeader ? brand.data?.darkUrl ?? brand.data?.lightUrl : brand.data?.lightUrl ?? brand.data?.darkUrl;

  return (
    <div className="space-y-6">
      <div><h1 className="text-3xl font-semibold">Brand Studio</h1><p className="text-sm text-muted-foreground">Branding for {org!.name}'s reports. Changes apply to every report.</p></div>
      {readOnly && <p className="rounded-md bg-muted p-3 text-sm">{org!.is_demo ? "The demo brand is read-only." : "Only organization admins can edit branding."}</p>}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <fieldset disabled={readOnly} className="min-w-0 space-y-6">
          <section className="card-surface space-y-4 p-5">
            <h2 className="text-lg font-semibold">Logos</h2>
            <p className="text-xs text-muted-foreground">PNG, JPG, SVG or WebP, up to 5 MB. Best results: a wide logo around 4:1 (e.g. 1200 × 300 px) with a transparent background. The dark-background logo is used on dark report headers.</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <LogoSlot kind="light" url={brand.data?.lightUrl} disabled={readOnly} onFile={(x) => upload("light", x)} />
              <LogoSlot kind="dark" url={brand.data?.darkUrl} disabled={readOnly} onFile={(x) => upload("dark", x)} />
            </div>
          </section>

          <section className="card-surface space-y-4 p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">Colours</h2>
              <Button size="sm" variant="ghost" onClick={() => setF({ ...f, primary_color: DEFAULT_BRAND.primary, secondary_color: DEFAULT_BRAND.secondary, accent_color: DEFAULT_BRAND.accent })}><RotateCcw className="h-4 w-4" />Reset to default</Button>
            </div>
            <div className="flex flex-wrap gap-2">
              {BRAND_PRESETS.map((p) => (
                <button key={p.name} type="button" onClick={() => setF({ ...f, primary_color: p.primary, secondary_color: p.secondary, accent_color: p.accent })}
                  className="flex items-center gap-2 rounded-full border px-2.5 py-1 text-xs hover:border-border-strong" aria-label={`Use ${p.name} palette`}>
                  <span className="flex">{[p.primary, p.secondary, p.accent].map((c) => <span key={c} className="-ml-1 h-4 w-4 rounded-full border-2 border-surface first:ml-0" style={{ background: c }} />)}</span>{p.name}
                </button>
              ))}
            </div>
            <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">
              <ColorField label="Primary" value={f.primary_color} onChange={set("primary_color")} />
              <ColorField label="Secondary" value={f.secondary_color} onChange={set("secondary_color")} />
              <ColorField label="Accent" value={f.accent_color} onChange={set("accent_color")} />
            </div>
            {colorsOk && (warnings.length ? (
              <ul className="space-y-1">{warnings.map((w) => <li key={w.message} className={`flex items-start gap-2 rounded-md p-2 text-sm ${w.level === "fail" ? "status-critical" : "status-warning"}`}><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{w.message}</li>)}</ul>
            ) : <p className="flex items-center gap-2 rounded-md status-healthy p-2 text-sm"><CheckCircle2 className="h-4 w-4" />All colour combinations are readable.</p>)}
          </section>

          <section className="card-surface space-y-4 p-5">
            <h2 className="text-lg font-semibold">Report text</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div><Label htmlFor="dn">Organization name</Label><Input id="dn" value={f.display_name} onChange={(e) => set("display_name")(e.target.value)} /></div>
              <div><Label htmlFor="os">Organization subtitle</Label><Input id="os" placeholder="e.g. Group Finance · East Africa" value={f.org_subtitle} onChange={(e) => set("org_subtitle")(e.target.value)} /></div>
              <div><Label htmlFor="rt">Default report title</Label><Input id="rt" value={f.report_title} onChange={(e) => set("report_title")(e.target.value)} /></div>
              <div><Label htmlFor="pb">Prepared by (default)</Label><Input id="pb" placeholder="e.g. Office of the CFO" value={f.prepared_by} onChange={(e) => set("prepared_by")(e.target.value)} /></div>
              <div className="sm:col-span-2"><Label htmlFor="rh">Header tagline</Label><Input id="rh" placeholder="e.g. Board pack" value={f.report_header} onChange={(e) => set("report_header")(e.target.value)} /></div>
              <div className="sm:col-span-2"><Label htmlFor="dc">Confidentiality / compliance footer</Label><Textarea id="dc" placeholder="e.g. Confidential. Prepared for the board of directors only." value={f.disclaimer} onChange={(e) => set("disclaimer")(e.target.value)} /></div>
              <div className="sm:col-span-2"><Label htmlFor="rf">Footer line</Label><Input id="rf" placeholder="e.g. www.example.co.ke · +254 …" value={f.report_footer} onChange={(e) => set("report_footer")(e.target.value)} /></div>
            </div>
          </section>
          {!readOnly && <Button onClick={save} disabled={busy || !colorsOk}>{busy ? "Saving…" : "Save brand settings"}</Button>}
        </fieldset>

        <div className="min-w-0">
          <p className="mb-2 text-sm text-muted-foreground">Live report preview</p>
          <BrandScope primary={f.primary_color} secondary={f.secondary_color} accent={f.accent_color} className="sticky top-20 overflow-hidden rounded-lg border bg-white text-[#0B1220] shadow-sm">
            <div className="brand-primary-bg flex items-center justify-between gap-4 p-6">
              <div className="min-w-0">
                <p className="text-[10px] uppercase tracking-widest opacity-80">{f.report_header || f.display_name}</p>
                <p className="font-display text-2xl font-semibold">{f.report_title || "Report title"}</p>
                <p className="text-xs opacity-85">{f.org_subtitle || f.display_name}</p>
              </div>
              {headerLogo && <img src={headerLogo} alt="" className="h-10 max-w-[140px] object-contain" />}
            </div>
            <div className="brand-accent-bg h-1.5" />
            <div className="space-y-4 p-6">
              <p className="text-xs text-gray-500">Prepared by {f.prepared_by || "—"} · {new Date().toLocaleDateString()}</p>
              <h3 className="brand-primary-text font-display text-lg font-semibold">Executive KPI Summary</h3>
              <div className="grid grid-cols-3 gap-2">
                {[["Revenue", "KES 42.1M"], ["Gross margin", "34.2%"], ["Overdue", "KES 6.8M"]].map(([k, v], i) => (
                  <div key={k} className={`rounded p-3 ${i === 0 ? "brand-secondary-bg" : "bg-[#F4F4F1]"}`}><p className="text-[10px] uppercase opacity-70">{k}</p><p className="font-semibold tabular">{v}</p></div>
                ))}
              </div>
              <div className="flex gap-2"><span className="brand-primary-bg rounded-full px-2 py-0.5 text-[10px] font-medium">Primary badge</span><span className="brand-accent-bg rounded-full px-2 py-0.5 text-[10px] font-medium">Accent badge</span></div>
              <div className="border-t pt-3 text-[10px] text-gray-500"><p>{f.disclaimer || "Confidentiality / compliance footer"}</p><p className="mt-1">{f.report_footer || f.display_name}</p></div>
            </div>
          </BrandScope>
        </div>
      </div>
    </div>
  );
}
