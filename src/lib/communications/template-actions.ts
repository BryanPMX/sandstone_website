"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

import { requireOwnerSession } from "@/lib/supabase/owner-session";

import { isCommunicationId } from "./portal-data";

import {
  contactTemplateVariables,
  findContactTemplateVariables,
} from "./template-library";

const base = "/owner-portal/communications/templates";

function field(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function finish(notice: string): never {
  revalidatePath(base);
  revalidatePath("/owner-portal/communications/compose");
  revalidatePath("/agent-portal/communications/compose");

  redirect(`${base}?notice=${notice}`);
}

export async function saveCommunicationTemplate(form: FormData) {
  const { supabase } = await requireOwnerSession();

  const id = field(form, "id");
  const version = Number(field(form, "version"));
  const name = field(form, "name");
  const key = field(form, "template_key");
  const channel = field(form, "channel");
  const subject = field(form, "subject");
  const body = field(form, "body");
  const active = field(form, "active") === "on";

  const variables = findContactTemplateVariables(
    `${subject}\n${body}`
  );

  const allowed = new Set<string>(contactTemplateVariables);

  const remaining = `${subject}\n${body}`.replace(
    /\{\{\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\}\}/g,
    ""
  );

  if (
    (id && !isCommunicationId(id)) ||
    (id && (!Number.isSafeInteger(version) || version < 1)) ||
    !name ||
    name.length > 150 ||
    !/^[a-z][a-z0-9_]{1,79}$/.test(key) ||
    !["email", "sms"].includes(channel) ||
    !body ||
    body.length > (channel === "sms" ? 1600 : 100000) ||
    (channel === "email" &&
      (!subject || subject.length > 500 || /[\r\n]/.test(subject))) ||
    variables.some(variable => !allowed.has(variable)) ||
    /\{\{|\}\}/.test(remaining)
  ) {
    finish("invalid_template");
  }

  const { error } = await supabase.rpc(
    "communication_save_template",
    {
      p_id: id || null,
      p_expected_version: id ? version : null,
      p_name: name,
      p_key: key,
      p_channel: channel,
      p_purpose: "transactional",
      p_subject: channel === "email" ? subject : null,
      p_body: body,
      p_variables: variables,
      p_active: active,
    }
  );

  if (error) {
    finish("template_rejected");
  }

  finish("template_saved");
}