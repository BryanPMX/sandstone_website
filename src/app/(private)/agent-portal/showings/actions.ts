"use server";

import { revalidatePath } from "next/cache";
import { syncShowingToGoogleBestEffort } from "@/lib/google-calendar/connection";
import { fetchPropertyCardById } from "@/services/listings.service";
import { requireAssignedClient, isClientUuid } from "@/lib/supabase/agent-clients";

async function requireShowing(
  clientId: string,
  showingId: string
) {
  const session = await requireAssignedClient(clientId);

  if (!isClientUuid(showingId)) {
    throw new Error("Invalid showing.");
  }

  const { data, error } = await session.supabase
    .from("showing_requests")
    .select("id, user_id, status, confirmed_at, updated_at")
    .eq("id", showingId)
    .eq("user_id", clientId)
    .maybeSingle();

  if (error || !data) {
    throw new Error("Showing unavailable.");
  }

  return { ...session, showing: data };
}

function refresh(clientId: string) {
  revalidatePath("/agent-portal");
  revalidatePath("/agent-portal/showings");
  revalidatePath("/agent-portal/calendar");
  revalidatePath(`/agent-portal/clients/${clientId}`);
  revalidatePath("/portal");
  revalidatePath("/portal/showings");
}

export async function updateShowing(
  clientId: string,
  showingId: string,
  operation: string,
  formData: FormData
) {
  const { supabase, showing } =
    await requireShowing(clientId, showingId);

  const updates: {
    status: string;
    confirmed_at?: string;
  } = { status: showing.status };

  if (
    operation === "confirm" ||
    operation === "reschedule"
  ) {
    if (
      (operation === "confirm" && showing.status !== "pending") ||
      (operation === "reschedule" && showing.status !== "confirmed")
    ) {
      throw new Error("Invalid showing transition.");
    }

    const raw = formData.get("appointment");

    if (
      typeof raw !== "string" ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(raw)
    ) {
      throw new Error("Select a valid appointment time.");
    }

    const date = new Date(raw);

    if (
      !Number.isFinite(date.getTime()) ||
      date.getTime() <= Date.now()
    ) {
      throw new Error("Appointment must be in the future.");
    }

    updates.status = "confirmed";
    updates.confirmed_at = date.toISOString();

  } else if (
    operation === "decline" &&
    showing.status === "pending"
  ) {
    updates.status = "declined";

  } else if (
    operation === "cancel" &&
    showing.status === "confirmed"
  ) {
    updates.status = "cancelled";

  } else if (
    operation === "complete" &&
    showing.status === "confirmed"
  ) {
    if (
      !showing.confirmed_at ||
      new Date(showing.confirmed_at).getTime() > Date.now()
    ) {
      throw new Error("Showing cannot be completed yet.");
    }

    updates.status = "completed";

  } else {
    throw new Error("Invalid showing operation.");
  }

  const { data, error } = await supabase
    .from("showing_requests")
    .update(updates)
    .eq("id", showingId)
    .eq("user_id", clientId)
    .eq("status", showing.status)
    .eq("updated_at", showing.updated_at)
    .select("id")
    .maybeSingle();

  if (error || !data) {
    throw new Error("Showing changed or is no longer accessible.");
  }

  if (["confirm", "reschedule", "cancel"].includes(operation)) {
    await syncShowingToGoogleBestEffort(clientId, showingId);
  }

  refresh(clientId);
}

export async function addShowingNote(
  clientId: string,
  showingId: string,
  formData: FormData
) {
  const { supabase } =
    await requireShowing(clientId, showingId);

  const raw = formData.get("body");
  const body = typeof raw === "string" ? raw.trim() : "";

  if (!body || body.length > 10000) {
    throw new Error("Enter a valid showing note.");
  }

  const { error } = await supabase
    .from("agent_showing_notes")
    .insert({
      showing_id: showingId,
      body,
    });

  if (error) {
    throw new Error("Unable to save private showing note.");
  }

  refresh(clientId);
}

export async function deleteShowingNote(
  clientId: string,
  showingId: string,
  noteId: string,
  formData: FormData
) {
  const { supabase, user } =
    await requireShowing(clientId, showingId);

  if (
    !isClientUuid(noteId) ||
    formData.get("confirm") !== "on"
  ) {
    throw new Error("Confirm note removal.");
  }

  const { data, error } = await supabase
    .from("agent_showing_notes")
    .delete()
    .eq("id", noteId)
    .eq("showing_id", showingId)
    .eq("author_id", user.id)
    .select("id")
    .maybeSingle();

  if (error || !data) {
    throw new Error("Unable to remove showing note.");
  }

  refresh(clientId);
}

export async function createShowing(formData: FormData) {
  const clientId = formData.get("client_id");

  if (typeof clientId !== "string" || !isClientUuid(clientId)) {
    throw new Error("Select an assigned client.");
  }

  const { supabase } = await requireAssignedClient(clientId);

  const rawListing = formData.get("listing");
  const rawAppointment = formData.get("appointment");

  if (typeof rawListing !== "string" || !rawListing.trim()) {
    throw new Error("Enter a valid Sandstone property link.");
  }

  let url: URL;

  try {
    url = new URL(
      rawListing.trim(),
      "https://www.sandstone.homes"
    );
  } catch {
    throw new Error("Invalid property link.");
  }

  if (
    url.protocol !== "https:" ||
    !["sandstone.homes", "www.sandstone.homes"].includes(url.hostname)
  ) {
    throw new Error("Use a Sandstone property link.");
  }

  const match = url.pathname.match(/^\/listings\/([^/]+)\/?$/);

  if (!match) {
    throw new Error("Use an individual property listing link.");
  }

  const listingId = decodeURIComponent(match[1]);
  const sparkId = url.searchParams.get("sparkId") ?? undefined;
  const source = url.searchParams.get("src");

  if (
    !listingId ||
    listingId.length > 200 ||
    /^demo-/i.test(listingId) ||
    (sparkId && sparkId.length > 200)
  ) {
    throw new Error("Invalid property identifier.");
  }

  if (
    typeof rawAppointment !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(rawAppointment)
  ) {
    throw new Error("Select a valid appointment time.");
  }

  const date = new Date(rawAppointment);
  const now = Date.now();

  if (
    !Number.isFinite(date.getTime()) ||
    date.getTime() <= now ||
    date.getTime() > now + 90 * 86400000
  ) {
    throw new Error("Schedule a future appointment within 90 days.");
  }

  const property = await fetchPropertyCardById(
    listingId,
    sparkId,
    source === "active" || source === "my" ? source : undefined
  );

  if (
    !property ||
    property.routeId !== listingId ||
    (sparkId && property.sparkId !== sparkId)
  ) {
    throw new Error("Property is currently unavailable.");
  }

  const appointment = date.toISOString();

  const { data, error } = await supabase
    .from("showing_requests")
    .insert({
      user_id: clientId,
      listing_id: property.routeId,
      spark_id: property.sparkId ?? null,
      listing_source: property.sparkSource ?? null,
      requested_at: appointment,
      confirmed_at: appointment,
      status: "confirmed",
    })
    .select("id")
    .single();

  if (error?.code === "23505") {
    throw new Error("This client already has an active showing for this property.");
  }

  if (error || !data) {
    throw new Error("Unable to schedule showing.");
  }

  await syncShowingToGoogleBestEffort(clientId, data.id);

  refresh(clientId);
}
