import "server-only";

import {
  requireCommunicationSession,
  isCommunicationId,
  type CommunicationRole,
  type CommunicationContact,
} from "./portal-data";

export async function loadComposerContacts(
  role: CommunicationRole,
  search: string,
  selectedContact?: string
) {
  const { supabase, user } =
    await requireCommunicationSession(role);

  const normalizedSearch = search
    .trim()
    .slice(0, 80)
    .replace(/[^\p{L}\p{N} @.+-]/gu, "");

  let query = supabase
    .from("crm_contacts")
    .select("id,first_name,last_name,email,phone")
    .is("archived_at", null);

  if (role === "agent") {
    query = query.eq("assigned_agent_id", user.id);
  }

  if (normalizedSearch) {
    query = query.or(
      `first_name.ilike.%${normalizedSearch}%,last_name.ilike.%${normalizedSearch}%,email.ilike.%${normalizedSearch}%`
    );
  }

  const result = await query
    .order("last_name", { ascending: true })
    .order("first_name", { ascending: true })
    .limit(100);

  if (result.error) {
    throw new Error("Unable to load eligible CRM contacts.");
  }

  const contacts = (result.data ?? []) as CommunicationContact[];

  if (
    isCommunicationId(selectedContact) &&
    !contacts.some(contact => contact.id === selectedContact)
  ) {
    let selectedQuery = supabase
      .from("crm_contacts")
      .select("id,first_name,last_name,email,phone")
      .eq("id", selectedContact)
      .is("archived_at", null);

    if (role === "agent") {
      selectedQuery = selectedQuery.eq("assigned_agent_id", user.id);
    }

    const selected = await selectedQuery.maybeSingle();

    if (selected.error) {
      throw new Error("Unable to load the selected contact.");
    }

    if (selected.data) {
      contacts.unshift(selected.data as CommunicationContact);
    }
  }

  return contacts;
}