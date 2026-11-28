import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { FileUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useOrg } from "@/lib/org-context";
import { pushScenarioToReport, type ReportBlock } from "@/lib/report-blocks";

export function PushToReport(props: { kind: string; name: string; inputs: Record<string, unknown>; block: Omit<Extract<ReportBlock, { type: "scenario" }>, "id" | "type"> }) {
  const { org, userId } = useOrg();
  const navigate = useNavigate();
  const [target, setTarget] = useState("new");
  const [busy, setBusy] = useState(false);
  const reports = useQuery({
    queryKey: ["reports", org!.id],
    queryFn: async () => (await supabase.from("reports").select("id, title, updated_at").eq("organization_id", org!.id).order("updated_at", { ascending: false })).data ?? [],
  });
  // Default to the report draft edited most recently (the current report builder state).
  useEffect(() => { if (target === "new" && reports.data?.[0]) setTarget(reports.data[0].id); }, [reports.data]); // eslint-disable-line react-hooks/exhaustive-deps
  async function go() {
    setBusy(true);
    try {
      const id = await pushScenarioToReport({ orgId: org!.id, userId, reportId: target, currency: props.block.currency, ...props });
      const title = target === "new" ? "a new report draft" : `“${reports.data?.find((r) => r.id === target)?.title ?? "report draft"}”`;
      toast.success(`${props.name} sent to ${title}`, {
        description: "Inputs and results were saved to the draft.",
        action: { label: "View draft", onClick: () => navigate({ to: "/reports/$reportId", params: { reportId: id } }) },
        duration: 8000,
      });
      setTarget(id);
      await reports.refetch();
    } catch (e) {
      toast.error("Could not send to report draft", { description: e instanceof Error ? e.message : undefined });
    } finally { setBusy(false); }
  }
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-card p-3">
      <Select value={target} onValueChange={setTarget}>
        <SelectTrigger className="w-56" aria-label="Report draft"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="new">New report draft</SelectItem>
          {reports.data?.map((r) => <SelectItem key={r.id} value={r.id}>{r.title}</SelectItem>)}
        </SelectContent>
      </Select>
      <Button onClick={go} disabled={busy}><FileUp className="mr-2 h-4 w-4" />Send Simulation to Report Draft</Button>
    </div>
  );
}
