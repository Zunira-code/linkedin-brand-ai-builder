import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useOrg, type OrgRole } from "@/lib/org-context";
import { useBranches } from "@/lib/org-data";
import { ThresholdSettings } from "@/components/threshold-settings";
import { inviteMember, removeMember, updateMember } from "@/lib/team.functions";

export const Route = createFileRoute("/_authenticated/team")({
  head: () => ({ meta: [{ title: "Team & branches — Meridian" }, { name: "description", content: "Manage members and branches." }] }),
  component: TeamPage,
});

const ROLES: { v: OrgRole; l: string }[] = [
  { v: "admin", l: "Admin" }, { v: "executive", l: "Executive" }, { v: "branch_manager", l: "Branch Manager" }, { v: "analyst", l: "Analyst" },
];

function BranchPicker({ all, value, onChange }: { all: { id: string; name: string }[]; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div className="flex flex-wrap gap-1">
      {all.map((b) => (
        <button key={b.id} type="button" onClick={() => onChange(value.includes(b.id) ? value.filter((x) => x !== b.id) : [...value, b.id])}
          className={`rounded border px-2 py-0.5 text-xs ${value.includes(b.id) ? "bg-primary text-primary-foreground" : ""}`} aria-pressed={value.includes(b.id)}>{b.name}</button>
      ))}
    </div>
  );
}

