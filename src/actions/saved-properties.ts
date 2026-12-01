"use server";

import { revalidatePath } from "next/cache";
import {
  getSavedPropertiesContext,
} from "@/lib/supabase/saved-properties";
import {
  fetchPropertyCardById,
} from "@/services/listings.service";

type SavedPropertyResult = {
  success: boolean;
  saved?: boolean;
  requiresLogin?: boolean;
  message?: string;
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

function refreshSavedProperties() {
  revalidatePath("/portal");
  revalidatePath("/portal/saved-properties");
}

export async function saveProperty(
  listingId: string,
  sparkId?: string,
  source?: string
): Promise<SavedPropertyResult> {
  try {
    const context = await getSavedPropertiesContext();

    if (!context) {
      return {
        success: false,
        requiresLogin: true,
        message: "Please sign in to save properties.",
      };
    }

    if (
      !isValidIdentifier(listingId) ||
      (sparkId !== undefined && !isValidIdentifier(sparkId)) ||
      (source !== undefined &&
        !["active", "my", "rental"].includes(source))
    ) {
      return {
        success: false,
        message: "Invalid property identifier.",
      };
    }

    const sourceHint =
      source === "active" || source === "my"
        ? source
        : undefined;

    const property = await fetchPropertyCardById(
      listingId,
      sparkId,
      sourceHint
    );

    if (
      !property ||
      !isValidIdentifier(property.routeId) ||
      property.routeId !== listingId ||
      (sparkId && property.sparkId !== sparkId)
    ) {
      return {
        success: false,
        message: "This property is currently unavailable.",
      };
    }

    const { error } = await context.supabase
      .from("saved_properties")
      .insert({
        listing_id: property.routeId,
        spark_id: property.sparkId ?? null,
        listing_source: property.sparkSource ?? null,
      });

    if (error && error.code !== "23505") {
      return {
        success: false,
        message: "Unable to save this property. Please try again.",
      };
    }

    refreshSavedProperties();

    return {
      success: true,
      saved: true,
    };
  } catch {
    return {
      success: false,
      message: "Unable to save this property. Please try again.",
    };
  }
}

export async function removeSavedProperty(
  listingId: string
): Promise<SavedPropertyResult> {
  try {
    const context = await getSavedPropertiesContext();

    if (!context) {
      return {
        success: false,
        requiresLogin: true,
        message: "Please sign in to manage saved properties.",
      };
    }

    if (!isValidIdentifier(listingId)) {
      return {
        success: false,
        message: "Invalid property identifier.",
      };
    }

    const { error } = await context.supabase
      .from("saved_properties")
      .delete()
      .eq("user_id", context.user.id)
      .eq("listing_id", listingId);

    if (error) {
      return {
        success: false,
        message: "Unable to remove this property.",
      };
    }

    refreshSavedProperties();

    return {
      success: true,
      saved: false,
    };
  } catch {
    return {
      success: false,
      message: "Unable to remove this property.",
    };
  }
}

export async function getSavedPropertyStatus(
  listingId: string
): Promise<SavedPropertyResult> {
  try {
    const context = await getSavedPropertiesContext();

    if (!context) {
      return {
        success: false,
        requiresLogin: true,
      };
    }

    if (!isValidIdentifier(listingId)) {
      return { success: false };
    }

    const { data, error } = await context.supabase
      .from("saved_properties")
      .select("listing_id")
      .eq("user_id", context.user.id)
      .eq("listing_id", listingId)
      .maybeSingle();

    if (error) {
      return { success: false };
    }

    return {
      success: true,
      saved: Boolean(data),
    };
  } catch {
    return { success: false };
  }
}