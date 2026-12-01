ALTER TABLE public.monthly_metrics ADD COLUMN IF NOT EXISTS custom_metrics jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE public.mapping_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  target text NOT NULL CHECK (target IN ('monthly_metrics', 'receivables')),
  column_map jsonb NOT NULL DEFAULT '{}'::jsonb,
  custom_fields jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, target)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.mapping_templates TO authenticated;
GRANT ALL ON public.mapping_templates TO service_role;

ALTER TABLE public.mapping_templates ENABLE ROW LEVEL SECURITY;

CREATE POLICY mt_select ON public.mapping_templates FOR SELECT TO authenticated
USING (organization_id IN (SELECT public.user_org_ids()) OR (SELECT public.is_super_admin()));

CREATE POLICY mt_insert ON public.mapping_templates FOR INSERT TO authenticated
WITH CHECK (
  organization_id NOT IN (SELECT public.demo_org_ids())
  AND organization_id IN (SELECT b.organization_id FROM public.branches b WHERE b.id IN (SELECT public.writable_branch_ids()))
);

CREATE POLICY mt_update ON public.mapping_templates FOR UPDATE TO authenticated
USING (
  organization_id NOT IN (SELECT public.demo_org_ids())
  AND organization_id IN (SELECT b.organization_id FROM public.branches b WHERE b.id IN (SELECT public.writable_branch_ids()))
)
WITH CHECK (
  organization_id NOT IN (SELECT public.demo_org_ids())
  AND organization_id IN (SELECT b.organization_id FROM public.branches b WHERE b.id IN (SELECT public.writable_branch_ids()))
);

CREATE POLICY mt_delete ON public.mapping_templates FOR DELETE TO authenticated
USING (
  organization_id NOT IN (SELECT public.demo_org_ids())
  AND organization_id IN (SELECT b.organization_id FROM public.branches b WHERE b.id IN (SELECT public.writable_branch_ids()))
);