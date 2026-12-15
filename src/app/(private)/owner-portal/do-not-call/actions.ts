"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireOwnerSession } from "@/lib/supabase/owner-session";
import { normalizePhoneNumber } from "@/lib/communications/phone";

const base = "/owner-portal/do-not-call";

function field(form: FormData, name: string) {
  const value = form.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function finish(notice: string): never {
  revalidatePath(base);
  revalidatePath("/owner-portal/crm");
  redirect(`${base}?notice=${encodeURIComponent(notice)}`);
}

export async function addRestriction(form: FormData) {
  const { supabase } = await requireOwnerSession();

  const phone = normalizePhoneNumber(field(form, "phone"));
  const name = field(form, "name");
  const reason = field(form, "reason");

  if (
    !phone ||
    name.length > 200 ||
    reason.length < 3 ||
    reason.length > 1000 ||
    form.get("confirm") !== "yes"
  ) {
    finish("invalid");
  }

  const { error } = await supabase.rpc("dnc_add_manual", {
    p_phone: phone,
    p_contact_name: name,
    p_reason: reason,
  });

  finish(error ? "failed" : "added");
}

export async function releaseRestriction(form: FormData) {
  const { supabase } = await requireOwnerSession();

  const id = field(form, "id");
  const reason = field(form, "reason");

  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ||
    reason.length < 10 ||
    reason.length > 1000 ||
    form.get("confirm") !== "yes"
  ) {
    finish("invalid");
  }

  const { error } = await supabase.rpc("dnc_release_manual", {
    p_entry_id: id,
    p_reason: reason,
  });

  finish(error ? "failed" : "released");
}

export async function checkPhone(form: FormData) {
  const { supabase } = await requireOwnerSession();
  const phone = normalizePhoneNumber(field(form, "phone"));

  if (!phone) finish("invalid");

  const { data, error } = await supabase.rpc("dnc_check_phone", {
    p_phone: phone,
  });

  if (error || typeof data !== "boolean") {
    finish("check_failed");
  }

  finish(data ? "blocked" : "not_listed");
}