function TeamPage() {
  const { org, isOrgAdmin } = useOrg();
  const orgId = org!.id;
  const qc = useQueryClient();
  const branches = useBranches(orgId);
  const members = useQuery({
    queryKey: ["members", orgId],
    enabled: isOrgAdmin,
    queryFn: async () => (await supabase.from("org_members").select("id, email, role, branch_ids, user_id").eq("organization_id", orgId).order("email")).data ?? [],
  });
  const invite = useServerFn(inviteMember);
  const update = useServerFn(updateMember);
  const remove = useServerFn(removeMember);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<OrgRole>("analyst");
  const [scope, setScope] = useState<string[]>([]);
  const [issued, setIssued] = useState<{ email: string; pw: string } | null>(null);
  const [bName, setBName] = useState(""); const [bRegion, setBRegion] = useState(""); const [bCode, setBCode] = useState("");

  const inviteM = useMutation({
    mutationFn: () => invite({ data: { orgId, email, role, branchIds: scope } }),
    onSuccess: (r) => { toast.success("Member added"); if (r.tempPassword) setIssued({ email, pw: r.tempPassword }); setEmail(""); setScope([]); qc.invalidateQueries({ queryKey: ["members", orgId] }); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not add member"),
  });
  const updM = useMutation({
    mutationFn: (v: { memberId: string; role: OrgRole; branchIds: string[] }) => update({ data: { orgId, ...v } }),
    onSuccess: () => { toast.success("Updated"); qc.invalidateQueries({ queryKey: ["members", orgId] }); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Update failed"),
  });
  const remM = useMutation({
    mutationFn: (memberId: string) => remove({ data: { orgId, memberId } }),
    onSuccess: () => { toast.success("Removed"); qc.invalidateQueries({ queryKey: ["members", orgId] }); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Remove failed"),
  });

  async function addBranch(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await supabase.from("branches").insert({ organization_id: orgId, name: bName.trim(), region: bRegion.trim() || null, code: bCode.trim() || null });
    if (error) toast.error(error.message); else { setBName(""); setBRegion(""); setBCode(""); qc.invalidateQueries({ queryKey: ["branches", orgId] }); }
  }
  async function delBranch(id: string) {
    if (!confirm("Delete this branch and all of its data?")) return;
    const { error } = await supabase.from("branches").delete().eq("id", id);
    if (error) toast.error(error.message); else qc.invalidateQueries({ queryKey: ["branches", orgId] });
  }

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-semibold">Team & branches</h1>
      {!isOrgAdmin && <p className="rounded-md bg-muted p-3 text-sm">{org!.is_demo ? "The demo organization is read-only." : "Only organization admins can manage the team and branches."}</p>}

      <ThresholdSettings key={org!.id} />

      <section className="rounded-lg border bg-card p-5">
        <h2 className="text-lg font-semibold">Branches</h2>
        <ul className="mt-2 divide-y text-sm">
          {branches.data?.map((b) => (
            <li key={b.id} className="flex items-center justify-between py-2"><span>{b.name} <span className="text-muted-foreground">{[b.region, b.code].filter(Boolean).join(" · ")}</span></span>
              {isOrgAdmin && <Button size="sm" variant="ghost" onClick={() => delBranch(b.id)}>Delete</Button>}</li>
          ))}
        </ul>
        {isOrgAdmin && (
          <form onSubmit={addBranch} className="mt-3 grid gap-2 sm:grid-cols-4">
            <Input required placeholder="Branch name" value={bName} onChange={(e) => setBName(e.target.value)} aria-label="Branch name" />
            <Input placeholder="Region" value={bRegion} onChange={(e) => setBRegion(e.target.value)} aria-label="Region" />
            <Input placeholder="Code (e.g. NBO)" value={bCode} onChange={(e) => setBCode(e.target.value)} aria-label="Code" />
            <Button type="submit">Add branch</Button>
          </form>
        )}
      </section>

      {isOrgAdmin && (
        <section className="rounded-lg border bg-card p-5">
          <h2 className="text-lg font-semibold">Members</h2>
          <form className="mt-3 space-y-3" onSubmit={(e) => { e.preventDefault(); inviteM.mutate(); }}>
            <div className="grid gap-2 sm:grid-cols-[1fr_200px_auto]">
              <div><Label htmlFor="em">Email</Label><Input id="em" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
              <div><Label>Role</Label>
                <Select value={role} onValueChange={(v) => setRole(v as OrgRole)}><SelectTrigger aria-label="Role"><SelectValue /></SelectTrigger>
                  <SelectContent>{ROLES.map((r) => <SelectItem key={r.v} value={r.v}>{r.l}</SelectItem>)}</SelectContent></Select></div>
              <Button type="submit" className="self-end" disabled={inviteM.isPending}>Add member</Button>
            </div>
            {(role === "branch_manager" || role === "analyst") && (
              <div><Label>Branch access {role === "analyst" && "(none selected = all branches)"}</Label><BranchPicker all={branches.data ?? []} value={scope} onChange={setScope} /></div>
            )}
          </form>
          {issued && (
            <div className="mt-3 rounded-md border border-warning bg-warning/10 p-3 text-sm">
              Account created for <b>{issued.email}</b>. Share this temporary password securely: <code className="font-mono">{issued.pw}</code>
              <Button size="sm" variant="ghost" onClick={() => setIssued(null)}>Dismiss</Button>
            </div>
          )}
          <ul className="mt-4 divide-y text-sm">
            {members.data?.map((m) => (
              <li key={m.id} className="grid gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_180px_auto] sm:items-center">
                <div className="min-w-0"><p className="truncate">{m.email}</p>
                  {(m.role === "branch_manager" || m.role === "analyst") && <BranchPicker all={branches.data ?? []} value={m.branch_ids} onChange={(v) => updM.mutate({ memberId: m.id, role: m.role, branchIds: v })} />}</div>
                <Select value={m.role} onValueChange={(v) => updM.mutate({ memberId: m.id, role: v as OrgRole, branchIds: m.branch_ids })}>
                  <SelectTrigger aria-label={`Role for ${m.email}`}><SelectValue /></SelectTrigger>
                  <SelectContent>{ROLES.map((r) => <SelectItem key={r.v} value={r.v}>{r.l}</SelectItem>)}</SelectContent>
                </Select>
                <Button size="sm" variant="ghost" onClick={() => remM.mutate(m.id)}>Remove</Button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
