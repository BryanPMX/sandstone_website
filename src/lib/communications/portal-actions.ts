"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

import {
  requireCommunicationSession,
  isCommunicationId,
  type CommunicationRole,
} from "./portal-data";

function field(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}

function getRole(form: FormData): CommunicationRole {
  const role = field(form, "role");

  if (role !== "owner" && role !== "agent") {
    throw new Error("Invalid communication workspace.");
  }

  return role;
}

function complete(
  role: CommunicationRole,
  notice: string,
  contact?: string
): never {
  const base = `/${role}-portal/communications`;

  revalidatePath(base);

  const params = new URLSearchParams({ notice });

  if (isCommunicationId(contact)) {
    params.set("contact", contact);
  }

  redirect(`${base}?${params}`);
}

export async function createCommunicationDraft(form: FormData) {
  const role = getRole(form);

  const { supabase } =
    await requireCommunicationSession(role);

  const contact = field(form, "contact_id");
  const channel = field(form, "channel");
  const subject = field(form, "subject").trim();
  const body = field(form, "body").trim();
  const requestId = field(form, "request_id");

  if (
    !isCommunicationId(contact) ||
    !isCommunicationId(requestId) ||
    !["email", "sms"].includes(channel) ||
    !body ||
    body.length > (channel === "sms" ? 1600 : 100000) ||
    (channel === "email" &&
      (!subject || subject.length > 500 || /[\r\n]/.test(subject)))
  ) {
    complete(role, "invalid_message", contact);
  }

  const { error } = await supabase.rpc(
    "communication_create_draft",
    {
      p_contact_id: contact,
      p_channel: channel,
      p_purpose: "transactional",
      p_subject: channel === "email" ? subject : null,
      p_body: body,
      p_request_id: requestId,
    }
  );

  if (error) {
    complete(role, "draft_rejected", contact);
  }

  complete(role, "draft_created", contact);
}

export async function enqueueCommunication(form: FormData) {
  const role = getRole(form);

  const { supabase } =
    await requireCommunicationSession(role);

  const id = field(form, "communication_id");
  const contact = field(form, "contact_id");

  if (!isCommunicationId(id)) {
    complete(role, "invalid_message", contact);
  }

  const { error } = await supabase.rpc(
    "communication_enqueue",
    {
      p_communication_id: id,
      p_scheduled_at: new Date().toISOString(),
    }
  );

  if (error) {
    complete(role, "queue_rejected", contact);
  }

  complete(role, "message_queued", contact);
}

export async function cancelCommunication(form: FormData) {
  const role = getRole(form);

  const { supabase } =
    await requireCommunicationSession(role);

  const id = field(form, "communication_id");
  const contact = field(form, "contact_id");

  if (!isCommunicationId(id)) {
    complete(role, "invalid_message", contact);
  }

  const { error } = await supabase.rpc(
    "communication_cancel",
    {
      p_communication_id: id,
    }
  );

  if (error) {
    complete(role, "cancel_rejected", contact);
  }

  complete(role, "message_cancelled", contact);
}