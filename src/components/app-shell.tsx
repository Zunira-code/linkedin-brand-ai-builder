import { Link, Outlet, useRouterState } from "@tanstack/react-router";
import { BarChart3, Calculator, FileSpreadsheet, FileText, Palette, Users, ShieldCheck, LogOut } from "lucide-react";
import { BrandMark } from "@/components/brand-mark";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useOrg } from "@/lib/org-context";

const nav = [
  { to: "/dashboard", label: "Command Center", icon: BarChart3 },
  { to: "/simulator", label: "Simulator", icon: Calculator },
  { to: "/import", label: "Data import", icon: FileSpreadsheet },
  { to: "/reports", label: "Reports", icon: FileText },
  { to: "/brand", label: "Brand profile", icon: Palette },
  { to: "/team", label: "Team & branches", icon: Users },
] as const;

export function AppShell() {
  const o = useOrg();
  const path = useRouterState({ select: (s) => s.location.pathname });
  return (
    <div className="flex min-h-screen">
      <aside className="no-print hidden w-60 shrink-0 flex-col bg-sidebar p-4 text-sidebar-foreground md:flex">
        <BrandMark className="px-2 text-sidebar-primary" />
        <nav className="mt-8 space-y-1">
          {nav.map((n) => (
            <Link key={n.to} to={n.to}
              className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm ${path.startsWith(n.to) ? "bg-sidebar-accent text-white" : "hover:bg-sidebar-accent/60"}`}>
              <n.icon className="h-4 w-4" />{n.label}
            </Link>
          ))}
          {o.isSuperAdmin && (
            <Link to="/platform" className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm ${path.startsWith("/platform") ? "bg-sidebar-accent text-white" : "hover:bg-sidebar-accent/60"}`}>
              <ShieldCheck className="h-4 w-4" />Platform admin
            </Link>
          )}
        </nav>
        <div className="mt-auto space-y-2 px-2 text-xs">
          <p className="truncate">{o.email}</p>
          <button className="flex items-center gap-2 hover:text-white" onClick={() => supabase.auth.signOut().then(() => window.location.replace("/auth"))}>
            <LogOut className="h-3 w-3" /> Sign out
          </button>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print flex flex-wrap items-center gap-4 border-b bg-card px-6 py-3">
          {o.demoMode ? (
            <span className="rounded bg-warning px-2 py-1 text-xs font-semibold text-warning-foreground">DEMO · {o.org?.name}</span>
          ) : o.orgs.length > 0 ? (
            <Select value={o.org?.id ?? ""} onValueChange={o.setOrgId}>
              <SelectTrigger className="w-64" aria-label="Organization"><SelectValue placeholder="Choose organization" /></SelectTrigger>
              <SelectContent>{o.orgs.map((x) => <SelectItem key={x.id} value={x.id}>{x.name}</SelectItem>)}</SelectContent>
            </Select>
          ) : <span className="text-sm text-muted-foreground">No organization yet</span>}
          {o.role && !o.demoMode && <span className="text-xs uppercase tracking-wide text-muted-foreground">{o.role.replace("_", " ")}</span>}
          <label className="ml-auto flex items-center gap-2 text-sm">
            <Switch checked={o.demoMode} onCheckedChange={o.setDemoMode} aria-label="Demo mode" /> Demo mode
          </label>
          <Button variant="ghost" size="sm" className="md:hidden" onClick={() => supabase.auth.signOut().then(() => window.location.replace("/auth"))}>Sign out</Button>
        </header>
        <nav className="no-print flex gap-2 overflow-x-auto border-b bg-card px-4 py-2 md:hidden">
          {nav.map((n) => <Link key={n.to} to={n.to} className="whitespace-nowrap rounded px-2 py-1 text-sm">{n.label}</Link>)}
        </nav>
        <main className="min-w-0 flex-1 p-6">
          {o.org ? <Outlet /> : (
            <div className="mx-auto max-w-lg rounded-lg border bg-card p-8 text-center">
              <h1 className="text-2xl font-semibold">You're not in an organization yet</h1>
              <p className="mt-2 text-muted-foreground">Ask your administrator to invite you, or switch on Demo mode to explore with sample data.</p>
              <Button className="mt-4" onClick={() => o.setDemoMode(true)}>Open demo</Button>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
