import "server-only";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getAccountDestination } from "@/lib/supabase/account-destination";

export async function requireAgentPasswordSession() {
  const supabase = await createClient();

  const { data: { user }, error } = await supabase.auth.getUser();

  if (
    error ||
    !user ||
    user.is_anonymous ||
    !user.email_confirmed_at
  ) {
    redirect("/login");
  }

  const [role, account] = await Promise.all([
    supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id)
      .maybeSingle(),

    supabase
      .from("agent_accounts")
      .select(
        "agent_slug, active, must_change_password, removed_at, password_reset_version"
      )
      .eq("user_id", user.id)
      .maybeSingle(),
  ]);

  if (role.error || account.error) {
    throw new Error("Unable to verify employee authorization.");
  }

  if (
    role.data?.role !== "agent" ||
    !account.data ||
    !account.data.active ||
    account.data.removed_at
  ) {
    redirect("/agent-access");
  }

  if (!account.data.must_change_password) {
    redirect(await getAccountDestination());
  }

  return {
    supabase,
    user,
    account: account.data,
  };
}