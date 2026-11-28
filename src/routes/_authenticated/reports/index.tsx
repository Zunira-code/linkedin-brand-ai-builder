import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { useOrg } from "@/lib/org-context";
import { readSettings } from "@/lib/report-export";

export const Route = createFileRoute("/_authenticated/reports/")({
  head: () => ({ meta: [{ title: "Reports — Meridian" }, { name: "description", content: "Branded client reports." }] }),
  component: Reports,
});

function Reports() {
  const { org, userId } = useOrg();
  const navigate = useNavigate();
  const q = useQuery({
    queryKey: ["reports", org!.id],
    queryFn: async () => (await supabase.from("reports").select("id, title, updated_at").eq("organization_id", org!.id).order("updated_at", { ascending: false })).data ?? [],
  });
  async function create() {
    const { data: bp } = await supabase.from("brand_profiles").select("report_title, org_subtitle, prepared_by").eq("organization_id", org!.id).maybeSingle();
    const { data, error } = await supabase.from("reports").insert({
      organization_id: org!.id, created_by: userId, title: bp?.report_title || "Executive performance report", subtitle: bp?.org_subtitle ?? null,
      blocks: [] as unknown as Json, settings: readSettings({}, bp?.prepared_by ?? "") as unknown as Json,
    }).select("id").single();
    if (error) { toast.error(error.message); return; }
    navigate({ to: "/reports/$reportId", params: { reportId: data.id } });
  }
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between"><h1 className="text-3xl font-semibold">Report Studio</h1><Button onClick={create}>New report</Button></div>
      <ul className="divide-y rounded-lg border bg-card">
        {q.data?.map((r) => (
          <li key={r.id}><Link to="/reports/$reportId" params={{ reportId: r.id }} className="flex justify-between p-4 hover:bg-muted">
            <span className="font-medium">{r.title}</span><span className="text-sm text-muted-foreground">{new Date(r.updated_at).toLocaleDateString()}</span></Link></li>
        ))}
        {!q.data?.length && <li className="p-6 text-muted-foreground">No reports yet. Create one, or push a simulator result into a new report.</li>}
      </ul>
    </div>
  );
}
