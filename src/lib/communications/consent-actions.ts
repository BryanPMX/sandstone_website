"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

import { requireOwnerSession } from "@/lib/supabase/owner-session";
import { isContactId } from "./consent-data";

const base = "/owner-portal/communications/consent";

function complete(contactId: string, notice: string): never {
  revalidatePath(base);
  revalidatePath("/owner-portal/communications");
  revalidatePath("/agent-portal/communications");

  const query = new URLSearchParams({
    notice,
  });

  if (isContactId(contactId)) {
    query.set("contact", contactId);
  }

  redirect(`${base}?${query.toString()}`);
}

function field(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value.trim() : "";
}

export async function recordCommunicationConsent(form: FormData) {
  const { supabase } = await requireOwnerSession();

  const contactId = field(form, "contact_id");
  const channel = field(form, "channel");
  const purpose = field(form, "purpose");
  const action = field(form, "action");
  const source = field(form, "source");
  const evidence = field(form, "evidence");

  const validSources = [
    "written_authorization",
    "signed_agreement",
    "recipient_request",
    "documented_verbal_authorization",
    "other_documented_source",
  ];

  if (
    !isContactId(contactId) ||
    !["email", "sms"].includes(channel) ||
    !["transactional", "marketing"].includes(purpose) ||
    !["granted", "revoked"].includes(action) ||
    !validSources.includes(source) ||
    evidence.length < 10 ||
    evidence.length > 2000 ||
    form.get("attestation") !== "yes"
  ) {
    complete(contactId, "invalid_consent");
  }

  const { error } = await supabase.rpc(
    "communication_record_consent",
    {
      p_contact_id: contactId,
      p_channel: channel,
      p_purpose: purpose,
      p_action: action,
      p_source: source,
      p_evidence: {
        reference: evidence,
        recorded_by_staff: true,
        attested: true,
      },
    }
  );

  if (error) {
    complete(contactId, "consent_rejected");
  }

  complete(contactId, "consent_saved");
}

export async function recordCommunicationOptOut(form: FormData) {
  const { supabase } = await requireOwnerSession();

  const contactId = field(form, "contact_id");
  const channel = field(form, "channel");
  const scope = field(form, "scope");
  const reason = field(form, "reason");

  if (
    !isContactId(contactId) ||
    !["email", "sms"].includes(channel) ||
    !["all", "marketing"].includes(scope) ||
    reason.length < 3 ||
    reason.length > 500 ||
    form.get("confirmation") !== "yes"
  ) {
    complete(contactId, "invalid_opt_out");
  }

  const { error } = await supabase.rpc(
    "communication_opt_out_contact",
    {
      p_contact_id: contactId,
      p_channel: channel,
      p_scope: scope,
      p_reason: reason,
    }
  );

  if (error) {
    complete(contactId, "opt_out_rejected");
  }

  complete(contactId, "opt_out_saved");
}