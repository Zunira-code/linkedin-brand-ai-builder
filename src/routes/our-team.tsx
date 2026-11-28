import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Linkedin, Mail } from "lucide-react";
import { BrandMark } from "@/components/brand-mark";
import { Button } from "@/components/ui/button";
import portrait from "@/assets/zunira-yusuf-white.png.asset.json";

export const Route = createFileRoute("/our-team")({
  head: () => ({
    meta: [
      { title: "Our Team — Zunira Yusuf, Founder & CEO | Meridian" },
      { name: "description", content: "Meet Zunira Yusuf, Founder and CEO of Meridian. Contact Zunira at linkedin@mywork.co.ke." },
      { property: "og:title", content: "Our Team — Meridian" },
      { property: "og:description", content: "Meet Zunira Yusuf, Founder & CEO. Get in touch at linkedin@mywork.co.ke." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: OurTeamPage,
});

function OurTeamPage() {
  return (
    <div className="min-h-screen bg-surface text-foreground">
      <header className="bg-sidebar text-sidebar-foreground">
        <nav aria-label="Main navigation" className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-5 sm:px-6">
          <Link to="/" aria-label="Meridian home"><BrandMark /></Link>
          <div className="flex items-center gap-2 sm:gap-4">
            <Button asChild variant="ghost" size="sm"><Link to="/">Home</Link></Button>
            <Button asChild variant="secondary" size="sm"><Link to="/auth">Sign in</Link></Button>
          </div>
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-6 py-10 sm:py-14">
        <div className="mb-8 border-b pb-6 sm:mb-10">
          <p className="font-mono text-xs uppercase tracking-[0.15em] text-primary">Meridian · Leadership</p>
          <h1 className="mt-3 text-4xl font-semibold sm:text-5xl">Our team</h1>
        </div>
        <article className="mx-auto max-w-sm">
          <img src={portrait.url} alt="Zunira Yusuf, Founder and CEO, against a plain white background" width={1212} height={1298} className="aspect-[1212/1298] w-full object-contain" />
          <div className="border-t pt-6">
            <h2 className="font-display text-3xl font-semibold">Zunira Yusuf</h2>
            <p className="mt-2 text-base font-medium text-primary">Founder &amp; CEO</p>
            <Button asChild size="lg" className="mt-5 w-full text-base">
              <a href="https://www.linkedin.com/in/zunira-yusuf-b802713a4" target="_blank" rel="noopener noreferrer" aria-label="Connect with Zunira Yusuf on LinkedIn (opens in a new tab)">
                <Linkedin aria-hidden="true" />Connect on LinkedIn
              </a>
            </Button>
            <Button asChild variant="link" className="mt-4 h-auto max-w-full justify-start whitespace-normal p-0 text-base">
              <a href="mailto:linkedin@mywork.co.ke"><Mail aria-hidden="true" /><span className="break-all">linkedin@mywork.co.ke</span></a>
            </Button>
          </div>
        </article>
        <div className="mt-12 border-t pt-6">
          <Button asChild variant="ghost" className="-ml-3"><Link to="/"><ArrowLeft aria-hidden="true" />Back to Meridian</Link></Button>
        </div>
      </main>
      <footer className="border-t px-6 py-8 text-center text-sm text-muted-foreground">© Meridian · Nairobi</footer>
    </div>
  );
}