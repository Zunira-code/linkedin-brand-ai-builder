import { useEffect } from "react";
import { Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  BarChart3, Calculator, ChevronDown, FileSpreadsheet, FileText, LayoutDashboard, LogOut, Palette,
  ShieldCheck, Sparkles, Users, Building2, CalendarRange, MapPin,
} from "lucide-react";
import { BrandMark } from "@/components/brand-mark";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader,
  SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarProvider, SidebarTrigger, useSidebar,
} from "@/components/ui/sidebar";
import { supabase } from "@/integrations/supabase/client";
import { useOrg } from "@/lib/org-context";
import { useBranches } from "@/lib/org-data";

type Item = { to: string; label: string; icon: typeof BarChart3 };
const sections: { title: string; items: Item[]; adminOnly?: boolean }[] = [
  { title: "Executive Command Center", items: [{ to: "/dashboard", label: "Overview & KPIs", icon: LayoutDashboard }] },
  { title: "Interactive Simulators", items: [{ to: "/simulator", label: "ROI, margin & compliance", icon: Calculator }] },
  { title: "Data Hub", items: [{ to: "/import", label: "CSV / JSON import", icon: FileSpreadsheet }] },
  { title: "Brand & Report Studio", items: [
    { to: "/brand", label: "Brand profile", icon: Palette },
    { to: "/reports", label: "Reports", icon: FileText },
  ] },
  { title: "Organization & Team", items: [{ to: "/team", label: "Team & branches", icon: Users }] },
];

const signOut = () => supabase.auth.signOut().then(() => window.location.replace("/auth"));

