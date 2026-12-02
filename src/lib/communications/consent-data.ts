import "server-only";

import { requireOwnerSession } from "@/lib/supabase/owner-session";

export function isContactId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  );
}

export async function loadConsentManagement(
  contactId?: string,
  search?: string
) {
  const { supabase } = await requireOwnerSession();

  let contactsQuery = supabase
    .from("crm_contacts")
    .select("id,first_name,last_name,email,phone")
    .is("archived_at", null)
    .order("last_name")
    .order("first_name")
    .limit(100);

  const term = typeof search === "string"
    ? search.trim().slice(0, 80)
    : "";

  if (term) {
    const safeTerm = term.replace(/[^a-zA-Z0-9 @._+-]/g, "");

    if (safeTerm) {
      contactsQuery = contactsQuery.or(
        `first_name.ilike.%${safeTerm}%,last_name.ilike.%${safeTerm}%,email.ilike.%${safeTerm}%`
      );
    }
  }

  const contactsResult = await contactsQuery;

  if (contactsResult.error) {
    throw new Error("Unable to load CRM contacts.");
  }

  const contacts = contactsResult.data ?? [];

  if (!isContactId(contactId)) {
    return {
      contacts,
      contact: null,
      preferences: [],
      consents: [],
      optOuts: [],
    };
  }

  const contactResult = await supabase
    .from("crm_contacts")
    .select("id,first_name,last_name,email,phone")
    .eq("id", contactId)
    .is("archived_at", null)
    .maybeSingle();

  if (contactResult.error) {
    throw new Error("Unable to load contact.");
  }

  if (!contactResult.data) {
    return {
      contacts,
      contact: null,
      preferences: [],
      consents: [],
      optOuts: [],
    };
  }

  const [preferences, consents, optOuts] = await Promise.all([
    supabase
      .from("communication_preferences")
      .select("channel,transactional_allowed,marketing_allowed,updated_at")
      .eq("contact_id", contactId),

    supabase
      .from("communication_consents")
      .select("id,channel,destination,purpose,action,source,recorded_at")
      .eq("contact_id", contactId)
      .order("recorded_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(100),

    supabase
      .from("communication_opt_outs")
      .select("id,channel,destination,scope,source,reason,active,opted_out_at")
      .eq("contact_id", contactId)
      .order("opted_out_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(100),
  ]);

  if (preferences.error || consents.error || optOuts.error) {
    throw new Error("Unable to load consent information.");
  }

  return {
    contacts,
    contact: contactResult.data,
    preferences: preferences.data ?? [],
    consents: consents.data ?? [],
    optOuts: optOuts.data ?? [],
  };
}