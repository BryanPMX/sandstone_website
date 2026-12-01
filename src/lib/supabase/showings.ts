import "server-only";

import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

export type ShowingStatus =
  | "pending"
  | "confirmed"
  | "declined"
  | "cancelled"
  | "completed";

export type ShowingRequest = {
  id: string;
  listing_id: string;
  spark_id: string | null;
  listing_source: "active" | "my" | "rental" | null;
  requested_at: string;
  confirmed_at: string | null;
  client_notes: string | null;
  status: ShowingStatus;
  created_at: string;
  updated_at: string;
};

export const getShowingContext = cache(async () => {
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

export const getShowingRequests = cache(
  async (): Promise<ShowingRequest[]> => {
    const context = await getShowingContext();

    if (!context) {
      throw new Error("Authentication required.");
    }

    const { data, error } = await context.supabase
      .from("showing_requests")
      .select(
        "id, listing_id, spark_id, listing_source, requested_at, confirmed_at, client_notes, status, created_at, updated_at"
      )
      .eq("user_id", context.user.id)
      .order("created_at", { ascending: false });

    if (error) {
      throw new Error("Unable to load showing requests.");
    }

    return (data ?? []) as ShowingRequest[];
  }
);

export const getUpcomingShowingCount = cache(
  async (): Promise<number> => {
    const context = await getShowingContext();

    if (!context) {
      throw new Error("Authentication required.");
    }

    const { count, error } = await context.supabase
      .from("showing_requests")
      .select("id", {
        count: "exact",
        head: true,
      })
      .eq("user_id", context.user.id)
      .eq("status", "confirmed")
      .gte("confirmed_at", new Date().toISOString());

    if (error) {
      throw new Error("Unable to count upcoming showings.");
    }

    return count ?? 0;
  }
);

export const getPendingShowingCount = cache(
  async (): Promise<number> => {
    const context = await getShowingContext();

    if (!context) {
      throw new Error("Authentication required.");
    }

    const { count, error } = await context.supabase
      .from("showing_requests")
      .select("id", {
        count: "exact",
        head: true,
      })
      .eq("user_id", context.user.id)
      .eq("status", "pending");

    if (error) {
      throw new Error("Unable to count pending showings.");
    }

    return count ?? 0;
  }
);