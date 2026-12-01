"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireOwnerSession } from "@/lib/supabase/owner-session";
import { isAutomationId } from "./types";
import { validateConditionConfiguration } from "./conditions";

const base = "/owner-portal/automation";

function field(form: FormData, key: string) {
  const value = form.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function revision(form: FormData) {
  const value = Number(field(form, "revision"));
  return Number.isSafeInteger(value) && value > 0
    ? value
    : null;
}

function finish(
  page: "segments" | "campaigns",
  notice: string,
): never {
  revalidatePath(base);
  revalidatePath(`${base}/segments`);
  revalidatePath(`${base}/campaigns`);
  redirect(`${base}/${page}?notice=${notice}`);
}

export async function saveSegment(form: FormData) {
  const { supabase } = await requireOwnerSession();

  const id = field(form, "id");
  const name = field(form, "name");
  const description = field(form, "description");
  const raw = field(form, "configuration");

  if (
    !name ||
    name.length > 150 ||
    description.length > 5000 ||
    raw.length > 32000 ||
    (id && (!isAutomationId(id) || !revision(form)))
  ) {
    finish("segments", "invalid");
  }

  let configuration: unknown;

  try {
    configuration = JSON.parse(raw);
  } catch {
    finish("segments", "invalid");
  }

  if (
    !validateConditionConfiguration(configuration) ||
    configuration.conditions.some(
      (condition) => !condition.field.startsWith("contact."),
    )
  ) {
    finish("segments", "invalid");
  }

  const { error } = await supabase.rpc(
    "automation_save_segment",
    {
      p_id: id || null,
      p_expected_revision: revision(form),
      p_name: name,
      p_description: description || null,
      p_configuration: configuration,
    },
  );

  finish("segments", error ? "rejected" : "saved");
}

export async function archiveSegment(form: FormData) {
  const { supabase } = await requireOwnerSession();
  const id = field(form, "id");

  if (
    !isAutomationId(id) ||
    !revision(form) ||
    field(form, "confirmation") !== "ARCHIVE"
  ) {
    finish("segments", "invalid");
  }

  const { error } = await supabase.rpc(
    "automation_archive_segment",
    {
      p_id: id,
      p_expected_revision: revision(form),
    },
  );

  finish("segments", error ? "rejected" : "archived");
}

export async function saveCampaign(form: FormData) {
  const { supabase } = await requireOwnerSession();

  const id = field(form, "id");
  const name = field(form, "name");
  const description = field(form, "description");
  const segmentId = field(form, "segment_id");
  const templateId = field(form, "template_id");
  const channel = field(form, "channel");

  if (
    !name ||
    name.length > 150 ||
    description.length > 5000 ||
    !isAutomationId(segmentId) ||
    !isAutomationId(templateId) ||
    !["email", "sms"].includes(channel) ||
    (id && (!isAutomationId(id) || !revision(form)))
  ) {
    finish("campaigns", "invalid");
  }

  const { data: template, error: templateError } = await supabase
    .from("communication_templates")
    .select("id,version")
    .eq("id", templateId)
    .eq("channel", channel)
    .eq("purpose", "marketing")
    .eq("active", true)
    .maybeSingle();

  if (templateError || !template) {
    finish("campaigns", "rejected");
  }

  const rawSchedule = field(form, "scheduled_at");
  let scheduledAt: string | null = null;

  if (rawSchedule) {
    const date = new Date(rawSchedule);

    if (
      !/Z$/.test(rawSchedule) ||
      !Number.isFinite(date.getTime()) ||
      date.getTime() < Date.now()
    ) {
      finish("campaigns", "invalid");
    }

    scheduledAt = date.toISOString();
  }

  const { error } = await supabase.rpc(
    "automation_save_campaign",
    {
      p_id: id || null,
      p_expected_revision: revision(form),
      p_name: name,
      p_description: description || null,
      p_segment_id: segmentId,
      p_channel: channel,
      p_template_id: templateId,
      p_template_version: template.version,
      p_scheduled_at: scheduledAt,
    },
  );

  finish("campaigns", error ? "rejected" : "saved");
}

export async function prepareCampaign(form: FormData) {
  const { supabase } = await requireOwnerSession();
  const id = field(form, "id");

  if (
    !isAutomationId(id) ||
    !revision(form) ||
    field(form, "confirmation") !== "PREPARE"
  ) {
    finish("campaigns", "invalid");
  }

  const { error } = await supabase.rpc(
    "automation_prepare_campaign",
    {
      p_id: id,
      p_expected_revision: revision(form),
    },
  );

  finish("campaigns", error ? "rejected" : "prepared");
}

export async function cancelCampaign(form: FormData) {
  const { supabase } = await requireOwnerSession();
  const id = field(form, "id");
  const reason = field(form, "reason");

  if (
    !isAutomationId(id) ||
    !revision(form) ||
    reason.length < 3 ||
    reason.length > 500 ||
    field(form, "confirmation") !== "CANCEL"
  ) {
    finish("campaigns", "invalid");
  }

  const { error } = await supabase.rpc(
    "automation_cancel_campaign",
    {
      p_id: id,
      p_expected_revision: revision(form),
      p_reason: reason,
    },
  );

  finish("campaigns", error ? "rejected" : "cancelled");
}

export async function archiveCampaign(form: FormData) {
  const { supabase } = await requireOwnerSession();
  const id = field(form, "id");

  if (
    !isAutomationId(id) ||
    !revision(form) ||
    field(form, "confirmation") !== "ARCHIVE"
  ) {
    finish("campaigns", "invalid");
  }

  const { error } = await supabase.rpc(
    "automation_archive_campaign",
    {
      p_id: id,
      p_expected_revision: revision(form),
    },
  );

  finish("campaigns", error ? "rejected" : "archived");
}