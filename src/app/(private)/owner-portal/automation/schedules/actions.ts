"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireOwnerSession } from "@/lib/supabase/owner-session";
import { isAutomationId } from "@/lib/automation/types";

const base = "/owner-portal/automation/schedules";

function field(form: FormData, key: string) {
  const value = form.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function finish(notice: string): never {
  revalidatePath(base);
  redirect(`${base}?notice=${notice}`);
}

export async function prepareSchedule(form: FormData) {
  const { supabase } = await requireOwnerSession();

  const version = field(form, "version_id");
  const type = field(form, "schedule_type");
  const rawStart = field(form, "starts_at");
  const rawInterval = field(form, "interval_minutes");

  if (
    !isAutomationId(version) ||
    !["once", "interval"].includes(type) ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(rawStart)
  ) {
    finish("invalid");
  }

  const start = new Date(`${rawStart}:00Z`);

  if (
    !Number.isFinite(start.getTime()) ||
    start.toISOString().slice(0, 16) !== rawStart ||
    start.getTime() <= Date.now()
  ) {
    finish("invalid");
  }

  const interval = type === "interval"
    ? Number(rawInterval)
    : null;

  if (
    interval !== null &&
    (
      !Number.isSafeInteger(interval) ||
      interval < 15 ||
      interval > 525600
    )
  ) {
    finish("invalid");
  }

  const { error } = await supabase.rpc(
    "automation_prepare_schedule",
    {
      p_version_id: version,
      p_schedule_type: type,
      p_starts_at: start.toISOString(),
      p_interval_minutes: interval,
    }
  );

  finish(error ? "rejected" : "saved");
}

export async function cancelSchedule(form: FormData) {
  const { supabase } = await requireOwnerSession();

  const id = field(form, "id");
  const revision = Number(field(form, "revision"));

  if (
    !isAutomationId(id) ||
    !Number.isSafeInteger(revision) ||
    revision < 1 ||
    field(form, "confirmation") !== "CANCEL"
  ) {
    finish("invalid");
  }

  const { error } = await supabase.rpc(
    "automation_cancel_schedule",
    {
      p_id: id,
      p_expected_revision: revision,
    }
  );

  finish(error ? "rejected" : "cancelled");
}