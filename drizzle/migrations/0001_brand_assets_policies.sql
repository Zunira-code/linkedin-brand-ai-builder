CREATE POLICY brand_assets_read ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'brand-assets' AND (
    ((storage.foldername(name))[1])::uuid IN (SELECT public.user_org_ids())
    OR ((storage.foldername(name))[1])::uuid IN (SELECT public.demo_org_ids())
    OR (SELECT public.is_super_admin())));
CREATE POLICY brand_assets_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'brand-assets' AND (
    ((storage.foldername(name))[1])::uuid IN (SELECT public.admin_org_ids()) OR (SELECT public.is_super_admin())));
CREATE POLICY brand_assets_update ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'brand-assets' AND (
    ((storage.foldername(name))[1])::uuid IN (SELECT public.admin_org_ids()) OR (SELECT public.is_super_admin())));
CREATE POLICY brand_assets_delete ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'brand-assets' AND (
    ((storage.foldername(name))[1])::uuid IN (SELECT public.admin_org_ids()) OR (SELECT public.is_super_admin())));