function NavSidebar() {
  const o = useOrg();
  const { state } = useSidebar();
  const collapsed = state === "collapsed";
  const path = useRouterState({ select: (s) => s.location.pathname });
  const all = o.isSuperAdmin
    ? [...sections, { title: "Platform", items: [{ to: "/platform", label: "Platform admin", icon: ShieldCheck }] }]
    : sections;
  return (
    <Sidebar collapsible="icon" className="no-print">
      <SidebarHeader className="px-3 py-4">
        {collapsed ? <BrandMark className="text-sidebar-primary [&>span:last-child]:hidden" /> : <BrandMark className="text-sidebar-primary" />}
      </SidebarHeader>
      <SidebarContent>
        {all.map((sec) => {
          const open = sec.items.some((i) => path.startsWith(i.to));
          return (
            <Collapsible key={sec.title} defaultOpen className="group/collapsible">
              <SidebarGroup>
                {!collapsed && (
                  <SidebarGroupLabel asChild>
                    <CollapsibleTrigger className={`flex w-full items-center justify-between text-[11px] uppercase tracking-wider ${open ? "text-sidebar-primary" : ""}`}>
                      {sec.title}
                      <ChevronDown className="h-3.5 w-3.5 transition-transform group-data-[state=closed]/collapsible:-rotate-90" />
                    </CollapsibleTrigger>
                  </SidebarGroupLabel>
                )}
                <CollapsibleContent>
                  <SidebarGroupContent>
                    <SidebarMenu>
                      {sec.items.map((i) => (
                        <SidebarMenuItem key={i.to}>
                          <SidebarMenuButton asChild isActive={path.startsWith(i.to)} tooltip={i.label}>
                            <Link to={i.to}><i.icon className="h-4 w-4" /><span>{i.label}</span></Link>
                          </SidebarMenuButton>
                        </SidebarMenuItem>
                      ))}
                    </SidebarMenu>
                  </SidebarGroupContent>
                </CollapsibleContent>
              </SidebarGroup>
            </Collapsible>
          );
        })}
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton onClick={signOut} tooltip="Sign out"><LogOut className="h-4 w-4" /><span>Sign out</span></SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}

function TopBar() {
  const o = useOrg();
  const navigate = useNavigate();
  const search = useRouterState({ select: (s) => s.location.search as Record<string, unknown> });
  const branches = useBranches(o.org?.id ?? "");
  const branch = typeof search["branch"] === "string" ? (search["branch"] as string) : "all";
  const months = typeof search["months"] === "number" ? String(search["months"]) : "12";
  const setFilter = (next: { branch?: string; months?: number }) =>
    navigate({ to: "/dashboard", search: { branch: branch === "all" ? undefined : branch, months: Number(months), ...next } });
  const initials = (o.email || "?").slice(0, 2).toUpperCase();

  return (
    <header className="no-print sticky top-0 z-20 border-b bg-surface/95 backdrop-blur">
      <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 sm:gap-3">
        <SidebarTrigger aria-label="Toggle navigation" />
        <div className="flex min-w-0 items-center gap-2">
          <Building2 className="h-4 w-4 shrink-0 text-text-subtle" />
          {o.demoMode ? (
            <span className="truncate text-sm font-medium">{o.org?.name}</span>
          ) : o.orgs.length > 0 ? (
            <Select value={o.org?.id ?? ""} onValueChange={o.setOrgId}>
              <SelectTrigger className="h-9 w-48" aria-label="Client organization"><SelectValue placeholder="Choose organization" /></SelectTrigger>
              <SelectContent>{o.orgs.map((x) => <SelectItem key={x.id} value={x.id}>{x.name}</SelectItem>)}</SelectContent>
            </Select>
          ) : <span className="text-sm text-muted-foreground">No organization</span>}
        </div>
        <div className="hidden items-center gap-2 lg:flex">
          <MapPin className="h-4 w-4 text-text-subtle" />
          <Select value={branch} onValueChange={(v) => setFilter({ branch: v === "all" ? undefined : v })}>
            <SelectTrigger className="h-9 w-44" aria-label="Branch filter"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All branches</SelectItem>
              {(branches.data ?? []).map((b) => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <CalendarRange className="h-4 w-4 text-text-subtle" />
          <Select value={months} onValueChange={(v) => setFilter({ months: Number(v) })}>
            <SelectTrigger className="h-9 w-36" aria-label="Date range"><SelectValue /></SelectTrigger>
            <SelectContent>
              {[3, 6, 12, 18].map((m) => <SelectItem key={m} value={String(m)}>Last {m} months</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="ml-auto flex items-center gap-2 sm:gap-3">
          <label className={`flex items-center gap-2 rounded-full border px-2.5 py-1 text-xs font-medium ${o.demoMode ? "status-warning border-caution" : "text-muted-foreground"}`}>
            <Switch checked={o.demoMode} onCheckedChange={o.setDemoMode} aria-label="Demo sample data" />
            <span className="hidden sm:inline">Demo Sample Data</span><span className="sm:hidden">Demo</span>
          </label>
          <Button asChild size="sm" className="hidden md:inline-flex">
            <Link to="/reports"><Sparkles className="h-4 w-4" />Generate Branded Report</Link>
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger className="flex h-9 w-9 items-center justify-center rounded-full bg-secondary text-xs font-semibold" aria-label="Profile menu">{initials}</DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuLabel className="font-normal">
                <p className="truncate text-sm font-medium">{o.email}</p>
                <p className="text-xs capitalize text-muted-foreground">{o.demoMode ? "Demo viewer" : (o.role ?? "member").replace("_", " ")}</p>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild><Link to="/reports">Generate Branded Report</Link></DropdownMenuItem>
              <DropdownMenuItem asChild><Link to="/team">Organization & team</Link></DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={signOut}><LogOut className="h-4 w-4" />Sign out</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  );
}

export function AppShell() {
  const o = useOrg();
  // Show complete sample data on first load when the user has no live organization yet.
  useEffect(() => { if (!o.org && o.orgs.length === 0 && !o.demoMode) o.setDemoMode(true); }, [o]);
  return (
    <SidebarProvider>
      <div className="flex min-h-screen w-full bg-background">
        <NavSidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <TopBar />
          {o.demoMode && (
            <div className="no-print status-warning border-b border-caution/40 px-4 py-1.5 text-center text-xs font-medium">
              Viewing demo sample data — no live client data is shown or changed.
            </div>
          )}
          <main className="mx-auto w-full min-w-0 max-w-[1440px] flex-1 p-4 sm:p-6 lg:p-8">
            {o.org ? <Outlet /> : (
              <div className="card-surface mx-auto max-w-lg p-8 text-center">
                <h1 className="text-2xl font-semibold">You're not in an organization yet</h1>
                <p className="mt-2 text-muted-foreground">Ask your administrator to invite you, or switch on demo sample data to explore.</p>
                <Button className="mt-4" onClick={() => o.setDemoMode(true)}>Open demo</Button>
              </div>
            )}
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
}
