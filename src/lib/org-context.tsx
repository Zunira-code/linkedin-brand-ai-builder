import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Currency } from "./calculators";

export type OrgRole = "admin" | "executive" | "branch_manager" | "analyst";
export interface OrgSummary { id: string; name: string; currency: Currency; is_demo: boolean; cost_warning_pct: number; cost_critical_pct: number; revenue_watch_pct: number; revenue_critical_pct: number }
interface OrgCtx {
  userId: string;
  email: string;
  isSuperAdmin: boolean;
  orgs: OrgSummary[];
  org: OrgSummary | null;
  role: OrgRole | null; // null in demo mode for non-members
  demoMode: boolean;
  setDemoMode: (v: boolean) => void;
  setOrgId: (id: string) => void;
  canWriteData: boolean;
  isOrgAdmin: boolean;
}
const Ctx = createContext<OrgCtx | null>(null);
export function useOrg() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useOrg outside OrgProvider");
  return c;
}

export function OrgProvider({ userId, email, children }: { userId: string; email: string; children: ReactNode }) {
  const { data, isLoading, error, refetch } = useQuery({
    retry: 1,
    queryKey: ["org-context", userId],
    queryFn: async () => {
      const [mem, orgs, sa] = await Promise.all([
        supabase.from("org_members").select("organization_id, role").eq("user_id", userId),
        supabase.from("organizations").select("id, name, currency, is_demo, cost_warning_pct, cost_critical_pct, revenue_watch_pct, revenue_critical_pct").order("name"),
        supabase.rpc("is_super_admin"),
      ]);
      if (mem.error) throw mem.error;
      if (orgs.error) throw orgs.error;
      return { members: mem.data ?? [], orgs: (orgs.data ?? []) as OrgSummary[], isSuperAdmin: sa.data === true };
    },
  });
  const [orgId, setOrgIdState] = useState<string | null>(null);
  const [demoMode, setDemo] = useState(false);
  useEffect(() => {
    setOrgIdState(localStorage.getItem("cc:org"));
    setDemo(localStorage.getItem("cc:demo") === "1");
  }, []);

  const value = useMemo<OrgCtx | null>(() => {
    if (!data) return null;
    const live = data.orgs.filter((o) => !o.is_demo && (data.isSuperAdmin || data.members.some((m) => m.organization_id === o.id)));
    const demo = data.orgs.find((o) => o.is_demo) ?? null;
    const org = demoMode ? demo : live.find((o) => o.id === orgId) ?? live[0] ?? null;
    const member = org ? data.members.find((m) => m.organization_id === org.id) : undefined;
    const role = (member?.role as OrgRole | undefined) ?? (data.isSuperAdmin && org && !org.is_demo ? "admin" : null);
    return {
      userId, email, isSuperAdmin: data.isSuperAdmin, orgs: live, org, role,
      demoMode: demoMode || !!org?.is_demo,
      setDemoMode: (v) => { localStorage.setItem("cc:demo", v ? "1" : "0"); setDemo(v); },
      setOrgId: (id) => { localStorage.setItem("cc:org", id); localStorage.setItem("cc:demo", "0"); setDemo(false); setOrgIdState(id); },
      canWriteData: !!org && !org.is_demo && (role === "admin" || role === "analyst" || role === "branch_manager"),
      isOrgAdmin: !!org && !org.is_demo && (role === "admin" || data.isSuperAdmin),
    };
  }, [data, demoMode, orgId, userId, email]);

  if (error) return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="max-w-md space-y-3 text-center">
        <h1 className="text-lg font-semibold">Couldn't load your workspace</h1>
        <p className="text-sm text-muted-foreground">The app reached the backend but couldn't read your organizations. This usually means the database setup files haven't all been run.</p>
        <p className="rounded bg-muted p-2 font-mono text-xs break-words">{error instanceof Error ? error.message : String((error as { message?: string })?.message ?? error)}</p>
        <button className="text-sm text-primary underline" onClick={() => refetch()}>Try again</button>
      </div>
    </div>
  );
  if (isLoading || !value) return <div className="flex min-h-screen items-center justify-center text-muted-foreground">Loading workspace…</div>;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
