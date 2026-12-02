"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireOwnerSession } from "@/lib/supabase/owner-session";

const base = "/owner-portal/crm/bulk";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function prepareBulkArchive(form: FormData) {
  const { supabase } = await requireOwnerSession();

  const contacts = form.getAll("contact_id");
  const reason = form.get("reason");

  if (
    contacts.length < 1 ||
    contacts.length > 100 ||
    contacts.some(
      value => typeof value !== "string" ||
        !uuidPattern.test(value)
    ) ||
    new Set(contacts).size !== contacts.length ||
    typeof reason !== "string" ||
    reason.trim().length < 5 ||
    reason.trim().length > 500
  ) {
    redirect(`${base}?result=invalid`);
  }

  const { data, error } = await supabase.rpc(
    "crm_prepare_bulk_archive",
    {
      p_contact_ids: contacts,
      p_reason: reason.trim(),
    }
  );

  if (error || typeof data !== "string") {
    redirect(
      `${base}?result=${
        error?.code === "40001" ? "conflict" : "error"
      }`
    );
  }

  revalidatePath(base);
  redirect(`${base}/${data}?result=prepared`);
}

export async function cancelBulkRequest(form: FormData) {
  const { supabase } = await requireOwnerSession();

  const id = form.get("request_id");
  const revision = form.get("revision");

  if (
    typeof id !== "string" ||
    !uuidPattern.test(id) ||
    typeof revision !== "string" ||
    !/^[1-9][0-9]{0,15}$/.test(revision) ||
    !Number.isSafeInteger(Number(revision))
  ) {
    redirect(`${base}?result=invalid`);
  }

  const { error } = await supabase.rpc(
    "crm_cancel_bulk_request",
    {
      p_request_id: id,
      p_expected_revision: Number(revision),
    }
  );

  revalidatePath(base);
  revalidatePath(`${base}/${id}`);

  redirect(
    `${base}/${id}?result=${
      error
        ? error.code === "40001" ? "conflict" : "error"
        : "cancelled"
    }`
  );
}