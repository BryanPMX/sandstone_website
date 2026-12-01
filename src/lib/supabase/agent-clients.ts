import "server-only";

import { notFound } from "next/navigation";
import { requireAgentSession } from "@/lib/supabase/agent-session";

export function isClientUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export async function requireAssignedClient(clientId: string) {
  const session = await requireAgentSession();

  if (!isClientUuid(clientId)) {
    notFound();
  }

  const { data: assignment, error: assignmentError } =
    await session.supabase
      .from("client_agent_assignments")
      .select("user_id, agent_slug, assigned_at")
      .eq("user_id", clientId)
      .eq("agent_slug", session.agent.slug)
      .maybeSingle();

  if (assignmentError) {
    throw new Error("Unable to verify client assignment.");
  }

  if (!assignment) {
    notFound();
  }

  const { data: client, error } = await session.supabase
    .from("profiles")
    .select("id, first_name, last_name, interest, created_at")
    .eq("id", clientId)
    .maybeSingle();

  if (error) {
    throw new Error("Unable to load client profile.");
  }

  if (!client) {
    notFound();
  }

  return { ...session, client, assignment };
}