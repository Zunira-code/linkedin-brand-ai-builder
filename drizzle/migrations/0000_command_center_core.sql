CREATE TYPE public.org_role AS ENUM ('admin','executive','branch_manager','analyst');

CREATE TABLE public.organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text UNIQUE,
  currency text NOT NULL DEFAULT 'KES',
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.branches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL,
  region text,
  code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, name)
);
CREATE INDEX branches_org_idx ON public.branches(organization_id);
CREATE TABLE public.org_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  email text,
  role public.org_role NOT NULL DEFAULT 'analyst',
  branch_ids uuid[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, user_id)
);
CREATE INDEX org_members_user_idx ON public.org_members(user_id, organization_id);

CREATE TABLE public.monthly_metrics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  period date NOT NULL,
  revenue numeric NOT NULL DEFAULT 0,
  revenue_target numeric NOT NULL DEFAULT 0,
  gross_margin_pct numeric NOT NULL DEFAULT 0,
  overhead numeric NOT NULL DEFAULT 0,
  cash_balance numeric NOT NULL DEFAULT 0,
  headcount integer NOT NULL DEFAULT 0,
  utilization_pct numeric NOT NULL DEFAULT 0,
  orders integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (branch_id, period)
);
CREATE INDEX monthly_metrics_org_period_idx ON public.monthly_metrics(organization_id, period);
CREATE TABLE public.receivables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  customer text NOT NULL,
  invoice_no text NOT NULL,
  amount numeric NOT NULL,
  issued_on date NOT NULL,
  due_on date NOT NULL,
  paid boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, invoice_no)
);
CREATE INDEX receivables_org_idx ON public.receivables(organization_id, due_on);
CREATE INDEX receivables_branch_idx ON public.receivables(branch_id);
CREATE INDEX monthly_metrics_branch_idx ON public.monthly_metrics(branch_id);

CREATE TABLE public.import_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  created_by uuid NOT NULL,
  target text NOT NULL,
  file_name text,
  rows_committed integer NOT NULL DEFAULT 0,
  rows_skipped integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX import_jobs_org_idx ON public.import_jobs(organization_id, created_at desc);

CREATE TABLE public.brand_profiles (
  organization_id uuid PRIMARY KEY REFERENCES public.organizations(id) ON DELETE CASCADE,
  display_name text,
  logo_light_path text,
  logo_dark_path text,
  primary_color text NOT NULL DEFAULT '#0B1F4D',
  secondary_color text NOT NULL DEFAULT '#1E6F5C',
  accent_color text NOT NULL DEFAULT '#F2A93B',
  report_header text,
  report_footer text,
  disclaimer text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.scenarios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  created_by uuid NOT NULL,
  kind text NOT NULL,
  name text NOT NULL,
  currency text NOT NULL DEFAULT 'KES',
  inputs jsonb NOT NULL DEFAULT '{}',
  outputs jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX scenarios_org_idx ON public.scenarios(organization_id, created_at desc);
CREATE TABLE public.reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  created_by uuid NOT NULL,
  title text NOT NULL DEFAULT 'Untitled report',
  subtitle text,
  blocks jsonb NOT NULL DEFAULT '[]',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX reports_org_idx ON public.reports(organization_id, updated_at desc);
CREATE TABLE public.audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid,
  action text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_log_org_idx ON public.audit_log(organization_id, created_at desc);

CREATE OR REPLACE FUNCTION public.is_super_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = 'admin')
$$;
CREATE OR REPLACE FUNCTION public.user_org_ids() RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT organization_id FROM public.org_members WHERE user_id = auth.uid()
$$;
CREATE OR REPLACE FUNCTION public.demo_org_ids() RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT id FROM public.organizations WHERE is_demo
$$;
CREATE OR REPLACE FUNCTION public.org_role_of(_org uuid) RETURNS public.org_role
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT role FROM public.org_members WHERE user_id = auth.uid() AND organization_id = _org
$$;
CREATE OR REPLACE FUNCTION public.admin_org_ids() RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT organization_id FROM public.org_members WHERE user_id = auth.uid() AND role = 'admin'
$$;
CREATE OR REPLACE FUNCTION public.visible_branch_ids() RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT b.id FROM public.branches b
  JOIN public.org_members m ON m.organization_id = b.organization_id AND m.user_id = auth.uid()
  WHERE m.role IN ('admin','executive') OR cardinality(m.branch_ids) = 0 OR b.id = ANY(m.branch_ids)
  UNION
  SELECT b.id FROM public.branches b WHERE EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = 'admin')
