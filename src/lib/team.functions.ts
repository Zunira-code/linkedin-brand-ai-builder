import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertOrgAdmin, assertSuperAdmin, ensureUser } from "./team.server";

const roleEnum = z.enum(["admin", "executive", "branch_manager", "analyst"]);

export const createOrganization = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({
    name: z.string().trim().min(2).max(120),
    currency: z.enum(["KES", "USD", "GBP", "EUR"]),
    adminEmail: z.string().trim().email(),
  }).parse(d))
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context.supabase);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: org, error } = await supabaseAdmin.from("organizations").insert({ name: data.name, currency: data.currency }).select("id").single();
    if (error || !org) throw new Error(error?.message ?? "Could not create organization");
    await supabaseAdmin.from("brand_profiles").insert({ organization_id: org.id, display_name: data.name });
    const u = await ensureUser(data.adminEmail.toLowerCase());
    await supabaseAdmin.from("org_members").insert({ organization_id: org.id, user_id: u.userId, email: data.adminEmail.toLowerCase(), role: "admin" });
    await supabaseAdmin.from("audit_log").insert({ organization_id: org.id, user_id: context.userId, action: "organization.created", details: { name: data.name } });
    return { orgId: org.id, tempPassword: u.tempPassword };
  });

export const inviteMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({
    orgId: z.string().uuid(),
    email: z.string().trim().email(),
    role: roleEnum,
    branchIds: z.array(z.string().uuid()).max(200),
  }).parse(d))
  .handler(async ({ data, context }) => {
    await assertOrgAdmin(context.supabase, data.orgId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: org } = await supabaseAdmin.from("organizations").select("is_demo").eq("id", data.orgId).single();
    if (!org || org.is_demo) throw new Error("Members can't be added to the demo organization.");
    const email = data.email.toLowerCase();
    const u = await ensureUser(email);
    const { error } = await supabaseAdmin.from("org_members").upsert(
      { organization_id: data.orgId, user_id: u.userId, email, role: data.role, branch_ids: data.branchIds },
      { onConflict: "organization_id,user_id" },
    );
    if (error) throw new Error(error.message);
    await supabaseAdmin.from("audit_log").insert({ organization_id: data.orgId, user_id: context.userId, action: "member.invited", details: { email, role: data.role } });
    return { tempPassword: u.tempPassword };
  });

export const updateMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ orgId: z.string().uuid(), memberId: z.string().uuid(), role: roleEnum, branchIds: z.array(z.string().uuid()).max(200) }).parse(d))
  .handler(async ({ data, context }) => {
    await assertOrgAdmin(context.supabase, data.orgId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("org_members").update({ role: data.role, branch_ids: data.branchIds })
      .eq("id", data.memberId).eq("organization_id", data.orgId);
    if (error) throw new Error(error.message);
    await supabaseAdmin.from("audit_log").insert({ organization_id: data.orgId, user_id: context.userId, action: "member.role_changed", details: { memberId: data.memberId, role: data.role } });
    return { ok: true };
  });

export const removeMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ orgId: z.string().uuid(), memberId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertOrgAdmin(context.supabase, data.orgId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("org_members").delete().eq("id", data.memberId).eq("organization_id", data.orgId);
    if (error) throw new Error(error.message);
    await supabaseAdmin.from("audit_log").insert({ organization_id: data.orgId, user_id: context.userId, action: "member.removed", details: { memberId: data.memberId } });
    return { ok: true };
  });
