import { createFileRoute, Link } from "@tanstack/react-router";
import { BarChart3, Calculator, FileSpreadsheet, Palette, ShieldCheck, Building2 } from "lucide-react";
import { BrandMark } from "@/components/brand-mark";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Meridian — Corporate Command Center for multi-branch businesses" },
      { name: "description", content: "Executive KPIs across every branch, ROI and compliance simulators, clean data imports and white-labelled board reports." },
      { property: "og:title", content: "Meridian — Corporate Command Center" },
      { property: "og:description", content: "Executive KPIs, simulators and branded reports for multi-branch organisations." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Landing,
});

const features = [
  { icon: BarChart3, t: "Executive Command Center", d: "Revenue vs target, receivables aging, cash runway and workforce metrics across every branch, with automatic variance callouts." },
  { icon: Calculator, t: "Interactive simulators", d: "Reporting-cost ROI, margin & runway scenarios and a compliance readiness score — pushed straight into a report." },
  { icon: FileSpreadsheet, t: "Data ingestion", d: "CSV and JSON uploads with column mapping, validation and duplicate flagging before anything is committed." },
  { icon: Palette, t: "Branded Report Studio", d: "Each client's logo, colours and disclaimers, checked for contrast and printed pixel-accurate." },
  { icon: ShieldCheck, t: "Strict tenant isolation", d: "Every row is locked to its organisation and branch, enforced in the database itself." },
  { icon: Building2, t: "Demo mode", d: "A realistic five-branch sample company for pitches, fully separate from live client data." },
];

function Landing() {
  return (
    <div className="min-h-screen">
      <header className="bg-sidebar text-sidebar-foreground">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
          <BrandMark className="text-sidebar-primary" />
          <nav aria-label="Main navigation" className="flex items-center gap-3">
            <Button asChild variant="ghost" size="sm"><Link to="/our-team">Team</Link></Button>
            <Button asChild variant="secondary" size="sm"><Link to="/auth">Sign in</Link></Button>
          </nav>
        </div>
        <div className="mx-auto max-w-6xl px-6 pb-24 pt-16">
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-sidebar-primary">Corporate Command Center</p>
          <h1 className="mt-4 max-w-3xl text-5xl font-semibold leading-tight text-white md:text-6xl">
            Every branch, every number, one board-ready view.
          </h1>
          <p className="mt-6 max-w-2xl text-lg text-sidebar-foreground">
            Meridian consolidates multi-branch performance, models financial and compliance decisions before you make them, and turns live data into executive reports carrying your organization's brand.
          </p>
          <div className="mt-8 flex gap-3">
            <Button asChild size="lg"><Link to="/auth">Sign in to your workspace</Link></Button>
          </div>
          <p className="mt-4 text-sm text-sidebar-foreground/70">Access is by invitation from your organisation administrator.</p>
        </div>
      </header>
      <main className="mx-auto grid max-w-6xl gap-6 px-6 py-20 md:grid-cols-3">
        {features.map((f) => (
          <div key={f.t} className="rounded-lg border bg-card p-6">
            <f.icon className="h-6 w-6 text-primary" />
            <h2 className="mt-4 text-xl font-semibold">{f.t}</h2>
            <p className="mt-2 text-sm text-muted-foreground">{f.d}</p>
          </div>
        ))}
      </main>
      <footer className="border-t py-8 text-center text-sm text-muted-foreground">© Meridian · Nairobi</footer>
    </div>
  );
}