$$;
CREATE OR REPLACE FUNCTION public.writable_branch_ids() RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT b.id FROM public.branches b
  JOIN public.org_members m ON m.organization_id = b.organization_id AND m.user_id = auth.uid()
  JOIN public.organizations o ON o.id = b.organization_id AND NOT o.is_demo
  WHERE m.role = 'admin'
     OR (m.role = 'analyst' AND (cardinality(m.branch_ids) = 0 OR b.id = ANY(m.branch_ids)))
     OR (m.role = 'branch_manager' AND b.id = ANY(m.branch_ids))
  UNION
  SELECT b.id FROM public.branches b JOIN public.organizations o ON o.id = b.organization_id AND NOT o.is_demo
  WHERE EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = 'admin')
$$;
DO $$ DECLARE f text; BEGIN
  FOREACH f IN ARRAY ARRAY['is_super_admin()','user_org_ids()','demo_org_ids()','org_role_of(uuid)','admin_org_ids()','visible_branch_ids()','writable_branch_ids()'] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION public.%s FROM public, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', f);
  END LOOP; END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.organizations, public.branches, public.org_members, public.monthly_metrics, public.receivables, public.import_jobs, public.brand_profiles, public.scenarios, public.reports, public.audit_log TO authenticated;
GRANT ALL ON public.organizations, public.branches, public.org_members, public.monthly_metrics, public.receivables, public.import_jobs, public.brand_profiles, public.scenarios, public.reports, public.audit_log TO service_role;

ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.org_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.receivables ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.import_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.brand_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scenarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY org_select ON public.organizations FOR SELECT TO authenticated
  USING (id IN (SELECT public.user_org_ids()) OR is_demo OR (SELECT public.is_super_admin()));
CREATE POLICY org_insert ON public.organizations FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_super_admin()));
CREATE POLICY org_update ON public.organizations FOR UPDATE TO authenticated
  USING (id IN (SELECT public.admin_org_ids()) OR (SELECT public.is_super_admin()));
CREATE POLICY org_delete ON public.organizations FOR DELETE TO authenticated USING ((SELECT public.is_super_admin()) AND NOT is_demo);

CREATE POLICY br_select ON public.branches FOR SELECT TO authenticated
  USING (id IN (SELECT public.visible_branch_ids()) OR organization_id IN (SELECT public.demo_org_ids()));
CREATE POLICY br_insert ON public.branches FOR INSERT TO authenticated
  WITH CHECK (organization_id NOT IN (SELECT public.demo_org_ids()) AND (organization_id IN (SELECT public.admin_org_ids()) OR (SELECT public.is_super_admin())));
CREATE POLICY br_update ON public.branches FOR UPDATE TO authenticated
  USING (organization_id NOT IN (SELECT public.demo_org_ids()) AND (organization_id IN (SELECT public.admin_org_ids()) OR (SELECT public.is_super_admin())));
CREATE POLICY br_delete ON public.branches FOR DELETE TO authenticated
  USING (organization_id NOT IN (SELECT public.demo_org_ids()) AND (organization_id IN (SELECT public.admin_org_ids()) OR (SELECT public.is_super_admin())));

CREATE POLICY mem_select ON public.org_members FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR organization_id IN (SELECT public.admin_org_ids()) OR (SELECT public.is_super_admin()));

CREATE POLICY mm_select ON public.monthly_metrics FOR SELECT TO authenticated
  USING (branch_id IN (SELECT public.visible_branch_ids()) OR organization_id IN (SELECT public.demo_org_ids()));
CREATE POLICY mm_insert ON public.monthly_metrics FOR INSERT TO authenticated WITH CHECK (branch_id IN (SELECT public.writable_branch_ids()));
CREATE POLICY mm_update ON public.monthly_metrics FOR UPDATE TO authenticated USING (branch_id IN (SELECT public.writable_branch_ids()));
CREATE POLICY mm_delete ON public.monthly_metrics FOR DELETE TO authenticated USING (branch_id IN (SELECT public.writable_branch_ids()));
CREATE POLICY rc_select ON public.receivables FOR SELECT TO authenticated
  USING (branch_id IN (SELECT public.visible_branch_ids()) OR organization_id IN (SELECT public.demo_org_ids()));
