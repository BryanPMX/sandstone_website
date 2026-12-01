"use server";

import { revalidatePath } from "next/cache";
import { requireAssignedClient } from "@/lib/supabase/agent-clients";

function refresh(clientId: string) {
  revalidatePath("/agent-portal");
  revalidatePath("/agent-portal/journeys");
  revalidatePath(`/agent-portal/clients/${clientId}`);
  revalidatePath("/portal");
  revalidatePath("/portal/journey");
}

export async function startJourney(
  clientId: string,
  formData: FormData
) {
  const { supabase } = await requireAssignedClient(clientId);

  const journeyType = formData.get("journeyType");

  if (
    journeyType !== "buying" &&
    journeyType !== "selling"
  ) {
    throw new Error("Select a valid journey type.");
  }

  const { error } = await supabase
    .from("client_journeys")
    .insert({
      user_id: clientId,
      journey_type: journeyType,
      completed_milestones: 0,
    });

  if (error) {
    throw new Error(
      "Unable to start journey. A journey may already exist."
    );
  }

  refresh(clientId);
}

export async function updateJourneyProgress(
  clientId: string,
  expectedProgress: number,
  direction: "advance" | "reopen",
  formData: FormData
) {
  const { supabase } = await requireAssignedClient(clientId);

  if (
    !Number.isInteger(expectedProgress) ||
    expectedProgress < 0 ||
    expectedProgress > 5 ||
    !["advance", "reopen"].includes(direction)
  ) {
    throw new Error("Invalid milestone operation.");
  }

  if (
    direction === "reopen" &&
    formData.get("confirm") !== "on"
  ) {
    throw new Error("Confirm milestone correction.");
  }

  const nextProgress =
    expectedProgress + (direction === "advance" ? 1 : -1);

  if (nextProgress < 0 || nextProgress > 5) {
    throw new Error("Invalid milestone progress.");
  }

  const { data, error } = await supabase
    .from("client_journeys")
    .update({
      completed_milestones: nextProgress,
    })
    .eq("user_id", clientId)
    .eq("completed_milestones", expectedProgress)
    .select("user_id")
    .maybeSingle();

  if (error || !data) {
    throw new Error(
      "Journey progress changed or is no longer accessible."
    );
  }

  refresh(clientId);
}