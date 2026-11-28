import { useState } from "react";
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
  async function go() {
    setBusy(true);
    try {
      const id = await pushScenarioToReport({ orgId: org!.id, userId, reportId: target, currency: props.block.currency, ...props });
      toast.success("Added to report");
      navigate({ to: "/reports/$reportId", params: { reportId: id } });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not add to report");
    } finally { setBusy(false); }
  }
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-card p-3">
      <Select value={target} onValueChange={setTarget}>
        <SelectTrigger className="w-56" aria-label="Target report"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="new">New report</SelectItem>
          {reports.data?.map((r) => <SelectItem key={r.id} value={r.id}>{r.title}</SelectItem>)}
        </SelectContent>
      </Select>
      <Button onClick={go} disabled={busy}><FileUp className="mr-2 h-4 w-4" />Push to Branded Report</Button>
    </div>
  );
}
