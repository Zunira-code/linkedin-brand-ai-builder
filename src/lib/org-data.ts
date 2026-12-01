import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { MetricRow, ReceivableRow } from "./kpis";
import { readCustomMetrics } from "./custom-metrics";

export function useBranches(orgId: string) {
  return useQuery({
    queryKey: ["branches", orgId],
    queryFn: async () => {
      const { data, error } = await supabase.from("branches").select("id, name, region, code").eq("organization_id", orgId).order("name");
      if (error) throw error;
      return data ?? [];
    },
  });
}
export function useMetrics(orgId: string) {
  return useQuery({
    queryKey: ["metrics", orgId],
    queryFn: async () => {
      const { data, error } = await supabase.from("monthly_metrics")
        .select("branch_id, period, revenue, revenue_target, gross_margin_pct, overhead, cash_balance, headcount, utilization_pct, orders")
        .eq("organization_id", orgId).order("period").limit(5000);
      if (error) throw error;
      return (data ?? []).map((r) => ({ ...r, revenue: Number(r.revenue), revenue_target: Number(r.revenue_target), gross_margin_pct: Number(r.gross_margin_pct), overhead: Number(r.overhead), cash_balance: Number(r.cash_balance), utilization_pct: Number(r.utilization_pct) })) as MetricRow[];
    },
  });
}
/** Custom client KPIs per branch and month. Kept apart from useMetrics so standard figures never depend on it. */
export function useCustomMetrics(orgId: string) {
  return useQuery({
    queryKey: ["custom-metrics", orgId],
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.from("monthly_metrics").select("branch_id, period, custom_metrics").eq("organization_id", orgId).neq("custom_metrics", "{}").order("period").limit(5000);
      if (error) throw error;
      return (data ?? []).map((r) => ({ branch_id: r.branch_id, period: r.period, custom_metrics: readCustomMetrics(r.custom_metrics) }));
    },
  });
}
export function useReceivables(orgId: string) {
  return useQuery({
    queryKey: ["receivables", orgId],
    queryFn: async () => {
      const { data, error } = await supabase.from("receivables").select("branch_id, amount, due_on, paid, customer").eq("organization_id", orgId).limit(10000);
      if (error) throw error;
      return (data ?? []).map((r) => ({ ...r, amount: Number(r.amount) })) as ReceivableRow[];
    },
  });
}
export function useBrand(orgId: string) {
  return useQuery({
    queryKey: ["brand", orgId],
    queryFn: async () => {
      const { data, error } = await supabase.from("brand_profiles").select("*").eq("organization_id", orgId).maybeSingle();
      if (error) throw error;
      let lightUrl: string | null = null, darkUrl: string | null = null;
      if (data?.logo_light_path) lightUrl = (await supabase.storage.from("brand-assets").createSignedUrl(data.logo_light_path, 300)).data?.signedUrl ?? null;
      if (data?.logo_dark_path) darkUrl = (await supabase.storage.from("brand-assets").createSignedUrl(data.logo_dark_path, 300)).data?.signedUrl ?? null;
      return { profile: data, lightUrl, darkUrl };
    },
  });
}
