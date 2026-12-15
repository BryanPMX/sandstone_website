import "server-only";

import { createClient } from "@/lib/supabase/server";
import { hasAccountAccess } from "@/lib/supabase/account-access";
import { hasBusinessAdminAccess } from "@/lib/supabase/business-admin-access";

export async function getAccountDestination() {
  const supabase = await createClient();

  const { data: { user }, error } = await supabase.auth.getUser();

  if (
    error ||
    !user ||
    user.is_anonymous ||
    !user.email_confirmed_at
  ) {
    return "/login";
  }



  if (!(await hasAccountAccess(supabase))) {
    await supabase.auth.signOut({ scope: "local" });
    return "/login";
  }

  const role = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();

  if (role.error) {
    throw new Error("Unable to verify account role.");
  }

  if (role.data?.role === "client") {
    return "/portal";
  }

  if (role.data?.role === "admin") {
    const owner = await supabase
      .from("owner_administrators")
      .select("user_id")
      .eq("user_id", user.id)
      .maybeSingle();

    if (owner.error) {
      throw new Error("Unable to verify owner authorization.");
    }

    return owner.data?.user_id === user.id
      ? "/owner-portal"
      : "/agent-access";
  }

  if (role.data?.role === "agent") {
    const account = await supabase
      .from("agent_accounts")
      .select("active, must_change_password, removed_at")
      .eq("user_id", user.id)
      .maybeSingle();

    if (account.error) {
      throw new Error("Unable to verify employee account.");
    }

    if (
      !account.data ||
      !account.data.active ||
      account.data.removed_at
    ) {
      return "/agent-access";
    }

    if (account.data.must_change_password) {
      return "/agent-password";
    }

    return (await hasBusinessAdminAccess(supabase))
      ? "/owner-portal"
      : "/agent-access";
  }

  return "/agent-access";
}