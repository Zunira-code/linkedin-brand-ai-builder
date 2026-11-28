ALTER TABLE public.monthly_metrics ADD COLUMN receivables_balance numeric NOT NULL DEFAULT 0;
ALTER TABLE public.import_jobs ADD COLUMN rows_flagged integer NOT NULL DEFAULT 0;
ALTER TABLE public.import_jobs ADD COLUMN default_branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS import_jobs_org_created_idx ON public.import_jobs (organization_id, created_at DESC);