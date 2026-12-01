<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Architecture rules
- Public leadership profiles live at /our-team; /team remains protected organization management to keep public content separate from member administration.
- Tenancy: every app table carries organization_id; RLS uses security-definer helpers (user_org_ids, admin_org_ids, visible_branch_ids, writable_branch_ids, demo_org_ids, is_super_admin) — keeps isolation in the database, not the UI.
- Platform super admin = user_roles 'admin'; org roles live in org_members.role — never on profiles.
- Member/org creation goes through src/lib/team.functions.ts (service role after server-side role check); org_members has no client write policies.
- Public sign-up is disabled; accounts are created by admins with temporary passwords.
- Demo org (is_demo) is readable by all signed-in users and its data is read-only; scenarios/reports in it are private to their creator.
- Formulas live in src/lib/calculators.ts, KPI rules in src/lib/kpis.ts, import parsing in src/lib/ingest.ts, all covered by src/test — keep them pure.
- Reports store blocks as JSON snapshots; PDF export uses the browser print stylesheet (.no-print / .print-page).
- Old Postpilot tables are deprecated (commented), not dropped.
- Meridian's schema lives in drizzle/migrations (0000→0007, run oldest first); supabase/migrations is retired Nia Studio/Postpilot history and must never be replayed on a new project.
- Design tokens: status (healthy/caution/critical), series-1..6 and surface tokens live in src/styles.css; per-client --brand-* vars are set only via BrandScope (src/components/brand-scope.tsx) — keeps client branding out of the app chrome.
- App shell top-bar branch/date filters write ?branch&months to /dashboard search — single URL source of truth for KPI filters.
- KPI thresholds live as columns on organizations (defaults 35/45/10/20); kpis.ts takes them as a Thresholds param with DEFAULT_THRESHOLDS — keeps rules pure and per-tenant.
- Data Hub: imports upsert in 500-row chunks, in-file duplicates are errors (upsert can't hit a row twice), existing-key matches are flags; flagged rows are user-excludable.
- Reports: section toggles, commentary, prepared-by/date live in reports.settings (readSettings fills defaults); brand theming/contrast/CSV helpers in src/lib/report-export.ts. Print colour uses print-color-adjust only — the build adds the -webkit- prefix.
- Security: privileged profile fields (is_approved, subscription_tier) are trigger-guarded; RLS helpers are not executable by anon; admin_get_user_id_by_email is service-role only — prevents self-escalation and email enumeration.
- .env stays tracked in git (it holds only public keys); ignoring it makes published builds miss the backend URL and every page returns 500.
- Google sign-in: auth.tsx uses Lovable's broker only when VITE_SUPABASE_URL is the Lovable Cloud project; any other Supabase (self-hosted Vercel deploy) uses supabase.auth.signInWithOAuth directly — lets the same code run on both.
- Custom client KPIs: monthly_metrics.custom_metrics is self-describing JSON ({key:{label,unit,value}}, helpers in src/lib/custom-metrics.ts) read via useCustomMetrics, separate from useMetrics — standard KPIs must never depend on it. Saved import mappings live in mapping_templates (one per organization+target), written only by users with writable branches.
