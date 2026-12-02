import "server-only";

import { cache } from "react";
import { hasAccountAccess } from "@/lib/supabase/account-access";
import { createClient } from "@/lib/supabase/server";
import { agents } from "@/data/agents";

export const getAssignedAgent = cache(async () => {
  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (
    authError ||
    !user ||
    user.is_anonymous ||
    !user.email_confirmed_at
  ) {
    throw new Error("Authentication required.");
  }

  if (!(await hasAccountAccess(supabase))) {
    throw new Error("Account access unavailable.");
  }

  const { data: role, error: roleError } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();

  if (roleError || role?.role !== "client") {
    throw new Error("Client authorization required.");
  }

  const { data, error } = await supabase
    .from("client_agent_assignments")
    .select("agent_slug, assigned_at")
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) {
    throw new Error("Unable to load agent assignment.");
  }

  if (!data) return null;

  const agent = agents.find(
    (entry) => entry.slug === data.agent_slug
  );

  if (!agent) {
    throw new Error("Assigned agent profile unavailable.");
  }

  return {
    agent,
    assignedAt: data.assigned_at as string,
  };
});