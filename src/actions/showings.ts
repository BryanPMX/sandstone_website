"use server";

import { revalidatePath } from "next/cache";
import { getShowingContext } from "@/lib/supabase/showings";
import { fetchPropertyCardById } from "@/services/listings.service";

type ShowingResult = {
  success: boolean;
  requiresLogin?: boolean;
  message: string;
};

type ShowingInput = {
  listingId: string;
  sparkId?: string;
  source?: string;
  requestedAt: string;
  notes?: string;
};

function isValidIdentifier(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length >= 1 &&
    value.length <= 200 &&
    value === value.trim() &&
    !/^demo-/i.test(value)
  );
}

function refreshShowings() {
  revalidatePath("/portal");
  revalidatePath("/portal/showings");
}

export async function requestShowing(
  input: ShowingInput
): Promise<ShowingResult> {
  try {
    const context = await getShowingContext();

    if (!context) {
      return {
        success: false,
        requiresLogin: true,
        message: "Please sign in to request a showing.",
      };
    }

    if (
      !input ||
      !isValidIdentifier(input.listingId) ||
      (input.sparkId !== undefined &&
        !isValidIdentifier(input.sparkId)) ||
      (input.source !== undefined &&
        !["active", "my", "rental"].includes(input.source))
    ) {
      return {
        success: false,
        message: "Invalid property identifier.",
      };
    }

    if (
      typeof input.requestedAt !== "string" ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(
        input.requestedAt
      )
    ) {
      return {
        success: false,
        message: "Please select a valid appointment date and time.",
      };
    }

    const requestedTime = new Date(input.requestedAt);
    const now = Date.now();
    const maxTime = now + 90 * 24 * 60 * 60 * 1000;

    if (
      !Number.isFinite(requestedTime.getTime()) ||
      requestedTime.getTime() <= now ||
      requestedTime.getTime() > maxTime
    ) {
      return {
        success: false,
        message: "Please select a future appointment within 90 days.",
      };
    }

    if (
      input.notes !== undefined &&
      (typeof input.notes !== "string" ||
        input.notes.length > 1000)
    ) {
      return {
        success: false,
        message: "Notes must be 1,000 characters or fewer.",
      };
    }

    const sourceHint =
      input.source === "active" || input.source === "my"
        ? input.source
        : undefined;

    const property = await fetchPropertyCardById(
      input.listingId,
      input.sparkId,
      sourceHint
    );

    if (
      !property ||
      !isValidIdentifier(property.routeId) ||
      property.routeId !== input.listingId ||
      (input.sparkId && property.sparkId !== input.sparkId)
    ) {
      return {
        success: false,
        message: "This property is currently unavailable.",
      };
    }

    const { error } = await context.supabase
      .from("showing_requests")
      .insert({
        listing_id: property.routeId,
        spark_id: property.sparkId ?? null,
        listing_source: property.sparkSource ?? null,
        requested_at: requestedTime.toISOString(),
        client_notes: input.notes?.trim() || null,
      });

    if (error?.code === "23505") {
      return {
        success: false,
        message: "You already have an active showing request for this property.",
      };
    }

    if (error) {
      return {
        success: false,
        message: "Unable to submit your showing request. Please try again.",
      };
    }

    refreshShowings();

    return {
      success: true,
      message: "Showing request submitted. Your appointment is pending approval.",
    };
  } catch {
    return {
      success: false,
      message: "Unable to submit your showing request. Please try again.",
    };
  }
}

export async function cancelShowing(
  requestId: string
): Promise<ShowingResult> {
  try {
    const context = await getShowingContext();

    if (!context) {
      return {
        success: false,
        requiresLogin: true,
        message: "Please sign in to manage your showings.",
      };
    }

    if (
      typeof requestId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        requestId
      )
    ) {
      return {
        success: false,
        message: "Invalid showing request.",
      };
    }

    const { data, error } = await context.supabase
      .from("showing_requests")
      .update({ status: "cancelled" })
      .eq("id", requestId)
      .eq("user_id", context.user.id)
      .eq("status", "pending")
      .select("id")
      .maybeSingle();

    if (error) {
      return {
        success: false,
        message: "Unable to cancel your showing request. Please try again.",
      };
    }

    if (!data) {
      return {
        success: false,
        message: "This request is no longer available for cancellation. Refresh your showings and contact your agent if needed.",
      };
    }

    refreshShowings();

    return {
      success: true,
      message: "Showing request cancelled.",
    };
  } catch {
    return {
      success: false,
      message: "Unable to cancel your showing request.",
    };
  }
}