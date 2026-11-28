import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useOrg } from "@/lib/org-context";
import { createOrganization } from "@/lib/team.functions";
import { CURRENCIES, type Currency } from "@/lib/calculators";

export const Route = createFileRoute("/_authenticated/platform")({
  head: () => ({ meta: [{ title: "Platform admin — Meridian" }, { name: "description", content: "Create client organizations." }] }),
  component: Platform,
});

function Platform() {
  const o = useOrg();
  const qc = useQueryClient();
  const create = useServerFn(createOrganization);
  const [name, setName] = useState(""); const [email, setEmail] = useState(""); const [currency, setCurrency] = useState<Currency>("KES");
  const [issued, setIssued] = useState<string | null>(null);
  const m = useMutation({
    mutationFn: () => create({ data: { name, adminEmail: email, currency } }),
    onSuccess: async (r) => {
      toast.success("Organization created");
      setIssued(r.tempPassword ? `${email} · temporary password: ${r.tempPassword}` : `${email} already had an account and is now the admin.`);
      setName(""); setEmail("");
      await qc.invalidateQueries({ queryKey: ["org-context"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not create organization"),
  });
  if (!o.isSuperAdmin) return <p>Platform admins only.</p>;
  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-semibold">Platform admin</h1>
      <section className="rounded-lg border bg-card p-5">
        <h2 className="text-lg font-semibold">New client organization</h2>
        <form className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr_120px_auto]" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
          <div><Label htmlFor="on">Organization name</Label><Input id="on" required value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div><Label htmlFor="ae">First admin's email</Label><Input id="ae" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
          <div><Label>Currency</Label><Select value={currency} onValueChange={(v) => setCurrency(v as Currency)}><SelectTrigger aria-label="Currency"><SelectValue /></SelectTrigger><SelectContent>{CURRENCIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent></Select></div>
          <Button type="submit" className="self-end" disabled={m.isPending}>Create</Button>
        </form>
        {issued && <p className="mt-3 rounded-md border border-warning bg-warning/10 p-3 text-sm">{issued}</p>}
      </section>
      <section className="rounded-lg border bg-card p-5">
        <h2 className="text-lg font-semibold">Organizations</h2>
        <ul className="mt-2 divide-y text-sm">
          {o.orgs.map((x) => <li key={x.id} className="flex items-center justify-between py-2"><span>{x.name} · {x.currency}</span><Button size="sm" variant="ghost" onClick={() => o.setOrgId(x.id)}>Open</Button></li>)}
          {!o.orgs.length && <li className="py-2 text-muted-foreground">No client organizations yet.</li>}
        </ul>
      </section>
    </div>
  );
}
