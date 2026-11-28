import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";

export type ReportBlock =
  | { id: string; type: "text"; heading: string; body: string }
  | { id: string; type: "kpis" }
  | { id: string; type: "revenue_chart" }
  | { id: string; type: "callouts" }
  | { id: string; type: "scenario"; kind: string; name: string; currency: string; rows: { label: string; value: string }[]; chart?: { label: string; a: number; b: number }[]; chartLabels?: [string, string]; inputs?: Record<string, unknown>; createdAt?: string };

export function newId() { return Math.random().toString(36).slice(2, 10); }

/** Saves the scenario and appends it as a block to a report (new one if reportId is "new"). Returns the report id. */
export async function pushScenarioToReport(opts: {
  orgId: string; userId: string; reportId: string; kind: string; name: string; currency: string;
  inputs: Record<string, unknown>; block: Omit<Extract<ReportBlock, { type: "scenario" }>, "id" | "type">;
}) {
  const sc = await supabase.from("scenarios").insert({
    organization_id: opts.orgId, created_by: opts.userId, kind: opts.kind, name: opts.name, currency: opts.currency,
    inputs: opts.inputs as Json, outputs: opts.block.rows as unknown as Json,
  });
  if (sc.error) throw sc.error;
  const block: ReportBlock = { id: newId(), type: "scenario", ...opts.block, inputs: opts.inputs, createdAt: new Date().toISOString() };
  if (opts.reportId === "new") {
    const { data, error } = await supabase.from("reports").insert({
      organization_id: opts.orgId, created_by: opts.userId, title: `${opts.name} draft`,
      blocks: [{ id: newId(), type: "kpis" }, block] as unknown as Json,
    }).select("id").single();
    if (error) throw error;
    return data.id;
  }
  const { data: r, error } = await supabase.from("reports").select("blocks").eq("id", opts.reportId).single();
  if (error) throw error;
  const blocks = [...((r.blocks as unknown as ReportBlock[]) ?? []), block];
  const up = await supabase.from("reports").update({ blocks: blocks as unknown as Json, updated_at: new Date().toISOString() }).eq("id", opts.reportId);
  if (up.error) throw up.error;
  return opts.reportId;
}
