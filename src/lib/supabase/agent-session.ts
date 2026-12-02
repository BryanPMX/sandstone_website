import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { hasAccountAccess } from "@/lib/supabase/account-access";
import { getAgentBySlug } from "@/data/agents";

export const requireAgentSession = cache(async () => {
  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user || user.is_anonymous || !user.email_confirmed_at) {
    redirect("/login");
  }

  if (!(await hasAccountAccess(supabase))) {
    redirect("/login");
  }

  const [roleResult, accountResult] = await Promise.all([
    supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("agent_accounts")
      .select("agent_slug, active, must_change_password")
      .eq("user_id", user.id)
      .maybeSingle(),
  ]);

  if (roleResult.error || accountResult.error) {
    throw new Error("Unable to verify agent authorization.");
  }

  const account = accountResult.data;

  if (roleResult.data?.role !== "agent" || !account || !account.active) {
    redirect("/agent-access");
  }

  if (account.must_change_password) {
    redirect("/agent-password");
  }

  const authorization = await supabase.rpc(
    "agent_session_authorized"
  );

  if (authorization.error || authorization.data !== true) {
    redirect("/agent-access");
  }

  const agent = getAgentBySlug(account.agent_slug);

  if (!agent) {
    throw new Error("Agent profile unavailable.");
  }

  return { supabase, user, account, agent };
});