"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireOwnerSession } from "@/lib/supabase/owner-session";

const base = "/owner-portal/communications/suppressions";

function field(form: FormData, name: string) {
  const value = form.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function complete(notice: string): never {
  revalidatePath(base);
  revalidatePath("/owner-portal/communications");
  revalidatePath("/owner-portal/communications/consent");

  redirect(`${base}?notice=${encodeURIComponent(notice)}`);
}

export async function addManualSuppression(form: FormData) {
  const { supabase } = await requireOwnerSession();

  const channel = field(form, "channel");
  const destination = field(form, "destination");
  const scope = field(form, "scope");
  const note = field(form, "note");

  if (
    !["email", "sms"].includes(channel) ||
    !["all", "marketing"].includes(scope) ||
    destination.length < 3 ||
    destination.length > 254 ||
    note.length < 3 ||
    note.length > 500 ||
    form.get("confirmation") !== "yes"
  ) {
    complete("invalid_request");
  }

  const { error } = await supabase.rpc(
    "communication_add_manual_suppression",
    {
      p_channel: channel,
      p_destination: destination,
      p_scope: scope,
      p_note: note,
    }
  );

  complete(error ? "request_rejected" : "suppression_added");
}

export async function liftManualSuppression(form: FormData) {
  const { supabase } = await requireOwnerSession();

  const id = field(form, "suppression_id");
  const note = field(form, "note");

  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ||
    note.length < 10 ||
    note.length > 500 ||
    form.get("confirmation") !== "yes"
  ) {
    complete("invalid_request");
  }

  const { error } = await supabase.rpc(
    "communication_lift_manual_suppression",
    {
      p_suppression_id: id,
      p_note: note,
    }
  );

  complete(error ? "request_rejected" : "suppression_lifted");
}