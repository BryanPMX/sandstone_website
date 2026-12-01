"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

import { requireOwnerSession } from "@/lib/supabase/owner-session";

const base = "/owner-portal/communications/settings";

function complete(notice: string): never {
  revalidatePath(base);
  revalidatePath("/owner-portal/communications");
  revalidatePath("/agent-portal/communications");

  redirect(`${base}?notice=${notice}`);
}

export async function updateCommunicationRateLimit(form: FormData) {
  const { supabase } = await requireOwnerSession();

  const raw = form.get("hourly_limit");

  if (
    typeof raw !== "string" ||
    !/^\d{1,5}$/.test(raw)
  ) {
    complete("invalid_limit");
  }

  const limit = Number(raw);

  if (!Number.isInteger(limit) || limit < 1 || limit > 10000) {
    complete("invalid_limit");
  }

  const { error } = await supabase.rpc(
    "communication_update_safe_settings",
    {
      p_hourly_limit: limit,
    }
  );

  if (error) {
    complete("settings_rejected");
  }

  complete("settings_saved");
}

export async function emergencyCommunicationShutdown(
  form: FormData
) {
  const { supabase } = await requireOwnerSession();

  if (form.get("confirmation") !== "DISABLE") {
    complete("confirmation_required");
  }

  const { error } = await supabase.rpc(
    "communication_emergency_shutdown"
  );

  if (error) {
    complete("shutdown_rejected");
  }

  complete("shutdown_complete");
}