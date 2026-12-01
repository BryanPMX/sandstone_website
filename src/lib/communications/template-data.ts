import "server-only";

import {
  requireCommunicationSession,
  type CommunicationRole,
} from "./portal-data";

import type {
  CommunicationTemplate,
} from "./template-library";

export async function loadCommunicationTemplates(
  role: CommunicationRole,
  composerOnly = false
) {
  const { supabase } =
    await requireCommunicationSession(role);

  let query = supabase
    .from("communication_templates")
    .select(
      "id,name,template_key,channel,purpose,subject,body,variables,version,active,updated_at"
    );

  if (composerOnly || role === "agent") {
    query = query
      .eq("active", true)
      .eq("purpose", "transactional");
  }

  const result = await query
    .order("name", { ascending: true })
    .limit(500);

  if (result.error) {
    throw new Error("Unable to load communication templates.");
  }

  return (result.data ?? []) as CommunicationTemplate[];
}