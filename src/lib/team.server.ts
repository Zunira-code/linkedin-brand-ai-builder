import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

export async function assertOrgAdmin(sb: SupabaseClient<Database>, orgId: string) {
  const [{ data: sa }, { data: role }] = await Promise.all([
    sb.rpc("is_super_admin"),
    sb.rpc("org_role_of", { _org: orgId }),
  ]);
  if (sa !== true && role !== "admin") throw new Error("Only organization admins can do this.");
}

export async function assertSuperAdmin(sb: SupabaseClient<Database>) {
  const { data } = await sb.rpc("is_super_admin");
  if (data !== true) throw new Error("Only platform admins can do this.");
}

function tempPassword() {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return "Mr-" + Array.from(bytes, (b) => "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b % 55]).join("");
}

/** Finds a user by email or creates one with a temporary password. */
export async function ensureUser(email: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: existing } = await supabaseAdmin.rpc("admin_get_user_id_by_email", { _email: email });
  if (typeof existing === "string" && existing) return { userId: existing, tempPassword: null as string | null };
  const password = tempPassword();
  const { data, error } = await supabaseAdmin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !data.user) throw new Error(error?.message ?? "Could not create the account.");
  return { userId: data.user.id, tempPassword: password };
}