CREATE POLICY rc_insert ON public.receivables FOR INSERT TO authenticated WITH CHECK (branch_id IN (SELECT public.writable_branch_ids()));
CREATE POLICY rc_update ON public.receivables FOR UPDATE TO authenticated USING (branch_id IN (SELECT public.writable_branch_ids()));
CREATE POLICY rc_delete ON public.receivables FOR DELETE TO authenticated USING (branch_id IN (SELECT public.writable_branch_ids()));

CREATE POLICY ij_select ON public.import_jobs FOR SELECT TO authenticated USING (organization_id IN (SELECT public.user_org_ids()) OR (SELECT public.is_super_admin()));
CREATE POLICY ij_insert ON public.import_jobs FOR INSERT TO authenticated
  WITH CHECK (created_by = (SELECT auth.uid()) AND (organization_id IN (SELECT public.user_org_ids()) OR (SELECT public.is_super_admin())));

CREATE POLICY bp_select ON public.brand_profiles FOR SELECT TO authenticated
  USING (organization_id IN (SELECT public.user_org_ids()) OR organization_id IN (SELECT public.demo_org_ids()) OR (SELECT public.is_super_admin()));
CREATE POLICY bp_insert ON public.brand_profiles FOR INSERT TO authenticated
  WITH CHECK (organization_id NOT IN (SELECT public.demo_org_ids()) AND (organization_id IN (SELECT public.admin_org_ids()) OR (SELECT public.is_super_admin())));
CREATE POLICY bp_update ON public.brand_profiles FOR UPDATE TO authenticated
  USING (organization_id NOT IN (SELECT public.demo_org_ids()) AND (organization_id IN (SELECT public.admin_org_ids()) OR (SELECT public.is_super_admin())));

CREATE POLICY sc_select ON public.scenarios FOR SELECT TO authenticated
  USING ((organization_id IN (SELECT public.user_org_ids()) OR (SELECT public.is_super_admin()) OR created_by = (SELECT auth.uid())) AND (organization_id NOT IN (SELECT public.demo_org_ids()) OR created_by = (SELECT auth.uid())));
CREATE POLICY sc_insert ON public.scenarios FOR INSERT TO authenticated
  WITH CHECK (created_by = (SELECT auth.uid()) AND (organization_id IN (SELECT public.user_org_ids()) OR organization_id IN (SELECT public.demo_org_ids()) OR (SELECT public.is_super_admin())));
CREATE POLICY sc_delete ON public.scenarios FOR DELETE TO authenticated
  USING (created_by = (SELECT auth.uid()) OR organization_id IN (SELECT public.admin_org_ids()));
CREATE POLICY rp_select ON public.reports FOR SELECT TO authenticated
  USING ((organization_id IN (SELECT public.user_org_ids()) OR (SELECT public.is_super_admin()) OR created_by = (SELECT auth.uid())) AND (organization_id NOT IN (SELECT public.demo_org_ids()) OR created_by = (SELECT auth.uid())));
CREATE POLICY rp_insert ON public.reports FOR INSERT TO authenticated
  WITH CHECK (created_by = (SELECT auth.uid()) AND (organization_id IN (SELECT public.user_org_ids()) OR organization_id IN (SELECT public.demo_org_ids()) OR (SELECT public.is_super_admin())));
CREATE POLICY rp_update ON public.reports FOR UPDATE TO authenticated
  USING (created_by = (SELECT auth.uid()) OR organization_id IN (SELECT public.admin_org_ids()));
CREATE POLICY rp_delete ON public.reports FOR DELETE TO authenticated
  USING (created_by = (SELECT auth.uid()) OR organization_id IN (SELECT public.admin_org_ids()));

CREATE POLICY al_select ON public.audit_log FOR SELECT TO authenticated
  USING (organization_id IN (SELECT public.admin_org_ids()) OR (SELECT public.is_super_admin()));
CREATE POLICY al_insert ON public.audit_log FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()) AND (organization_id IN (SELECT public.user_org_ids()) OR (SELECT public.is_super_admin())));

