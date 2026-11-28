import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { useOrg } from "@/lib/org-context";
import { useBrand } from "@/lib/org-data";
import { bestTextColor, contrastRatio, isHex } from "@/lib/calculators";

export const Route = createFileRoute("/_authenticated/brand")({
  head: () => ({ meta: [{ title: "Brand profile — Meridian" }, { name: "description", content: "Client brand profile for reports." }] }),
  component: BrandPage,
});

type Form = { display_name: string; primary_color: string; secondary_color: string; accent_color: string; report_header: string; report_footer: string; disclaimer: string };

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const ok = isHex(value);
  const text = ok ? bestTextColor(value) : "#000000";
  const ratio = ok ? contrastRatio(value, text) : 0;
  return (
    <div>
      <Label>{label}</Label>
      <div className="mt-1 flex items-center gap-2">
        <input type="color" value={ok ? value : "#000000"} onChange={(e) => onChange(e.target.value)} className="h-9 w-12 rounded border" aria-label={`${label} picker`} />
        <Input value={value} onChange={(e) => onChange(e.target.value)} className="font-mono" aria-label={`${label} hex`} />
      </div>
      {ok ? (
        <div className="mt-2 flex items-center gap-2 text-xs">
          <span className="rounded px-2 py-1" style={{ background: value, color: text }}>Aa sample</span>
          <span>Best text: {text === "#FFFFFF" ? "white" : "dark"} · {ratio.toFixed(1)}:1</span>
          <span className={`rounded px-1.5 py-0.5 font-semibold ${ratio >= 4.5 ? "bg-success text-success-foreground" : ratio >= 3 ? "bg-warning text-warning-foreground" : "bg-destructive text-destructive-foreground"}`}>
            {ratio >= 7 ? "AAA" : ratio >= 4.5 ? "AA" : ratio >= 3 ? "AA large only" : "Fails"}
          </span>
        </div>
      ) : <p className="mt-1 text-xs text-destructive">Enter a hex colour like #0B1F4D</p>}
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
      display_name: p?.display_name ?? org!.name, primary_color: p?.primary_color ?? "#0B1F4D", secondary_color: p?.secondary_color ?? "#1E6F5C",
      accent_color: p?.accent_color ?? "#F2A93B", report_header: p?.report_header ?? "", report_footer: p?.report_footer ?? "", disclaimer: p?.disclaimer ?? "",
    });
  }, [brand.data, org]);
  if (!f) return <p className="text-muted-foreground">Loading…</p>;
  const readOnly = !isOrgAdmin;

  async function save() {
    if (![f!.primary_color, f!.secondary_color, f!.accent_color].every(isHex)) { toast.error("Fix the colour values first"); return; }
    setBusy(true);
    const { error } = await supabase.from("brand_profiles").upsert({ organization_id: orgId, ...f!, updated_at: new Date().toISOString() });
    setBusy(false);
    if (error) toast.error(error.message); else { toast.success("Brand profile saved"); qc.invalidateQueries({ queryKey: ["brand", orgId] }); }
  }
  async function upload(kind: "light" | "dark", file: File) {
    if (file.size > 5 * 1024 * 1024) { toast.error("Logos must be under 5MB"); return; }
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "png";
    const path = `${orgId}/logo-${kind}-${Date.now()}.${ext}`;
    const up = await supabase.storage.from("brand-assets").upload(path, file, { upsert: true, contentType: file.type });
    if (up.error) { toast.error(up.error.message); return; }
    const col = kind === "light" ? { logo_light_path: path } : { logo_dark_path: path };
    const { error } = await supabase.from("brand_profiles").upsert({ organization_id: orgId, ...col });
    if (error) toast.error(error.message); else { toast.success("Logo uploaded"); qc.invalidateQueries({ queryKey: ["brand", orgId] }); }
  }
  const set = (k: keyof Form) => (v: string) => setF({ ...f, [k]: v });

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-semibold">Brand profile</h1>
      {readOnly && <p className="rounded-md bg-muted p-3 text-sm">{org!.is_demo ? "The demo brand is read-only." : "Only organization admins can edit the brand profile."}</p>}
      <div className="grid gap-6 lg:grid-cols-2">
        <fieldset disabled={readOnly} className="space-y-5 rounded-lg border bg-card p-5">
          <div><Label htmlFor="dn">Display name</Label><Input id="dn" value={f.display_name} onChange={(e) => set("display_name")(e.target.value)} /></div>
          <div className="grid gap-4 sm:grid-cols-2">
            {(["light", "dark"] as const).map((k) => (
              <div key={k}>
                <Label>Logo for {k} backgrounds</Label>
                <div className={`mt-1 flex h-20 items-center justify-center rounded border ${k === "dark" ? "bg-sidebar" : "bg-white"}`}>
                  {(k === "light" ? brand.data?.lightUrl : brand.data?.darkUrl) ? <img src={(k === "light" ? brand.data?.lightUrl : brand.data?.darkUrl) ?? ""} alt={`${k} logo`} className="max-h-16 max-w-[80%] object-contain" /> : <span className="text-xs text-muted-foreground">No logo</span>}
                </div>
                <Input type="file" accept="image/png,image/jpeg,image/svg+xml,image/webp" className="mt-2" aria-label={`Upload ${k} logo`} onChange={(e) => { const file = e.target.files?.[0]; if (file) upload(k, file); }} />
              </div>
            ))}
          </div>
          <ColorField label="Primary colour" value={f.primary_color} onChange={set("primary_color")} />
          <ColorField label="Secondary colour" value={f.secondary_color} onChange={set("secondary_color")} />
          <ColorField label="Accent colour" value={f.accent_color} onChange={set("accent_color")} />
          <div><Label htmlFor="rh">Report header</Label><Input id="rh" value={f.report_header} onChange={(e) => set("report_header")(e.target.value)} /></div>
          <div><Label htmlFor="rf">Report footer</Label><Input id="rf" value={f.report_footer} onChange={(e) => set("report_footer")(e.target.value)} /></div>
          <div><Label htmlFor="dc">Disclaimer</Label><Textarea id="dc" value={f.disclaimer} onChange={(e) => set("disclaimer")(e.target.value)} /></div>
          <Button onClick={save} disabled={busy}>{busy ? "Saving…" : "Save brand profile"}</Button>
        </fieldset>
        <div>
          <p className="mb-2 text-sm text-muted-foreground">Live preview</p>
          <div className="overflow-hidden rounded-lg border bg-white text-[#0B1220] shadow-sm">
            <div className="flex items-center justify-between p-5" style={{ background: isHex(f.primary_color) ? f.primary_color : "#000", color: isHex(f.primary_color) ? bestTextColor(f.primary_color) : "#fff" }}>
              <div><p className="text-xs opacity-80">{f.report_header || "Report header"}</p><p className="font-display text-xl font-semibold">{f.display_name}</p></div>
              {brand.data?.darkUrl && <img src={brand.data.darkUrl} alt="" className="h-10 object-contain" />}
            </div>
            <div className="space-y-3 p-5">
              <div className="h-2 w-24 rounded" style={{ background: f.accent_color }} />
              <div className="grid grid-cols-3 gap-2">
                {["Revenue", "Margin", "Runway"].map((k, i) => (
                  <div key={k} className="rounded p-3" style={{ background: i === 1 ? f.secondary_color : "#F4F4F1", color: i === 1 && isHex(f.secondary_color) ? bestTextColor(f.secondary_color) : "#0B1220" }}>
                    <p className="text-[10px] uppercase opacity-70">{k}</p><p className="font-semibold">—</p>
                  </div>
                ))}
              </div>
              <p className="border-t pt-3 text-[10px] text-gray-500">{f.disclaimer || "Disclaimer text"}</p>
              <p className="text-[10px] text-gray-500">{f.report_footer || "Footer"}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
