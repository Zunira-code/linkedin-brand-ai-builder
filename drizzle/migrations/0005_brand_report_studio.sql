ALTER TABLE public.brand_profiles
  ADD COLUMN report_title text,
  ADD COLUMN org_subtitle text,
  ADD COLUMN prepared_by text;
ALTER TABLE public.reports
  ADD COLUMN settings jsonb NOT NULL DEFAULT '{}'::jsonb;