INSERT INTO public.organizations (id, name, slug, currency, is_demo) VALUES
  ('00000000-0000-0000-0000-00000000d001', 'Savanna Holdings (Demo)', 'demo', 'KES', true);
INSERT INTO public.brand_profiles (organization_id, display_name, primary_color, secondary_color, accent_color, report_header, report_footer, disclaimer) VALUES
  ('00000000-0000-0000-0000-00000000d001', 'Savanna Holdings', '#0B1F4D', '#1E6F5C', '#F2A93B', 'Executive Performance Report', 'Savanna Holdings Ltd · Westlands, Nairobi', 'Sample data for demonstration purposes only.');
INSERT INTO public.branches (id, organization_id, name, region, code) VALUES
  ('00000000-0000-0000-0000-0000000db001','00000000-0000-0000-0000-00000000d001','Nairobi HQ','Nairobi','NBO'),
  ('00000000-0000-0000-0000-0000000db002','00000000-0000-0000-0000-00000000d001','Mombasa','Coast','MBA'),
  ('00000000-0000-0000-0000-0000000db003','00000000-0000-0000-0000-00000000d001','Kisumu','Western','KSM'),
  ('00000000-0000-0000-0000-0000000db004','00000000-0000-0000-0000-00000000d001','Nakuru','Rift Valley','NKR'),
  ('00000000-0000-0000-0000-0000000db005','00000000-0000-0000-0000-00000000d001','Eldoret','Rift Valley','EDL');
INSERT INTO public.monthly_metrics (organization_id, branch_id, period, revenue, revenue_target, gross_margin_pct, overhead, cash_balance, headcount, utilization_pct, orders)
SELECT '00000000-0000-0000-0000-00000000d001', b.id, s.p,
  round(b.base * (1 + 0.012*s.m) * (0.9 + 0.2*abs(sin(s.m*1.7 + b.k))) * CASE WHEN b.k=3 AND s.m>=15 THEN 0.78 ELSE 1 END),
  round(b.base * (1 + 0.015*s.m)),
  round((32 + 6*sin(s.m*0.6 + b.k))::numeric, 1),
  round(b.base * 0.27),
  round(b.base * (1.8 + 0.05*s.m - CASE WHEN b.k=3 THEN 0.09*s.m ELSE 0 END)),
  (b.hc + (s.m/4))::int,
  round((72 + 12*sin(s.m*0.9 + b.k*2))::numeric, 1),
  (b.ord * (1 + 0.01*s.m) * (0.9 + 0.2*abs(cos(s.m + b.k))))::int
FROM (VALUES
  ('00000000-0000-0000-0000-0000000db001'::uuid, 0, 18500000, 64, 2100),
  ('00000000-0000-0000-0000-0000000db002'::uuid, 1, 11200000, 41, 1350),
  ('00000000-0000-0000-0000-0000000db003'::uuid, 2, 7400000, 28, 880),
  ('00000000-0000-0000-0000-0000000db004'::uuid, 3, 6100000, 25, 760),
  ('00000000-0000-0000-0000-0000000db005'::uuid, 4, 4800000, 19, 590)
) AS b(id, k, base, hc, ord)
CROSS JOIN LATERAL (SELECT g AS m, (date_trunc('month', now()) - make_interval(months => 17 - g))::date AS p FROM generate_series(0,17) g) s;
INSERT INTO public.receivables (organization_id, branch_id, customer, invoice_no, amount, issued_on, due_on, paid)
SELECT '00000000-0000-0000-0000-00000000d001',
  (ARRAY['00000000-0000-0000-0000-0000000db001','00000000-0000-0000-0000-0000000db002','00000000-0000-0000-0000-0000000db003','00000000-0000-0000-0000-0000000db004','00000000-0000-0000-0000-0000000db005']::uuid[])[1 + (g % 5)],
  (ARRAY['Kilima Foods','Pwani Logistics','Lakeside Agro','Rift Motors','Highland Pharma','Jambo Retail','Tausi Hotels','Mara Construction'])[1 + (g % 8)],
  'INV-' || lpad(g::text, 5, '0'),
  round(150000 + (g * 7919 % 1850000)),
  (current_date - (g * 3 % 160))::date,
  (current_date - (g * 3 % 160) + 30)::date,
  (g % 3 = 0)
FROM generate_series(1, 90) g;