"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireOwnerSession } from "@/lib/supabase/owner-session";
import { isAutomationId } from "./types";

const base = "/owner-portal/automation";

function field(form: FormData, key: string) {
  const value = form.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function finish(path: string, notice: string): never {
  revalidatePath(base);
  revalidatePath(path);
  redirect(`${path}?notice=${notice}`);
}

export async function activateWorkflow(form: FormData) {
  const { supabase } = await requireOwnerSession();

  const id = field(form, "workflow_id");
  const revision = Number(field(form, "revision"));

  if (
    !isAutomationId(id) ||
    !Number.isSafeInteger(revision) ||
    revision < 1 ||
    field(form, "confirmation") !== "ACTIVATE"
  ) {
    finish(base, "invalid");
  }

  const { error } = await supabase.rpc(
    "automation_activate_workflow",
    {
      p_workflow_id: id,
      p_expected_revision: revision,
    },
  );

  finish(
    `${base}/${id}`,
    error ? "rejected" : "activated",
  );
}

export async function enrollContact(form: FormData) {
  const { supabase } = await requireOwnerSession();

  const workflowId = field(form, "workflow_id");
  const contactId = field(form, "contact_id");
  const requestId = field(form, "request_id");

  if (
    !isAutomationId(workflowId) ||
    !isAutomationId(contactId) ||
    !isAutomationId(requestId) ||
    field(form, "confirmation") !== "ENROLL"
  ) {
    finish(`${base}/enrollments`, "invalid");
  }

  const { data, error } = await supabase.rpc(
    "automation_manual_enrollment",
    {
      p_workflow_id: workflowId,
      p_contact_id: contactId,
      p_request_id: requestId,
    },
  );

  finish(
    `${base}/enrollments`,
    error || !data ? "rejected" : "enrolled",
  );
}

export async function cancelEnrollment(form: FormData) {
  const { supabase } = await requireOwnerSession();

  const id = field(form, "enrollment_id");
  const reason = field(form, "reason");

  if (
    !isAutomationId(id) ||
    reason.length < 3 ||
    reason.length > 500 ||
    field(form, "confirmation") !== "CANCEL"
  ) {
    finish(`${base}/enrollments`, "invalid");
  }

  const { error } = await supabase.rpc(
    "automation_cancel_enrollment",
    {
      p_enrollment_id: id,
      p_reason: reason,
    },
  );

  finish(
    `${base}/enrollments`,
    error ? "rejected" : "cancelled",
  );
}

export async function updateAutomationSettings(form: FormData) {
  const { supabase } = await requireOwnerSession();

  const maxJobs = Number(field(form, "max_jobs_per_run"));
  const hourlyLimit = Number(field(form, "hourly_execution_limit"));

  if (
    !Number.isSafeInteger(maxJobs) ||
    maxJobs < 1 ||
    maxJobs > 100 ||
    !Number.isSafeInteger(hourlyLimit) ||
    hourlyLimit < 1 ||
    hourlyLimit > 10000
  ) {
    finish(`${base}/settings`, "invalid");
  }

  const { error } = await supabase.rpc(
    "automation_update_safe_settings",
    {
      p_max_jobs_per_run: maxJobs,
      p_hourly_execution_limit: hourlyLimit,
    },
  );

  finish(
    `${base}/settings`,
    error ? "rejected" : "saved",
  );
}

export async function emergencyShutdown(form: FormData) {
  const { supabase } = await requireOwnerSession();

  if (field(form, "confirmation") !== "SHUTDOWN") {
    finish(`${base}/settings`, "invalid");
  }

  const { error } = await supabase.rpc(
    "automation_emergency_shutdown",
  );

  finish(
    `${base}/settings`,
    error ? "rejected" : "shutdown",
  );
}