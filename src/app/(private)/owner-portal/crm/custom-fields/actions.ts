"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireOwnerSession } from "@/lib/supabase/owner-session";

const base = "/owner-portal/crm/custom-fields";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function read(form: FormData, key: string) {
  const value = form.get(key);

  return typeof value === "string" ? value : "";
}

function validVersion(value: string) {
  return value.length <= 100 &&
    Number.isFinite(Date.parse(value));
}

export async function manageCustomField(form: FormData) {
  const { supabase } = await requireOwnerSession();

  const operation = read(form, "operation");
  const id = read(form, "field_id");
  const version = read(form, "version");

  if (!["create", "activate", "deactivate"].includes(operation)) {
    redirect(`${base}?result=invalid`);
  }

  if (
    operation !== "create" &&
    (!uuidPattern.test(id) || !validVersion(version))
  ) {
    redirect(`${base}?result=invalid`);
  }

  const data = operation === "create"
    ? {
        field_key: read(form, "field_key"),
        label: read(form, "label"),
        description: read(form, "description"),
        field_type: read(form, "field_type"),
      }
    : {};

  const { error } = await supabase.rpc(
    "crm_manage_custom_field",
    {
      p_operation: operation,
      p_field_id: operation === "create" ? null : id,
      p_expected_updated_at:
        operation === "create" ? null : version,
      p_data: data,
    }
  );

  if (error) {
    const result =
      error.code === "40001" ? "conflict" :
      error.code === "23505" ? "duplicate" :
      "error";

    redirect(`${base}?result=${result}`);
  }

  revalidatePath(base);
  redirect(`${base}?result=saved`);
}

export async function manageCustomFieldValue(form: FormData) {
  const { supabase } = await requireOwnerSession();

  const operation = read(form, "operation");
  const contact = read(form, "contact_id");
  const field = read(form, "field_id");
  const version = read(form, "version");
  const value = read(form, "value");

  if (
    !uuidPattern.test(contact) ||
    !uuidPattern.test(field) ||
    !["save", "remove"].includes(operation) ||
    (version && !validVersion(version)) ||
    value.length > 4000
  ) {
    redirect(`${base}?result=invalid`);
  }

  const { error } = await supabase.rpc(
    "crm_manage_custom_field_value",
    {
      p_operation: operation,
      p_contact_id: contact,
      p_field_id: field,
      p_expected_updated_at: version || null,
      p_value: operation === "remove" ? null : value,
    }
  );

  const result = error
    ? error.code === "40001" ? "conflict" : "error"
    : "saved";

  revalidatePath(base);
  revalidatePath(`/owner-portal/crm/contacts/${contact}`);

  redirect(`${base}?contact=${contact}&result=${result}`);
}