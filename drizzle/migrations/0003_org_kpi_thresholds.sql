ALTER TABLE public.organizations
  ADD COLUMN cost_warning_pct numeric NOT NULL DEFAULT 35,
  ADD COLUMN cost_critical_pct numeric NOT NULL DEFAULT 45,
  ADD COLUMN revenue_watch_pct numeric NOT NULL DEFAULT 10,
  ADD COLUMN revenue_critical_pct numeric NOT NULL DEFAULT 20;
ALTER TABLE public.organizations
  ADD CONSTRAINT org_thresholds_valid CHECK (
    cost_warning_pct > 0 AND cost_warning_pct < cost_critical_pct AND cost_critical_pct <= 200
    AND revenue_watch_pct > 0 AND revenue_watch_pct < revenue_critical_pct AND revenue_critical_pct <= 100);