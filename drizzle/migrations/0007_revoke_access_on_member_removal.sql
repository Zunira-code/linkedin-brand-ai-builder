ALTER POLICY rp_select ON public.reports USING (
  (SELECT public.is_super_admin())
  OR (organization_id IN (SELECT public.user_org_ids()) AND organization_id NOT IN (SELECT public.demo_org_ids()))
  OR (organization_id IN (SELECT public.demo_org_ids()) AND created_by = (SELECT auth.uid())));
ALTER POLICY rp_update ON public.reports USING (
  (organization_id IN (SELECT public.admin_org_ids()))
  OR (created_by = (SELECT auth.uid()) AND (organization_id IN (SELECT public.user_org_ids()) OR organization_id IN (SELECT public.demo_org_ids()))));
ALTER POLICY rp_delete ON public.reports USING (
  (organization_id IN (SELECT public.admin_org_ids()))
  OR (created_by = (SELECT auth.uid()) AND (organization_id IN (SELECT public.user_org_ids()) OR organization_id IN (SELECT public.demo_org_ids()))));
ALTER POLICY sc_select ON public.scenarios USING (
  (SELECT public.is_super_admin())
  OR (organization_id IN (SELECT public.user_org_ids()) AND organization_id NOT IN (SELECT public.demo_org_ids()))
  OR (organization_id IN (SELECT public.demo_org_ids()) AND created_by = (SELECT auth.uid())));
ALTER POLICY sc_delete ON public.scenarios USING (
  (organization_id IN (SELECT public.admin_org_ids()))
  OR (created_by = (SELECT auth.uid()) AND (organization_id IN (SELECT public.user_org_ids()) OR organization_id IN (SELECT public.demo_org_ids()))));

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
    AND (auth.uid() IS NULL OR _user_id = auth.uid()
         OR EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = 'admin'))
$$;