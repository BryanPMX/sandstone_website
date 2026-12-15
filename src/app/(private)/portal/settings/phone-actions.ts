"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireClientCommunicationSession } from "@/lib/supabase/communication";
import { normalizePhoneNumber } from "@/lib/communications/phone";

export async function savePhonePreference(form: FormData) {
  const { supabase } = await requireClientCommunicationSession();

  const rawPhone = form.get("phone");
  const preference = form.get("preference");

  const phone = typeof rawPhone === "string"
    ? normalizePhoneNumber(rawPhone)
    : null;

  if (
    !phone ||
    (preference !== "allow" && preference !== "deny")
  ) {
    redirect("/portal/settings?phone_notice=invalid");
  }

  const { error } = await supabase.rpc(
    "dnc_set_client_preference",
    {
      p_phone: phone,
      p_preference: preference,
    }
  );

  revalidatePath("/portal/settings");
  revalidatePath("/owner-portal/do-not-call");

  redirect(
    `/portal/settings?phone_notice=${error ? "failed" : "saved"}`
  );
}