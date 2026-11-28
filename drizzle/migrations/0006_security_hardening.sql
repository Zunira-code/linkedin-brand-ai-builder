DROP POLICY IF EXISTS "Users delete own brand assets" ON storage.objects;
DROP POLICY IF EXISTS "Users read own brand assets" ON storage.objects;
DROP POLICY IF EXISTS "Users update own brand assets" ON storage.objects;
DROP POLICY IF EXISTS "Users upload own brand assets" ON storage.objects;

ALTER POLICY brand_assets_update ON storage.objects
  WITH CHECK ((bucket_id = 'brand-assets') AND ((((storage.foldername(name))[1])::uuid IN (SELECT public.admin_org_ids())) OR (SELECT public.is_super_admin())));

ALTER POLICY rp_update ON public.reports
  WITH CHECK ((organization_id IN (SELECT public.user_org_ids())) OR (organization_id IN (SELECT public.demo_org_ids()) AND created_by = (SELECT auth.uid())) OR (SELECT public.is_super_admin()));

ALTER POLICY org_update ON public.organizations
  WITH CHECK ((id IN (SELECT public.admin_org_ids())) OR (SELECT public.is_super_admin()));

CREATE OR REPLACE FUNCTION public.guard_profile_privileged_fields()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.has_role(auth.uid(), 'admin') THEN
    IF NEW.is_approved IS DISTINCT FROM OLD.is_approved OR NEW.subscription_tier IS DISTINCT FROM OLD.subscription_tier THEN
      RAISE EXCEPTION 'Only platform admins can change approval or subscription tier';
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.guard_profile_privileged_fields() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS profiles_guard_privileged ON public.profiles;
CREATE TRIGGER profiles_guard_privileged BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_profile_privileged_fields();

REVOKE EXECUTE ON FUNCTION public.admin_get_user_id_by_email(text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_user_id_by_email(text) TO service_role;
REVOKE EXECUTE ON FUNCTION public.admin_org_ids() FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.demo_org_ids() FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.is_super_admin() FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.org_role_of(uuid) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.user_org_ids() FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.visible_branch_ids() FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.writable_branch_ids() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_org_ids(), public.demo_org_ids(), public.has_role(uuid, public.app_role), public.is_super_admin(), public.org_role_of(uuid), public.user_org_ids(), public.visible_branch_ids(), public.writable_branch_ids() TO authenticated, service_role;