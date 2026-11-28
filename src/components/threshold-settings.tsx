import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { useOrg } from "@/lib/org-context";
import { DEFAULT_THRESHOLDS } from "@/lib/kpis";

const fields = [
  { k: "cost_warning_pct", label: "Overhead warning (% of revenue above)", def: DEFAULT_THRESHOLDS.costWarningPct },
  { k: "cost_critical_pct", label: "Overhead critical (% of revenue above)", def: DEFAULT_THRESHOLDS.costCriticalPct },
  { k: "revenue_watch_pct", label: "Revenue watch (% below target)", def: DEFAULT_THRESHOLDS.revenueWatchPct },
  { k: "revenue_critical_pct", label: "Revenue critical (% below target)", def: DEFAULT_THRESHOLDS.revenueCriticalPct },
] as const;
type K = (typeof fields)[number]["k"];

export function ThresholdSettings() {
  const { org, isOrgAdmin } = useOrg();
  const qc = useQueryClient();
  const init = Object.fromEntries(fields.map((f) => [f.k, String(org![f.k])])) as Record<K, string>;
  const [v, setV] = useState(init);
  const [busy, setBusy] = useState(false);
  const n = (k: K) => Number(v[k]);
  const error =
    fields.some((f) => !(n(f.k) > 0)) ? "All values must be positive numbers."
    : n("cost_warning_pct") >= n("cost_critical_pct") ? "Overhead critical must be higher than overhead warning."
    : n("revenue_watch_pct") >= n("revenue_critical_pct") ? "Revenue critical must be higher than revenue watch."
    : n("revenue_critical_pct") > 100 ? "Revenue critical cannot exceed 100%." : null;

  async function save(values: Record<K, string>) {
    setBusy(true);
    const { error: e } = await supabase.from("organizations").update({
      cost_warning_pct: Number(values.cost_warning_pct), cost_critical_pct: Number(values.cost_critical_pct),
      revenue_watch_pct: Number(values.revenue_watch_pct), revenue_critical_pct: Number(values.revenue_critical_pct),
    }).eq("id", org!.id);
    setBusy(false);
    if (e) return toast.error("Could not save thresholds");
    toast.success("Alert thresholds saved");
    qc.invalidateQueries({ queryKey: ["org-context"] });
  }
  const reset = () => { const d = Object.fromEntries(fields.map((f) => [f.k, String(f.def)])) as Record<K, string>; setV(d); save(d); };

  return (
    <section className="card-surface p-5">
      <h2 className="text-lg font-semibold">Alert thresholds</h2>
      <p className="text-sm text-muted-foreground">Used by the Command Center for branch status and anomaly callouts. Platform defaults: overhead 35% / 45%, revenue 10% / 20% below target.</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {fields.map((f) => (
          <div key={f.k} className="space-y-1">
            <Label htmlFor={f.k}>{f.label}</Label>
            <Input id={f.k} type="number" step="0.5" min={0} value={v[f.k]} disabled={!isOrgAdmin} onChange={(e) => setV({ ...v, [f.k]: e.target.value })} />
          </div>
        ))}
      </div>
      {error && <p className="mt-3 text-sm text-critical-foreground">{error}</p>}
      {isOrgAdmin ? (
        <div className="mt-4 flex gap-2">
          <Button onClick={() => save(v)} disabled={busy || !!error}>Save thresholds</Button>
          <Button variant="outline" onClick={reset} disabled={busy}>Reset to platform defaults</Button>
        </div>
      ) : <p className="mt-3 text-xs text-muted-foreground">Only organization admins can change thresholds.</p>}
    </section>
  );
}
