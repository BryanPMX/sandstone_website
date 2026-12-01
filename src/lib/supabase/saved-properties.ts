import "server-only";

import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

export type SavedProperty = {
  listing_id: string;
  spark_id: string | null;
  listing_source: "active" | "my" | "rental" | null;
  created_at: string;
};

export const getSavedPropertiesContext = cache(async () => {
  const supabase = await createClient();

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (
    error ||
    !user ||
    user.is_anonymous ||
    !user.email_confirmed_at
  ) {
    return null;
  }

  return { supabase, user };
});

export const getSavedProperties = cache(
  async (): Promise<SavedProperty[]> => {
    const context = await getSavedPropertiesContext();

    if (!context) {
      return [];
    }

    const { data, error } = await context.supabase
      .from("saved_properties")
      .select("listing_id, spark_id, listing_source, created_at")
      .eq("user_id", context.user.id)
      .order("created_at", { ascending: false });

    if (error) {
      throw new Error("Unable to load saved properties.");
    }

    return (data ?? []) as SavedProperty[];
  }
);

export const getSavedPropertyCount = cache(
  async (): Promise<number> => {
    const context = await getSavedPropertiesContext();

    if (!context) {
      return 0;
    }

    const { count, error } = await context.supabase
      .from("saved_properties")
      .select("listing_id", {
        count: "exact",
        head: true,
      })
      .eq("user_id", context.user.id);

    if (error) {
      throw new Error("Unable to count saved properties.");
    }

    return count ?? 0;
  }
);