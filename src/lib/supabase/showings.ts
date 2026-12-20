import "server-only";

import { cache } from "react";
import { hasAccountAccess } from "@/lib/supabase/account-access";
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

  if (!(await hasAccountAccess(supabase))) {
    return null;
  }

  const { data: role, error: roleError } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();

  if (roleError || role?.role !== "client") {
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
      .in("status", ["confirmed", "completed", "cancelled"])
      .not("confirmed_at", "is", null)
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

export const SHOWINGS_PAGE_SIZE = 12;

export type ShowingFilter = ShowingStatus | "all";

export type ShowingSort =
  | "newest"
  | "oldest"
  | "appointment";

export type ShowingPage = {
  items: ShowingRequest[];
  total: number;
  page: number;
  pageCount: number;
};

export async function getShowingPage({
  status = "all",
  sort = "newest",
  page = 1,
}: {
  status?: ShowingFilter;
  sort?: ShowingSort;
  page?: number;
} = {}): Promise<ShowingPage> {
  const context = await getShowingContext();

  if (!context) {
    throw new Error("Authentication required.");
  }

  function filteredQuery() {
    let request = context!.supabase
      .from("showing_requests")
      .select(
        "id, listing_id, spark_id, listing_source, requested_at, confirmed_at, client_notes, status, created_at, updated_at",
        { count: "exact" }
      )
      .eq("user_id", context!.user.id)
      .in("status", ["confirmed", "completed", "cancelled"])
      .not("confirmed_at", "is", null);

    if (status !== "all") {
      request = request.eq("status", status);
    }

    return request;
  }

  const countResult = await filteredQuery().range(0, 0);

  if (countResult.error) {
    throw new Error("Unable to count showing requests.");
  }

  const total = countResult.count ?? 0;

  const pageCount = Math.max(
    1,
    Math.ceil(total / SHOWINGS_PAGE_SIZE)
  );

  const requestedPage =
    Number.isSafeInteger(page) && page > 0 ? page : 1;

  const currentPage = Math.min(requestedPage, pageCount);

  if (total === 0) {
    return {
      items: [],
      total,
      page: 1,
      pageCount: 1,
    };
  }

  const offset = (currentPage - 1) * SHOWINGS_PAGE_SIZE;

  const orderColumn =
    sort === "appointment" ? "confirmed_at" : "created_at";

  const { data, error } = await filteredQuery()
    .order(orderColumn, {
      ascending: sort !== "newest",
    })
    .order("id", { ascending: true })
    .range(offset, offset + SHOWINGS_PAGE_SIZE - 1);

  if (error) {
    throw new Error("Unable to load showing requests.");
  }

  return {
    items: (data ?? []) as ShowingRequest[],
    total,
    page: currentPage,
    pageCount,
  };
}

export const getCompletedShowingCount = cache(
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
      .eq("status", "completed");

    if (error) {
      throw new Error("Unable to count completed showings.");
    }

    return count ?? 0;
  }
);

export async function getShowingReferenceTime(): Promise<number> {
  return Date.now();
}