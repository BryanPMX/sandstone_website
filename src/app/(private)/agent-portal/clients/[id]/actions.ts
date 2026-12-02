"use server";

import { revalidatePath } from "next/cache";
import {
  requireAssignedClient,
  isClientUuid,
} from "@/lib/supabase/agent-clients";

function field(form: FormData, name: string) {
  const value = form.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function noteFields(form: FormData) {
  const title = field(form, "title");
  const body = field(form, "body");
  const category = field(form, "category") || "general";

  if (!title || title.length > 200 || !body || body.length > 10000) {
    throw new Error("Invalid note title or content.");
  }

  if (![
    "general",
    "financing",
    "property_preferences",
    "negotiations",
    "follow_up",
  ].includes(category)) {
    throw new Error("Invalid note category.");
  }

  return {
    title,
    body,
    category,
    pinned: form.get("pinned") === "on",
  };
}

export async function createPrivateNote(
  clientId: string,
  form: FormData
) {
  const { supabase, user } = await requireAssignedClient(clientId);

  const { error } = await supabase
    .from("client_private_notes")
    .insert({
      client_id: clientId,
      author_id: user.id,
      ...noteFields(form),
    });

  if (error) {
    throw new Error("Unable to save private note.");
  }

  revalidatePath(`/agent-portal/clients/${clientId}`);
  revalidatePath(`/agent-portal/clients/${clientId}/history`);
}

export async function updatePrivateNote(
  clientId: string,
  noteId: string,
  form: FormData
) {
  const { supabase, user } = await requireAssignedClient(clientId);

  if (!isClientUuid(noteId)) {
    throw new Error("Invalid note.");
  }

  const { data, error } = await supabase
    .from("client_private_notes")
    .update(noteFields(form))
    .eq("id", noteId)
    .eq("client_id", clientId)
    .eq("author_id", user.id)
    .select("id")
    .maybeSingle();

  if (error || !data) {
    throw new Error("Unable to update private note.");
  }

  revalidatePath(`/agent-portal/clients/${clientId}`);
  revalidatePath(`/agent-portal/clients/${clientId}/history`);
}

export async function deletePrivateNote(
  clientId: string,
  noteId: string,
  form: FormData
) {
  const { supabase, user } = await requireAssignedClient(clientId);

  if (!isClientUuid(noteId) || form.get("confirm") !== "on") {
    throw new Error("Confirm note deletion.");
  }

  const { data, error } = await supabase
    .from("client_private_notes")
    .delete()
    .eq("id", noteId)
    .eq("client_id", clientId)
    .eq("author_id", user.id)
    .select("id")
    .maybeSingle();

  if (error || !data) {
    throw new Error("Unable to delete private note.");
  }

  revalidatePath(`/agent-portal/clients/${clientId}`);
  revalidatePath(`/agent-portal/clients/${clientId}/history`);
}

function propertyFields(form: FormData) {
  const streetAddress = field(form, "street_address");
  const unit = field(form, "unit");
  const city = field(form, "city");
  const state = field(form, "state").toUpperCase();
  const postalCode = field(form, "postal_code");
  const propertyType = field(form, "property_type");
  const purpose = field(form, "purpose");
  const notes = field(form, "notes");
  const rawValue = field(form, "estimated_value");

  const estimatedValue = rawValue ? Number(rawValue) : null;

  if (
    !streetAddress ||
    streetAddress.length > 300 ||
    unit.length > 100 ||
    !city ||
    city.length > 100 ||
    !/^[A-Z]{2}$/.test(state) ||
    !/^\d{5}(-\d{4})?$/.test(postalCode) ||
    notes.length > 10000
  ) {
    throw new Error("Invalid property information.");
  }

  if (![
    "single_family",
    "condo",
    "townhouse",
    "land",
    "commercial",
    "other",
  ].includes(propertyType)) {
    throw new Error("Invalid property type.");
  }

  if (!["buying", "selling", "owned"].includes(purpose)) {
    throw new Error("Invalid property purpose.");
  }

  if (
    estimatedValue !== null &&
    (!Number.isFinite(estimatedValue) ||
      estimatedValue < 0 ||
      estimatedValue >= 1000000000000)
  ) {
    throw new Error("Invalid estimated value.");
  }

  return {
    street_address: streetAddress,
    unit: unit || null,
    city,
    state,
    postal_code: postalCode,
    property_type: propertyType,
    purpose,
    estimated_value: estimatedValue,
    notes: notes || null,
  };
}

export async function createManualProperty(
  clientId: string,
  form: FormData
) {
  const { supabase } = await requireAssignedClient(clientId);

  const { error } = await supabase
    .from("client_properties")
    .insert({
      client_id: clientId,
      source: "manual",
      ...propertyFields(form),
    });

  if (error) {
    throw new Error("Unable to save property.");
  }

  revalidatePath(`/agent-portal/clients/${clientId}`);
}

export async function updateClientProperty(
  clientId: string,
  propertyId: string,
  form: FormData
) {
  const { supabase } = await requireAssignedClient(clientId);

  if (!isClientUuid(propertyId)) {
    throw new Error("Invalid property.");
  }

  const { data, error } = await supabase
    .from("client_properties")
    .update(propertyFields(form))
    .eq("id", propertyId)
    .eq("client_id", clientId)
    .select("id")
    .maybeSingle();

  if (error || !data) {
    throw new Error("Unable to update property.");
  }

  revalidatePath(`/agent-portal/clients/${clientId}`);
}