import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { BrandMark } from "@/components/brand-mark";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";

export const Route = createFileRoute("/auth")({
  ssr: false,
  validateSearch: (s: Record<string, unknown>): { next?: string } =>
    typeof s["next"] === "string" && s["next"].startsWith("/") && !s["next"].startsWith("//") ? { next: s["next"] } : {},
  head: () => ({
    meta: [
      { title: "Sign in — Meridian" },
      { name: "description", content: "Sign in to your organisation's Meridian command center." },
      { property: "og:title", content: "Sign in — Meridian" },
      { property: "og:description", content: "Sign in to your organisation's Meridian command center." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const { next } = Route.useSearch();
  const returnTo = next ?? "/dashboard";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { if (data.session) window.location.replace(returnTo); });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => { if (session) window.location.replace(returnTo); });
    return () => sub.subscription.unsubscribe();
  }, [returnTo]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) toast.error(error.message);
  }

  async function onForgot() {
    if (!email) { toast.error("Enter your email first."); return; }
    setBusy(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password` });
    setBusy(false);
    if (error) toast.error(error.message); else toast.success("If that account exists, a reset link is on its way to your inbox.");
  }

  async function onGoogle() {
    setBusy(true);
    // On the user's own Supabase (e.g. Vercel), Google goes straight through Supabase Auth.
    if (!String(import.meta.env.VITE_SUPABASE_URL ?? "").includes("qlesxvhajltpulixjwsw")) {
      const { error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: window.location.origin + "/auth" } });
      if (error) { setBusy(false); toast.error(error.message); }
      return;
    }
    const result = await lovable.auth.signInWithOAuth("google", { redirect_uri: window.location.origin + "/auth" });
    setBusy(false);
    if (result.error) toast.error(result.error.message ?? "Google sign-in failed.");
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-sidebar px-4">
      <div className="w-full max-w-sm rounded-xl bg-card p-8 shadow-xl">
        <BrandMark className="text-primary" />
        <h1 className="mt-6 text-2xl font-semibold">Sign in</h1>
        <p className="mt-1 text-sm text-muted-foreground">Accounts are created by your organisation administrator.</p>
        <form className="mt-6 space-y-4" onSubmit={onSubmit}>
          <div><Label htmlFor="email">Email</Label><Input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
          <div><Label htmlFor="password">Password</Label><Input id="password" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} /></div>
          <Button type="submit" disabled={busy} className="w-full">{busy ? "Signing in…" : "Sign in"}</Button>
          <button type="button" onClick={onForgot} disabled={busy} className="text-sm text-primary underline-offset-4 hover:underline">Forgot password?</button>
        </form>
        <Button variant="outline" className="mt-3 w-full" onClick={onGoogle} disabled={busy} type="button">Continue with Google</Button>
      </div>
    </main>
  );
}
